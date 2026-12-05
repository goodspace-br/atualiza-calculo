/*
 * Motor de cálculo — atualização de débitos por parcela, sempre desde a origem.
 *
 * Convenções (documentadas também na memória de cálculo):
 *  - Correção monetária: variação mensal acumulada do índice, do mês do vencimento
 *    (inclusive) até o mês anterior ao da data do cálculo. O índice de cada mês é o
 *    da regra vigente naquele mês (permite troca, ex.: INPC até 08/2024, IPCA depois).
 *  - Juros de mora: simples, pro rata die (dias/30 × taxa mensal), contados do
 *    vencimento, sobre o principal corrigido. Nunca incidem sobre juros, multa ou honorários.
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
  function calcular(proc, dataCalculo, indices) {
    const crit = proc.criterio || {};
    const regras = crit.indices || [];
    const taxaJ = (Number(crit.juros) || 0) / 100;
    const taxaM = (Number(crit.multa) || 0) / 100;
    const cache = {};
    const F = (a, b) => fator(a, b, regras, indices, cache);
    const avisos = new Set();

    const parcelas = (proc.parcelas || [])
      .filter((p) => p.vencimento && Number(p.valor) > 0)
      .map((p) => ({
        ref: p, venc: p.vencimento, valor: Number(p.valor),
        N: Number(p.valor),          // principal remanescente (nominal)
        Jn: 0,                       // juros pendentes (nominal)
        Mn: 0,                       // multa pendente (nominal)
        multaAplicada: false,
        tJ: p.vencimento,            // última data até a qual os juros foram apurados
        jurosPagos: 0, multaPaga: 0, principalPago: 0,
      }))
      .sort((a, b) => a.venc.localeCompare(b.venc));

    if (parcelas.some((p) => p.venc > dataCalculo)) avisos.add('Há parcelas com vencimento posterior à data do cálculo: entram sem correção, juros ou multa.');

    function acumular(p, ate) {
      if (p.venc >= ate) return;
      if (!p.multaAplicada) { p.Mn += taxaM * p.valor; p.multaAplicada = true; }
      const ini = p.tJ > p.venc ? p.tJ : p.venc;
      if (ate > ini) { p.Jn += p.N * taxaJ * days(ini, ate) / 30; p.tJ = ate; }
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
      fc.faltantes.forEach((x) => avisos.add('Índice não disponível: ' + x + ' (mês considerado sem variação).'));
      const principal = r2(p.N * fc.fator);
      const juros = r2(p.Jn * fc.fator);
      const multa = r2(p.Mn * fc.fator);
      return {
        doc: p.ref.doc || '', descricao: p.ref.descricao || '', vencimento: p.venc,
        valorOriginal: r2(p.valor), saldoNominal: r2(p.N),
        fator: fc.fator, mesesIndice: fc.meses,
        dias: p.venc < dataCalculo ? days(p.venc, dataCalculo) : 0,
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
        fc.faltantes.forEach((x) => avisos.add('Índice não disponível: ' + x + ' (mês considerado sem variação).'));
        return { data: d.data, descricao: d.descricao || '', valor: r2(Number(d.valor)), fator: fc.fator, corrigido: r2(Number(d.valor) * fc.fator) };
      });
    tot.despesas = r2(desp.reduce((s, d) => s + d.corrigido, 0));

    const acres = (proc.acrescimos || [])
      .filter((a) => a.ativo !== false && Number(a.percentual) > 0)
      .map((a) => ({ descricao: a.descricao || 'Acréscimo', fonte: a.fonte || '', percentual: Number(a.percentual), base: tot.debito, valor: r2(tot.debito * Number(a.percentual) / 100) }));
    tot.acrescimos = r2(acres.reduce((s, a) => s + a.valor, 0));
    tot.credito = r2(credito);
    tot.total = r2(tot.debito + tot.despesas + tot.acrescimos - tot.credito);

    return { dataCalculo, linhas, imputacoes, despesas: desp, acrescimos: acres, totais: tot, avisos: [...avisos], regras, taxaJuros: taxaJ * 100, taxaMulta: taxaM * 100 };
  }

  /*
   * Lê o texto copiado do relatório "Inadimplentes por aluno". Analisa o texto inteiro
   * (não linha a linha), porque ao copiar de PDF um registro costuma quebrar em várias
   * linhas. Cada registro é uma data seguida de um valor; o documento é o último número
   * longo antes dela; o código da parcela (ex.: 7/2017/1) é associado pela ordem.
   * Também lê os totais do relatório para conferência.
   */
  function lerRelatorio(texto) {
    const t = String(texto || '').replace(/ /g, ' ');
    const br = (s) => Number(s.replace(/\./g, '').replace(',', '.'));
    const regs = [];
    const reData = /(\d{2})\/(\d{2})\/(\d{4})\s+(\d{1,3}(?:\.\d{3})*,\d{2})/g;
    let m;
    while ((m = reData.exec(t))) regs.push({ ini: m.index, fim: reData.lastIndex, vencimento: m[3] + '-' + m[2] + '-' + m[1], valor: br(m[4]) });

    const docs = [];
    const reDoc = /(^|\s)(\d{6,9})(?=\s)/g;
    while ((m = reDoc.exec(t))) docs.push({ pos: m.index + m[1].length, v: m[2] });
    regs.forEach((r, i) => {
      const de = i ? regs[i - 1].fim : 0;
      const cand = docs.filter((d) => d.pos >= de && d.pos < r.ini);
      r.doc = cand.length ? cand[cand.length - 1].v : '';
    });

    const codigos = [];
    const reCod = /(^|[\s(])(\d{1,3}\/\d{4}\/\d{1,2})(?=[\s)]|$)/g;
    while ((m = reCod.exec(t))) codigos.push(m[2]);
    if (codigos.length === regs.length) regs.forEach((r, i) => (r.descricao = 'Parcela ' + codigos[i]));
    else regs.forEach((r) => (r.descricao = ''));

    const tl = t.match(/per[ií]odo\s+L[ií]quido:?\s*(\d{1,3}(?:\.\d{3})*,\d{2})/i);
    const tq = t.match(/T[ií]tulos\s+a\s+receber\s+no\s+per[ií]odo:?\s*(\d+)/i);
    return {
      parcelas: regs.map(({ doc, descricao, vencimento, valor }) => ({ doc, descricao, vencimento, valor })),
      totalRelatorio: tl ? br(tl[1]) : null,
      qtdRelatorio: tq ? Number(tq[1]) : null,
    };
  }

  return { calcular, fator, regraDoMes, days, r2, fmtYm, lerRelatorio };
});
