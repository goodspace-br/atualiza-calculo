// Financeiro do processo e prestação de contas ao cliente (09/12/2026).
// Recebimento = valor que entrou (acordo, alvará/levantamento, depósito do devedor…). Dele saem os honorários
// contratuais (% combinado com o cliente) e o restante é repassado ao cliente. Valores nominais, sem correção.
// UMD: window.Financeiro no navegador, require no Node.
(function (raiz, fab) {
  if (typeof module === 'object' && module.exports) module.exports = fab();
  else raiz.Financeiro = fab();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const r2 = (v) => Math.round((Number(v) || 0) * 100 + Number.EPSILON * 100) / 100;
  const ISO = /^\d{4}-\d{2}-\d{2}/;
  const ORIGENS = {acordo: 'Acordo', alvara: 'Alvará / levantamento', deposito: 'Depósito ou PIX do devedor', outra: 'Outra'};

  // "20", "20,5", "20.5%" -> 20.5; vazio ou inválido -> null
  function pct(s) {
    const t = String(s == null ? '' : s).replace('%', '').trim().replace(/\./g, (m, i, all) => (all.includes(',') ? '' : '.')).replace(',', '.');
    if (!t) return null;
    const n = Number(t);
    return Number.isFinite(n) && n >= 0 && n <= 100 ? n : null;
  }
  // Um recebimento: percentual próprio (se informado) ou o padrão do cliente.
  function lancamento(l, pctPadrao) {
    const valor = r2(l.valor), p = pct(l.honorPct) ?? pct(pctPadrao);
    const honor = p === null ? 0 : r2(valor * p / 100);
    return {valor, pct: p, honor, liquido: r2(valor - honor), repassado: !!(l.repassadoEm && ISO.test(l.repassadoEm)), semPct: p === null};
  }
  function resumo(lancs, pctPadrao) {
    const t = {recebido: 0, honor: 0, liquido: 0, repassado: 0, aRepassar: 0, semPct: 0, n: 0};
    (lancs || []).forEach((l) => {
      const x = lancamento(l, pctPadrao);
      t.n++; t.recebido += x.valor; t.honor += x.honor; t.liquido += x.liquido;
      if (x.repassado) t.repassado += x.liquido; else t.aRepassar += x.liquido;
      if (x.semPct) t.semPct++;
    });
    ['recebido', 'honor', 'liquido', 'repassado', 'aRepassar'].forEach((k) => { t[k] = r2(t[k]); });
    return t;
  }
  const noMes = (d, ym) => !!d && String(d).slice(0, 7) === ym;
  const fimDoMes = (ym) => { const [y, m] = ym.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); };

  // Mês da prestação de contas: recebimentos do mês, repasses do mês e saldo a repassar no fim do mês
  // (recebido até o fim do mês e ainda não repassado até essa data).
  function mes(processos, ym, pctDe) {
    const fim = fimDoMes(ym), recebidos = [], repasses = [];
    let aRepassar = 0;
    (processos || []).forEach((p) => {
      const pp = pctDe ? pctDe(p) : '';
      (p.financeiro || []).forEach((l) => {
        if (!l.data || l.data > fim) return;
        const x = lancamento(l, pp);
        if (noMes(l.data, ym)) recebidos.push({p, l, x});
        if (x.repassado && noMes(l.repassadoEm, ym)) repasses.push({p, l, x});
        if (!(x.repassado && l.repassadoEm <= fim)) aRepassar += x.liquido;
      });
    });
    const ord = (a, b) => String(a.l.data).localeCompare(String(b.l.data)) || String(a.p.numero || '').localeCompare(String(b.p.numero || ''));
    recebidos.sort(ord); repasses.sort((a, b) => String(a.l.repassadoEm).localeCompare(String(b.l.repassadoEm)));
    const soma = (L, k) => r2(L.reduce((s, y) => s + y.x[k], 0));
    return {ym, fim, recebidos, repasses, totais: {recebido: soma(recebidos, 'valor'), honor: soma(recebidos, 'honor'), liquido: soma(recebidos, 'liquido'),
      repassado: soma(repasses, 'liquido'), aRepassar: r2(aRepassar)}};
  }

  // O que foi feito no processo no mês, em texto curto para o relatório do cliente.
  function atosNoMes(p, ym, itensDjen) {
    const n = String(p.numero || '').replace(/\D/g, ''), a = [];
    const conta = (q, um, varios) => { if (q) a.push(q + ' ' + (q === 1 ? um : varios)); };
    conta((itensDjen || []).filter((x) => n && x.processo === n && noMes(x.data, ym)).length, 'intimação', 'intimações');
    conta((p.peticoes || []).filter((x) => noMes(x.protocoladaEm, ym)).length, 'petição protocolada', 'petições protocoladas');
    conta((p.historico || []).filter((h) => noMes(h.salvoEm, ym)).length, 'cálculo atualizado', 'cálculos atualizados');
    const bens = (p.bens || []).filter((b) => noMes(b.data, ym)).map((b) => b.sistema || 'pesquisa');
    if (bens.length) a.push('pesquisa de bens (' + [...new Set(bens)].join(', ') + ')');
    (p.audiencias || []).forEach((x) => { if (noMes(x.data, ym) && x.situacao === 'realizada') a.push('audiência realizada'); else if (noMes(x.criada, ym)) a.push('audiência designada'); });
    (p.acordos || []).forEach((x) => { if (noMes(x.data, ym)) a.push('acordo celebrado'); });
    return a;
  }

  return {ORIGENS, pct, lancamento, resumo, mes, atosNoMes, fimDoMes, r2};
});
