// Testes do financeiro e da prestação de contas. Dados fictícios.
const assert = require('assert');
const F = require('../financeiro.js');
const ok = (nome, fn) => { fn(); console.log('ok', nome); };

ok('percentual', () => {
  assert.strictEqual(F.pct('20'), 20);
  assert.strictEqual(F.pct('20,5'), 20.5);
  assert.strictEqual(F.pct('12.5%'), 12.5);
  assert.strictEqual(F.pct(''), null);
  assert.strictEqual(F.pct('abc'), null);
  assert.strictEqual(F.pct('150'), null);
  assert.strictEqual(F.pct(0), 0);
});

ok('lançamento e resumo', () => {
  const x = F.lancamento({valor: 1000, honorPct: ''}, '20');
  assert.deepStrictEqual([x.honor, x.liquido, x.pct, x.repassado], [200, 800, 20, false]);
  assert.strictEqual(F.lancamento({valor: 333.33, honorPct: '15'}, '20').honor, 50); // o próprio vence o padrão
  assert.ok(F.lancamento({valor: 100}, '').semPct);
  const r = F.resumo([{valor: 1000, repassadoEm: '2026-11-10'}, {valor: 500}, {valor: 100, honorPct: '0'}], '20');
  assert.deepStrictEqual([r.recebido, r.honor, r.liquido, r.repassado, r.aRepassar, r.semPct], [1600, 300, 1300, 800, 500, 0]);
});

ok('mês da prestação de contas', () => {
  const ps = [
    {id: 'a', numero: '0000001-11.2026.8.24.0001', financeiro: [
      {valor: 1000, data: '2026-10-20', repassadoEm: '2026-11-05'},   // recebido antes, repassado no mês
      {valor: 500, data: '2026-11-12', repassadoEm: '2026-12-02'},    // recebido no mês, repassado depois
      {valor: 300, data: '2026-12-01'}]},                              // depois do mês: fora
    {id: 'b', numero: '0000002-22.2026.8.24.0002', financeiro: [{valor: 200, data: '2026-11-30', honorPct: '10'}]}];
  const m = F.mes(ps, '2026-11', () => '20');
  assert.strictEqual(m.fim, '2026-11-30');
  assert.strictEqual(m.recebidos.length, 2);
  assert.deepStrictEqual(m.totais, {recebido: 700, honor: 120, liquido: 580, repassado: 800, aRepassar: 580});
  assert.strictEqual(F.fimDoMes('2028-02'), '2028-02-29');
});

ok('atos no mês', () => {
  const p = {numero: '0000001-11.2026.8.24.0001', peticoes: [{protocoladaEm: '2026-11-03'}, {protocoladaEm: '2026-10-03'}], historico: [{salvoEm: '2026-11-03T10:00:00Z'}],
    bens: [{data: '2026-11-04', sistema: 'SISBAJUD'}, {data: '2026-11-20', sistema: 'SISBAJUD'}], audiencias: [{criada: '2026-11-01', data: '2027-01-10', situacao: 'designada'}], acordos: []};
  const itens = [{processo: '00000011120268240001', data: '2026-11-02'}, {processo: '00000011120268240001', data: '2026-11-09'}];
  assert.deepStrictEqual(F.atosNoMes(p, '2026-11', itens), ['2 intimações', '1 petição protocolada', '1 cálculo atualizado', 'pesquisa de bens (SISBAJUD)', 'audiência designada']);
});
