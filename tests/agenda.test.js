// Testes do painel (agenda, processos parados, planilha) e dos acordos. Dados fictícios.
const assert = require('assert');
const A = require('../agenda.js');
const C = require('../acordos.js');
const ok = (nome, fn) => { fn(); console.log('ok', nome); };

const HOJE = '2026-12-07';
const proc = (o) => Object.assign({id: 'p' + Math.random().toString(36).slice(2, 7), numero: '0000001-00.2026.8.24.0001', passivo: 'Fulano de Tal', fase: 'Aguardando despacho', prazo: {descricao: '', data: ''}, criado: '2026-01-10', historico: [], peticoes: []}, o);

ok('eventos e grupos por urgência', () => {
  const ps = [
    proc({prazo: {descricao: 'Manifestar', data: '2026-12-05'}}),
    proc({prazo: {descricao: 'Emendar', data: HOJE}}),
    proc({prazo: {descricao: 'Recolher custas', data: '2026-12-14'}}),
    proc({prazo: {descricao: 'Longe', data: '2027-02-01'}}),
    proc({}),
  ];
  const g = A.grupos(A.eventos(ps), HOJE, 7);
  assert.deepStrictEqual([g.vencidos.length, g.hoje.length, g.proximos.length, g.depois.length], [1, 1, 1, 1]);
  assert.strictEqual(g.vencidos[0].dias, -2);
  assert.strictEqual(g.proximos[0].dias, 7);
});

ok('parcelas de acordo: só a vencida mais antiga e a próxima no painel', () => {
  const a = {id: 'a1', situacao: 'cumprimento', parcelas: [
    {id: 'x1', venc: '2026-10-10', valor: 100, pagoEm: '2026-10-10'},
    {id: 'x2', venc: '2026-11-10', valor: 100, pagoEm: ''},
    {id: 'x3', venc: '2026-12-01', valor: 100, pagoEm: ''},
    {id: 'x4', venc: '2026-12-10', valor: 100, pagoEm: ''},
    {id: 'x5', venc: '2027-01-10', valor: 100, pagoEm: ''}]};
  const evs = A.eventos([proc({acordos: [a]})]);
  assert.strictEqual(evs.length, 4); // as em aberto
  const g = A.grupos(evs, HOJE, 7);
  assert.strictEqual(g.vencidos.length, 1);
  assert.strictEqual(g.vencidos[0].parcelaId, 'x2');
  assert.strictEqual(g.proximos.length, 1);
  assert.strictEqual(g.proximos[0].parcelaId, 'x4');
  // acordo quitado ou descumprido não gera eventos
  assert.strictEqual(A.eventos([proc({acordos: [{...a, situacao: 'descumprido'}]})]).length, 0);
});

ok('última movimentação e processos parados', () => {
  const p1 = proc({numero: '0000002-00.2026.8.24.0001', criado: '2026-01-10'});
  const p2 = proc({criado: '2026-01-10', historico: [{salvoEm: '2026-11-30'}]});
  const p3 = proc({criado: '2026-01-10', fase: 'Encerrado'});
  const p4 = proc({numero: '0000004-00.2026.8.24.0001', criado: '2026-01-10', bens: [{sistema: 'SISBAJUD', data: '2026-06-01'}]});
  const djen = [{processo: '00000020020268240001', data: '2026-11-20'}];
  assert.deepStrictEqual(A.ultimaMov(p1, djen), {data: '2026-11-20', oque: 'Intimação no DJEN'});
  assert.strictEqual(A.ultimaMov(p4, djen).oque, 'Pesquisa de bens (SISBAJUD)');
  const L = A.parados([p1, p2, p3, p4], djen, HOJE, 90);
  assert.deepStrictEqual(L.map((x) => x.p), [p4]);
  assert.strictEqual(L[0].dias, 189);
});

ok('link do Google Agenda: evento de dia inteiro, sem nome da parte por padrão', () => {
  const e = {tipo: 'prazo', pid: 'p1', numero: '0000001-00.2026.8.24.0001', passivo: 'Fulano', data: '2026-12-31', titulo: 'Manifestar'};
  const u = A.linkGoogle(e);
  assert.ok(u.startsWith('https://calendar.google.com/calendar/render?action=TEMPLATE'));
  assert.ok(u.includes('dates=20261231/20270101'));
  assert.ok(!u.includes('Fulano'));
  assert.ok(A.linkGoogle(e, {comParte: true}).includes('Fulano'));
});

