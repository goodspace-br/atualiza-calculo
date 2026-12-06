// Testes da contagem de prazos (casos conferidos à mão no calendário).
const assert = require('assert');
const P = require('../prazos.js');
const ok = (nome, fn) => { fn(); console.log('ok', nome); };
const v = (disp, dias, extras, corridos) => P.vencimento({disponibilizacao: disp, dias, extras, corridos});

ok('Páscoa e Sexta-feira Santa', () => {
  assert.strictEqual(P.pascoa(2026), '2026-04-05');
  assert.strictEqual(P.pascoa(2027), '2027-03-28');
  assert.strictEqual(P.feriadosNacionais(2027)['2027-03-26'], 'Sexta-feira Santa');
});

ok('caso simples: disp. qui 01/10/2026, 5 dias úteis', () => {
  const r = v('2026-10-01', 5);
  assert.strictEqual(r.publicacao, '2026-10-02'); // sexta
  assert.strictEqual(r.inicio, '2026-10-05');     // segunda
  assert.strictEqual(r.vencimento, '2026-10-09');
});

ok('termo inicial cai no feriado de 12/10 e pula', () => {
  const r = v('2026-10-08', 5);
  assert.strictEqual(r.publicacao, '2026-10-09');
  assert.strictEqual(r.inicio, '2026-10-13');
  assert.strictEqual(r.vencimento, '2026-10-19');
});

ok('atravessa a suspensão de 20/12 a 20/01 (art. 220): disp. 02/12/2026, 15 dias úteis', () => {
  const r = v('2026-12-02', 15);
  assert.strictEqual(r.publicacao, '2026-12-03');
  assert.strictEqual(r.inicio, '2026-12-04');
  assert.strictEqual(r.vencimento, '2027-01-26');
  assert.ok(/suspenso de 20\/12\/2026 a 20\/01\/2027/.test(r.explicacao), r.explicacao);
});

ok('feriado extra do usuário (08/12) empurra um dia', () => {
  const ex = P.lerExtras('08/12/2026 - Dia da Justiça');
  assert.deepStrictEqual(ex, {dias: {'2026-12-08': 'Dia da Justiça'}, erros: []});
  const r = v('2026-12-02', 15, ex.dias);
  assert.strictEqual(r.vencimento, '2027-01-27');
  assert.ok(/08\/12\/2026 \(Dia da Justiça\)/.test(r.explicacao));
});

ok('disponibilizada durante a suspensão: conta a partir de 21/01 (conservador)', () => {
  const r = v('2026-12-22', 5);
  assert.strictEqual(r.publicacao, '2026-12-23');
  assert.strictEqual(r.vencimento, '2027-01-27'); // 21, 22, 25, 26, 27
});

ok('disponibilizada na sexta: publicação na segunda', () => {
  const r = v('2026-11-06', 1);
  assert.strictEqual(r.publicacao, '2026-11-09');
  assert.strictEqual(r.inicio, '2026-11-10');
  assert.strictEqual(r.vencimento, '2026-11-10');
});

ok('dias corridos terminam em dia útil', () => {
  assert.strictEqual(v('2026-10-01', 10, {}, true).vencimento, '2026-10-14');
  assert.strictEqual(v('2026-10-01', 6, {}, true).vencimento, '2026-10-13'); // 10/10 sáb → 12/10 feriado → 13/10
});

ok('feriados extras: períodos, descrição e erros', () => {
  const ex = P.lerExtras('20/02/2026 a 23/02/2026 Carnaval\n\n31/02/2026\nqualquer coisa\n05/03/2026');
  assert.deepStrictEqual(Object.keys(ex.dias), ['2026-02-20', '2026-02-21', '2026-02-22', '2026-02-23', '2026-03-05']);
  assert.strictEqual(ex.dias['2026-02-20'], 'Carnaval');
  assert.deepStrictEqual(ex.erros, ['31/02/2026', 'qualquer coisa']);
});

ok('entradas inválidas', () => {
  assert.strictEqual(v('', 5), null);
  assert.strictEqual(v('2026-10-01', 0), null);
});

console.log('todos os testes ok');
