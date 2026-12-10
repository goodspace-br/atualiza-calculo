/* Petições: campos automáticos, valor por extenso, ZIP e conversão HTML <-> Word (.docx).
   Sem dependências. UMD: window.Peticoes no navegador, require() no Node.
   As funções de DOCX recebem nós do DOM (navegador); extenso, campos e zip rodam também no Node. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Peticoes = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---------- números e datas por extenso ----------
  const UN = ['zero', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez', 'onze', 'doze', 'treze',
    'quatorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove'];
  const DZ = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa'];
  const CT = ['', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos', 'oitocentos', 'novecentos'];
  const GR = [['', ''], ['mil', 'mil'], ['milhão', 'milhões'], ['bilhão', 'bilhões']];

  function ate999(n) {
    if (n === 100) return 'cem';
    const c = Math.floor(n / 100), r = n % 100, p = [];
    if (c) p.push(CT[c]);
    if (r) p.push(r < 20 ? UN[r] : DZ[Math.floor(r / 10)] + (r % 10 ? ' e ' + UN[r % 10] : ''));
    return p.join(' e ');
  }
  function inteiroExtenso(n) {
    if (n === 0) return 'zero';
    const g = []; for (let x = n; x > 0; x = Math.floor(x / 1000)) g.push(x % 1000);
    const partes = [];
    for (let i = g.length - 1; i >= 0; i--) {
      if (!g[i]) continue;
      partes.push({v: g[i], t: i === 1 && g[i] === 1 ? 'mil' : ate999(g[i]) + (i ? ' ' + GR[i][g[i] === 1 ? 0 : 1] : '')});
    }
    // "e" antes do último grupo quando ele é menor que 100 ou centena exata (seis mil e noventa; dois mil e quinhentos)
    return partes.reduce((s, p, k) => !k ? p.t : s + ((p.v < 100 || p.v % 100 === 0) && k === partes.length - 1 ? ' e ' : ' ') + p.t, '');
  }
  function extenso(valor) {
    const cent = Math.round(Math.abs(Number(valor) || 0) * 100);
    const r = Math.floor(cent / 100), c = cent % 100, p = [];
    if (r) p.push(inteiroExtenso(r) + (r >= 1e6 && r % 1e6 === 0 ? ' de' : '') + (r === 1 ? ' real' : ' reais'));
    if (c) p.push(inteiroExtenso(c) + (c === 1 ? ' centavo' : ' centavos'));
    return p.length ? p.join(' e ') : 'zero real';
  }
  const moeda = (v) => 'R$ ' + (Number(v) || 0).toLocaleString('pt-BR', {minimumFractionDigits: 2, maximumFractionDigits: 2});
  const moedaExtenso = (v) => moeda(v) + ' (' + extenso(v) + ')';
  const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  function dataExtenso(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); if (!m) return '';
    const d = Number(m[3]);
    return (d === 1 ? '1º' : String(d)) + ' de ' + MESES[Number(m[2]) - 1] + ' de ' + m[1];
  }
  const dBR = (s) => s ? String(s).slice(0, 10).split('-').reverse().join('/') : '';
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const mascaraCNJ = (s) => { const d = String(s || '').replace(/\D/g, ''); return d.length === 20 ? d.replace(/^(\d{7})(\d{2})(\d{4})(\d)(\d{2})(\d{4})$/, '$1-$2.$3.$4.$5.$6') : String(s || '').trim(); };
  const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const maiusc = (s) => String(s || '').toLocaleUpperCase('pt-BR');

  // ---------- campos automáticos ----------
  // grupo: só para o menu "Inserir campo". bloco: o valor é HTML de bloco (tabela, parágrafos).
  const CAMPOS = [
    {k: 'enderecamento', r: 'Endereçamento (AO JUÍZO…)', g: 'Processo', onde: 'Processo → Juízo'},
    {k: 'juizo', r: 'Juízo', g: 'Processo', onde: 'Processo → Juízo'},
    {k: 'autos', r: 'Autos n. …', g: 'Processo', onde: 'Processo → Número'},
    {k: 'numero_processo', r: 'Número do processo', g: 'Processo', onde: 'Processo → Número'},
    {k: 'autos_originarios', r: 'Autos de origem (monitória)', g: 'Processo', onde: 'Processo → Autos de origem'},
    {k: 'acao', r: 'Tipo de ação (cumprimento de sentença…)', g: 'Processo', onde: 'Processo → Origem'},
    {k: 'exequente', r: 'Polo ativo (nome)', g: 'Partes', onde: 'Processo → Polo ativo'},
    {k: 'qualificacao_exequente', r: 'Qualificação do polo ativo', g: 'Partes', onde: 'Meus dados → Clientes, ou Processo → Qualificação do polo ativo'},
    {k: 'executado', r: 'Polo passivo (nomes)', g: 'Partes', onde: 'Processo → Polo passivo'},
    {k: 'qualificacao_executado', r: 'Qualificação do polo passivo', g: 'Partes', onde: 'Processo → Qualificação do polo passivo'},
    {k: 'parte_executada', r: '"a parte executada" / "o executado"…', g: 'Partes', onde: 'Processo → Como chamar o polo passivo'},
    {k: 'da_parte_executada', r: '"da parte executada" / "do executado"…', g: 'Partes', onde: 'Processo → Como chamar o polo passivo'},
    {k: 'valor_total', r: 'Total devido (R$ e extenso)', g: 'Cálculo', onde: 'Cálculo → Salvar no histórico'},
    {k: 'valor_sem_custas', r: 'Débito sem as despesas (R$ e extenso)', g: 'Cálculo', onde: 'Cálculo → Salvar no histórico'},
    {k: 'valor_custas', r: 'Despesas processuais (R$ e extenso)', g: 'Cálculo', onde: 'Cálculo → Salvar no histórico'},
    {k: 'data_calculo', r: 'Data-base do cálculo', g: 'Cálculo', onde: 'Cálculo → Salvar no histórico'},
    {k: 'resumo_calculo', r: 'Quadro-resumo do cálculo', g: 'Cálculo', bloco: true, onde: 'Cálculo → Salvar no histórico'},
    {k: 'itens_calculo', r: 'O que o cálculo contém (correção, juros, multa, honorários…)', g: 'Cálculo', onde: 'Cálculo → Salvar no histórico'},
    {k: 'acordo_data', r: 'Acordo: data', g: 'Acordo', onde: 'Acordo → Registrar acordo'},
    {k: 'acordo_evento', r: 'Acordo: evento da homologação', g: 'Acordo', onde: 'Acordo → Homologação / evento'},
    {k: 'acordo_valor_total', r: 'Acordo: valor total (R$ e extenso)', g: 'Acordo', onde: 'Acordo → parcelas'},
    {k: 'acordo_parcelas', r: 'Acordo: quadro de parcelas', g: 'Acordo', bloco: true, onde: 'Acordo → parcelas'},
    {k: 'acordo_multa', r: 'Acordo: multa por descumprimento (%)', g: 'Acordo', onde: 'Acordo → Multa por descumprimento'},
    {k: 'acordo_saldo', r: 'Acordo: saldo em aberto (R$ e extenso)', g: 'Acordo', onde: 'Acordo → parcelas'},
    {k: 'acordo_valor_descumprimento', r: 'Acordo: saldo + multa (R$ e extenso)', g: 'Acordo', onde: 'Acordo → parcelas e multa'},
    {k: 'acordo_parcelas_atrasadas', r: 'Acordo: quadro das parcelas não pagas', g: 'Acordo', bloco: true, onde: 'Acordo → parcelas (vencidas sem pagamento)'},
    {k: 'audiencia_tipo', r: 'Audiência: tipo ("audiência de conciliação"…)', g: 'Audiência', onde: 'Audiências → Tipo'},
    {k: 'audiencia_data', r: 'Audiência: data', g: 'Audiência', onde: 'Audiências → Data'},
    {k: 'audiencia_hora', r: 'Audiência: horário (14h00)', g: 'Audiência', onde: 'Audiências → Hora'},
    {k: 'audiencia_link', r: 'Audiência: link da videoconferência', g: 'Audiência', onde: 'Audiências → Link'},
    {k: 'dados_bancarios', r: 'Dados bancários do cliente', g: 'Partes', bloco: true, onde: 'Meus dados → Clientes'},
    {k: 'por_procurador', r: '"por meio de sua advogada que esta subscreve"', g: 'Advogado', onde: 'Meus dados → Advogados'},
    {k: 'local_data', r: 'Cidade e data de hoje', g: 'Advogado', onde: 'Meus dados → Cidade'},
    {k: 'data_extenso', r: 'Data de hoje por extenso', g: 'Advogado'},
    {k: 'assinatura', r: 'Assinatura (nome e OAB)', g: 'Advogado', bloco: true, onde: 'Meus dados → Advogados'},
  ];
  const CAMPO = Object.fromEntries(CAMPOS.map((c) => [c.k, c]));
  const TRATAMENTOS = {neutro: 'a parte executada', o: 'o executado', a: 'a executada', os: 'os executados', as: 'as executadas'};
  // forma contraída com "de" (em nome da parte executada / do executado…)
  const CONTRAI_DE = {'a ': 'da ', 'o ': 'do ', 'os ': 'dos ', 'as ': 'das '};
  const daParte = (t) => t.replace(/^(as |os |a |o )/, (m) => CONTRAI_DE[m]);
  const TIPO_AUDIENCIA = {conciliacao: 'audiência de conciliação', instrucao: 'audiência de instrução e julgamento', saneamento: 'audiência de saneamento'};
  const ORIGEM_ACAO = {cumprimento: 'cumprimento de sentença', execucao: 'execução de título extrajudicial', outra: 'ação'};

  function clienteDe(p, perfil) {
    const cs = (perfil && perfil.clientes) || [], a = norm(p && p.ativo);
    if (!a) return cs.length === 1 ? cs[0] : null;
    return cs.find((c) => c.nome && (a.includes(norm(c.nome)) || norm(c.nome).includes(a))) || null;
  }
  function signatarios(perfil, ids) {
    const adv = ((perfil && perfil.advogados) || []).filter((a) => a.nome);
    const sel = Array.isArray(ids) && ids.length ? adv.filter((a) => ids.includes(a.id)) : [];
    return sel.length ? sel : adv.filter((a) => a.padrao).slice(0, 1).concat(adv.some((a) => a.padrao) ? [] : adv.slice(0, 1));
  }
  const oabTexto = (a) => 'OAB/' + (a.uf || 'UF') + ' nº ' + (a.oab || '');
  function porProcurador(advs) {
    if (advs.length > 1) return 'por meio de seus procuradores que esta subscrevem';
    const t = advs[0] && advs[0].tratamento;
    return t === 'advogada' ? 'por meio de sua advogada que esta subscreve' : t === 'advogado' ? 'por meio de seu advogado que esta subscreve' : 'por meio de seu(sua) advogado(a) que esta subscreve';
  }
  const linhasHtml = (txt, cls) => String(txt || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => '<p class="' + (cls || 's') + '">' + esc(l) + '</p>').join('');

  // Lista do que o cálculo salvo efetivamente contém, para "a memória de cálculo discrimina …": só cita juros,
  // multa e honorários quando há valor.
  function itensCalculo(h) {
    const t = h.totais || {}, v2 = !!(h.snap && h.snap.criterio && Number(h.snap.criterio.versao) >= 2), L = ['a correção monetária'];
    if (Number(t.juros) > 0) L.push('os juros de mora');
    if (Number(t.multa) > 0) L.push('a multa contratual');
    if (Number(t.honorarios) > 0) L.push('os honorários advocatícios fixados pelo Juízo');
    if (Number(t.acrescimos) > 0) L.push(v2 ? 'a multa e os honorários do art. 523, § 1º, do CPC' : 'os acréscimos fixados pelo Juízo');
    return L.length > 1 ? L.slice(0, -1).join(', ') + ' e ' + L[L.length - 1] : L[0];
  }

  function resumoCalculo(h) {
    const t = h.totais || {};
    const lin = [['Principal corrigido', t.principal], ['Juros de mora', t.juros], ['Multa contratual', t.multa],
      ['Honorários fixados em decisão', t.honorarios], ['Despesas processuais', t.despesas], ['Multa e honorários do art. 523, § 1º, CPC', t.acrescimos]]
      .filter(([, v]) => Number(v));
    if (Number(t.credito)) lin.push(['(−) Pagamentos e créditos', -Math.abs(t.credito)]);
    return '<table class="tab-calc"><tbody>' + lin.map(([r, v]) => '<tr><td>' + esc(r) + '</td><td class="num">' + moeda(v) + '</td></tr>').join('') +
      '<tr class="tot"><td><b>Total devido</b></td><td class="num"><b>' + moeda(h.total) + '</b></td></tr></tbody></table>' +
      '<p class="nota">Débito atualizado até ' + dBR(h.dataCalculo) + '. Detalhamento na memória de cálculo anexa.</p>';
  }
  function assinaturaHtml(advs) {
    if (!advs.length) return '';
    const um = (a) => '<p class="c"><b><i>' + esc(a.nome) + '</i></b></p><p class="c"><i>' + esc(oabTexto(a)) + '</i></p>';
    if (advs.length === 1) return um(advs[0]);
    let h = '<table class="ass"><tbody>';
    for (let i = 0; i < advs.length; i += 2) h += '<tr><td>' + um(advs[i]) + '</td><td>' + (advs[i + 1] ? um(advs[i + 1]) : '') + '</td></tr>';
    return h + '</tbody></table>';
  }

  // ctx: {p (processo), perfil, hoje 'AAAA-MM-DD', signatarios [ids], calculo (entrada do histórico; opcional)} -> {chave: {v (html), falta: bool}}
  function valores(ctx) {
    const p = ctx.p || {}, perfil = ctx.perfil || {}, hoje = ctx.hoje || '';
    // cálculo usado: o escolhido na petição (ctx.calculo) ou, sem escolha, o último salvo
    const h = ctx.calculo !== undefined ? ctx.calculo : (p.historico || [])[(p.historico || []).length - 1] || null;
    const cli = clienteDe(p, perfil), advs = signatarios(perfil, ctx.signatarios);
    const juizo = String(p.juizo || '').trim();
    const t = (h && h.totais) || {};
    const out = {};
    const pos = (k, v) => { out[k] = v ? {v: v} : {falta: true}; };
    const txt = (k, s) => pos(k, s ? esc(s) : '');
    pos('enderecamento', juizo ? esc(/^ju[ií]zo/i.test(juizo) ? 'AO ' + maiusc(juizo) : 'AO JUÍZO DE DIREITO DA ' + maiusc(juizo)) : '');
    txt('juizo', juizo);
    txt('numero_processo', mascaraCNJ(p.numero));
    pos('autos', p.numero ? 'Autos n. ' + esc(mascaraCNJ(p.numero)) : '');
    txt('autos_originarios', mascaraCNJ(p.autosOriginarios));
    txt('acao', ORIGEM_ACAO[p.origem] || '');
    txt('exequente', String(p.ativo || '').trim());
    txt('qualificacao_exequente', String(p.qualifAtivo || '').trim() || (cli && cli.qualificacao ? cli.qualificacao.trim() : ''));
    txt('executado', String(p.passivo || '').trim());
    txt('qualificacao_executado', String(p.qualifPassivo || '').trim());
    txt('parte_executada', TRATAMENTOS[p.tratamento] || TRATAMENTOS.neutro);
    txt('da_parte_executada', daParte(TRATAMENTOS[p.tratamento] || TRATAMENTOS.neutro));
    pos('valor_total', h ? esc(moedaExtenso(h.total)) : '');
    pos('valor_sem_custas', h ? esc(moedaExtenso((Number(h.total) || 0) - (Number(t.despesas) || 0))) : '');
    pos('valor_custas', h ? esc(moedaExtenso(t.despesas)) : '');
    pos('data_calculo', h ? esc(dBR(h.dataCalculo)) : '');
    pos('resumo_calculo', h ? resumoCalculo(h) : '');
    txt('itens_calculo', h ? itensCalculo(h) : '');
    // acordo (ctx.acordo = {a: acordo, r: Acordos.resumo(acordo, hoje)})
    const ac = ctx.acordo && ctx.acordo.a, ar = ctx.acordo && ctx.acordo.r;
    const quadroParc = (L, tot) => '<table class="tab-calc"><tbody><tr><td><b>Parcela</b></td><td><b>Vencimento</b></td><td class="num"><b>Valor</b></td></tr>' +
      L.map((x) => '<tr><td>' + esc(x.rotulo.charAt(0).toUpperCase() + x.rotulo.slice(1)) + '</td><td>' + esc(dBR(x.venc)) + '</td><td class="num">' + moeda(x.valor) + '</td></tr>').join('') +
      '<tr class="tot"><td colspan="2"><b>Total</b></td><td class="num"><b>' + moeda(tot) + '</b></td></tr></tbody></table>';
    const rot = (x) => x.entrada ? 'entrada' : 'parcela ' + (ac.parcelas.filter((y) => !y.entrada).indexOf(x) + 1) + '/' + ac.parcelas.filter((y) => !y.entrada).length;
    txt('acordo_data', ac && ac.data ? dBR(ac.data) : '');
    txt('acordo_evento', ac ? String(ac.evento || '').trim() : '');
    pos('acordo_valor_total', ar && ar.total ? esc(moedaExtenso(ar.total)) : '');
    pos('acordo_parcelas', ac && ac.parcelas.length ? quadroParc(ac.parcelas.map((x) => ({...x, rotulo: rot(x)})), ar.total) : '');
    txt('acordo_multa', ar && ar.multaPct ? String(ar.multaPct).replace('.', ',') + '%' : '');
    pos('acordo_saldo', ar ? esc(moedaExtenso(ar.saldo)) : '');
    pos('acordo_valor_descumprimento', ar ? esc(moedaExtenso(ar.totalDescumprimento)) : '');
    pos('acordo_parcelas_atrasadas', ar && ar.atrasadas.length ? quadroParc(ar.atrasadas, ar.atrasadas.reduce((s, x) => s + (Number(x.valor) || 0), 0)) : '');
    // audiência (ctx.audiencia = a próxima designada, ou a mais recente)
    const au = ctx.audiencia;
    txt('audiencia_tipo', au ? TIPO_AUDIENCIA[au.tipo] || 'audiência' : '');
    txt('audiencia_data', au && au.data ? dBR(au.data) : '');
    txt('audiencia_hora', au && /^\d{2}:\d{2}$/.test(au.hora || '') ? au.hora.replace(':', 'h') : '');
    txt('audiencia_link', au ? String(au.link || '').trim() : '');
    pos('dados_bancarios', cli && cli.banco ? linhasHtml(cli.banco, 'c') : '');
    pos('por_procurador', advs.length ? esc(porProcurador(advs)) : '');
    pos('local_data', perfil.cidade && hoje ? esc(String(perfil.cidade).trim() + ', ' + dataExtenso(hoje) + '.') : '');
    pos('data_extenso', hoje ? esc(dataExtenso(hoje)) : '');
    pos('assinatura', assinaturaHtml(advs));
    return out;
  }

  // Modelo ({{campo}} e [[a preencher]]) -> HTML da petição. Campos de bloco sozinhos num parágrafo
  // substituem o parágrafo inteiro. Campo sem valor vira marcador amarelo com o nome do campo.
  function preencher(modelo, vals) {
    const ph = (k) => '<span class="falta" data-campo="' + k + '">[' + esc((CAMPO[k] || {r: k}).r) + ']</span>';
    let h = String(modelo || '').replace(/<p[^>]*>\s*\{\{\s*([a-z_]+)\s*\}\}\s*<\/p>/g, (m, k) => {
      if (!CAMPO[k] || !CAMPO[k].bloco) return m;
      const v = vals[k];
      return v && !v.falta ? '<div data-campo="' + k + '">' + v.v + '</div>' : '<div class="falta" data-campo="' + k + '"><p class="c">[' + esc(CAMPO[k].r) + ']</p></div>';
    });
    h = h.replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (m, k) => {
      const v = vals[k];
      if (!CAMPO[k]) return m;
      if (!v || v.falta) return ph(k);
      return CAMPO[k].bloco ? v.v : '<span data-campo="' + k + '">' + v.v + '</span>';
    });
    return h.replace(/\[\[([^\]]*)\]\]/g, (m, t) => '<span class="preencher">[' + t + ']</span>');
  }

  // ---------- ZIP (sem compressão) ----------
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(b) { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  const utf8 = (s) => new TextEncoder().encode(s);
  function zip(arquivos) {
    const partes = [], central = []; let off = 0;
    for (const a of arquivos) {
      const d = typeof a.dados === 'string' ? utf8(a.dados) : a.dados, n = utf8(a.nome), crc = crc32(d);
      const h = new Uint8Array(30 + n.length), v = new DataView(h.buffer);
      v.setUint32(0, 0x04034b50, true); v.setUint16(4, 20, true); v.setUint16(6, 0x0800, true);
      v.setUint16(12, 0x21, true); v.setUint32(14, crc, true); v.setUint32(18, d.length, true); v.setUint32(22, d.length, true);
      v.setUint16(26, n.length, true); h.set(n, 30);
      const c = new Uint8Array(46 + n.length), w = new DataView(c.buffer);
      w.setUint32(0, 0x02014b50, true); w.setUint16(4, 20, true); w.setUint16(6, 20, true); w.setUint16(8, 0x0800, true);
      w.setUint16(14, 0x21, true); w.setUint32(16, crc, true); w.setUint32(20, d.length, true); w.setUint32(24, d.length, true);
      w.setUint16(28, n.length, true); w.setUint32(42, off, true); c.set(n, 46);
      partes.push(h, d); central.push(c); off += h.length + d.length;
    }
    const tamC = central.reduce((s, c) => s + c.length, 0), fim = new Uint8Array(22), e = new DataView(fim.buffer);
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, arquivos.length, true); e.setUint16(10, arquivos.length, true);
    e.setUint32(12, tamC, true); e.setUint32(16, off, true);
    const tudo = new Uint8Array(off + tamC + 22); let i = 0;
    for (const x of partes.concat(central, [fim])) { tudo.set(x, i); i += x.length; }
    return tudo;
  }
  async function inflarPadrao(bytes) {
    if (typeof DecompressionStream === 'undefined') throw new Error('Este navegador não abre arquivos .docx. Use Chrome, Edge ou Firefox atualizados.');
    const s = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(s).arrayBuffer());
  }
  // -> Map nome -> Uint8Array
  async function unzip(bytes, inflar) {
    const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes), v = new DataView(b.buffer, b.byteOffset, b.byteLength);
    let e = -1; for (let i = b.length - 22; i >= Math.max(0, b.length - 66000); i--) if (v.getUint32(i, true) === 0x06054b50) { e = i; break; }
    if (e < 0) throw new Error('Arquivo não é um .docx válido.');
    const qtd = v.getUint16(e + 10, true); let p = v.getUint32(e + 16, true);
    const out = new Map(), dec = new TextDecoder();
    for (let k = 0; k < qtd; k++) {
      if (v.getUint32(p, true) !== 0x02014b50) throw new Error('Arquivo .docx corrompido.');
      const met = v.getUint16(p + 10, true), tam = v.getUint32(p + 20, true), nl = v.getUint16(p + 28, true),
        xl = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true), loc = v.getUint32(p + 42, true);
      const nome = dec.decode(b.subarray(p + 46, p + 46 + nl));
      const ini = loc + 30 + v.getUint16(loc + 26, true) + v.getUint16(loc + 28, true), dados = b.subarray(ini, ini + tam);
      out.set(nome, met === 0 ? dados : met === 8 ? await (inflar || inflarPadrao)(dados) : null);
      p += 46 + nl + xl + cl;
    }
    return out;
  }

  // ---------- HTML -> DOCX ----------
  const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ' +
    'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ' +
    'xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
  const XH = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const xe = (s) => String(s).replace(/[&<>"]/g, (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c])).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
  const PAGINA = {larg: 11906, alt: 16838, topo: 1843, dir: 1134, base: 1276, esq: 1134, cab: 426, rod: 368};
  const LARG_UTIL = PAGINA.larg - PAGINA.dir - PAGINA.esq;
  const BLOCOS = new Set(['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'UL', 'OL', 'LI', 'TABLE', 'BLOCKQUOTE', 'SECTION', 'ARTICLE', 'HR', 'TBODY', 'THEAD', 'TR']);

  function twips(v) { // comprimento CSS -> twips
    const m = /^(-?[\d.]+)\s*(cm|mm|pt|px|in|em)?$/.exec(String(v || '').trim()); if (!m) return null;
    const n = parseFloat(m[1]); return Math.round(n * ({cm: 567, mm: 56.7, pt: 20, px: 15, in: 1440, em: 240}[m[2] || 'px']));
  }
  function meiosPontos(v) { // tamanho de fonte CSS -> meios-pontos
    const m = /^([\d.]+)\s*(pt|px)?$/.exec(String(v || '').trim()); if (!m) return null;
    return Math.round((m[2] === 'pt' ? parseFloat(m[1]) : parseFloat(m[1]) * 0.75) * 2);
  }
  function corHex(v) {
    v = String(v || '').trim().toLowerCase(); if (!v || v === 'transparent' || v === 'inherit' || v === 'initial') return null;
    let m = /^#([0-9a-f]{6})$/.exec(v); if (m) return m[1].toUpperCase();
    m = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(v); if (m) return (m[1] + m[1] + m[2] + m[2] + m[3] + m[3]).toUpperCase();
    m = /^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)$/.exec(v);
    if (m) { if (m[4] !== undefined && Number(m[4]) === 0) return null; return [m[1], m[2], m[3]].map((x) => Number(x).toString(16).padStart(2, '0')).join('').toUpperCase(); }
    const nomes = {black: '000000', white: 'FFFFFF', red: 'FF0000', yellow: 'FFFF00', blue: '0000FF', green: '008000', gray: '808080', grey: '808080'};
    return nomes[v] || null;
  }
  const estilo = (el) => (el.style || {});
  const classes = (el) => String((el.getAttribute && el.getAttribute('class')) || '').split(/\s+/);

  // formatação de texto herdada por um elemento
  function fmtDe(el, f) {
    const g = Object.assign({}, f), t = el.nodeName, s = estilo(el);
    if (t === 'B' || t === 'STRONG') g.b = true;
    if (t === 'I' || t === 'EM') g.i = true;
    if (t === 'U' || t === 'INS') g.u = true;
    if (t === 'S' || t === 'STRIKE' || t === 'DEL') g.s = true;
    if (t === 'SUB') g.va = 'subscript';
    if (t === 'SUP') g.va = 'superscript';
    if (t === 'FONT') { const c = corHex(el.getAttribute('color')); if (c) g.cor = c; if (el.getAttribute('face')) g.fonte = el.getAttribute('face'); }
    const fw = s.fontWeight; if (fw === 'bold' || Number(fw) >= 600) g.b = true; else if (fw === 'normal' || Number(fw) && Number(fw) < 600) g.b = false;
    if (s.fontStyle === 'italic') g.i = true; else if (s.fontStyle === 'normal') g.i = false;
    const td = String(s.textDecoration || s.textDecorationLine || '');
    if (/underline/.test(td)) g.u = true; if (/line-through/.test(td)) g.s = true;
    if (s.verticalAlign === 'sub') g.va = 'subscript'; if (s.verticalAlign === 'super') g.va = 'superscript';
    const c = corHex(s.color); if (c) g.cor = c;
    const bg = corHex(s.backgroundColor); if (bg) g.fundo = bg;
    if (s.fontFamily) g.fonte = s.fontFamily.split(',')[0].replace(/["']/g, '').trim();
    const sz = meiosPontos(s.fontSize); if (sz) g.sz = sz;
    if (s.textTransform === 'uppercase') g.caps = true;
    return g;
  }
  function rPr(f) {
    let x = '';
    if (f.fonte) x += '<w:rFonts w:ascii="' + xe(f.fonte) + '" w:hAnsi="' + xe(f.fonte) + '" w:cs="' + xe(f.fonte) + '"/>';
    if (f.b) x += '<w:b/><w:bCs/>';
    if (f.i) x += '<w:i/><w:iCs/>';
    if (f.caps) x += '<w:caps/>';
    if (f.s) x += '<w:strike/>';
    if (f.cor) x += '<w:color w:val="' + f.cor + '"/>';
    if (f.sz) x += '<w:sz w:val="' + f.sz + '"/><w:szCs w:val="' + f.sz + '"/>';
    if (f.u) x += '<w:u w:val="single"/>';
    if (f.fundo) x += '<w:shd w:val="clear" w:color="auto" w:fill="' + f.fundo + '"/>';
    if (f.va) x += '<w:vertAlign w:val="' + f.va + '"/>';
    return x ? '<w:rPr>' + x + '</w:rPr>' : '';
  }
  // coleta trechos {t, f} | {br:true} de um conteúdo inline
  function trechos(nos, f, out) {
    for (const n of nos) {
      if (n.nodeType === 3) { const t = String(n.nodeValue || '').replace(/[\t\n\r ]+/g, ' '); if (t) out.push({t, f}); }
      else if (n.nodeType === 1) {
        if (n.nodeName === 'BR') out.push({br: true});
        else if (n.nodeName === 'IMG' || n.nodeName === 'SCRIPT' || n.nodeName === 'STYLE') continue;
        else trechos(n.childNodes, fmtDe(n, f), out);
      }
    }
    return out;
  }
  function runsXml(ts) {
    while (ts.length && ts[ts.length - 1].br) ts.pop(); // <br> final de parágrafo não conta
    const pri = ts.find((x) => !x.br), ult = [...ts].reverse().find((x) => !x.br);
    if (pri) pri.t = pri.t.replace(/^ +/, ''); if (ult) ult.t = ult.t.replace(/ +$/, '');
    const junt = [];
    for (const x of ts) { const a = junt[junt.length - 1]; if (a && !a.br && !x.br && rPr(a.f) === rPr(x.f)) a.t += x.t; else junt.push(Object.assign({}, x)); }
    return junt.map((x) => x.br ? '<w:r><w:br/></w:r>' : x.t ? '<w:r>' + rPr(x.f) + '<w:t xml:space="preserve">' + xe(x.t) + '</w:t></w:r>' : '').join('');
  }
  // propriedades de parágrafo herdadas + do elemento
  function ppDe(el, pp) {
    const q = Object.assign({}, pp), c = classes(el), s = estilo(el);
    if (c.includes('c')) { q.jc = 'center'; q.ind1 = 0; }
    if (c.includes('d')) { q.jc = 'right'; q.ind1 = 0; }
    if (c.includes('s')) { q.jc = 'both'; q.ind1 = 0; }
    if (c.includes('q')) { q.jc = 'both'; q.ind1 = 2268; }
    if (c.includes('cit')) { q.jc = 'both'; q.ind1 = 0; q.esq = 2268; q.linha = 240; q.sz = 22; q.depois = 120; }
    if (c.includes('nota')) { q.jc = 'left'; q.ind1 = 0; q.sz = 20; q.linha = 240; }
    if (/^H[1-6]$/.test(el.nodeName)) { q.jc = 'center'; q.ind1 = 0; q.b = true; }
    const ta = s.textAlign; if (ta) q.jc = ta === 'justify' ? 'both' : ta === 'center' ? 'center' : ta === 'right' ? 'right' : 'left';
    const ti = twips(s.textIndent); if (ti !== null) q.ind1 = ti;
    const ml = twips(s.marginLeft || s.paddingLeft); if (ml !== null && ml > 0) q.esq = ml;
    const lh = String(s.lineHeight || ''); if (lh) { const n = /%$/.test(lh) ? parseFloat(lh) / 100 : /^[\d.]+$/.test(lh) ? parseFloat(lh) : null; if (n) q.linha = Math.round(240 * n); }
    const mt = twips(s.marginTop); if (mt !== null) q.antes = mt;
    const mb = twips(s.marginBottom); if (mb !== null) q.depois = mb;
    return q;
  }
  function pPr(q, numId) {
    let x = '';
    if (numId) x += '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="' + numId + '"/></w:numPr>';
    if (q.borda) x += '<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="auto"/></w:pBdr>';
    x += '<w:spacing w:before="' + (q.antes || 0) + '" w:after="' + (q.depois || 0) + '" w:line="' + (q.linha || 360) + '" w:lineRule="auto"/>';
    if (!numId) x += '<w:ind w:left="' + (q.esq || 0) + '"' + (q.ind1 ? ' w:firstLine="' + q.ind1 + '"' : '') + '/>';
    x += '<w:jc w:val="' + (q.jc || 'both') + '"/>';
    return '<w:pPr>' + x + '</w:pPr>';
  }
  function paragrafo(nos, q, numId) {
    const f = {}; if (q.sz) f.sz = q.sz; if (q.b) f.b = true;
    return '<w:p>' + pPr(q, numId) + runsXml(trechos(nos, f, [])) + '</w:p>';
  }
  const temBloco = (el) => [...el.childNodes].some((n) => n.nodeType === 1 && BLOCOS.has(n.nodeName));

  function converter(raiz) {
    const listas = []; // [{tipo:'bullet'|'decimal'}]
    const PP0 = {jc: 'both', ind1: 709, linha: 360};
    function blocos(nos, pp) {
      let x = '', pend = [];
      const flush = () => { if (pend.length) { if (pend.some((n) => n.nodeType === 1 || /\S/.test(n.nodeValue || ''))) x += paragrafo(pend, pp); pend = []; } };
      for (const n of nos) {
        if (n.nodeType === 1 && BLOCOS.has(n.nodeName)) { flush(); x += bloco(n, pp); }
        else if (n.nodeType === 1 || n.nodeType === 3) pend.push(n);
      }
      flush();
      return x;
    }
    function bloco(el, pp) {
      const t = el.nodeName, q = ppDe(el, pp);
      if (t === 'HR') return '<w:p>' + pPr(Object.assign({}, q, {borda: true, ind1: 0})) + '</w:p>';
      if (t === 'TABLE') return tabela(el, pp);
      if (t === 'TBODY' || t === 'THEAD' || t === 'TR') return blocos(el.childNodes, q);
      if (t === 'UL' || t === 'OL') {
        listas.push(t === 'OL' ? 'decimal' : 'bullet'); const id = listas.length;
        return [...el.childNodes].map((li) => li.nodeType === 1 && li.nodeName === 'LI' ? paragrafo(li.childNodes, ppDe(li, Object.assign({}, q, {ind1: 0})), id) : '').join('');
      }
      if ((t === 'DIV' || t === 'BLOCKQUOTE' || t === 'SECTION' || t === 'ARTICLE' || t === 'LI' || t === 'P') && temBloco(el)) return blocos(el.childNodes, q);
      return paragrafo(el.childNodes, q);
    }
    function tabela(el, pp) {
      const sem = classes(el).includes('ass'), linhas = [...el.querySelectorAll('tr')];
      const ncol = Math.max(1, ...linhas.map((r) => [...r.children].reduce((s, c) => s + (Number(c.getAttribute('colspan')) || 1), 0)));
      const larg = sem ? LARG_UTIL : Math.round(LARG_UTIL * 0.8), col = Math.floor(larg / ncol);
      const bd = sem ? '' : '<w:tblBorders>' + ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((b) => '<w:' + b + ' w:val="single" w:sz="4" w:space="0" w:color="8A929E"/>').join('') + '</w:tblBorders>';
      let x = '<w:tbl><w:tblPr><w:tblW w:w="' + larg + '" w:type="dxa"/><w:jc w:val="center"/>' + bd + '<w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="100" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>' +
        Array.from({length: ncol}, () => '<w:gridCol w:w="' + col + '"/>').join('') + '</w:tblGrid>';
      for (const r of linhas) {
        const tot = classes(r).includes('tot');
        x += '<w:tr>' + [...r.children].map((c) => {
          const span = Number(c.getAttribute('colspan')) || 1;
          const q = ppDe(c, {jc: sem ? 'center' : classes(c).includes('num') ? 'right' : 'left', ind1: 0, linha: 240, sz: sem ? 0 : 22, antes: sem ? 0 : 40, depois: sem ? 0 : 40});
          if (!q.sz) delete q.sz;
          const corpo = temBloco(c) ? blocos(c.childNodes, q) : paragrafo(c.childNodes, q);
          return '<w:tc><w:tcPr><w:tcW w:w="' + col * span + '" w:type="dxa"/>' + (span > 1 ? '<w:gridSpan w:val="' + span + '"/>' : '') +
            (tot ? '<w:shd w:val="clear" w:color="auto" w:fill="EEF1F5"/>' : '') + '</w:tcPr>' + (corpo || '<w:p/>') + '</w:tc>';
        }).join('') + '</w:tr>';
      }
      return x + '</w:tbl><w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/></w:pPr></w:p>';
    }
    const corpo = blocos(raiz.childNodes, PP0);
    return {corpo, listas};
  }

  function numeracaoXml(listas) {
    const abs = (id, fmt) => '<w:abstractNum w:abstractNumId="' + id + '"><w:multiLevelType w:val="singleLevel"/><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="' + fmt + '"/>' +
      '<w:lvlText w:val="' + (fmt === 'bullet' ? '•' : '%1.') + '"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="1080" w:hanging="360"/></w:pPr></w:lvl></w:abstractNum>';
    return XH + '<w:numbering ' + NS + '>' + abs(0, 'bullet') + abs(1, 'decimal') +
      listas.map((t, i) => '<w:num w:numId="' + (i + 1) + '"><w:abstractNumId w:val="' + (t === 'bullet' ? 0 : 1) + '"/>' +
        (t === 'decimal' ? '<w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride>' : '') + '</w:num>').join('') + '</w:numbering>';
  }
  const EMU_CM = 360000;
  function ancora(o) {
    const pos = (eixo, a) => '<wp:position' + eixo + ' relativeFrom="' + a.rel + '">' + (a.align ? '<wp:align>' + a.align + '</wp:align>' : '<wp:posOffset>' + Math.round(a.off || 0) + '</wp:posOffset>') + '</wp:position' + eixo + '>';
    return '<w:r><w:drawing><wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="' + (o.atras ? 1 : 3) + '" behindDoc="' + (o.atras ? 1 : 0) + '" locked="0" layoutInCell="1" allowOverlap="1">' +
      '<wp:simplePos x="0" y="0"/>' + pos('H', o.h) + pos('V', o.v) + '<wp:extent cx="' + o.cx + '" cy="' + o.cy + '"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:wrapNone/>' +
      '<wp:docPr id="' + o.id + '" name="' + o.nome + '"/><wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr>' +
      '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="' + o.id + '" name="' + o.nome + '"/><pic:cNvPicPr/></pic:nvPicPr>' +
      '<pic:blipFill><a:blip r:embed="' + o.rid + '"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="' + o.cx + '" cy="' + o.cy + '"/></a:xfrm>' +
      '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:anchor></w:drawing></w:r>';
  }
  // tamanho do logo e da marca d'água a partir das dimensões da imagem
  function medidasTimbre(w, h) {
    const r = w && h ? w / h : 0.7;
    const logo = r >= 1.6 ? {cx: Math.round(6 * EMU_CM), cy: Math.round(6 * EMU_CM / r)} : {cy: Math.round(3 * EMU_CM), cx: Math.round(3 * EMU_CM * r)};
    let my = 21.6 * EMU_CM, mx = my * r; if (mx > 15 * EMU_CM) { mx = 15 * EMU_CM; my = mx / r; }
    return {logo, marca: {cx: Math.round(mx), cy: Math.round(my)}};
  }
  function linhasTimbre(txt) { return String(txt || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean); }
  function cabecalhoXml(t) {
    const linhas = linhasTimbre(t.cabecalho);
    let x = '';
    const med = medidasTimbre(t.logoW, t.logoH);
    const anc = (t.marca ? ancora({rid: 'rIdMarca', id: 2, nome: 'Marca', atras: true, cx: med.marca.cx, cy: med.marca.cy, h: {rel: 'page', align: 'center'}, v: {rel: 'page', align: 'center'}}) : '') +
      (t.logo ? ancora({rid: 'rIdLogo', id: 1, nome: 'Logo', cx: med.logo.cx, cy: med.logo.cy, h: {rel: 'margin', off: Math.max(0, LARG_UTIL * 635 / 2 - med.logo.cx - 0.4 * EMU_CM)}, v: {rel: 'paragraph', off: 0}}) : '');
    const esq = t.logo ? Math.round(LARG_UTIL / 2) : 0, jc = t.logo ? 'left' : 'center';
    const ln = (txt, neg, antes) => '<w:p><w:pPr><w:spacing w:before="' + (antes || 0) + '" w:after="0" w:line="240" w:lineRule="auto"/><w:ind w:left="' + esq + '"/><w:jc w:val="' + jc + '"/></w:pPr>' +
      '<w:r><w:rPr>' + (neg ? '<w:b/><w:bCs/>' : '') + '<w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr><w:t xml:space="preserve">' + xe(txt) + '</w:t></w:r></w:p>';
    x += '<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/></w:pPr>' + anc + '</w:p>';
    linhas.forEach((l, i) => { x += ln(l, i === 0, i === 0 && t.logo ? 280 : 0); });
    const alturaTexto = 240 + (t.logo ? 280 : 0) + linhas.length * 260;
    const precisa = t.logo ? Math.round(med.logo.cy / 635) + 60 : 0;
    x += '<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="8" w:space="1" w:color="auto"/></w:pBdr><w:spacing w:before="' + Math.max(60, precisa - alturaTexto) + '" w:after="0" w:line="240" w:lineRule="auto"/></w:pPr></w:p>';
    return XH + '<w:hdr ' + NS + '>' + x + '</w:hdr>';
  }
  function rodapeXml(t) {
    const linhas = linhasTimbre(t.rodape);
    if (!linhas.length) return XH + '<w:ftr ' + NS + '><w:p/></w:ftr>';
    const x = linhas.map((l, i) => '<w:p><w:pPr>' + (i === 0 ? '<w:pBdr><w:top w:val="single" w:sz="6" w:space="1" w:color="auto"/></w:pBdr>' : '') +
      '<w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/><w:ind w:left="1700" w:right="1700"/><w:jc w:val="center"/></w:pPr>' +
      '<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/><w:i/><w:iCs/><w:sz w:val="20"/><w:szCs w:val="20"/></w:rPr><w:t xml:space="preserve">' + xe(l) + '</w:t></w:r></w:p>').join('');
    return XH + '<w:ftr ' + NS + '>' + x + '</w:ftr>';
  }

  // corpo: elemento do DOM com o HTML da petição. timbre: {logo: Uint8Array PNG, logoW, logoH, marca: Uint8Array PNG|null, cabecalho, rodape}
  function gerarDocx(corpo, timbre, opt) {
    const t = timbre || {}, o = opt || {};
    const {corpo: xml, listas} = converter(corpo);
    const temCab = t.logo || linhasTimbre(t.cabecalho).length, temRod = linhasTimbre(t.rodape).length;
    const sect = '<w:sectPr>' + (temCab ? '<w:headerReference w:type="default" r:id="rIdCab"/>' : '') + (temRod ? '<w:footerReference w:type="default" r:id="rIdRod"/>' : '') +
      '<w:pgSz w:w="' + PAGINA.larg + '" w:h="' + PAGINA.alt + '"/><w:pgMar w:top="' + PAGINA.topo + '" w:right="' + PAGINA.dir + '" w:bottom="' + PAGINA.base + '" w:left="' + PAGINA.esq +
      '" w:header="' + PAGINA.cab + '" w:footer="' + PAGINA.rod + '" w:gutter="0"/><w:cols w:space="708"/></w:sectPr>';
    const fonte = o.fonte || 'Times New Roman';
    const arquivos = [
      {nome: '[Content_Types].xml', dados: XH + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/>' +
        '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
        '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
        '<Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>' +
        '<Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>' +
        (temCab ? '<Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>' : '') +
        (temRod ? '<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>' : '') +
        '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>'},
      {nome: '_rels/.rels', dados: XH + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
        '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>'},
      {nome: 'docProps/core.xml', dados: XH + '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
        '<dc:title>' + xe(o.titulo || 'Petição') + '</dc:title><dc:language>pt-BR</dc:language></cp:coreProperties>'},
      {nome: 'word/_rels/document.xml.rels', dados: XH + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rIdEst" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
        '<Relationship Id="rIdNum" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>' +
        '<Relationship Id="rIdCfg" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>' +
        (temCab ? '<Relationship Id="rIdCab" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>' : '') +
        (temRod ? '<Relationship Id="rIdRod" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>' : '') + '</Relationships>'},
      {nome: 'word/document.xml', dados: XH + '<w:document ' + NS + '><w:body>' + xml + sect + '</w:body></w:document>'},
      {nome: 'word/styles.xml', dados: XH + '<w:styles ' + NS + '><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="' + xe(fonte) + '" w:eastAsia="' + xe(fonte) + '" w:hAnsi="' + xe(fonte) + '" w:cs="' + xe(fonte) + '"/>' +
        '<w:sz w:val="24"/><w:szCs w:val="24"/><w:lang w:val="pt-BR" w:eastAsia="pt-BR" w:bidi="ar-SA"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="360" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>' +
        '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>' +
        '<w:style w:type="table" w:default="1" w:styleId="TabelaNormal"><w:name w:val="Normal Table"/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style></w:styles>'},
      {nome: 'word/settings.xml', dados: XH + '<w:settings ' + NS + '><w:defaultTabStop w:val="709"/><w:characterSpacingControl w:val="doNotCompress"/><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>'},
      {nome: 'word/numbering.xml', dados: numeracaoXml(listas)},
    ];
    if (temCab) {
      arquivos.push({nome: 'word/header1.xml', dados: cabecalhoXml(t)});
      arquivos.push({nome: 'word/_rels/header1.xml.rels', dados: XH + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        (t.logo ? '<Relationship Id="rIdLogo" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/logo.png"/>' : '') +
        (t.logo && t.marca ? '<Relationship Id="rIdMarca" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/marca.png"/>' : '') + '</Relationships>'});
      if (t.logo) arquivos.push({nome: 'word/media/logo.png', dados: t.logo});
      if (t.logo && t.marca) arquivos.push({nome: 'word/media/marca.png', dados: t.marca});
    }
    if (temRod) arquivos.push({nome: 'word/footer1.xml', dados: rodapeXml(t)});
    return zip(arquivos);
  }

  // ---------- DOCX -> HTML (importar modelo) ----------
  // parseXml: (texto) -> Document (DOMParser no navegador)
  const filhos = (el, nome) => [...el.childNodes].filter((n) => n.nodeType === 1 && n.localName === nome);
  const filho = (el, nome) => filhos(el, nome)[0] || null;
  const atr = (el, nome) => el ? (el.getAttribute('w:' + nome) ?? el.getAttribute(nome)) : null;
  const ligado = (el) => el && !/^(0|false|off|none)$/i.test(atr(el, 'val') || '');
  const DESTAQUE = {yellow: 'FFFF00', green: '00FF00', cyan: '00FFFF', magenta: 'FF00FF', blue: '0000FF', red: 'FF0000', lightGray: 'D3D3D3', darkGray: 'A9A9A9'};

  function runHtml(r) {
    const pr = filho(r, 'rPr');
    let t = '';
    for (const n of r.childNodes) {
      if (n.nodeType !== 1) continue;
      if (n.localName === 't') t += esc(n.textContent);
      else if (n.localName === 'tab') t += ' ';
      else if (n.localName === 'br' || n.localName === 'cr') t += '<br>';
      else if (n.localName === 'drawing' || n.localName === 'pict' || n.localName === 'object') t += '\u0001IMG\u0001';
      else if (n.localName === 'noBreakHyphen') t += '-';
    }
    if (!t) return '';
    if (!pr) return t;
    const css = [];
    const sz = atr(filho(pr, 'sz'), 'val'); if (sz && sz !== '24') css.push('font-size:' + Number(sz) / 2 + 'pt');
    const cor = atr(filho(pr, 'color'), 'val'); if (cor && /^[0-9A-Fa-f]{6}$/.test(cor) && cor !== '000000') css.push('color:#' + cor);
    const hl = atr(filho(pr, 'highlight'), 'val'), shd = atr(filho(pr, 'shd'), 'fill');
    if (hl && DESTAQUE[hl]) css.push('background-color:#' + DESTAQUE[hl]); else if (shd && /^[0-9A-Fa-f]{6}$/.test(shd) && shd.toUpperCase() !== 'FFFFFF') css.push('background-color:#' + shd);
    if (css.length) t = '<span style="' + css.join(';') + '">' + t + '</span>';
    const va = atr(filho(pr, 'vertAlign'), 'val'); if (va === 'superscript') t = '<sup>' + t + '</sup>'; if (va === 'subscript') t = '<sub>' + t + '</sub>';
    if (ligado(filho(pr, 'strike'))) t = '<s>' + t + '</s>';
    const u = filho(pr, 'u'); if (u && atr(u, 'val') !== 'none') t = '<u>' + t + '</u>';
    if (ligado(filho(pr, 'i'))) t = '<i>' + t + '</i>';
    if (ligado(filho(pr, 'b'))) t = '<b>' + t + '</b>';
    return t;
  }
  function runsDe(el) { // percorre w:r em ordem, entrando em hyperlink, ins, smartTag, sdt…; ignora w:del
    let h = '';
    for (const n of el.childNodes) {
      if (n.nodeType !== 1) continue;
      if (n.localName === 'r') h += runHtml(n);
      else if (n.localName === 'del' || n.localName === 'pPr' || n.localName === 'rPr') continue;
      else if (['hyperlink', 'ins', 'smartTag', 'sdt', 'sdtContent', 'fldSimple', 'customXml'].includes(n.localName)) h += runsDe(n);
    }
    return h.replace(/<\/b><b>/g, '').replace(/<\/i><i>/g, '').replace(/<\/u><u>/g, '');
  }
  function parHtml(p, emTabela) {
    const pr = filho(p, 'pPr');
    const jc = atr(filho(pr || p, 'jc'), 'val'), ind = pr && filho(pr, 'ind');
    const fl = Number(atr(ind, 'firstLine') || 0), esq = Number(atr(ind, 'left') ?? atr(ind, 'start') ?? 0), hang = Number(atr(ind, 'hanging') || 0);
    const lista = !!(pr && filho(pr, 'numPr'));
    let conteudo = runsDe(p);
    const vazio = !conteudo.replace(/<[^>]+>/g, '').replace(/\u0001IMG\u0001/g, '').trim() && !/\u0001IMG\u0001/.test(conteudo);
    conteudo = conteudo.replace(/\u0001IMG\u0001/g, '');
    const css = [];
    let cls = '';
    if (jc === 'center') cls = 'c'; else if (jc === 'right' || jc === 'end') cls = 'd';
    else if (!emTabela) {
      if (esq >= 1700 && !fl) cls = 'cit';
      else if (fl >= 1700) cls = 'q';
      else if (fl < 300 && !lista) cls = 's';
    }
    if (!cls && jc && jc !== 'both' && jc !== 'distribute' && !emTabela) css.push('text-align:left');
    if (esq && cls !== 'cit' && !lista && esq - hang > 100) css.push('margin-left:' + ((esq - hang) / 567).toFixed(2) + 'cm');
    const temImg = /\u0001IMG\u0001/.test(runsDe(p));
    return {lista, vazio: vazio && !temImg, img: temImg && !conteudo.replace(/<[^>]+>/g, '').trim(),
      html: '<p' + (cls ? ' class="' + cls + '"' : '') + (css.length ? ' style="' + css.join(';') + '"' : '') + '>' + (conteudo.trim() ? conteudo : '<br>') + '</p>', texto: conteudo.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').trim()};
  }
  function tabHtml(tbl) {
    return '<table class="tab-calc"><tbody>' + filhos(tbl, 'tr').map((tr) => '<tr>' + filhos(tr, 'tc').map((tc) => {
      const span = Number(atr(filho(filho(tc, 'tcPr') || tc, 'gridSpan'), 'val') || 1);
      return '<td' + (span > 1 ? ' colspan="' + span + '"' : '') + '>' + filhos(tc, 'p').map((p) => { const x = parHtml(p, true); return x.vazio ? '' : x.html.replace(/^<p[^>]*>|<\/p>$/g, ''); }).filter(Boolean).join('<br>') + '</td>';
    }).join('') + '</tr>').join('') + '</tbody></table>';
  }
  function textoXml(doc) { return [...doc.getElementsByTagName('w:p')].map((p) => [...p.getElementsByTagName('w:t')].map((t) => t.textContent).join('')).map((s) => s.trim()).filter((s) => s && !/^[_\-\s]+$/.test(s)); }

  // bytes do .docx -> {html, paragrafos, imagens:[{nome, bytes, cabecalho}], cabecalho:[linhas], rodape:[linhas]}
  async function lerDocx(bytes, opt) {
    const o = opt || {}, arqs = await unzip(bytes, o.inflar), dec = new TextDecoder();
    const parse = o.parseXml || ((s) => new DOMParser().parseFromString(s, 'application/xml'));
    const ler = (n) => arqs.has(n) && arqs.get(n) ? dec.decode(arqs.get(n)) : null;
    const docTxt = ler('word/document.xml'); if (!docTxt) throw new Error('Arquivo não é um documento do Word (.docx).');
    const doc = parse(docTxt), body = doc.getElementsByTagName('w:body')[0];
    const pars = [];
    for (const n of body.childNodes) {
      if (n.nodeType !== 1) continue;
      if (n.localName === 'p') pars.push(parHtml(n));
      else if (n.localName === 'tbl') pars.push({html: tabHtml(n), texto: '[tabela]', tabela: true});
      else if (n.localName === 'sdt') { const c = filho(n, 'sdtContent'); if (c) filhos(c, 'p').forEach((p) => pars.push(parHtml(p))); }
    }
    // cabeçalho, rodapé e imagens do cabeçalho (timbre)
    const rels = (n) => { const t = ler(n); return t ? [...t.matchAll(/Id="([^"]+)"[^>]*?Target="([^"]+)"/g)].map((m) => ({id: m[1], alvo: m[2]})) : []; };
    const docRels = rels('word/_rels/document.xml.rels'), sect = docTxt.match(/<w:sectPr[\s\S]*?<\/w:sectPr>/g) || [];
    const ref = (tipo) => { const s = sect[sect.length - 1] || ''; const m = new RegExp('<w:' + tipo + 'Reference [^>]*w:type="default"[^>]*r:id="([^"]+)"').exec(s) || new RegExp('<w:' + tipo + 'Reference [^>]*r:id="([^"]+)"').exec(s); const r = m && docRels.find((x) => x.id === m[1]); return r ? 'word/' + r.alvo.replace(/^\/?word\//, '') : null; };
    const cabN = ref('header'), rodN = ref('footer');
    const cab = cabN && ler(cabN) ? textoXml(parse(ler(cabN))) : [], rod = rodN && ler(rodN) ? textoXml(parse(ler(rodN))) : [];
    const imagens = [];
    const imgsDe = (parte, ehCab) => { if (!parte) return; const r = rels(parte.replace(/^word\//, 'word/_rels/') + '.rels'); r.filter((x) => /\.(png|jpe?g|gif|bmp)$/i.test(x.alvo)).forEach((x) => { const nome = 'word/' + x.alvo.replace(/^\/?word\//, '').replace(/^\.\.\//, ''); if (arqs.get(nome) && !imagens.some((i) => i.nome === nome)) imagens.push({nome, bytes: arqs.get(nome), cabecalho: ehCab}); }); };
    imgsDe(cabN, true);
    [...arqs.keys()].filter((n) => /^word\/header\d*\.xml$/.test(n)).forEach((n) => imgsDe(n, true));
    return {paragrafos: pars, cabecalho: cab, rodape: rod, imagens};
  }

  // Transforma os parágrafos lidos de um Word num modelo: endereçamento, autos, data e assinatura viram campos;
  // números de processo e imagens (prints do cálculo) viram trechos [[a preencher]]; linhas em branco seguidas limitadas a 4.
  function modeloDeParagrafos(pars, opt) {
    const o = opt || {}, nomes = (o.advogados || []).map((a) => norm(a.nome)).filter(Boolean), cli = (o.clientes || []).map((c) => c.nome).filter(Boolean);
    const out = []; let brancos = 0, achouEnd = false, achouData = false, assinou = false;
    const reData = /^[A-ZÀ-Úa-zà-ú\s\/.'-]{2,40},?\s+(\d{1,2})º?\s+de\s+[a-zç]+\s+de\s+\d{4}\.?$/i;
    for (const x of pars) {
      if (x.vazio) { brancos++; if (brancos <= 4 && !assinou) out.push('<p><br></p>'); continue; }
      brancos = 0;
      const t = x.texto || '';
      if (x.img) { out.push('<p class="c"><span class="preencher">[imagem do original: use o campo Quadro-resumo do cálculo]</span></p>'); continue; }
      if (!achouEnd && /^(ao|à|exm[oa]|excelent[ií]ssim[oa]|ilustr[ií]ssim[oa])\b/i.test(t) && /ju[ií]z|vara|tribunal/i.test(t)) { out.push('<p class="c"><b>{{enderecamento}}</b></p>'); achouEnd = true; continue; }
      if (/^(autos|processo)\s*(n[ºo°.]*|número)/i.test(t) && t.length < 70) { out.push('<p class="s"><b>{{autos}}</b></p>'); continue; }
      if (!achouData && reData.test(t)) { out.push('<p class="c">{{local_data}}</p>'); achouData = true; continue; }
      if (achouData && (/OAB/i.test(t) || nomes.some((n) => n && norm(t).includes(n)))) { if (!assinou) out.push('<p>{{assinatura}}</p>'); assinou = true; continue; }
      if (/^(termos em que|nestes termos)/i.test(t)) { out.push('<p>Termos em que pede deferimento.</p>'); continue; }
      let h = x.html;
      h = h.replace(/\b\d{7}-?\d{2}\.?\d{4}\.?\d\.?\d{2}\.?\d{4}\b/g, '<span class="preencher">[número do processo]</span>');
      for (const c of cli) h = h.split(esc(c)).join('{{exequente}}');
      out.push(h);
    }
    while (out.length && out[out.length - 1] === '<p><br></p>') out.pop();
    return out.join('');
  }

  return {extenso, moeda, moedaExtenso, dataExtenso, mascaraCNJ, CAMPOS, CAMPO, TRATAMENTOS, valores, preencher, clienteDe, signatarios,
    crc32, zip, unzip, gerarDocx, medidasTimbre, lerDocx, modeloDeParagrafos, PAGINA};
});
