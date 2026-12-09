/* Indicadores da carteira (09/12/2026): funções puras sobre os processos. Valores nominais.
   "Recuperado" = recebimentos do Financeiro + parcelas de acordo pagas que ainda não foram lançadas lá (sem contar duas vezes).
   UMD: window.Indicadores no navegador, require() no Node. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Indicadores = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const ISO = /^\d{4}-\d{2}-\d{2}/;
  const r2 = (v) => Math.round((Number(v) || 0) * 100) / 100;
  const utc = (s) => { const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return Date.UTC(y, m - 1, d); };
  const entre = (de, ate) => Math.round((utc(ate) - utc(de)) / 864e5);
  const encerrado = (p) => /encerrad|arquivad|extint/i.test(String(p.fase || ''));
  // Últimos n meses terminando no mês de "hoje": ['AAAA-MM', ...] do mais antigo ao atual.
  function meses(hoje, n) {
    const [y, m] = hoje.split('-').map(Number), out = [];
    for (let i = n - 1; i >= 0; i--) { const t = y * 12 + (m - 1) - i; out.push(Math.floor(t / 12) + '-' + String(t % 12 + 1).padStart(2, '0')); }
    return out;
  }
  const valorPago = (x) => x.valorPago !== '' && x.valorPago != null && Number.isFinite(Number(String(x.valorPago).replace(',', '.'))) ? Number(String(x.valorPago).replace(',', '.')) : Number(x.valor) || 0;
  // Todos os recebimentos de um processo: [{data, valor, origem}]
  function recebimentos(p) {
    const out = [], ja = new Set();
    (p.financeiro || []).forEach((f) => { if (f.data && ISO.test(f.data)) { out.push({data: f.data.slice(0, 10), valor: Number(f.valor) || 0, origem: f.origem || 'outra'}); if (f.acordoParcela) ja.add(f.acordoParcela); } });
    (p.acordos || []).forEach((a) => (a.parcelas || []).forEach((x) => { if (x.pagoEm && ISO.test(x.pagoEm) && !ja.has(x.id)) out.push({data: x.pagoEm.slice(0, 10), valor: valorPago(x), origem: 'acordo'}); }));
    return out;
  }
  function porMes(lista, hoje, n, data, valor) {
    const M = meses(hoje, n), idx = Object.fromEntries(M.map((m, i) => [m, i])), v = M.map((m) => ({ym: m, valor: 0, qtd: 0}));
    lista.forEach((x) => { const i = idx[String(data(x)).slice(0, 7)]; if (i != null) { v[i].valor = r2(v[i].valor + valor(x)); v[i].qtd++; } });
    return v;
  }
  const recuperadoPorMes = (processos, hoje, n) => porMes([].concat(...(processos || []).map(recebimentos)), hoje, n || 12, (x) => x.data, (x) => x.valor);
  const peticoesPorMes = (processos, hoje, n) => porMes([].concat(...(processos || []).map((p) => (p.peticoes || []).filter((x) => x.status === 'protocolada' && x.protocoladaEm))), hoje, n || 12, (x) => x.protocoladaEm, () => 1);
  // Acordos: quantos, situação e taxa de cumprimento = quitados ÷ (quitados + descumpridos).
  function acordos(processos, hoje) {
    const r = {total: 0, cumprimento: 0, quitado: 0, descumprido: 0, emAtraso: 0, valorTotal: 0, taxa: null, parcelasPagas: 0, parcelasVencidas: 0};
    (processos || []).forEach((p) => (p.acordos || []).forEach((a) => {
      const s = a.situacao || 'cumprimento'; r.total++; r[s] = (r[s] || 0) + 1;
      const P = a.parcelas || [];
      r.valorTotal = r2(r.valorTotal + P.reduce((t, x) => t + (Number(x.valor) || 0), 0));
      const venc = P.filter((x) => x.venc && x.venc <= hoje);
      r.parcelasVencidas += venc.length; r.parcelasPagas += venc.filter((x) => x.pagoEm).length;
      if (s === 'cumprimento' && venc.some((x) => !x.pagoEm && x.venc < hoje)) r.emAtraso++;
    }));
    r.taxa = r.quitado + r.descumprido ? r.quitado / (r.quitado + r.descumprido) : null;
    r.taxaParcelas = r.parcelasVencidas ? r.parcelasPagas / r.parcelasVencidas : null;
    return r;
  }
  // Dias do cadastro ao primeiro recebimento (mediana e média), só de processos que já receberam.
  function tempoAteReceber(processos) {
    const d = (processos || []).map((p) => { const R = recebimentos(p).map((x) => x.data).sort(); return R.length && p.criado && ISO.test(p.criado) ? Math.max(0, entre(p.criado, R[0])) : null; }).filter((x) => x !== null).sort((a, b) => a - b);
    if (!d.length) return {n: 0, mediana: null, media: null};
    const m = d.length >> 1;
    return {n: d.length, mediana: d.length % 2 ? d[m] : Math.round((d[m - 1] + d[m]) / 2), media: Math.round(d.reduce((a, b) => a + b, 0) / d.length)};
  }
  // Processos por situação (fase), do maior para o menor; sem situação = "Sem situação".
  function porFase(processos) {
    const c = {};
    (processos || []).forEach((p) => { const f = String(p.fase || '').trim() || 'Sem situação'; c[f] = (c[f] || 0) + 1; });
    return Object.entries(c).map(([fase, qtd]) => ({fase, qtd, encerrado: encerrado({fase})})).sort((a, b) => b.qtd - a.qtd || a.fase.localeCompare(b.fase));
  }
  // Pesquisas de bens com resposta (positiva, parcial ou negativa), por sistema: taxa de positivas (positiva + parcial).
  function bens(processos) {
    const c = {};
    (processos || []).forEach((p) => (p.bens || []).forEach((b) => {
      if (!['positiva', 'parcial', 'negativa'].includes(b.resultado)) return;
      const s = String(b.sistema || 'Outro').replace(/ — .*/, ''), x = c[s] = c[s] || {sistema: s, respondidas: 0, positivas: 0, valor: 0};
      x.respondidas++; if (b.resultado !== 'negativa') { x.positivas++; x.valor = r2(x.valor + (Number(String(b.valor || '').replace(/\./g, '').replace(',', '.')) || 0)); }
    }));
    const L = Object.values(c).map((x) => Object.assign(x, {taxa: x.positivas / x.respondidas})).sort((a, b) => b.respondidas - a.respondidas);
    const t = L.reduce((s, x) => ({respondidas: s.respondidas + x.respondidas, positivas: s.positivas + x.positivas}), {respondidas: 0, positivas: 0});
    return {porSistema: L, respondidas: t.respondidas, positivas: t.positivas, taxa: t.respondidas ? t.positivas / t.respondidas : null};
  }
  function resumo(processos, hoje, n) {
    const rec = recuperadoPorMes(processos, hoje, n || 12);
    return {meses: n || 12, recuperado: rec, totalRecuperado: r2(rec.reduce((s, x) => s + x.valor, 0)), acordos: acordos(processos, hoje), tempo: tempoAteReceber(processos),
      fases: porFase(processos), bens: bens(processos), peticoes: peticoesPorMes(processos, hoje, n || 12),
      ativos: (processos || []).filter((p) => !encerrado(p)).length, total: (processos || []).length};
  }
  return {meses, recebimentos, recuperadoPorMes, peticoesPorMes, acordos, tempoAteReceber, porFase, bens, resumo};
});
