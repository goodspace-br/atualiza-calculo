// Testes do módulo DJEN (sem rede; dados fictícios).
const assert = require('assert');
const Djen = require('../djen.js');

const ok = (nome, fn) => { fn(); console.log('ok', nome); };
const bruto = (id, data, proc, extra) => Object.assign({
  id, data_disponibilizacao: data, siglaTribunal: 'TJSC', tipoComunicacao: 'Intimação', tipoDocumento: 'DESPACHO/DECISÃO',
  nomeOrgao: '1ª Vara Cível', numero_processo: proc, numeroprocessocommascara: Djen.mascarar(proc),
  texto: 'EXECU&Ccedil;&Atilde;O DE T&Iacute;TULO N&ordm; 1<br>Fica a parte intimada&nbsp;para <b>manifestar-se</b> em 15 dias.',
  link: 'https://comunica.pje.jus.br/x',
}, extra || {});

ok('texto: entidades, acentos e quebras', () => {
  const t = Djen.textoPlano(bruto(1, '2026-12-02', '1').texto);
  assert.strictEqual(t, 'EXECUÇÃO DE TÍTULO Nº 1\nFica a parte intimada para manifestar-se em 15 dias.');
  assert.strictEqual(Djen.textoPlano('&#231;&#xE3;o &desconhecida; &lt;x&gt;'), 'ção &desconhecida; <x>');
});

ok('normaliza item', () => {
  const it = Djen.normalizarItem(bruto(77, '2026-12-02T00:00:00', '00000011120268240001'));
  assert.strictEqual(it.id, '77');
  assert.strictEqual(it.data, '2026-12-02');
  assert.strictEqual(it.processo, '00000011120268240001');
  assert.strictEqual(it.mascara, '0000001-11.2026.8.24.0001');
  assert.strictEqual(it.lida, false);
  assert.strictEqual(Djen.normalizarItem(bruto(1, '2026-01-01', '1', {link: 'javascript:alert(1)'})).link, '', 'link não http é descartado');
});

ok('janela: primeira busca 60 dias; seguintes com 7 dias de sobreposição', () => {
  assert.deepStrictEqual(Djen.janela('', '2026-12-06'), {inicio: '2026-10-07', fim: '2026-12-06'});
  assert.deepStrictEqual(Djen.janela('2026-12-01', '2026-12-06'), {inicio: '2026-11-24', fim: '2026-12-06'});
  assert.strictEqual(Djen.somaDias('2026-03-01', -1), '2026-02-28');
});

ok('mescla sem duplicar e preserva "lida"', () => {
  let r = Djen.mesclar([], [bruto(1, '2026-11-01', 'A'), bruto(2, '2026-12-01', 'A')], '2026-12-06');
  assert.strictEqual(r.novos, 2);
  assert.deepStrictEqual(r.itens.map((x) => x.id), ['2', '1'], 'mais recente primeiro');
  r.itens[1].lida = true;
  r = Djen.mesclar(r.itens, [bruto(1, '2026-11-01', 'A'), bruto(3, '2026-12-03', 'B')], '2026-12-07');
  assert.strictEqual(r.novos, 1);
  assert.strictEqual(r.itens.find((x) => x.id === '1').lida, true);
  assert.strictEqual(r.itens.find((x) => x.id === '3').achadaEm, '2026-12-07');
});

ok('url com parâmetros', () => {
  const u = Djen.url({oab: '012.345', uf: 'sc', inicio: '2026-10-07', fim: '2026-12-06', pagina: 2});
  assert.ok(u.startsWith(Djen.API + '?'));
  assert.ok(u.includes('numeroOab=012345') && u.includes('ufOab=SC') && u.includes('pagina=2') && u.includes('itensPorPagina=100'));
});

