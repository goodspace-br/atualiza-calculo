// Testes dos indicadores da carteira (dados fictícios).
const assert = require('assert');
const I = require('../indicadores.js');
const ok = (nome, fn) => { fn(); console.log('ok', nome); };
const H = '2027-03-15';
const procs = [
  {id: 'a', fase: 'Acordo', criado: '2026-12-01', financeiro: [{data: '2027-01-10', valor: 500, origem: 'acordo', acordoParcela: 'x1'}, {data: '2027-03-02', valor: 200, origem: 'alvara'}],
    acordos: [{situacao: 'cumprimento', parcelas: [{id: 'x1', venc: '2027-01-10', valor: 500, pagoEm: '2027-01-10'}, {id: 'x2', venc: '2027-02-10', valor: 500, pagoEm: '2027-02-12', valorPago: '450'}, {id: 'x3', venc: '2027-03-10', valor: 500, pagoEm: ''}]}],
    peticoes: [{status: 'protocolada', protocoladaEm: '2027-03-01'}, {status: 'rascunho'}], bens: []},
  {id: 'b', fase: 'Penhora', criado: '2026-11-01', acordos: [{situacao: 'quitado', parcelas: [{id: 'y', venc: '2026-12-01', valor: 1000, pagoEm: '2026-12-20'}]}, {situacao: 'descumprido', parcelas: []}, {situacao: 'quitado', parcelas: []}],
    bens: [{sistema: 'SISBAJUD', resultado: 'negativa'}, {sistema: 'SISBAJUD — reiteração automática', resultado: 'parcial', valor: '1.234,56'}, {sistema: 'RENAJUD', resultado: 'requerida'}],
    peticoes: [{status: 'protocolada', protocoladaEm: '2026-01-01'}]},
  {id: 'c', fase: 'Arquivado', criado: '2026-01-01'},
];
ok('meses', () => { assert.deepStrictEqual(I.meses('2027-02-10', 3), ['2026-12', '2027-01', '2027-02']); });
ok('recuperado sem contar a parcela duas vezes', () => {
  const r = I.recuperadoPorMes(procs, H, 4);
  assert.deepStrictEqual(r.map((x) => [x.ym, x.valor]), [['2026-12', 1000], ['2027-01', 500], ['2027-02', 450], ['2027-03', 200]]);
});
ok('acordos e taxa de cumprimento', () => {
  const a = I.acordos(procs, H);
  assert.deepStrictEqual([a.total, a.cumprimento, a.quitado, a.descumprido, a.emAtraso], [4, 1, 2, 1, 1]);
  assert.strictEqual(a.taxa, 2 / 3); assert.strictEqual(a.taxaParcelas, 3 / 4);
});
ok('tempo até o 1º recebimento', () => { assert.deepStrictEqual(I.tempoAteReceber(procs), {n: 2, mediana: 45, media: 45}); });
ok('fases, bens e petições', () => {
  assert.deepStrictEqual(I.porFase(procs).map((x) => x.fase), ['Acordo', 'Arquivado', 'Penhora']);
  const b = I.bens(procs);
  assert.deepStrictEqual([b.respondidas, b.positivas, b.taxa], [2, 1, 0.5]);
  assert.strictEqual(b.porSistema[0].sistema, 'SISBAJUD'); assert.strictEqual(b.porSistema[0].valor, 1234.56);
  assert.strictEqual(I.peticoesPorMes(procs, H, 12).reduce((s, x) => s + x.valor, 0), 1);
  const r = I.resumo(procs, H); assert.strictEqual(r.ativos, 2); assert.strictEqual(r.totalRecuperado, 2150);
});
