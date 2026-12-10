// Testes do módulo de petições (dados fictícios).
const assert = require('assert');
const zlib = require('zlib');
const P = require('../peticoes.js');
const M = require('../modelos.js');

const testes = [];
const t = (nome, fn) => testes.push([nome, fn]);

t('valor por extenso', () => {
  assert.strictEqual(P.extenso(517.67), 'quinhentos e dezessete reais e sessenta e sete centavos');
  assert.strictEqual(P.extenso(1), 'um real');
  assert.strictEqual(P.extenso(0.01), 'um centavo');
  assert.strictEqual(P.extenso(1000), 'mil reais');
  assert.strictEqual(P.extenso(2500), 'dois mil e quinhentos reais');
  assert.strictEqual(P.extenso(6090), 'seis mil e noventa reais');
  assert.strictEqual(P.extenso(1000000), 'um milhão de reais');
  assert.strictEqual(P.extenso(0), 'zero real');
  assert.strictEqual(P.moedaExtenso(1234.5), 'R$ 1.234,50 (mil duzentos e trinta e quatro reais e cinquenta centavos)');
});

t('data por extenso e máscara CNJ', () => {
  assert.strictEqual(P.dataExtenso('2026-12-01'), '1º de dezembro de 2026');
  assert.strictEqual(P.dataExtenso('2026-03-15'), '15 de março de 2026');
  assert.strictEqual(P.mascaraCNJ('00000011120258240001'), '0000001-11.2025.8.24.0001');
});

const perfil = {cidade: 'Cidade Fictícia', advogados: [{id: 'a1', nome: 'Fulana de Tal', oab: '012345', uf: 'SC', tratamento: 'advogada', padrao: true}],
  clientes: [{nome: 'Escola Exemplo Ltda', qualificacao: 'pessoa jurídica fictícia', banco: 'Banco 000\nAgência 0000'}]};
const proc = {numero: '00000011120258240001', ativo: 'Escola Exemplo Ltda', passivo: 'Beltrano Fictício', origem: 'execucao', juizo: '1ª Vara Cível da Comarca Fictícia',
  historico: [{dataCalculo: '2026-12-01', total: 517.67, totais: {principal: 500, juros: 17.67, despesas: 0}}]};

t('itens do cálculo: honorários e multa só quando houver', () => {
  const com = (totais, versao) => P.valores({p: Object.assign({}, proc, {historico: [{dataCalculo: '2026-12-01', total: 1, totais, snap: versao ? {criterio: {versao}} : undefined}]}), perfil}).itens_calculo.v;
  assert.strictEqual(com({principal: 500, juros: 17.67, multa: 0, honorarios: 0}, 2), 'a correção monetária e os juros de mora');
  assert.strictEqual(com({principal: 500, juros: 10, multa: 10, honorarios: 50}, 2), 'a correção monetária, os juros de mora, a multa contratual e os honorários advocatícios fixados pelo Juízo');
  assert.strictEqual(com({principal: 500, juros: 0, multa: 0}, 2), 'a correção monetária');
  assert.strictEqual(com({principal: 500, juros: 10, acrescimos: 100}, 2), 'a correção monetária, os juros de mora e a multa e os honorários do art. 523, § 1º, do CPC');
  const sem = P.valores({p: Object.assign({}, proc, {historico: []}), perfil}).itens_calculo.v;
  assert.ok(!sem);
  const m = require('../modelos.js').MODELOS.find((x) => x.id === 'pad-cumprimento-sentenca');
  assert.ok(m.html.includes('{{itens_calculo}}')); assert.ok(!/honorários advocatícios fixados pelo Juízo/.test(m.html));
});

t('valores automáticos', () => {
  const v = P.valores({p: proc, perfil, hoje: '2026-12-06'});
  assert.strictEqual(v.enderecamento.v, 'AO JUÍZO DE DIREITO DA 1ª VARA CÍVEL DA COMARCA FICTÍCIA');
  assert.strictEqual(v.autos.v, 'Autos n. 0000001-11.2025.8.24.0001');
  assert.strictEqual(v.acao.v, 'execução de título extrajudicial');
  assert.ok(v.valor_total.v.includes('quinhentos e dezessete'));
  assert.strictEqual(v.local_data.v, 'Cidade Fictícia, 6 de dezembro de 2026.');
  assert.strictEqual(v.da_parte_executada.v, 'da parte executada');
  assert.strictEqual(P.valores({p: Object.assign({}, proc, {tratamento: 'os'}), perfil}).da_parte_executada.v, 'dos executados');
  assert.strictEqual(v.por_procurador.v, 'por meio de sua advogada que esta subscreve');
  assert.ok(v.assinatura.v.includes('OAB/SC nº 012345'));
  assert.strictEqual(v.qualificacao_exequente.v, 'pessoa jurídica fictícia');
  assert.ok(v.dados_bancarios.v.includes('Agência 0000'));
  const sem = P.valores({p: {}, perfil: {}, hoje: '2026-12-06'});
  assert.ok(sem.enderecamento.falta && sem.valor_total.falta && sem.assinatura.falta);
});

t('preencher modelo', () => {
  const v = P.valores({p: proc, perfil, hoje: '2026-12-06'});
  const h = P.preencher('<p>{{enderecamento}}</p><p>Contra {{executado}} [[evento]] {{qualificacao_executado}}</p><p>{{assinatura}}</p><p>{{nao_existe}}</p>', v);
  assert.ok(h.includes('<p><span data-campo="enderecamento">AO JUÍZO'));
  assert.ok(h.includes('<span data-campo="executado">Beltrano Fictício</span>'));
  assert.ok(h.includes('<span class="preencher">[evento]</span>'));
  assert.ok(h.includes('<span class="falta" data-campo="qualificacao_executado">'));
  assert.ok(h.includes('<div data-campo="assinatura"><p class="c">'));
  assert.ok(h.includes('{{nao_existe}}'));
});

