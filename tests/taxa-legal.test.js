// Juros pela Taxa Legal (modalidade 'taxa-legal', Lei 14.905/2024) — conferência mês a mês (10/12/2026).
// Só testa a regra como está, sem mudá-la:
//  - antes de 08/2024: (1 + Selic do mês) ÷ (1 + índice da correção do mesmo mês) − 1, zerada quando negativa;
//  - desde 08/2024 (o mês inteiro): a Taxa Legal publicada pelo Banco Central (SGS 29543).
// Índices REAIS do Banco Central (SGS 4390 Selic, 188 INPC, 433 IPCA, 29543 Taxa Legal), copiados de indices.json em
// 10/12/2026 e fixados aqui, para o teste não mudar quando o arquivo de índices for atualizado. Parcelas fictícias.
// A conta é refeita aqui de forma independente do motor e comparada com Calc.calcular. A tabela de cada caso sai no
// console e em tests/saida/taxa-legal.md, para conferir à mão.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const C = require('../calc.js');

const IDX = {
  SELIC: {'2024-01': 0.97, '2024-02': 0.8, '2024-03': 0.83, '2024-06': 0.79, '2024-07': 0.91, '2024-08': 0.87, '2024-09': 0.84, '2024-10': 0.93, '2024-11': 0.79, '2024-12': 0.93, '2025-02': 0.99, '2025-03': 0.96, '2025-04': 1.06},
  INPC: {'2024-01': 0.57, '2024-02': 0.81, '2024-03': 0.19, '2024-06': 0.25, '2024-07': 0.26, '2024-08': -0.14, '2024-09': 0.48, '2024-10': 0.61, '2024-11': 0.33, '2024-12': 0.48, '2025-02': 1.48, '2025-03': 0.51, '2025-04': 0.48},
  IPCA: {'2024-01': 0.42, '2024-02': 0.83, '2024-03': 0.16, '2024-06': 0.21, '2024-07': 0.38, '2024-08': -0.02, '2024-09': 0.44, '2024-10': 0.56, '2024-11': 0.39, '2024-12': 0.52, '2025-02': 1.31, '2025-03': 0.56, '2025-04': 0.43},
  TLEGAL: {'2024-08': 0.605306, '2024-09': 0.676227, '2024-10': 0.704241, '2024-11': 0.385874, '2024-12': 0.171924, '2025-02': 0.902209, '2025-03': 0, '2025-04': 0.321969},
};
// atalho "Regra geral (sem critério no título)": INPC até 08/2024, IPCA desde 09/2024
const REGRAS = [{indice: 'INPC', desde: ''}, {indice: 'IPCA', desde: '2024-09'}];

const num = (v, d = 2) => v.toLocaleString('pt-BR', {minimumFractionDigits: d, maximumFractionDigits: d});
const dBR = (s) => s.split('-').reverse().join('/');
const diasNoMes = (m) => new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 0)).getUTCDate();
const proxMes = (m) => { const [y, mo] = m.split('-').map(Number); return mo === 12 ? (y + 1) + '-01' : y + '-' + String(mo + 1).padStart(2, '0'); };
const dias = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
const indiceDoMes = (m) => (m >= '2024-09' ? 'IPCA' : 'INPC');

// Conta independente: taxa de cada mês, pro rata die nos meses incompletos, e juros = principal corrigido × taxa aplicada.
function contaManual(venc, ate, negativo) {
  const linhas = [];
  let d = venc;
  while (d < ate) {
    const m = d.slice(0, 7), fim = (proxMes(m) + '-01') < ate ? proxMes(m) + '-01' : ate;
    const ds = dias(d, fim), dm = diasNoMes(m);
    let taxa, origem, bruta = null;
    if (m >= '2024-08') { taxa = IDX.TLEGAL[m]; origem = 'Taxa Legal (SGS 29543)'; }
    else {
      const s = IDX.SELIC[m], i = IDX[indiceDoMes(m)][m];
      bruta = ((1 + s / 100) / (1 + i / 100) - 1) * 100;
      taxa = negativo === 'manter' ? bruta : Math.max(bruta, 0);
      origem = 'Selic ' + num(s) + ' (SGS 4390) − ' + indiceDoMes(m) + ' ' + num(i) + (bruta < 0 ? ' = ' + num(bruta, 4) + (negativo === 'manter' ? ' (mantida)' : ' → zerada') : '');
    }
    linhas.push({m, ds, dm, origem, taxa, aplicada: taxa * ds / dm});
    d = fim;
  }
  return linhas;
}

let md = '# Conferência dos juros pela Taxa Legal\n\nGerado por `tests/taxa-legal.test.js`. Índices reais do Banco Central; parcelas fictícias de R$ 1.000,00. ' +
  'Juros do mês = principal corrigido na data do cálculo × taxa aplicada (juros simples, sem juros sobre juros).\n\n' +
  '- "Selic 0,79 − INPC 0,25" indica a fórmula (1 + 0,79%) ÷ (1 + 0,25%) − 1 = 0,5387%, não a subtração simples.\n' +
  '- Taxa aplicada = taxa do mês × dias contados ÷ dias do mês (pro rata die). Conta do dia do vencimento até a véspera da data do cálculo.\n' +
  '- O acumulado soma os valores sem arredondar; por isso pode diferir em 1 centavo da soma das linhas arredondadas.\n';