ok('arquivo .ics', () => {
  const e = {tipo: 'prazo', pid: 'p1', numero: '1', data: '2026-02-28', titulo: 'Prazo; com vírgula, e barra\\'};
  const t = A.ics([e], {agora: '2026-12-07T10:00:00.000Z'});
  assert.ok(t.startsWith('BEGIN:VCALENDAR\r\n'));
  assert.ok(t.includes('DTSTART;VALUE=DATE:20260228\r\nDTEND;VALUE=DATE:20260301'));
  assert.ok(t.includes('UID:nexo-prazo-p1-20260228@nexo'));
  assert.ok(t.includes('Prazo\\; com vírgula\\, e barra\\\\'));
  assert.ok(t.includes('DTSTAMP:20261207T100000Z'));
  assert.ok(t.split('\r\n').every((l) => l.length <= 75));
});

ok('planilha CSV para o Excel', () => {
  const t = A.csv(['Nº', 'Valor', 'Data'], [['a;b', 1234.5, {data: '2026-12-07'}], ['x"y', null, '']]);
  assert.strictEqual(t, '﻿Nº;Valor;Data\r\n"a;b";1234,50;07/12/2026\r\n"x""y";;\r\n');
});

ok('acordo: gerar parcelas', () => {
  const P = C.gerar({entrada: 200, dataEntrada: '2026-12-07', n: 3, valor: 100, primeira: '2027-01-31'});
  assert.deepStrictEqual(P.map((x) => [x.venc, x.valor]), [['2026-12-07', 200], ['2027-01-31', 100], ['2027-02-28', 100], ['2027-03-31', 100]]);
  const Q = C.gerar({n: 3, total: 1000, primeira: '2027-01-10'});
  assert.deepStrictEqual(Q.map((x) => x.valor), [333.33, 333.33, 333.34]);
});

ok('acordo: resumo, atraso, pagamento a menor e descumprimento', () => {
  const a = {multa: '10', parcelas: [
    {id: '1', venc: '2026-10-10', valor: 300, pagoEm: '2026-10-09', valorPago: ''},
    {id: '2', venc: '2026-11-10', valor: 300, pagoEm: '2026-11-12', valorPago: 250},
    {id: '3', venc: '2026-12-01', valor: 300, pagoEm: ''},
    {id: '4', venc: '2027-01-10', valor: 300, pagoEm: ''}]};
  const r = C.resumo(a, HOJE);
  assert.strictEqual(r.total, 1200);
  assert.strictEqual(r.pago, 550);
  assert.strictEqual(r.saldo, 650); // 2 em aberto + 50 pagos a menor
  assert.deepStrictEqual(r.atrasadas.map((x) => [x.n, x.dias]), [[3, 6]]);
  assert.strictEqual(r.proxima.n, 4);
  assert.strictEqual(r.multa, 65);
  assert.strictEqual(r.totalDescumprimento, 715);
  assert.strictEqual(C.resumo(a, HOJE, 10).atrasadas.length, 0); // tolerância
  assert.strictEqual(r.quitado, false);
});

ok('acordo: pagamentos para o cálculo sem duplicar', () => {
  const a = {parcelas: [{id: 'x1', venc: '2026-10-10', valor: 300, pagoEm: '2026-10-09'}, {id: 'x2', venc: '2026-11-10', valor: 300, pagoEm: '2026-11-12', valorPago: 280}, {id: 'x3', venc: '2026-12-10', valor: 300, pagoEm: ''}]};
  const n1 = C.pagamentosNovos(a, []);
  assert.deepStrictEqual(n1.map((x) => [x.data, x.valor, x.descricao]), [['2026-10-09', 300, 'Acordo — parcela 1/3'], ['2026-11-12', 280, 'Acordo — parcela 2/3']]);
  assert.strictEqual(C.pagamentosNovos(a, [{acordoParcela: 'x1'}]).length, 1);
});

