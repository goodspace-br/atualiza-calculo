/*
 * Motor de cálculo — atualização de débitos por parcela, sempre desde a origem.
 *
 * Convenções (documentadas também na memória de cálculo):
 *  - Correção monetária: variação mensal acumulada do índice, do mês do vencimento
 *    (inclusive) até o mês anterior ao da data do cálculo. O índice de cada mês é o
 *    da regra vigente naquele mês (permite troca, ex.: INPC até 08/2024, IPCA depois).
 *  - Juros de mora: simples, pro rata die (dias/30 × taxa mensal), contados do
 *    vencimento, sobre o principal corrigido. Nunca incidem sobre juros, multa ou honorários.
 *    Modo "selic" (criterio.jurosTipo): taxa de cada mês = Selic deduzido o IPCA
 *    (taxa legal do art. 406 do CC), somada mês a mês, pro rata die (dias do mês/dias do mês).
 *  - Multa contratual: percentual sobre o principal corrigido, uma única vez.
 *  - Pagamentos: imputados na data em que ocorreram — primeiro nos juros, depois na
 *    multa, depois no principal, sempre da parcela mais antiga para a mais recente
 *    (art. 354 do CC).
 *  - Despesas (custas etc.): apenas corrigidas desde o desembolso.
 *  - Acréscimos percentuais (honorários, multa do art. 523 etc.): sobre o débito
 *    (principal corrigido + juros + multa contratual), sem incidirem uns sobre os outros.
 *
 * Técnica: cada valor é guardado em "moeda do vencimento" da parcela (valor nominal).
 * Para expressá-lo em outra data, multiplica-se pelo fator de correção até ela.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Calc = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const r2 = (x) => Math.round((x + Number.EPSILON) * 100) / 100;

  function parseISO(s) {
    const [y, m, d] = String(s).split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d));
  }
  function days(a, b) { return Math.round((parseISO(b) - parseISO(a)) / 86400000); }
  function ym(s) { return String(s).slice(0, 7); }
  function nextYm(m) {
    let [y, mo] = m.split('-').map(Number);
    mo++; if (mo > 12) { mo = 1; y++; }
    return y + '-' + String(mo).padStart(2, '0');
  }
  function fmtYm(m) { const [y, mo] = m.split('-'); return mo + '/' + y; }

  // Regra de índice vigente num mês. regras: [{indice:'INPC', desde:'' | 'AAAA-MM'}]
  function regraDoMes(regras, m) {
    const ord = [...(regras || [])].sort((a, b) => (a.desde || '').localeCompare(b.desde || ''));
    let atual = 'NENHUM';
    for (const r of ord) if (!r.desde || r.desde <= m) atual = r.indice;
    return atual;
  }

  // Fator de correção entre duas datas. Retorna {fator, meses:[{m, indice, v}], faltantes:[]}
  function fator(dataIni, dataFim, regras, indices, cache) {
    const key = dataIni + '|' + dataFim;
    if (cache && cache[key]) return cache[key];
    const out = { fator: 1, meses: [], faltantes: [] };
    let m = ym(dataIni);
    const fim = ym(dataFim);
    while (m < fim) {
      const idx = regraDoMes(regras, m);
      if (idx !== 'NENHUM') {
        const serie = indices && indices[idx];
        const v = serie ? serie[m] : undefined;
        if (v === undefined || v === null) out.faltantes.push(idx + ' ' + fmtYm(m));
        else { out.fator *= 1 + v / 100; out.meses.push({ m, indice: idx, v }); }
      }
      m = nextYm(m);
    }
    if (cache) cache[key] = out;
    return out;
  }

  /*
   * proc: { criterio:{indices, juros, multa}, parcelas:[{id,doc,descricao,vencimento,valor}],
   *         pagamentos:[{data,valor,descricao}], despesas:[{data,valor,descricao}],
   *         acrescimos:[{descricao,percentual,fonte,ativo}] }
   * indices: { INPC:{'2020-03':0.18,...}, IPCA:{...}, ... }
   */
  function diasNoMes(m) { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo, 0)).getUTCDate(); }

  /*
   * Juros de mora pela Selic, deduzida a atualização monetária (art. 406 do CC).
   * Taxa do mês m (% a.m.):
   *  - a partir de 08/2024: a Taxa Legal publicada pelo BCB (série TLEGAL, SGS 29543),
   *    calculada pela Res. CMN 5.171/2024;
   *  - antes: Selic do mês (SELIC, SGS 4390) deduzido o IPCA do mesmo mês, pela mesma
   *    fórmula da resolução — max((1+Selic)/(1+IPCA) − 1; 0).
   * Retorna {taxa, origem, selic?, ipca?} ou null se faltarem dados.
   */
  const INICIO_TLEGAL = '2024-08';
  function taxaLegalMes(m, indices) {
    const tl = indices && indices.TLEGAL ? indices.TLEGAL[m] : undefined;
    if (m >= INICIO_TLEGAL && tl !== undefined && tl !== null) return { taxa: tl, origem: 'TLEGAL' };
    const s = indices && indices.SELIC ? indices.SELIC[m] : undefined;
    const i = indices && indices.IPCA ? indices.IPCA[m] : undefined;
    if (s === undefined || s === null || i === undefined || i === null) return null;
    const t = Math.max(((1 + s / 100) / (1 + i / 100) - 1) * 100, 0);
    return { taxa: Math.round(t * 1e6) / 1e6, origem: 'SELIC-IPCA', selic: s, ipca: i };
  }

  const val = (serie, m) => { const v = serie ? serie[m] : undefined; return v === undefined || v === null ? null : v; };

  /*
   * Taxa de juros do mês m (% a.m.) nas modalidades da versão 2 do critério:
   *  - 'selic-correcao': (1 + Selic do mês) ÷ (1 + índice de correção vigente no mês) − 1,
   *    em todo o período. Mês sem correção ('NENHUM'): Selic sem dedução.
   *  - 'taxa-legal': Taxa Legal publicada pelo BCB (SGS 29543) desde 08/2024; antes dela,
   *    a mesma fórmula de 'selic-correcao' (origem marcada como anterior à Taxa Legal).
   * negativo: 'zerar' (padrão) ou 'manter'. A Taxa Legal publicada já vem com piso zero.
   * Retorna {taxa, origem, selic?, indice?, vIndice?, bruta?} ou {falta:'...'} se faltar dado.
   */
  /*
   * 'regra-geral' (10/12/2026, decisão do usuário): título sem critério de juros.
   *  - até 29/08/2024: art. 406 do CC na redação original = Selic (STJ, Corte Especial, REsp 1.795.982/SP),
   *    deduzida a correção do mesmo mês para não corrigir duas vezes: mesma fórmula de 'selic-correcao';
   *  - desde 30/08/2024 (vigência da Lei 14.905/2024): Taxa Legal publicada pelo BCB (SGS 29543);
   *  - 08/2024 é dividido: dias 1 a 29 pela fórmula anterior, 30 e 31 pela Taxa Legal (origem 'TRANSICAO';
   *    a divisão por dia é feita em taxaSelicPeriodo; `taxa` aqui é a do mês inteiro, para a tabela).
   */
  const VIGENCIA_14905 = '2024-08-30';
  function taxaRegraGeral(m, regras, indices, negativo) {
    const mesLei = VIGENCIA_14905.slice(0, 7);
    if (m > mesLei) { const tl = val(indices && indices.TLEGAL, m); return tl !== null ? { taxa: tl, origem: 'TLEGAL' } : { falta: 'Taxa Legal' }; }
    const antes = taxaJurosMes(m, 'selic-correcao', regras, indices, negativo);
    if (m < mesLei || antes.falta) return antes.falta ? antes : Object.assign(antes, { origem: 'SELIC-ANTES-LEI' });
    const tl = val(indices && indices.TLEGAL, m);
    if (tl === null) return { falta: 'Taxa Legal' };
    const dm = diasNoMes(m), dAntes = Number(VIGENCIA_14905.slice(8)) - 1;
    const taxa = Math.round(((antes.taxa * dAntes + tl * (dm - dAntes)) / dm) * 1e6) / 1e6;
    return Object.assign({}, antes, { taxa, origem: 'TRANSICAO', antes: antes.taxa, tl, corte: VIGENCIA_14905 });
  }

  function taxaJurosMes(m, modo, regras, indices, negativo) {
    if (modo === 'selic') return taxaLegalMes(m, indices) || { falta: 'Selic/IPCA' }; // regra antiga (reimpressão)
    if (modo === 'regra-geral') return taxaRegraGeral(m, regras, indices, negativo);
    if (modo === 'taxa-legal' && m >= INICIO_TLEGAL) {
      const tl = val(indices && indices.TLEGAL, m);
      if (tl !== null) return { taxa: tl, origem: 'TLEGAL' };
      return { falta: 'Taxa Legal' };
    }
    const s = val(indices && indices.SELIC, m);
    const idx = regraDoMes(regras, m);
    const vi = idx === 'NENHUM' ? 0 : val(indices && indices[idx], m);
    if (s === null) return { falta: 'Selic' };
    if (vi === null) return { falta: idx };
    let t = ((1 + s / 100) / (1 + vi / 100) - 1) * 100;
    const bruta = Math.round(t * 1e6) / 1e6;
    if (negativo !== 'manter') t = Math.max(t, 0);
    return { taxa: Math.round(t * 1e6) / 1e6, origem: modo === 'taxa-legal' ? 'SELIC-ANTES-TL' : 'SELIC', selic: s, indice: idx, vIndice: vi, bruta };
  }

  function calcular(proc, dataCalculo, indices) {
    const crit = proc.criterio || {};
    const regras = crit.indices || [];
    const v2 = Number(crit.versao) >= 2;
    const modoJ = ['selic', 'selic-correcao', 'taxa-legal', 'regra-geral'].includes(crit.jurosTipo) ? crit.jurosTipo : 'fixo';
    const jurosSelic = modoJ !== 'fixo';
    const taxaJ = jurosSelic ? 0 : (Number(crit.juros) || 0) / 100;
    const taxaM = (Number(crit.multa) || 0) / 100;
    const cache = {};
    const F = (a, b) => fator(a, b, regras, indices, cache);
    const avisos = new Set();       // só na tela
    const observacoes = new Set();  // fatos que vão para a memória
    const mesesJuros = {}; // m -> {taxa, origem, ...} (modos Selic)

    // Soma das taxas mensais (em fração) entre duas datas, pro rata die dentro de cada mês.
    function taxaSelicPeriodo(ini, ate) {
      let soma = 0, d = ini;
      while (d < ate) {
        const m = ym(d), prox = nextYm(m) + '-01', fim = prox < ate ? prox : ate;
        if (!(m in mesesJuros)) mesesJuros[m] = taxaJurosMes(m, modoJ, regras, indices, crit.jurosNegativo);
        const t = mesesJuros[m];
        if (t.falta) observacoes.add((modoJ === 'selic' ? 'Taxa de juros (Selic − IPCA) não disponível: ' + fmtYm(m) : t.falta + ' de ' + fmtYm(m) + (/^(Selic|Taxa)/.test(t.falta) ? ' ainda não divulgada' : ' ainda não divulgado')) + ' (mês considerado sem juros).');
        else if (t.origem === 'TRANSICAO') {
          // mês da Lei 14.905/2024: antes do corte, a taxa anterior; do corte em diante, a Taxa Legal
          const a = d < t.corte ? days(d, fim < t.corte ? fim : t.corte) : 0, b = days(d, fim) - a;
          soma += (t.antes * a + t.tl * b) / 100 / diasNoMes(m);
        } else soma += (t.taxa / 100) * days(d, fim) / diasNoMes(m);
        d = fim;
      }
      return soma;
    }
    const taxaPeriodo = (ini, ate) => (ate > ini ? (jurosSelic ? taxaSelicPeriodo(ini, ate) : taxaJ * days(ini, ate) / 30) : 0);

    const parcelas = (proc.parcelas || [])
      .filter((p) => p.vencimento && Number(p.valor) > 0)
      .map((p) => ({
        ref: p, venc: p.vencimento, valor: Number(p.valor),
        N: Number(p.valor),          // principal remanescente (nominal)
        Jn: 0,                       // juros pendentes (nominal)
        Mn: 0,                       // multa pendente (nominal)
        multaAplicada: false,
        tJ: p.vencimento,            // última data até a qual os juros foram apurados
        taxaAc: 0,                   // taxa de juros acumulada no período (fração)
        jurosPagos: 0, multaPaga: 0, principalPago: 0,
      }))
      .sort((a, b) => a.venc.localeCompare(b.venc));

    if (parcelas.some((p) => p.venc > dataCalculo)) observacoes.add('Há parcelas com vencimento posterior à data do cálculo: entram sem correção, juros ou multa.');

    function acumular(p, ate) {
      if (p.venc >= ate) return;
      if (!p.multaAplicada) { p.Mn += taxaM * p.valor; p.multaAplicada = true; }
      const ini = p.tJ > p.venc ? p.tJ : p.venc;
      if (ate > ini) {
        const t = taxaPeriodo(ini, ate);
        p.Jn += p.N * t; p.taxaAc += t; p.tJ = ate;
      }
    }

    const pagos = (proc.pagamentos || [])
      .filter((x) => x.data && Number(x.valor) > 0 && x.data <= dataCalculo)
      .sort((a, b) => a.data.localeCompare(b.data));
    const imputacoes = [];
    let credito = 0;

    for (const pg of pagos) {
      parcelas.forEach((p) => acumular(p, pg.data));
      let resta = Number(pg.valor);
      const imp = { data: pg.data, valor: Number(pg.valor), descricao: pg.descricao || '', juros: 0, multa: 0, principal: 0, sobra: 0 };
      // Ordem: juros de todas as parcelas (da mais antiga), depois multa, depois principal.
      for (const campo of ['Jn', 'Mn', 'N']) {
        for (const p of parcelas) {
          if (resta <= 0.005) break;
          const f = F(p.venc, pg.data).fator;
          const devido = p[campo] * f;
          if (devido <= 0.005) continue;
          const usa = Math.min(resta, devido);
          p[campo] -= usa / f;
          if (p[campo] < 1e-9) p[campo] = 0;
          resta -= usa;
          if (campo === 'Jn') { imp.juros += usa; p.jurosPagos += usa; }
          if (campo === 'Mn') { imp.multa += usa; p.multaPaga += usa; }
          if (campo === 'N') { imp.principal += usa; p.principalPago += usa; }
        }
      }
      imp.sobra = Math.max(0, resta);
      credito += imp.sobra;
      ['juros', 'multa', 'principal', 'sobra'].forEach((k) => (imp[k] = r2(imp[k])));
      imputacoes.push(imp);
    }

    parcelas.forEach((p) => acumular(p, dataCalculo));

    const linhas = parcelas.map((p) => {
      const fc = F(p.venc, dataCalculo);
      fc.faltantes.forEach((x) => observacoes.add('Índice não disponível: ' + x + ' (mês considerado sem variação).'));
      const principal = r2(p.N * fc.fator);
      const juros = r2(p.Jn * fc.fator);
      const multa = r2(p.Mn * fc.fator);
      return {
        doc: p.ref.doc || '', descricao: p.ref.descricao || '', vencimento: p.venc,
        valorOriginal: r2(p.valor), saldoNominal: r2(p.N),
        fator: fc.fator, mesesIndice: fc.meses,
        dias: p.venc < dataCalculo ? days(p.venc, dataCalculo) : 0,
        taxaJurosAcum: Math.round(p.taxaAc * 1e8) / 1e6, // % acumulado no período
        principal, juros, multa, total: r2(principal + juros + multa),
        pagos: { juros: r2(p.jurosPagos), multa: r2(p.multaPaga), principal: r2(p.principalPago) },
      };
    });

    const soma = (k) => r2(linhas.reduce((s, l) => s + l[k], 0));
    const tot = { valorOriginal: soma('valorOriginal'), principal: soma('principal'), juros: soma('juros'), multa: soma('multa') };
    tot.debito = r2(tot.principal + tot.juros + tot.multa);

    const desp = (proc.despesas || [])
      .filter((d) => d.data && Number(d.valor) > 0 && d.data <= dataCalculo)
      .map((d) => {
        const fc = F(d.data, dataCalculo);
        fc.faltantes.forEach((x) => observacoes.add('Índice não disponível: ' + x + ' (mês considerado sem variação).'));
        return { data: d.data, descricao: d.descricao || '', evento: d.evento || '', valor: r2(Number(d.valor)), fator: fc.fator, mesesIndice: fc.meses, corrigido: r2(Number(d.valor) * fc.fator) };
      })
      .sort((a, b) => a.data.localeCompare(b.data));
    tot.despesas = r2(desp.reduce((s, d) => s + d.corrigido, 0));

    // Honorários fixados em decisão (versão 2): rubrica única, base própria, devedores solidários.
    const hon = (proc.honorarios || []).filter((h) => h.ativo !== false).map((h) => {
      const pct = Number(h.percentual) || 0;
      const o = { descricao: h.descricao || 'Honorários', fonte: h.fonte || '', tipoBase: h.base || 'debito', percentual: pct, devedores: h.devedores || '', mesesIndice: [] };
      if (o.tipoBase === 'causa') {
        const vc = Number(h.valorCausa) || 0, dA = h.dataAjuizamento || dataCalculo;
        const fc = F(dA, dataCalculo);
        fc.faltantes.forEach((x) => observacoes.add('Índice não disponível: ' + x + ' (mês considerado sem variação).'));
        const corr = r2(vc * fc.fator);
        const tj = h.jurosDesde && h.jurosDesde < dataCalculo ? taxaPeriodo(h.jurosDesde, dataCalculo) : 0;
        const juros = r2(corr * tj);
        Object.assign(o, { valorCausa: r2(vc), dataAjuizamento: dA, fator: fc.fator, mesesIndice: fc.meses, corrigido: corr, jurosDesde: tj ? h.jurosDesde : '', taxaJuros: Math.round(tj * 1e8) / 1e6, juros, base: r2(corr + juros) });
        o.valor = r2(o.base * pct / 100);
      } else if (o.tipoBase === 'fixo') {
        const vf = Number(h.valorFixo) || 0;
        const fc = h.dataFixo && h.dataFixo < dataCalculo ? F(h.dataFixo, dataCalculo) : { fator: 1, meses: [], faltantes: [] };
        fc.faltantes.forEach((x) => observacoes.add('Índice não disponível: ' + x + ' (mês considerado sem variação).'));
        Object.assign(o, { valorFixo: r2(vf), dataFixo: h.dataFixo || '', fator: fc.fator, mesesIndice: fc.meses, base: r2(vf), valor: r2(vf * fc.fator), percentual: null });
      } else {
        o.tipoBase = 'debito'; o.base = tot.debito; o.valor = r2(tot.debito * pct / 100);
      }
      return o;
    }).filter((o) => o.valor > 0 || o.tipoBase === 'fixo');
    tot.honorarios = r2(hon.reduce((s, h) => s + h.valor, 0));

    // Acréscimos (art. 523, §1º, etc.), sobre o débito na data do cálculo.
    const ativos = (proc.acrescimos || []).filter((a) => a.ativo !== false && Number(a.percentual) > 0);
    const dBR = (s) => s.split('-').reverse().join('/');
    let acres = [], excluidos = [], naoIncidentes = [];
    if (!v2) {
      // Regra antiga (só para reimprimir cálculos salvos antes da versão 2): cada linha soma.
      naoIncidentes = ativos.filter((a) => a.desde && a.desde >= dataCalculo)
        .map((a) => ({ descricao: a.descricao || 'Acréscimo', executado: a.executado || '', desde: a.desde, percentual: Number(a.percentual) }));
      acres = ativos.filter((a) => !(a.desde && a.desde >= dataCalculo))
        .map((a) => ({ descricao: a.descricao || 'Acréscimo', fonte: a.fonte || '', executado: a.executado || '', desde: a.desde || '', percentual: Number(a.percentual), base: tot.debito, valor: r2(tot.debito * Number(a.percentual) / 100),
          executados: a.executado || a.desde ? [{ executado: a.executado || '', desde: a.desde || '', situacao: 'responde', motivo: '' }] : [] }));
      naoIncidentes.forEach((a) => avisos.add('"' + a.descricao + '"' + (a.executado ? ' (' + a.executado + ')' : '') + ' não incluído: o prazo termina em ' + dBR(a.desde) + ', depois da data do cálculo.'));
    } else {
      // Versão 2: linhas com a mesma descrição e percentual são UMA rubrica (obrigação solidária),
      // contada uma vez; cada executado responde a partir do fim do próprio prazo.
      const grupos = new Map();
      ativos.forEach((a) => {
        const k = (a.descricao || 'Acréscimo').trim().toLowerCase() + '|' + Number(a.percentual);
        if (!grupos.has(k)) grupos.set(k, []);
        grupos.get(k).push(a);
      });
      for (const linhasG of grupos.values()) {
        const a0 = linhasG[0];
        const executados = linhasG.map((a) => ({
          executado: a.executado || '', desde: a.desde || '', motivo: a.motivo || '',
          situacao: a.status === 'discussao' ? 'discussao' : a.desde && a.desde >= dataCalculo ? 'prazo-aberto' : 'responde',
        }));
        const g = { descricao: a0.descricao || 'Acréscimo', fonte: (linhasG.find((a) => a.fonte) || {}).fonte || '', percentual: Number(a0.percentual), executados,
          executado: a0.executado || '', desde: a0.desde || '' };
        if (executados.some((e) => e.situacao === 'responde')) { g.base = tot.debito; g.valor = r2(tot.debito * g.percentual / 100); acres.push(g); }
        else excluidos.push(g);
      }
    }
    tot.acrescimos = r2(acres.reduce((s, a) => s + a.valor, 0));
    tot.credito = r2(credito);
    tot.total = r2(tot.debito + tot.despesas + tot.honorarios + tot.acrescimos - tot.credito);

    const jurosMeses = Object.keys(mesesJuros).sort().filter((m) => !mesesJuros[m].falta).map((m) => ({ m, ...mesesJuros[m] }));
    return { dataCalculo, versao: v2 ? 2 : 1, linhas, imputacoes, despesas: desp, honorarios: hon, acrescimos: acres, acrescimosExcluidos: excluidos, acrescimosNaoIncidentes: naoIncidentes, totais: tot,
      avisos: [...avisos], observacoes: [...observacoes], regras,
      jurosTipo: modoJ, jurosNegativo: crit.jurosNegativo === 'manter' ? 'manter' : 'zerar', jurosMeses, taxaJuros: taxaJ * 100, taxaMulta: taxaM * 100 };
  }

  /*
   * Lê o texto copiado do relatório "Inadimplentes por aluno". Analisa o texto inteiro
   * (não linha a linha), porque ao copiar de PDF um registro costuma quebrar em várias
   * linhas. Cada registro é uma data seguida de um valor; o documento é o último número
   * longo antes dela; o código da parcela (ex.: 7/2017/1) é associado pela ordem.
   * Também lê os totais do relatório para conferência.
   */
  function lerRelatorio(texto) {
    const t = String(texto || '').replace(/[ \t]/g, ' ').replace(/\r/g, '');
    const br = (v) => {
      v = v.replace(/\s/g, '');
      const m = v.match(/^(\d{1,3}(?:[.]\d{3})*|\d+)[,.](\d{2})$/);
      return m ? Number(m[1].replace(/\./g, '') + '.' + m[2]) : NaN;
    };
    // Data tolerante a espaços e ruído do reconhecimento de texto (ex.: 10 /06/2017).
    const DATA = /(\d{2})\s?[\/.-]\s?(\d{2})\s?[\/.-]\s?(\d{4})/g;
    const VALOR = /\d{1,3}(?:\.\d{3})*,\d{2}|\d+\.\d{2}(?!\d)/g;
    const COD = /(^|[\s(])(\d{1,3}\/\d{4}\/\d{1,2})(?=[\s).,;]|$)/;

    function lerTrecho(seg) {
      DATA.lastIndex = 0;
      let d, achou = null;
      while ((d = DATA.exec(seg))) {
        const dd = +d[1], mm = +d[2];
        if (dd < 1 || dd > 31 || mm < 1 || mm > 12) continue;
        VALOR.lastIndex = DATA.lastIndex;
        const v = VALOR.exec(seg);
        // o valor precisa vir logo depois da data (até 40 caracteres, sem outra data no meio)
        if (v && v.index - DATA.lastIndex <= 40 && !/\d{2}\/\d{2}\/\d{4}/.test(seg.slice(DATA.lastIndex, v.index))) {
          achou = { vencimento: d[3] + '-' + d[2] + '-' + d[1], valor: br(v[0]) };
          break;
        }
      }
      const c = seg.match(COD);
      return { achou, codigo: c ? c[2] : '' };
    }

    // 1) Registros separados pelo número do documento (número longo seguido de nome).
    const docs = [];
    const reDoc = /(^|\s)(\d{6,9})\s+(?=[A-Za-zÀ-ÿ])/g;
    let m;
    while ((m = reDoc.exec(t))) docs.push({ pos: m.index + m[1].length, v: m[2] });
    const fimDados = (() => { const k = t.search(/Total\s+(em|de\s+T[ií]tulos|Geral)/i); return k < 0 ? t.length : k; })();

    const parcelas = [], problemas = [];
    if (docs.length) {
      docs.forEach((d, i) => {
        if (d.pos >= fimDados) return;
        const fim = Math.min(i + 1 < docs.length ? docs[i + 1].pos : t.length, fimDados);
        const seg = t.slice(d.pos, fim);
        const r = lerTrecho(seg);
        if (r.achou && !isNaN(r.achou.valor)) parcelas.push({ doc: d.v, descricao: r.codigo ? 'Parcela ' + r.codigo : '', ...r.achou });
        else problemas.push({ doc: d.v, trecho: seg.trim().replace(/\s+/g, ' ').slice(0, 160) });
      });
    } else {
      // 2) Sem números de documento: cada data seguida de valor é uma parcela.
      const corpo = t.slice(0, fimDados);
      DATA.lastIndex = 0;
      let d;
      const marcas = [];
      while ((d = DATA.exec(corpo))) {
        // data numa linha de total/subtotal ("Total 31/12/2024 1.000,00") não é parcela
        const ini = corpo.lastIndexOf('\n', d.index) + 1;
        if (/total/i.test(corpo.slice(ini, d.index))) continue;
        marcas.push(d.index);
      }
      marcas.forEach((ini, i) => {
        const seg = corpo.slice(ini, i + 1 < marcas.length ? marcas[i + 1] : corpo.length);
        const r = lerTrecho(seg);
        if (r.achou && !isNaN(r.achou.valor)) parcelas.push({ doc: '', descricao: r.codigo ? 'Parcela ' + r.codigo : '', ...r.achou });
      });
    }

    const tl = t.match(/per[ií]odo\s+L[ií]quido\s*:?\s*([\d.]+,\d{2})/i) || t.match(/Acumulado\s*:?\s*L[ií]q\.?\s*:?\s*([\d.]+,\d{2})/i);
    const tq = t.match(/T[ií]tulos\s+a\s+receber\s+no\s+per[ií]odo\s*:?\s*(\d+)/i);
    return { parcelas, problemas, totalRelatorio: tl ? br(tl[1]) : null, qtdRelatorio: tq ? Number(tq[1]) : null };
  }


  /*
   * Lê a lista de guias de custas copiada do eproc. TJSC: cada guia começa numa linha com
   * nº da guia + data de EMISSÃO; a data do PAGAMENTO só aparece se o item "Pagamentos" for
   * aberto antes de copiar (fica entre o valor e a próxima guia; usa-se a mais recente).
   * Sem esse padrão, lê datas e valores em sequência (duas datas: a última é o pagamento).
   * Links e "hash" são descartados antes. Situação: paga, não paga ou desconhecida (null).
   * -> {guias:[{guia, data (pagamento ou, sem ele, emissão), emissao, pagamento, datas,
   *     descricao, situacao, paga, valor}], total}
   */
  function lerGuias(texto) {
    const t = String(texto || '').replace(/\r/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, ' $1 ').replace(/https?:\/\/\S+/g, ' ').replace(/[ \t\u00a0]+/g, ' ');
    const brl = (v) => Number(v.replace(/\./g, '').replace(',', '.'));
    const iso = (d) => { const m = d.match(/(\d{2})\s*\/\s*(\d{2})\s*\/\s*(\d{4})/); return m[3] + '-' + m[2] + '-' + m[1]; };
    const PAGA = /\b(baixad[ao]s?|pag[ao]s?|quitad[ao]s?|recolhid[ao]s?|liquidad[ao]s?|compensad[ao]s?)\b/i;
    const NAO = /\b(cancelad[ao]s?|pendentes?|em aberto|abert[ao]|vencid[ao]s?|aguardando|n[ãa]o pag[ao]|emitid[ao]s?|estornad[ao]s?)\b/i;
    const reData = /\b\d{2}\s?\/\s?\d{2}\s?\/\s?\d{4}\b/g;
    const reValor = /R\$\s*(\d{1,3}(?:\.\d{3})*,\d{2}|\d+,\d{2})|(?:^|[\s\t])(\d{1,3}(?:\.\d{3})+,\d{2}|\d+,\d{2})(?=\s|$)/g;
    const situacaoDe = (meio, resto) => {
      const ondeSit = NAO.test(meio) || PAGA.test(meio) ? meio : resto;
      const sit = (ondeSit.match(NAO) || ondeSit.match(PAGA) || [''])[0];
      return {sit, paga: NAO.test(ondeSit) ? false : PAGA.test(ondeSit) ? true : null,
        descricao: (ondeSit === meio ? meio.replace(sit, '') : meio).replace(/\s+/g, ' ').trim() || 'Custas'};
    };
    const linhaDe = (txt, i) => { const nl = txt.indexOf('\n', i); return txt.slice(i, nl < 0 ? txt.length : nl); };
    // Modo TJSC: cada guia começa numa linha "nº da guia + data de emissão". O que vem até a
    // próxima guia (itens, pagamentos abertos) pertence a ela: as datas ali são do pagamento.
    const ancoras = [...t.matchAll(/(?:^|\n) ?(\d{5,12}) (\d{2} ?\/ ?\d{2} ?\/ ?\d{4})/g)];
    if (ancoras.length) {
      const guias = [];
      ancoras.forEach((a, n) => {
        const ini = a.index + a[0].length, fim = n + 1 < ancoras.length ? ancoras[n + 1].index : t.length, seg = t.slice(ini, fim);
        reValor.lastIndex = 0; const val = reValor.exec(seg); if (!val) return;
        const emissao = iso(a[2]), fimV = val.index + val[0].length;
        const antesV = seg.slice(0, val.index);
        const s = situacaoDe(antesV.replace(reData, ' ').replace(/\s+/g, ' ').trim(), linhaDe(seg, fimV));
        // datas de pagamento: na mesma linha, antes do valor (coluna própria) ou depois dele (item "Pagamentos" aberto)
        const posteriores = [...antesV.matchAll(reData), ...seg.slice(fimV).matchAll(reData)].map((x) => iso(x[0])).filter((d) => d >= emissao).sort();
        const pagamento = posteriores.length ? posteriores[posteriores.length - 1] : '';
        guias.push({guia: a[1], data: pagamento || emissao, emissao, pagamento, datas: [emissao, ...posteriores], descricao: s.descricao, situacao: s.sit, paga: s.paga, valor: brl(val[1] || val[2])});
      });
      return {guias, total: r2(guias.reduce((s, g) => s + g.valor, 0))};
    }
    // Formato genérico: datas e valores em sequência (com duas datas, a última é o pagamento).
    const datas = []; let m;
    while ((m = reData.exec(t))) datas.push({i: m.index, f: m.index + m[0].length, d: iso(m[0])});
    const guias = []; let ini = 0, k = 0;
    while (k < datas.length) {
      const d0 = datas[k]; if (d0.i < ini) { k++; continue; }
      // datas desta guia: d0 e as seguintes até achar um valor
      const ds = [d0]; let fimBusca = k + 1 < datas.length ? datas[k + 1].i : t.length, val = null, j = k;
      for (;;) {
        reValor.lastIndex = ds[ds.length - 1].f;
        const v = reValor.exec(t);
        if (v && v.index < fimBusca) { val = v; break; }
        j++; if (j >= datas.length || datas[j].i - d0.i > 260) break;
        ds.push(datas[j]); fimBusca = j + 1 < datas.length ? datas[j + 1].i : t.length;
      }
      if (!val) { k++; continue; }
      const antes = t.slice(ini, d0.i), nums = antes.match(/(?:^|[^\d=.,\/-])(\d{5,12})(?![\d,\/])/g) || [];
      const guia = nums.length ? nums[nums.length - 1].replace(/\D/g, '') : '';
      const meio = t.slice(ds[ds.length - 1].f, val.index).replace(/\s+/g, ' ').trim();
      // situação: entre a data e o valor (TJSC) ou no resto da linha, depois do valor
      const s = situacaoDe(meio, linhaDe(t, val.index + val[0].length));
      const emissao = ds[0].d, pagamento = ds.length > 1 ? ds[ds.length - 1].d : '';
      guias.push({guia, data: pagamento || emissao, emissao, pagamento, datas: ds.map((x) => x.d), descricao: s.descricao, situacao: s.sit, paga: s.paga, valor: brl(val[1] || val[2])});
      ini = val.index + val[0].length; k = j + 1;
      while (k < datas.length && datas[k].i < ini) k++;
    }
    return {guias, total: r2(guias.reduce((s, g) => s + g.valor, 0))};
  }

  return { calcular, fator, regraDoMes, taxaLegalMes, taxaJurosMes, days, r2, fmtYm, lerRelatorio, lerGuias };
});