// ---------- extração ----------
// Formato real do eproc/TJSC (anonimizado): rótulo numa linha, ": NOME" na seguinte.
const TXT_ATO = '<p>EXECU&Ccedil;&Atilde;O DE T&Iacute;TULO EXTRAJUDICIAL N&ordm; 0000001-11.2026.8.24.0001/SC</p>' +
  '<p>EXEQUENTE</p><p>: ESCOLA FICTICIA LTDA</p><p>EXECUTADO</p><p>: FULANO DE TAL</p>' +
  '<p>ADVOGADO(A)</p><p>: ADVOGADA TESTE (OAB SC000001)</p><p>ATO ORDINAT&Oacute;RIO</p>' +
  '<p>Fica intimada a parte autora/exequente para dar andamento ao feito, requerendo o que entende de direito, sob pena de suspens&atilde;o/arquivamento.</p><p>Prazo: 15 dias.</p>';
const itAto = Djen.normalizarItem(bruto(10, '2026-12-02', '00000011120268240001', {texto: TXT_ATO, nomeClasse: 'EXECUçãO DE TíTULO EXTRAJUDICIAL', codigoClasse: 12154, tipoDocumento: 'Ato ordinatório', nomeOrgao: '1ª Vara Cível da Comarca de Teste', destinatarios: [{nome: 'ESCOLA FICTICIA LTDA', polo: 'A'}]}));