ok('audiências: eventos com hora, Google com fuso e .ics com lembretes', () => {
  const p = {id: 'p9', numero: '0000009-99.2026.8.24.0009', passivo: 'Fulano Fictício', prazo: {}, acordos: [], audiencias: [
    {id: 'a1', data: '2027-02-10', hora: '14:30', tipo: 'conciliacao', modalidade: 'virtual', link: 'https://teams.example/abc', situacao: 'designada'},
    {id: 'a2', data: '2027-01-05', hora: '', tipo: 'instrucao', modalidade: 'presencial', local: 'Sala 2', situacao: 'designada'},
    {id: 'a3', data: '2026-11-01', hora: '10:00', tipo: 'conciliacao', situacao: 'realizada', criada: '2026-10-01'},
    {id: 'a4', data: '2027-03-01', hora: '09:00', tipo: 'outra', situacao: 'cancelada'}]};
  const evs = A.eventos([p]);
  assert.deepStrictEqual(evs.map((e) => [e.tipo, e.audId, e.data, e.hora]), [['audiencia', 'a2', '2027-01-05', ''], ['audiencia', 'a1', '2027-02-10', '14:30']]);
  assert.strictEqual(evs[1].titulo, 'Audiência de conciliação/mediação (virtual)');
  const g = A.linkGoogle(evs[1], {});
  assert.ok(g.includes('dates=20270210T143000/20270210T153000&ctz=America/Sao_Paulo'), g);
  assert.ok(g.includes('location=' + encodeURIComponent('https://teams.example/abc')));
  assert.ok(decodeURIComponent(g).includes('Horário: 14:30'));
  assert.ok(A.linkGoogle(evs[0], {}).includes('dates=20270105/20270106')); // sem hora: dia inteiro
  const ics = A.ics(evs, {agora: '2026-12-09T12:00:00Z'});
  assert.ok(ics.includes('UID:nexo-audiencia-a1@nexo'));
  assert.ok(ics.includes('DTSTART:20270210T173000Z') && ics.includes('DTEND:20270210T183000Z')); // 14:30 em Brasília = 17:30 UTC
  assert.ok(ics.includes('TRIGGER:-P1D') && ics.includes('TRIGGER:-PT1H'));
  assert.ok(ics.includes('DTSTART;VALUE=DATE:20270105'));
  assert.ok(!ics.includes('Fulano')); // sem o nome da parte por padrão
  // movimentação: designação e audiência realizada contam
  assert.deepStrictEqual(A.ultimaMov(p, []), {data: '2026-11-01', oque: 'Audiência realizada'});
  const g2 = A.grupos(evs, '2027-01-06', 7);
  assert.strictEqual(g2.vencidos[0].audId, 'a2'); // passou sem resultado
});

ok('tarefas do processo', () => {
  const p = {id: 'p1', numero: '0000001-11.2026.8.24.0001', passivo: 'Fulano de Teste', criado: '2026-01-01', tarefas: [
    {id: 't1', descricao: 'Reiterar o SISBAJUD', data: '2027-02-10', feita: false},
    {id: 't2', descricao: 'Cobrar comprovante do cliente', data: '', feita: false},          // sem data: não vira evento
    {id: 't3', descricao: 'Já feita', data: '2027-01-05', feita: true, feitaEm: '2027-01-04'}]};
  const evs = A.eventos([p]);
  assert.strictEqual(evs.length, 1);
  assert.deepStrictEqual([evs[0].tipo, evs[0].tid, evs[0].titulo, evs[0].data], ['tarefa', 't1', 'Reiterar o SISBAJUD', '2027-02-10']);
  const ics = A.ics(evs, {});
  assert.ok(ics.includes('SUMMARY:Tarefa: Reiterar o SISBAJUD — Proc. 0000001'), ics);
  assert.ok(ics.includes('UID:nexo-tarefa-t1-20270210@nexo'));
  assert.deepStrictEqual(A.ultimaMov(p, []), {data: '2027-01-04', oque: 'Tarefa concluída'});
});