function caso(titulo, venc, ate, negativo) {
  const proc = {criterio: {versao: 2, indices: REGRAS, jurosTipo: 'taxa-legal', jurosNegativo: negativo, multa: 0}, parcelas: [{vencimento: venc, valor: 1000}]};
  const r = C.calcular(proc, ate, IDX), L = r.linhas[0];
  const fator = C.fator(venc, ate, REGRAS, IDX).fator, pc = 1000 * fator;
  const man = contaManual(venc, ate, negativo);
  // o motor usa as mesmas taxas mês a mês
  man.forEach((x) => {
    const t = C.taxaJurosMes(x.m, 'taxa-legal', REGRAS, IDX, negativo);
    assert.ok(Math.abs(t.taxa - x.taxa) < 1e-6, x.m + ': motor ' + t.taxa + ' x conta ' + x.taxa);
  });
  const soma = man.reduce((a, x) => a + x.aplicada, 0);
  assert.ok(Math.abs(L.taxaJurosAcum - soma) < 1e-6, 'taxa acumulada: motor ' + L.taxaJurosAcum + ' x conta ' + soma);
  assert.strictEqual(L.juros, Math.round(pc * soma) / 100, 'juros: motor ' + L.juros + ' x conta ' + pc * soma / 100);

  let acum = 0;
  const rows = man.map((x) => { const j = pc * x.aplicada / 100; acum += j; return [C.fmtYm(x.m), x.ds + '/' + x.dm, x.origem, num(x.taxa, 4), num(x.aplicada, 4), num(j), num(acum)]; });
  const cab = ['Mês', 'Dias', 'Taxa usada e fonte', 'Taxa do mês %', 'Taxa aplicada %', 'Juros do mês R$', 'Acumulado R$'];
  md += '\n## ' + titulo + '\n\nParcela de R$ 1.000,00 vencida em ' + dBR(venc) + ', cálculo em ' + dBR(ate) + '. Correção: INPC até 08/2024 e IPCA desde 09/2024; ' +
    'fator ' + num(fator, 6) + ' → principal corrigido R$ ' + num(pc) + ' (motor: R$ ' + num(L.principal) + ').\n\n' +
    '| ' + cab.join(' | ') + ' |\n|' + cab.map(() => '---').join('|') + '|\n' + rows.map((x) => '| ' + x.join(' | ') + ' |').join('\n') +
    '\n\nSoma das taxas: ' + num(soma, 4) + '%. Juros = R$ ' + num(pc) + ' × ' + num(soma, 4) + '% = **R$ ' + num(L.juros) + '** (igual ao motor).\n';
  console.log('ok ' + titulo + ' — juros R$ ' + num(L.juros));
  return {r, man};
}

// 1) atravessa 30/08/2024: antes, Selic deduzida a correção; desde 08/2024 (mês inteiro), Taxa Legal
const c1 = caso('Caso 1: atravessa a Lei 14.905/2024 (30/08/2024)', '2024-06-15', '2024-12-31', 'zerar');
assert.deepStrictEqual(c1.r.jurosMeses.map((x) => x.origem), ['SELIC-ANTES-TL', 'SELIC-ANTES-TL', 'TLEGAL', 'TLEGAL', 'TLEGAL', 'TLEGAL', 'TLEGAL']);
assert.strictEqual(c1.man.find((x) => x.m === '2024-08').taxa, 0.605306);  // agosto inteiro pela Taxa Legal

// 2) mês negativo antes da lei: 02/2024, Selic 0,80 < INPC 0,81 → zerado (padrão); com "manter", fica negativo
const c2 = caso('Caso 2: mês com taxa negativa antes da lei (02/2024), zerada', '2024-01-10', '2024-04-01', 'zerar');
assert.strictEqual(c2.man.find((x) => x.m === '2024-02').taxa, 0);
const c2b = caso('Caso 2b: o mesmo, com a opção "manter negativo"', '2024-01-10', '2024-04-01', 'manter');
assert.ok(c2b.man.find((x) => x.m === '2024-02').taxa < 0);
assert.ok(c2b.r.linhas[0].juros < c2.r.linhas[0].juros);

// 3) Taxa Legal publicada igual a zero: 03/2025 (a resolução do CMN já zera o resultado negativo)
const c3 = caso('Caso 3: Taxa Legal zero (03/2025)', '2025-02-10', '2025-05-01', 'zerar');
assert.strictEqual(c3.man.find((x) => x.m === '2025-03').taxa, 0);
assert.ok(c3.r.observacoes.every((o) => !/2025-03|03\/2025/.test(o)));  // mês com taxa zero não é "falta de índice"

fs.mkdirSync(path.join(__dirname, 'saida'), {recursive: true});
fs.writeFileSync(path.join(__dirname, 'saida', 'taxa-legal.md'), md);
console.log('taxa legal: todos os testes ok (tabelas em tests/saida/taxa-legal.md)');