ok('partes pelo cabeçalho (rótulo e nome em linhas separadas)', () => {
  assert.deepStrictEqual(Djen.partes(itAto), {ativo: ['ESCOLA FICTICIA LTDA'], passivo: ['FULANO DE TAL']});
  assert.strictEqual(Djen.partesTexto(Djen.partes(itAto)), 'ESCOLA FICTICIA LTDA x FULANO DE TAL');
});
ok('partes na mesma linha, plural e réu', () => {
  const it = Djen.normalizarItem(bruto(11, '2026-12-01', '1', {texto: '<p>AUTOR: BELTRANO</p><p>RÉUS : CICLANO</p><p>RÉU: OUTRO</p><p>INTERESSADO: NAO ENTRA</p>'}));
  assert.deepStrictEqual(Djen.partes(it), {ativo: ['BELTRANO'], passivo: ['CICLANO', 'OUTRO']});
});
ok('partes: destinatários como reserva', () => {
  const it = Djen.normalizarItem(bruto(12, '2026-12-01', '1', {texto: '<p>Sem cabeçalho.</p>', destinatarios: [{nome: 'X LTDA', polo: 'A'}, {nome: 'Y', polo: 'P'}]}));
  assert.strictEqual(Djen.partesTexto(Djen.partes(it)), 'X LTDA x Y');
});
ok('origem pela classe', () => {
  assert.strictEqual(Djen.origem(itAto), 'execucao');
  assert.strictEqual(Djen.origem({classe: 'CUMPRIMENTO DE SENTENçA', codClasse: '156'}), 'cumprimento');
  assert.strictEqual(Djen.origem({classe: 'MONITÓRIA', codClasse: ''}), 'cumprimento');
  assert.strictEqual(Djen.origem({classe: 'PROCEDIMENTO COMUM CÍVEL', codClasse: '7'}), 'outra');
});
ok('prazo: "Prazo: 15 dias" + ordem da intimação', () => {
  assert.deepStrictEqual(Djen.prazo(itAto), {dias: 15, uteis: null, descricao: 'Dar andamento ao feito', incerto: false, contraria: false});
});
ok('prazo: ordem e prazo na mesma frase, "para que, no prazo de…"', () => {
  const p = Djen.prazo({texto: 'Recebo a emenda. Intime-se a exequente para que, no prazo de 15 dias, emende a inicial e indique os bens. Cumpra-se.'});
  assert.strictEqual(p.dias, 15); assert.strictEqual(p.descricao, 'Emende a inicial e indique os bens'); assert.strictEqual(p.incerto, false);
});
ok('prazo da parte contrária', () => {
  const p = Djen.prazo({texto: 'INTIME-SE a parte vencida para, no prazo de 15 (quinze) dias, efetuar o pagamento voluntário da obrigação.'});
  assert.strictEqual(p.contraria, true); assert.strictEqual(p.descricao, 'Prazo da parte contrária: efetuar o pagamento voluntário da obrigação');
});
ok('prazo de terceiro sem ordem à parte fica incerto', () => {
  const p = Djen.prazo({texto: 'Suspendo a execução pelo prazo de 30 dias.', documento: 'DESPACHO/DECISÃO'});
  assert.strictEqual(p.incerto, true); assert.strictEqual(p.descricao, 'DESPACHO/DECISÃO');
});
ok('texto sem CSS solto', () => {
  assert.strictEqual(Djen.textoPlano('<style>p{margin:0}</style>body{ padding: 4px; }<p>AUTOR : X</p>'), 'AUTOR : X');
});
ok('prazo: "no prazo de 5 (cinco) dias úteis"', () => {
  const p = Djen.prazo({texto: 'Intime-se a parte exequente. Fica a parte intimada para se manifestar sobre a certidão no prazo de 5 (cinco) dias úteis.', documento: 'DESPACHO/DECISÃO'});
  assert.strictEqual(p.dias, 5); assert.strictEqual(p.uteis, true); assert.strictEqual(p.descricao, 'Se manifestar sobre a certidão');
});
ok('prazo: sem menção → null; sem ordem → tipo do documento', () => {
  assert.strictEqual(Djen.prazo({texto: 'Processo distribuído.'}), null);
  assert.strictEqual(Djen.prazo({texto: 'Manifeste-se em 10 dias.', documento: 'DESPACHO/DECISÃO'}).descricao, 'Manifeste-se');
  assert.strictEqual(Djen.prazo({texto: 'Intimem-se. Prazo: 10 dias.', documento: 'DESPACHO/DECISÃO'}).descricao, 'DESPACHO/DECISÃO');
});
ok('situação sugerida é conservadora', () => {
  assert.strictEqual(Djen.situacao(itAto), null, '"sob pena de suspensão" não é suspensão');
  assert.strictEqual(Djen.situacao({texto: 'Defiro a pesquisa via SISBAJUD.'}), null, 'pesquisa de bens não é sugerida (texto-padrão erra)');
  assert.strictEqual(Djen.situacao({texto: 'O executado apresentou impugnação no evento 61.'}), 'Embargos/impugnação em andamento');
  assert.strictEqual(Djen.situacao({texto: 'Intime-se para apresentar impugnação no prazo legal.'}), null);
  assert.strictEqual(Djen.situacao({texto: 'Suspendo a execução nos termos do art. 921, III, do CPC.'}), 'Suspenso (execução frustrada)');
});
ok('dados de cadastro', () => {
  const vazio = Djen.normalizarItem(bruto(9, '2026-08-03', '00000011120268240001', {texto: 'Processo distribuído.', tipoComunicacao: 'Lista de distribuição', nomeClasse: ''}));
  const d = Djen.dadosCadastro([vazio, itAto]);
  assert.deepStrictEqual(d, {numero: '0000001-11.2026.8.24.0001', partes: 'ESCOLA FICTICIA LTDA x FULANO DE TAL', ativo: 'ESCOLA FICTICIA LTDA', passivo: 'FULANO DE TAL', origem: 'execucao', orgao: '1ª Vara Cível da Comarca de Teste (TJSC)', classe: 'EXECUÇÃO DE TÍTULO EXTRAJUDICIAL'});
});

// ---------- busca (fetch simulado) ----------
const resp = (status, corpo, headers) => ({status, ok: status >= 200 && status < 300, json: async () => corpo, headers: {get: (k) => (headers || {})[k]}});

