// Testes do cadastro por planilha. Dados fictícios.
const assert = require('assert');
const P = require('../planilha.js');
const ok = (nome, fn) => { fn(); console.log('ok', nome); };

ok('colado do Excel com cabeçalho', () => {
  const t = 'Nº do processo\tExequente\tExecutado\tSituação\tTipo de ação\tPrazo\tData do prazo\tObservações\n' +
    '00000011120268240001\tInstituição Fictícia\tFulano de Teste\tAguardando citação\tExecução de título\tEmendar a inicial\t15/01/2027\tligar\n' +
    '0000002-22.2026.8.24.0002\tInstituição Fictícia\tBeltrana Exemplo\tPenhora\tCumprimento de sentença\t\t\t\n\n';
  const r = P.ler(t);
  assert.ok(r.cabecalho);
  assert.deepStrictEqual(r.colunas, ['numero', 'ativo', 'passivo', 'fase', 'origem', 'prazo', 'prazoData', 'anotacoes']);
  assert.strictEqual(r.linhas.length, 2);
  const a = r.linhas[0];
  assert.deepStrictEqual([a.numero, a.digitos, a.passivo, a.origem, a.prazo, a.prazoData, a.anotacoes, a.avisos.length],
    ['0000001-11.2026.8.24.0001', '00000011120268240001', 'Fulano de Teste', 'execucao', 'Emendar a inicial', '2027-01-15', 'ligar', 0]);
  assert.strictEqual(r.linhas[1].origem, 'cumprimento');
});

ok('csv com ; e aspas, e sem cabeçalho', () => {
  const r = P.ler('﻿processo;réu;vara\r\n"0000003-33.2026.8.24.0003";"Silva; João";1ª Vara Cível\r\n');
  assert.deepStrictEqual(r.colunas, ['numero', 'passivo', 'juizo']);
  assert.strictEqual(r.linhas[0].passivo, 'Silva; João');
  const s = P.ler('123\tCredor\tDevedor\tSuspenso');
  assert.ok(!s.cabecalho);
  assert.deepStrictEqual([s.linhas[0].ativo, s.linhas[0].passivo, s.linhas[0].fase], ['Credor', 'Devedor', 'Suspenso']);
  assert.deepStrictEqual(s.linhas[0].avisos, ['número fora do padrão CNJ (20 dígitos)']);
});

ok('datas e origem', () => {
  assert.strictEqual(P.data('5/3/27'), '2027-03-05');
  assert.strictEqual(P.data('2027-03-05'), '2027-03-05');
  assert.strictEqual(P.data('amanhã'), '');
  assert.strictEqual(P.origem('Monitória'), 'cumprimento');
  assert.strictEqual(P.origem('Ação de cobrança'), 'outra');
  assert.strictEqual(P.origem(''), '');
});
