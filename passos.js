/* "Próximo passo" de cada processo (09/12/2026): regras simples e conferíveis sobre os dados já cadastrados
   (intimações, prazo, audiências, acordos, cálculo, pesquisa de bens, movimentação). É sugestão: a decisão é do usuário.
   UMD: window.Passos no navegador, require() no Node. Datas 'AAAA-MM-DD'. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Passos = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const ISO = /^\d{4}-\d{2}-\d{2}/;
  const utc = (s) => { const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return Date.UTC(y, m - 1, d); };
  const entre = (de, ate) => Math.round((utc(ate) - utc(de)) / 864e5);
  const dBR = (s) => s ? String(s).slice(0, 10).split('-').reverse().join('/') : '';
  const soDig = (s) => String(s || '').replace(/\D/g, '');
  const encerrado = (p) => /encerrad|arquivad|extint/i.test(String(p.fase || ''));
  const dias = (n) => n === 1 ? '1 dia' : n + ' dias';
  // Sequência padrão de pesquisa de bens (a mais efetiva primeiro).
  const SEQ_BENS = [['SISBAJUD', 'pad-sisbajud'], ['RENAJUD', 'pad-renajud'], ['INFOJUD', 'pad-infojud']];
  const PENDENTE = {requerida: 'requerida', deferida: 'deferida'};

  // ctx = {hoje, itens (DJEN), diasParado, ultimaMov (fn opcional)} -> [{chave, prio 1..3, titulo, detalhe, aba, modelo}]
  // prio 1 = urgente, 2 = fazer logo, 3 = rotina. Ignorados (p.passosIgn = {chave: 'até AAAA-MM-DD'}) saem da lista.
  function sugerir(p, ctx) {
    const c = ctx || {}, hoje = c.hoje, out = [];
    const add = (chave, prio, titulo, detalhe, aba, modelo) => out.push({chave, prio, titulo, detalhe: detalhe || '', aba: aba || 'processo', modelo: modelo || ''});
    if (encerrado(p)) return [];
    // 1. intimações novas
    const n = soDig(p.numero), novas = n ? (c.itens || []).filter((x) => x.processo === n && !x.lida) : [];
    if (novas.length) add('intim', 1, novas.length === 1 ? 'Ler a intimação nova' : 'Ler ' + novas.length + ' intimações novas', 'A mais recente é de ' + dBR(novas.map((x) => x.data).sort().pop()) + '.', 'intimacoes');
    // 2. prazo vencido
    const z = p.prazo || {};
    if (z.data && ISO.test(z.data) && z.data < hoje) add('prazo:' + z.data, 1, 'Prazo vencido: ' + (z.descricao || 'prazo em curso'), 'Venceu em ' + dBR(z.data) + '. Se já foi cumprido, dê baixa na seção Processo.', 'processo');
    // 3. audiência que já passou sem resultado
    (p.audiencias || []).forEach((a) => {
      if ((a.situacao || 'designada') === 'designada' && a.data && ISO.test(a.data) && a.data < hoje) add('aud:' + a.id, 1, 'Registrar o resultado da audiência de ' + dBR(a.data), 'A audiência ainda aparece como designada.', 'audiencias');
    });
    // 4. acordos
    let acordoAtivo = false;
    (p.acordos || []).forEach((a) => {
      const sit = a.situacao || 'cumprimento', P = a.parcelas || [];
      if (sit === 'cumprimento') {
        acordoAtivo = true;
        const atras = P.filter((x) => !x.pagoEm && x.venc && x.venc < hoje).sort((x, y) => x.venc.localeCompare(y.venc));
        if (atras.length) {
          const d = entre(atras[0].venc, hoje);
          if (d >= 30) add('acordo-desc:' + a.id, 1, 'Acordo descumprido: peticionar', atras.length + ' parcela(s) sem pagamento registrado, a mais antiga vencida há ' + dias(d) + '. Confira antes se o pagamento não foi feito.', 'acordo', 'pad-descumprimento-acordo');
          else add('acordo-cobrar:' + a.id, 2, 'Cobrar a parcela do acordo vencida em ' + dBR(atras[0].venc), 'Vencida há ' + dias(d) + ' sem pagamento registrado. Confira o extrato ou fale com o devedor.', 'acordo');
        } else if (P.length && P.every((x) => x.pagoEm)) add('acordo-quit:' + a.id, 2, 'Acordo todo pago: marcar como quitado e pedir a extinção', 'Todas as parcelas têm pagamento registrado.', 'acordo', 'pad-extincao-pagamento');
      } else if (sit === 'quitado') add('extincao:' + a.id, 2, 'Pedir a extinção pela quitação do acordo', 'O acordo está quitado e o processo não está encerrado.', 'acordo', 'pad-extincao-pagamento');
    });
    // 5. sem cálculo
    if (!(p.historico || []).length && !acordoAtivo) add('calculo', 3, 'Fazer o primeiro cálculo', (p.parcelas || []).length ? 'As parcelas já estão cadastradas.' : 'Importe as parcelas do relatório da instituição.', (p.parcelas || []).length ? 'calculo' : 'parcelas');
    // 6. pesquisa de bens (cumprimento ou execução, sem acordo em andamento e sem bem encontrado)
    const B = p.bens || [];
    if (!acordoAtivo && (p.origem === 'cumprimento' || p.origem === 'execucao') && (p.historico || []).length && !B.some((b) => b.resultado === 'positiva' || b.resultado === 'parcial')) {
      const pend = B.filter((b) => PENDENTE[b.resultado] && b.data && entre(b.data, hoje) > 30);
      pend.forEach((b) => add('bens-pend:' + b.id, 2, 'Cobrar a resposta: ' + (b.sistema || 'pesquisa de bens'), PENDENTE[b.resultado].replace(/^./, (x) => x.toUpperCase()) + ' em ' + dBR(b.data) + ', há ' + dias(entre(b.data, hoje)) + '.', 'bens', 'pad-peticao-simples'));
      if (!B.some((b) => PENDENTE[b.resultado])) {
        const feito = (s) => B.some((b) => String(b.sistema || '').indexOf(s) === 0);
        const prox = SEQ_BENS.find(([s]) => !feito(s));
        if (prox) add('bens:' + prox[0], 3, 'Pedir pesquisa ' + prox[0], B.length ? 'Pesquisas anteriores sem resultado: ' + B.map((b) => b.sistema).filter(Boolean).join(', ') + '.' : 'Nenhuma pesquisa de bens registrada.', 'bens', prox[1]);
        else {
          add('suspensao', 3, 'Pesquisas sem resultado: pedir a suspensão (art. 921, III, CPC)', 'SISBAJUD, RENAJUD e INFOJUD negativos.' + (p.prescricao && p.prescricao.termo ? '' : ' Registre também o termo inicial da prescrição intercorrente na seção Processo.'), 'bens', 'pad-suspensao-921');
        }
      }
    }
    // 7. parado
    if (c.ultimaMov && c.diasParado) {
      const u = c.ultimaMov(p);
      if (u && entre(u.data, hoje) >= c.diasParado) add('parado', 2, 'Sem movimentação há ' + dias(entre(u.data, hoje)), 'Última: ' + u.oque + ' em ' + dBR(u.data) + '. Consulte os autos no eproc.', 'linha');
    }
    const ign = p.passosIgn || {};
    return out.filter((x) => !(ign[x.chave] && ign[x.chave] >= hoje)).sort((a, b) => a.prio - b.prio);
  }
  // Algo marcado para o futuro? (prazo, tarefa pendente, audiência designada, acordo em cumprimento)
  function temAgendado(p, hoje) {
    const z = p.prazo || {};
    if (z.data && z.data >= hoje) return true;
    if ((p.tarefas || []).some((t) => !t.feita)) return true;
    if ((p.audiencias || []).some((a) => (a.situacao || 'designada') === 'designada' && a.data >= hoje)) return true;
    if ((p.acordos || []).some((a) => (a.situacao || 'cumprimento') === 'cumprimento')) return true;
    return false;
  }
  // Carteira: um passo principal por processo (o mais urgente) e os processos ativos sem nada agendado.
  function carteira(processos, ctx) {
    const ativos = (processos || []).filter((p) => !encerrado(p));
    const lista = ativos.map((p) => ({p, passos: sugerir(p, ctx)})).filter((x) => x.passos.length)
      .sort((a, b) => a.passos[0].prio - b.passos[0].prio || String(a.p.numero || '').localeCompare(String(b.p.numero || '')));
    return {lista, esquecidos: ativos.filter((p) => !temAgendado(p, ctx.hoje))};
  }
  return {sugerir, carteira, temAgendado, SEQ_BENS};
});
