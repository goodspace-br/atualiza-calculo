/* Acordos de parcelamento: gerar parcelas, situação (pagas, em atraso, saldo) e valor em caso de
   descumprimento. Sem dependências. UMD: window.Acordos no navegador, require() no Node.
   acordo = {id, data, evento, situacao:'cumprimento'|'descumprido'|'quitado', multa (% sobre o saldo),
             obs, parcelas:[{id, venc, valor, pagoEm, valorPago, obs}]}
   Valores nominais (sem correção): a correção do saldo, se o acordo previr, é decisão do usuário. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Acordos = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
  const utc = (s) => { const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return Date.UTC(y, m - 1, d); };
  const entre = (de, ate) => Math.round((utc(ate) - utc(de)) / 864e5);
  // mesmo dia nos meses seguintes; dia inexistente (31/02) vira o último dia do mês
  function somaMeses(iso, k) {
    const [y, m, d] = iso.split('-').map(Number);
    const alvo = new Date(Date.UTC(y, m - 1 + k, 1));
    const ult = new Date(Date.UTC(alvo.getUTCFullYear(), alvo.getUTCMonth() + 1, 0)).getUTCDate();
    alvo.setUTCDate(Math.min(d, ult));
    return alvo.toISOString().slice(0, 10);
  }
  // o: {entrada, dataEntrada, n, valor, primeira, total}. Com "total" e sem "valor", divide o total
  // (menos a entrada) em n parcelas e joga a diferença de centavos na última.
  function gerar(o) {
    const out = [];
    const ent = r2(o.entrada);
    if (ent > 0 && o.dataEntrada) out.push({venc: o.dataEntrada, valor: ent, entrada: true});
    const n = Math.max(0, Math.floor(Number(o.n) || 0));
    if (!n || !o.primeira) return out;
    let v = r2(o.valor);
    let ultima = v;
    if (!(v > 0) && Number(o.total) > 0) {
      const resto = r2(Number(o.total) - ent);
      v = Math.floor(resto / n * 100) / 100;
      ultima = r2(resto - v * (n - 1));
    }
    for (let i = 0; i < n; i++) out.push({venc: somaMeses(o.primeira, i), valor: i === n - 1 ? ultima : v});
    return out;
  }
  const pago = (x) => !!x.pagoEm;
  // "entrada" ou "parcela 2/10" (a entrada não conta na numeração das parcelas)
  function rotulo(a, x) {
    if (x.entrada) return 'entrada';
    const P = ((a && a.parcelas) || []).filter((y) => !y.entrada);
    return 'parcela ' + (P.indexOf(x) + 1) + '/' + P.length;
  }
  const valorPago = (x) => (x.valorPago === '' || x.valorPago === undefined || x.valorPago === null) ? r2(x.valor) : r2(x.valorPago);

  // Situação na data "hoje". tolerancia: dias após o vencimento antes de contar como atraso (padrão 0).
  function resumo(a, hoje, tolerancia) {
    const P = (a && a.parcelas) || [], tol = Number(tolerancia) || 0;
    const total = r2(P.reduce((s, x) => s + (Number(x.valor) || 0), 0));
    const pagoT = r2(P.filter(pago).reduce((s, x) => s + valorPago(x), 0));
    // pagamento a menor: a diferença continua devida
    const faltaParcial = r2(P.filter(pago).reduce((s, x) => s + Math.max(0, r2(x.valor) - valorPago(x)), 0));
    const abertas = P.filter((x) => !pago(x));
    const saldo = r2(abertas.reduce((s, x) => s + (Number(x.valor) || 0), 0) + faltaParcial);
    const atrasadas = abertas.filter((x) => x.venc && entre(x.venc, hoje) > tol).map((x) => ({...x, n: P.indexOf(x) + 1, rotulo: rotulo(a, x), dias: entre(x.venc, hoje)}));
    const proxima = abertas.filter((x) => x.venc && entre(x.venc, hoje) <= tol).sort((x, y) => x.venc.localeCompare(y.venc))[0] || null;
    const multaPct = Number(String(a && a.multa !== undefined ? a.multa : '').replace(',', '.')) || 0;
    const multa = r2(saldo * multaPct / 100);
    return {total, pago: pagoT, saldo, pagas: P.filter(pago).length, qtd: P.length, abertas: abertas.length, atrasadas,
      proxima: proxima ? {...proxima, n: P.indexOf(proxima) + 1, rotulo: rotulo(a, proxima)} : null, quitado: P.length > 0 && !abertas.length && !faltaParcial,
      multaPct, multa, totalDescumprimento: r2(saldo + multa)};
  }

  // Parcelas pagas que ainda não estão nos pagamentos do cálculo (ligação por acordoParcela).
  function pagamentosNovos(a, pagamentos) {
    const ja = new Set((pagamentos || []).map((x) => x.acordoParcela).filter(Boolean));
    const P = (a && a.parcelas) || [];
    return P.filter((x) => pago(x) && !ja.has(x.id)).map((x) => ({data: x.pagoEm, valor: valorPago(x), descricao: 'Acordo — ' + rotulo(a, x), acordoParcela: x.id}));
  }

  return {gerar, resumo, pagamentosNovos, rotulo, somaMeses, entre, r2};
});