ok('audiência: designação, redesignação, cancelamento e datas passadas', () => {
  const a1 = Djen.audiencia({data: '2026-12-02', texto: Djen.textoPlano('Designo audiência de conciliação para o dia 10/02/2027, às 14h30min, a ser realizada por videoconferência pelo <a href="https://teams.microsoft.com/l/meetup-join/abc">link</a>. Intimem-se.')});
  assert.deepStrictEqual([a1.data, a1.hora, a1.tipo, a1.modalidade, a1.link, a1.redesignada, a1.cancelada],
    ['2027-02-10', '14:30', 'conciliacao', 'virtual', 'https://teams.microsoft.com/l/meetup-join/abc', false, false]);
  const a2 = Djen.audiencia({data: '2026-12-02', texto: 'Fica redesignada a audiência de instrução e julgamento para o dia 3 de março de 2027, às 9 horas, na Sala 2 do Fórum.'});
  assert.deepStrictEqual([a2.data, a2.hora, a2.tipo, a2.modalidade, a2.local, a2.redesignada], ['2027-03-03', '09:00', 'instrucao', 'presencial', 'Sala 2 do Fórum', true]);
  const a3 = Djen.audiencia({data: '2026-12-02', texto: 'AUDIÊNCIA DESIGNADA Data: 15/01/2027 Hora: 13:45 Tipo: Conciliação Local: CEJUSC'});
  assert.deepStrictEqual([a3.data, a3.hora, a3.tipo, a3.local], ['2027-01-15', '13:45', 'conciliacao', 'CEJUSC']);
  const a4 = Djen.audiencia({data: '2026-12-02', texto: 'Cancelo a audiência anteriormente designada. Intimem-se.'});
  assert.strictEqual(a4.cancelada, true);
  assert.strictEqual(Djen.audiencia({data: '2026-12-02', texto: 'Na audiência realizada em 10/11/2026 as partes não fizeram acordo.'}), null);
  assert.strictEqual(Djen.audiencia({data: '2026-12-02', texto: 'Intime-se a parte para pagar em 15 dias.'}), null);
});

(async () => {
  // paginação: 150 itens em 2 páginas
  const todos = Array.from({length: 150}, (_, i) => bruto(i + 1, '2026-12-01', 'P'));
  const pedidas = [];
  const r = await Djen.buscar({oab: '1', uf: 'SC', inicio: 'a', fim: 'b'}, {fetchFn: async (u) => {
    const pg = Number(new URL(u).searchParams.get('pagina')); pedidas.push(pg);
    return resp(200, {count: 150, items: todos.slice((pg - 1) * 100, pg * 100)});
  }});
  assert.strictEqual(r.itens.length, 150); assert.deepStrictEqual(pedidas, [1, 2]);
  console.log('ok paginação');

  // 429 com Retry-After, depois sucesso
  let n = 0; const esperas = [], avisos = [];
  const r2 = await Djen.buscar({oab: '1', uf: 'SC', inicio: 'a', fim: 'b'}, {
    fetchFn: async () => (++n === 1 ? resp(429, {}, {'Retry-After': '5'}) : resp(200, {count: 1, items: [bruto(9, '2026-12-01', 'P')]})),
    esperarFn: async (ms) => esperas.push(ms), aviso: (t) => avisos.push(t)});
  assert.strictEqual(r2.itens.length, 1); assert.deepStrictEqual(esperas, [5000]); assert.ok(/Limite/.test(avisos[0]));
  console.log('ok 429 espera e tenta de novo');

  // 429 persistente
  await assert.rejects(Djen.buscar({oab: '1', uf: 'SC', inicio: 'a', fim: 'b'}, {fetchFn: async () => resp(429, {}), esperarFn: async () => {}}), /limitou/);
  console.log('ok 429 persistente vira erro claro');

  // erro HTTP e falha de rede
  await assert.rejects(Djen.buscar({oab: '1', uf: 'SC', inicio: 'a', fim: 'b'}, {fetchFn: async () => resp(500, {})}), /erro 500/);
  await assert.rejects(Djen.buscar({oab: '1', uf: 'SC', inicio: 'a', fim: 'b'}, {fetchFn: async () => { throw new TypeError('Failed to fetch'); }}), /internet/);
  await assert.rejects(Djen.buscar({oab: '', uf: 'SC'}, {fetchFn: async () => resp(200, {})}), /OAB/);
  console.log('ok erros');

  console.log('todos os testes ok');
})().catch((e) => { console.error('FALHOU', e); process.exit(1); });