t('modelos padrão bem formados', () => {
  assert.ok(M.MODELOS.length >= 10);
  const ids = new Set();
  for (const m of M.MODELOS) {
    assert.ok(m.id.startsWith('pad-') && !ids.has(m.id), m.id); ids.add(m.id);
    for (const [, k] of m.html.matchAll(/\{\{\s*([a-z_]+)\s*\}\}/g)) assert.ok(P.CAMPO[k], m.id + ': campo desconhecido ' + k);
    // a carta de preposição é assinada pelo representante legal do cliente, não pelo advogado
    if (m.id === 'pad-carta-preposicao') assert.ok(m.html.includes('representante legal') && !m.html.includes('{{assinatura}}'), m.id);
    else assert.ok(m.html.includes('{{assinatura}}'), m.id + ' sem assinatura');
  }
});

t('campos do acordo e modelos novos', () => {
  const A = require('../acordos.js'), M = require('../modelos.js');
  const ac = {data: '2026-10-01', evento: 'evento 45', multa: '10', parcelas: [
    {id: 'e', venc: '2026-10-05', valor: 200, pagoEm: '2026-10-05', entrada: true},
    {id: '1', venc: '2026-11-05', valor: 100, pagoEm: ''},
    {id: '2', venc: '2027-01-05', valor: 100, pagoEm: ''}]};
  const v = P.valores({p: {numero: '1'}, perfil: {}, hoje: '2026-12-07', acordo: {a: ac, r: A.resumo(ac, '2026-12-07')}});
  assert.strictEqual(v.acordo_data.v, '01/10/2026');
  assert.strictEqual(v.acordo_evento.v, 'evento 45');
  assert.ok(v.acordo_valor_total.v.startsWith('R$ 400,00 (quatrocentos reais)'));
  assert.strictEqual(v.acordo_multa.v, '10%');
  assert.ok(v.acordo_saldo.v.startsWith('R$ 200,00'));
  assert.ok(v.acordo_valor_descumprimento.v.startsWith('R$ 220,00'));
  assert.ok(v.acordo_parcelas.v.includes('Entrada') && v.acordo_parcelas.v.includes('Parcela 2/2'));
  assert.ok(v.acordo_parcelas_atrasadas.v.includes('Parcela 1/2') && !v.acordo_parcelas_atrasadas.v.includes('2/2'));
  const sem = P.valores({p: {}, perfil: {}, hoje: '2026-12-07'});
  assert.ok(sem.acordo_valor_total.falta && sem.acordo_parcelas_atrasadas.falta);
  const ids = M.MODELOS.map((m) => m.id);
  ['pad-sisbajud', 'pad-descumprimento-acordo', 'pad-acordo'].forEach((id) => assert.ok(ids.includes(id), id));
});

t('campos da audiência', () => {
  const v = P.valores({p: {numero: '1'}, perfil: {}, hoje: '2026-12-09', audiencia: {data: '2027-02-10', hora: '14:30', tipo: 'conciliacao', link: 'https://teams.example/abc'}});
  assert.strictEqual(v.audiencia_tipo.v, 'audiência de conciliação');
  assert.strictEqual(v.audiencia_data.v, '10/02/2027');
  assert.strictEqual(v.audiencia_hora.v, '14h30');
  assert.strictEqual(v.audiencia_link.v, 'https://teams.example/abc');
  const sem = P.valores({p: {}, perfil: {}, hoje: '2026-12-09'});
  assert.ok(sem.audiencia_data.falta && sem.audiencia_hora.falta);
  const M = require('../modelos.js');
  ['pad-carta-preposicao', 'pad-audiencia-videoconferencia', 'pad-audiencia-redesignacao'].forEach((id) => assert.ok(M.MODELOS.find((m) => m.id === id && m.categoria === 'Audiência'), id));
});

t('zip e unzip (ida e volta, com deflate)', async () => {
  const z = P.zip([{nome: 'a.txt', dados: 'olá, mundo'}, {nome: 'pasta/b.bin', dados: new Uint8Array([1, 2, 3])}]);
  const m = await P.unzip(z);
  assert.strictEqual(new TextDecoder().decode(m.get('a.txt')), 'olá, mundo');
  assert.deepStrictEqual(Array.from(m.get('pasta/b.bin')), [1, 2, 3]);
  assert.strictEqual(P.crc32(new TextEncoder().encode('123456789')), 0xCBF43926);
  // entrada comprimida (método 8): muda o método no diretório central e usa inflar do Node
  const dados = Buffer.from('texto texto texto texto'), comp = zlib.deflateRawSync(dados);
  const z2 = P.zip([{nome: 'c.txt', dados: new Uint8Array(comp)}]), v = new DataView(z2.buffer);
  const cen = z2.length - 22 - (46 + 5);
  v.setUint16(cen + 10, 8, true);
  const m2 = await P.unzip(z2, async (b) => new Uint8Array(zlib.inflateRawSync(b)));
  assert.strictEqual(Buffer.from(m2.get('c.txt')).toString(), dados.toString());
});

(async () => {
  let falhas = 0;
  for (const [nome, fn] of testes) {
    try { await fn(); console.log('ok', nome); } catch (e) { falhas++; console.log('FALHOU', nome, '\n ', e.message); }
  }
  if (falhas) { console.log(falhas + ' falha(s)'); process.exit(1); }
  console.log('petições: todos os testes ok');
})();