ok('linha do tempo do processo', () => {
  const p = {numero: '0000001-11.2026.8.24.0001', criado: '2026-01-10', fase: 'Penhora on-line', faseEm: '2026-03-01',
    peticoes: [{titulo: 'Juntada de cálculo', criada: '2026-03-02', protocoladaEm: '2026-03-03'}],
    historico: [{salvoEm: '2026-03-02T10:00:00Z', total: 1234.5, dataCalculo: '2026-03-02'}],
    bens: [{data: '2026-04-01', sistema: 'SISBAJUD', resultado: 'negativa', evento: '55'}],
    acordos: [], tarefas: [{descricao: 'Ligar', feita: true, feitaEm: '2026-04-02'}],
    audiencias: [{criada: '2026-02-01', data: '2026-02-20', hora: '14:00', tipo: 'conciliacao', modalidade: 'virtual', situacao: 'realizada', resultado: 'sem-acordo', historico: []}],
    financeiro: [{data: '2026-04-05', valor: 100, evento: 'alvará', repassadoEm: '2026-04-06'}]};
  const L = A.linhaDoTempo(p, [{processo: '00000011120268240001', data: '2026-02-15', tipo: 'Intimação', documento: 'DESPACHO', texto: 'Designo audiência.'}]);
  assert.strictEqual(L[0].titulo, 'Repasse ao cliente');
  assert.strictEqual(L[L.length - 1].titulo, 'Processo cadastrado no Nexo');
  const t = L.map((x) => x.titulo);
  assert.ok(t.includes('Pesquisa de bens: SISBAJUD — negativa'));
  assert.ok(t.includes('Petição protocolada: Juntada de cálculo'));
  assert.ok(t.includes('Cálculo atualizado: R$ 1.234,50') || t.some((x) => /^Cálculo atualizado: R\$\s1\.234,50$/.test(x)), t);
  assert.ok(t.includes('Audiência realizada: sem acordo'));
  assert.ok(t.includes('Intimação · DESPACHO'));
  assert.ok(t.includes('Tarefa feita: Ligar'));
  for (let i = 1; i < L.length; i++) assert.ok(L[i - 1].data >= L[i].data);
});

ok('prescrição intercorrente (art. 921)', () => {
  assert.strictEqual(A.somaMeses('2024-01-31', 1), '2024-02-29');
  assert.strictEqual(A.somaMeses('2025-03-10', -12), '2024-03-10');
  const p = {id: 'x', numero: '1', fase: 'Suspenso (art. 921)', prescricao: {termo: '2025-03-10', anos: '5'}};
  const r = A.prescricao(p);
  assert.deepStrictEqual([r.fimSusp, r.limite, r.aviso], ['2026-03-10', '2031-03-10', '2030-03-10']);
  assert.strictEqual(A.prescricao({prescricao: {termo: '2025-03-10', anos: '3', suspensaoUsada: true, antecedencia: 6}}).limite, '2028-03-10');
  assert.strictEqual(A.prescricao({prescricao: {termo: ''}}), null);
  assert.strictEqual(A.riscoPrescricao([p], '2030-03-09').length, 0);
  const rk = A.riscoPrescricao([p], '2030-03-10');
  assert.strictEqual(rk.length, 1); assert.strictEqual(rk[0].dias, 365);
  assert.strictEqual(A.riscoPrescricao([Object.assign({}, p, {fase: 'Arquivado'})], '2031-01-01').length, 0);
  const ev = A.eventos([p]).find((e) => e.tipo === 'prescricao');
  assert.strictEqual(ev.data, '2031-03-10');
  assert.ok(A.ics([ev], {}).includes('SUMMARY:Prescrição intercorrente (data provável) — Proc. 1'));
});

ok('linha do tempo: mesmo dia ordenado pela hora; cadastro por último', () => {
  const p = {numero: '1', criado: '2026-05-10T08:00:00Z', fase: 'Cumprimento', faseEm: '2026-05-10',
    historico: [{salvoEm: '2026-05-10T09:00:00Z', total: 100, dataCalculo: '2026-05-10'}, {salvoEm: '2026-05-10T17:30:00Z', total: 200, dataCalculo: '2026-05-10'}],
    peticoes: [], bens: [], acordos: [], tarefas: [], audiencias: [], financeiro: []};
  const t = A.linhaDoTempo(p, []).map((x) => x.titulo);
  assert.strictEqual(t[t.length - 1], 'Processo cadastrado no Nexo');
  assert.ok(t.findIndex((x) => /200,00/.test(x)) < t.findIndex((x) => /100,00/.test(x)), t);  // 17h30 antes de 9h
});
