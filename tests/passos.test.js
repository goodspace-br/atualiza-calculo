// Testes do "Próximo passo" (dados fictícios).
const assert = require('assert');
const P = require('../passos.js');
const M = require('../modelos.js');
const ok = (nome, fn) => { fn(); console.log('ok', nome); };
const H = '2027-03-10';
const base = (o) => Object.assign({id: 'x', numero: '0000001-11.2026.8.24.0001', origem: 'execucao', fase: 'Penhora', prazo: {}, historico: [{dataCalculo: '2027-01-01'}], parcelas: [{}], acordos: [], bens: [], audiencias: [], tarefas: []}, o);
const chaves = (p, c) => P.sugerir(p, Object.assign({hoje: H}, c)).map((x) => x.chave);

ok('modelos sugeridos existem', () => {
  const ids = new Set(M.MODELOS.map((m) => m.id));
  ['pad-descumprimento-acordo', 'pad-extincao-pagamento', 'pad-peticao-simples', 'pad-suspensao-921'].concat(P.SEQ_BENS.map((x) => x[1])).forEach((id) => assert.ok(ids.has(id), id));
});
ok('intimação nova, prazo vencido e audiência sem resultado são urgentes', () => {
  const p = base({prazo: {descricao: 'Manifestar', data: '2027-03-01'}, audiencias: [{id: 'a1', data: '2027-03-05', situacao: 'designada'}]});
  const r = P.sugerir(p, {hoje: H, itens: [{processo: '00000011120268240001', data: '2027-03-09', lida: false}, {processo: '00000011120268240001', data: '2027-03-01', lida: true}]});
  assert.deepStrictEqual(r.slice(0, 3).map((x) => x.chave), ['intim', 'prazo:2027-03-01', 'aud:a1']);
  assert.ok(r.slice(0, 3).every((x) => x.prio === 1));
  assert.strictEqual(r[0].titulo, 'Ler a intimação nova');
});
ok('acordo: cobrar, descumprimento a 30 dias, quitado', () => {
  const ac = (venc, pago) => base({acordos: [{id: 'c1', situacao: 'cumprimento', parcelas: [{venc, pagoEm: pago}]}]});
  assert.deepStrictEqual(chaves(ac('2027-03-01', '')), ['acordo-cobrar:c1']);
  const d = P.sugerir(ac('2027-02-08', ''), {hoje: H})[0];
  assert.strictEqual(d.chave, 'acordo-desc:c1'); assert.strictEqual(d.modelo, 'pad-descumprimento-acordo');
  assert.deepStrictEqual(chaves(ac('2027-02-08', '2027-02-08')), ['acordo-quit:c1']);
  assert.deepStrictEqual(chaves(base({acordos: [{id: 'c2', situacao: 'quitado', parcelas: []}]})), ['extincao:c2', 'bens:SISBAJUD']);
});
ok('sem cálculo e sequência de bens', () => {
  assert.deepStrictEqual(chaves(base({historico: []})), ['calculo']);
  assert.deepStrictEqual(chaves(base({bens: [{sistema: 'SISBAJUD', resultado: 'negativa', data: '2027-01-01'}]})), ['bens:RENAJUD']);
  assert.deepStrictEqual(chaves(base({bens: [{id: 'b1', sistema: 'RENAJUD', resultado: 'requerida', data: '2027-01-01'}]})), ['bens-pend:b1']);
  assert.deepStrictEqual(chaves(base({bens: [{id: 'b1', sistema: 'RENAJUD', resultado: 'requerida', data: '2027-03-01'}]})), []);
  const neg = ['SISBAJUD — reiteração automática', 'SISBAJUD', 'RENAJUD', 'INFOJUD'].map((s) => ({sistema: s, resultado: 'negativa', data: '2027-01-01'}));
  const s = P.sugerir(base({bens: neg}), {hoje: H});
  assert.deepStrictEqual(s.map((x) => x.chave), ['suspensao']); assert.ok(/prescrição/.test(s[0].detalhe));
  assert.deepStrictEqual(chaves(base({bens: [{sistema: 'SISBAJUD', resultado: 'positiva'}]})), []);
  assert.deepStrictEqual(chaves(base({origem: 'outra'})), []);
});
ok('parado, ignorar e encerrado', () => {
  const um = () => ({data: '2026-11-01', oque: 'Cálculo salvo'});
  const p = base({bens: [{sistema: 'SISBAJUD', resultado: 'positiva'}]});
  assert.deepStrictEqual(chaves(p, {ultimaMov: um, diasParado: 90}), ['parado']);
  p.passosIgn = {parado: '2027-04-09'};
  assert.deepStrictEqual(chaves(p, {ultimaMov: um, diasParado: 90}), []);
  p.passosIgn = {parado: '2027-03-09'};
  assert.deepStrictEqual(chaves(p, {ultimaMov: um, diasParado: 90}), ['parado']);
  assert.deepStrictEqual(chaves(base({fase: 'Encerrado', historico: []})), []);
});
ok('carteira e esquecidos', () => {
  const a = base({id: 'a', historico: []}), b = base({id: 'b', prazo: {data: '2027-04-01'}, bens: [{sistema: 'SISBAJUD', resultado: 'positiva'}]}), c = base({id: 'c', fase: 'Arquivado'});
  const r = P.carteira([a, b, c], {hoje: H});
  assert.deepStrictEqual(r.lista.map((x) => x.p.id), ['a']);
  assert.deepStrictEqual(r.esquecidos.map((x) => x.id), ['a']);
  assert.ok(P.temAgendado(base({tarefas: [{feita: false}]}), H));
});
