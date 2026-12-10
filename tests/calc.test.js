const C = require('../calc.js');
const assert = require('assert');
// 1) Sem índice, deve reproduzir a fórmula da instituição (multa 2% + juros 1% a.m. pro rata)
const casos = [['2020-03-16',922,1104.86],['2020-04-15',922,1095.64],['2020-08-17',922,1057.53],['2020-12-15',922,1020.65]];
const p1 = {criterio:{indices:[{indice:'NENHUM',desde:''}],juros:1,multa:2}, parcelas:casos.map(([v,val],i)=>({id:i,vencimento:v,valor:val}))};
const r1 = C.calcular(p1,'2021-09-02',{});
r1.linhas.forEach((l,i)=>assert.strictEqual(l.total,casos[i][2], 'linha '+i+' '+l.total));
assert.strictEqual(r1.totais.debito, 4278.68);
const r1b = C.calcular({criterio:{indices:[],juros:1,multa:2},parcelas:[{vencimento:'2025-08-06',valor:1305.28}]},'2026-07-16',{});
assert.strictEqual(r1b.totais.debito,1481.06);
console.log('ok reproduz instituição');

// 2) Correção com troca de índice: INPC até 2024-08, IPCA desde 2024-09
const idx = {INPC:{'2024-07':1,'2024-08':1}, IPCA:{'2024-09':2,'2024-10':2}};
const regras=[{indice:'INPC',desde:''},{indice:'IPCA',desde:'2024-09'}];
const f = C.fator('2024-07-10','2024-11-05',regras,idx);
assert.ok(Math.abs(f.fator - 1.01*1.01*1.02*1.02) < 1e-12); assert.strictEqual(f.faltantes.length,0);
const f2 = C.fator('2024-07-10','2024-12-05',regras,idx); assert.deepStrictEqual(f2.faltantes,['IPCA 11/2024']);
console.log('ok troca de índice');

// 3) Juros sobre principal corrigido; multa sobre principal corrigido
const p3={criterio:{indices:regras,juros:1,multa:2},parcelas:[{vencimento:'2024-07-10',valor:1000}]};
const r3=C.calcular(p3,'2024-11-09',idx); const fc=1.01*1.01*1.02*1.02, d=C.days('2024-07-10','2024-11-09');
const L=r3.linhas[0];
assert.strictEqual(L.principal, C.r2(1000*fc)); assert.strictEqual(L.juros, C.r2(1000*fc*0.01*d/30)); assert.strictEqual(L.multa, C.r2(20*fc));
console.log('ok juros/multa sobre corrigido', L);

// 4) Pagamento: imputa juros, depois multa, depois principal; sem índice para conferir à mão
const p4={criterio:{indices:[],juros:1,multa:2},parcelas:[{vencimento:'2025-01-01',valor:1000}],pagamentos:[{data:'2025-01-31',valor:530}]};
// em 30 dias: juros 10, multa 20, principal recebe 500 -> saldo 500. Depois +30 dias: juros 5 em cima de 500.
const r4=C.calcular(p4,'2025-03-02',{});
assert.deepStrictEqual([r4.imputacoes[0].juros,r4.imputacoes[0].multa,r4.imputacoes[0].principal],[10,20,500]);
assert.strictEqual(r4.linhas[0].principal,500); assert.strictEqual(r4.linhas[0].juros, C.r2(500*0.01*30/30)); assert.strictEqual(r4.linhas[0].multa,0);
// 5) Acréscimos sobre o débito, sem cascata
const p5={...p3,acrescimos:[{descricao:'Multa art. 523',percentual:10},{descricao:'Honorários art. 523',percentual:10}]};
const r5=C.calcular(p5,'2024-11-09',idx);
assert.strictEqual(r5.acrescimos[0].base,r5.totais.debito); assert.strictEqual(r5.totais.acrescimos, C.r2(2*C.r2(r5.totais.debito*0.1)));
// 6) Despesa só corrigida
const r6=C.calcular({...p3,despesas:[{data:'2024-09-15',valor:100}]},'2024-11-09',idx);
assert.strictEqual(r6.despesas[0].corrigido, C.r2(100*1.02*1.02));
// 7) Juros pela Selic deduzido o IPCA (art. 406 CC): antes de 08/2024 calcula Selic/IPCA do mês;
//    desde 08/2024 usa a Taxa Legal publicada; pro rata pelos dias do mês; piso zero.
{
  const ix = {SELIC:{'2024-06':0.79,'2024-07':0.91,'2024-08':0.87}, IPCA:{'2024-06':0.21,'2024-07':0.38,'2024-08':-0.02,'2024-09':0.44}, TLEGAL:{'2024-08':0.605306}};
  const t6 = (1.0079/1.0021-1)*100, t7 = (1.0091/1.0038-1)*100;
  const tm = C.taxaLegalMes('2024-06', ix); assert.strictEqual(tm.origem,'SELIC-IPCA'); assert.ok(Math.abs(tm.taxa-t6)<1e-6);
  assert.deepStrictEqual(C.taxaLegalMes('2024-08', ix), {taxa:0.605306, origem:'TLEGAL'});
  assert.strictEqual(C.taxaLegalMes('2024-05', {SELIC:{'2024-05':0.3},IPCA:{'2024-05':0.5}}).taxa, 0); // piso zero
  assert.strictEqual(C.taxaLegalMes('2024-09', ix), null); // sem Selic nem taxa legal
  // sem correção, para conferir à mão: 16/30 de junho + julho inteiro + agosto inteiro
  const ps = {criterio:{indices:[],jurosTipo:'selic',juros:'',multa:0}, parcelas:[{vencimento:'2024-06-15',valor:1000}]};
  const rs = C.calcular(ps,'2024-09-01',ix);
  assert.strictEqual(rs.linhas[0].juros, C.r2(1000*(t6*16/30 + t7 + 0.605306)/100));
  assert.strictEqual(rs.jurosTipo,'selic'); assert.deepStrictEqual(rs.jurosMeses.map((x)=>x.m),['2024-06','2024-07','2024-08']);
  assert.strictEqual(rs.avisos.length,0);
  // meio mês: 15 dias de agosto (31 dias)
  const rh = C.calcular({...ps,parcelas:[{vencimento:'2024-08-01',valor:1000}]},'2024-08-16',ix);
  assert.strictEqual(rh.linhas[0].juros, C.r2(1000*0.605306/100*15/31));
  // sobre o principal corrigido pelo IPCA
  const rc = C.calcular({...ps,criterio:{...ps.criterio,indices:[{indice:'IPCA',desde:''}]}},'2024-09-01',ix);
  const fIP = 1.0021*1.0038*0.9998;
  assert.strictEqual(rc.linhas[0].principal, C.r2(1000*fIP));
  assert.strictEqual(rc.linhas[0].juros, C.r2(1000*fIP*(t6*16/30 + t7 + 0.605306)/100));
  // mês sem taxa: aviso e sem juros naquele mês
  const ra = C.calcular(ps,'2024-10-01',ix);
  assert.ok(ra.observacoes.some((a)=>a.includes('09/2024'))); assert.strictEqual(ra.avisos.length,0);
  assert.strictEqual(ra.linhas[0].juros, rs.linhas[0].juros);
  // modo fixo continua igual (juros informado é ignorado só no modo selic)
  assert.strictEqual(C.calcular({...ps,criterio:{indices:[],juros:1,multa:0}},'2024-09-01',ix).jurosTipo,'fixo');
  console.log('ok juros pela Selic');
}
// 8) Art. 523 por executado: incide só se o prazo dele terminou antes da data do cálculo;
//    base = débito na data do cálculo; mesma rubrica para dois executados gera aviso.
{
  const base = {criterio:{indices:[],juros:1,multa:0}, parcelas:[{vencimento:'2025-01-01',valor:1000}]};
  const ac = [
    {descricao:'Multa do art. 523', percentual:10, executado:'FULANO', desde:'2025-03-10'},
    {descricao:'Multa do art. 523', percentual:10, executado:'BELTRANA', desde:'2025-06-20'},
    {descricao:'Honorários de sucumbência', percentual:10},
  ];
  const r = C.calcular({...base, acrescimos:ac}, '2025-05-01', {});
  assert.deepStrictEqual(r.acrescimos.map((a)=>a.executado||'-'), ['FULANO','-']);
  assert.strictEqual(r.acrescimos[0].base, r.totais.debito);
  assert.strictEqual(r.acrescimos[0].valor, C.r2(r.totais.debito*0.1));
  assert.strictEqual(r.acrescimosNaoIncidentes.length, 1);
  assert.ok(r.avisos.some((a)=>a.includes('BELTRANA') && a.includes('20/06/2025')));
  assert.ok(!r.avisos.some((a)=>a.includes('duplicidade')));
  // prazo terminando no próprio dia do cálculo ainda não incide
  assert.strictEqual(C.calcular({...base, acrescimos:[ac[0]]}, '2025-03-10', {}).acrescimos.length, 0);
  // regra antiga (critério sem versão = cálculos salvos antes da v2): cada linha soma
  const r2_ = C.calcular({...base, acrescimos:ac}, '2025-07-01', {});
  assert.strictEqual(r2_.acrescimos.length, 3);
  assert.ok(r.avisos.some((a)=>a.includes('BELTRANA')));
  assert.strictEqual(r2_.versao, 1);
  console.log('ok art. 523 por executado (regra antiga, reimpressão)');
}

// ---------- versão 2 do critério ----------
const V2 = (c) => ({versao:2, indices:[], juros:1, multa:0, ...c});

// 9) Juros "Selic deduzida a atualização monetária": deduz o índice de correção vigente no mês
{
  const ix = {SELIC:{'2024-06':0.79,'2024-07':0.91,'2024-08':0.87,'2024-09':0.84}, IPCA:{'2024-06':0.21,'2024-07':0.38,'2024-08':-0.02,'2024-09':0.44},
    INPC:{'2024-06':0.25,'2024-07':0.26,'2024-08':-0.14,'2024-09':0.48}, TLEGAL:{'2024-08':0.605306,'2024-09':0.5}};
  const regras = [{indice:'INPC',desde:''},{indice:'IPCA',desde:'2024-08'}];
  const q = (s,i) => ((1+s/100)/(1+i/100)-1)*100;
  // INPC em 06 e 07, IPCA desde 08: cada mês deduz o índice da correção daquele mês
  const t7 = C.taxaJurosMes('2024-07','selic-correcao',regras,ix,'zerar');
  assert.strictEqual(t7.indice,'INPC'); assert.ok(Math.abs(t7.taxa-q(0.91,0.26))<1e-6);
  const t8 = C.taxaJurosMes('2024-08','selic-correcao',regras,ix,'zerar');
  assert.strictEqual(t8.indice,'IPCA'); assert.ok(Math.abs(t8.taxa-q(0.87,-0.02))<1e-6); // não usa a Taxa Legal
  // sem correção: Selic sem dedução
  assert.strictEqual(C.taxaJurosMes('2024-07','selic-correcao',[{indice:'NENHUM',desde:''}],ix,'zerar').taxa, 0.91);
  // mês negativo: zerar (padrão) ou manter
  const ixn = {SELIC:{'2024-05':0.3}, IPCA:{'2024-05':0.5}};
  assert.strictEqual(C.taxaJurosMes('2024-05','selic-correcao',[{indice:'IPCA',desde:''}],ixn,'zerar').taxa, 0);
  assert.ok(Math.abs(C.taxaJurosMes('2024-05','selic-correcao',[{indice:'IPCA',desde:''}],ixn,'manter').taxa - q(0.3,0.5))<1e-6);
  // Taxa Legal oficial: desde 08/2024 a série do BCB; antes, a fórmula com o índice da correção
  assert.deepStrictEqual(C.taxaJurosMes('2024-08','taxa-legal',regras,ix,'zerar'), {taxa:0.605306, origem:'TLEGAL'});
  const tl7 = C.taxaJurosMes('2024-07','taxa-legal',regras,ix,'zerar'); assert.strictEqual(tl7.origem,'SELIC-ANTES-TL'); assert.strictEqual(tl7.indice,'INPC');
  // cálculo completo, sem correção para conferir à mão: 16/30 de junho + julho + agosto + setembro
  const p = {criterio:V2({indices:[{indice:'NENHUM',desde:''}], jurosTipo:'selic-correcao'}), parcelas:[{vencimento:'2024-06-15',valor:1000}]};
  const r = C.calcular(p,'2024-10-01',ix);
  assert.strictEqual(r.linhas[0].juros, C.r2(1000*(0.79*16/30+0.91+0.87+0.84)/100));
  // mês sem Selic divulgada: sem juros, observação na memória (não aviso de tela)
  const ra = C.calcular(p,'2024-11-01',ix);
  assert.strictEqual(ra.linhas[0].juros, r.linhas[0].juros);
  assert.ok(ra.observacoes.some((o)=>o.includes('Selic de 10/2024'))); assert.strictEqual(ra.avisos.length,0);
  // índice de correção do mês ainda não divulgado: idem
  const rb = C.calcular({...p,criterio:V2({indices:[{indice:'IPCA',desde:''}],jurosTipo:'selic-correcao'})},'2024-10-01',{...ix,IPCA:{'2024-06':0.21,'2024-07':0.38,'2024-08':-0.02}});
  assert.ok(rb.observacoes.some((o)=>o.includes('IPCA de 09/2024')));
  // modo antigo 'selic' (reimpressão) continua igual
  const rl = C.calcular({...p,criterio:{indices:[],jurosTipo:'selic',juros:'',multa:0}},'2024-09-01',ix);
  assert.strictEqual(rl.linhas[0].juros, C.r2(1000*(q(0.79,0.21)*16/30 + q(0.91,0.38) + 0.605306)/100));
  console.log('ok juros Selic deduzida a correção / Taxa Legal / negativo');
}

// 10) Art. 523 v2: uma rubrica por descrição, contada uma vez; executados com data; em discussão
{
  const base = {criterio:V2({}), parcelas:[{vencimento:'2025-01-01',valor:1000}]};
  const ac = [
    {descricao:'Multa do art. 523', percentual:10, executado:'FULANO', desde:'2025-03-10'},
    {descricao:'Multa do art. 523', percentual:10, executado:'BELTRANA', desde:'2025-06-20'},
    {descricao:'Honorários do art. 523', percentual:10, executado:'FULANO', desde:'2025-03-10', status:'discussao', motivo:'impugnação, evento 9'},
  ];
  const r = C.calcular({...base, acrescimos:ac}, '2025-07-01', {});
  assert.strictEqual(r.acrescimos.length, 1); // multa uma vez; honorários em discussão
  assert.strictEqual(r.acrescimos[0].valor, C.r2(r.totais.debito*0.1));
  assert.deepStrictEqual(r.acrescimos[0].executados.map((e)=>e.situacao), ['responde','responde']);
  assert.strictEqual(r.totais.acrescimos, r.acrescimos[0].valor);
  assert.strictEqual(r.acrescimosExcluidos.length, 1); assert.strictEqual(r.acrescimosExcluidos[0].executados[0].situacao, 'discussao');
  assert.ok(!r.avisos.some((a)=>a.includes('duplicidade')));
  // antes do prazo de BELTRANA: a multa entra (FULANO responde), BELTRANA marcada como prazo aberto
  const r1 = C.calcular({...base, acrescimos:ac}, '2025-05-01', {});
  assert.deepStrictEqual(r1.acrescimos[0].executados.map((e)=>e.situacao), ['responde','prazo-aberto']);
  // antes de todos os prazos: nada incide
  const r0 = C.calcular({...base, acrescimos:ac}, '2025-03-10', {});
  assert.strictEqual(r0.acrescimos.length, 0); assert.strictEqual(r0.totais.acrescimos, 0);
  console.log('ok art. 523 v2 (uma vez, por executado, em discussão)');
}

// 11) Honorários fixados em decisão: base débito, valor da causa (corrigido + juros opcionais), valor fixo
{
  const ix = {IPCA:{'2025-01':1,'2025-02':1,'2025-03':1}};
  const base = {criterio:V2({indices:[{indice:'IPCA',desde:''}],juros:1}), parcelas:[{vencimento:'2025-01-01',valor:1000}]};
  const hon = [
    {descricao:'Honorários da sentença', percentual:10, base:'debito', fonte:'Sentença, evento 50', devedores:'A, B'},
    {descricao:'Honorários art. 701', percentual:5, base:'causa', valorCausa:2000, dataAjuizamento:'2025-01-15', jurosDesde:'2025-02-01'},
    {descricao:'Honorários fixos', base:'fixo', valorFixo:300, dataFixo:'2025-02-10'},
    {descricao:'Honorários fixos sem data', base:'fixo', valorFixo:100},
  ];
  const r = C.calcular({...base, honorarios:hon}, '2025-04-01', ix);
  const [h1,h2,h3,h4] = r.honorarios;
  assert.strictEqual(h1.valor, C.r2(r.totais.debito*0.1)); assert.strictEqual(h1.devedores,'A, B');
  const f3 = 1.01**3, corr = C.r2(2000*f3), dj = C.days('2025-02-01','2025-04-01');
  assert.strictEqual(h2.corrigido, corr); assert.strictEqual(h2.juros, C.r2(corr*0.01*dj/30));
  assert.strictEqual(h2.valor, C.r2((corr + C.r2(corr*0.01*dj/30))*0.05));
  assert.strictEqual(h3.valor, C.r2(300*1.01*1.01)); assert.strictEqual(h4.valor, 100);
  assert.strictEqual(r.totais.honorarios, C.r2(h1.valor+h2.valor+h3.valor+h4.valor));
  assert.strictEqual(r.totais.total, C.r2(r.totais.debito + r.totais.honorarios));
  console.log('ok honorários fixados em decisão');
}

// 12) Despesas: evento e ordem por data
{
  const r = C.calcular({criterio:V2({}), parcelas:[{vencimento:'2025-01-01',valor:100}], despesas:[{data:'2025-03-01',valor:50,evento:'evento 7'},{data:'2025-02-01',valor:20,evento:'guia 1'}]}, '2025-04-01', {});
  assert.deepStrictEqual(r.despesas.map((d)=>d.evento), ['guia 1','evento 7']);
  console.log('ok despesas com evento, por data');
}

// 13) Guias de custas coladas do eproc (texto fictício no formato do TJSC) e formato com duas datas
{
  const tjsc = 'Nr Guia\tData\tTipo de guia\tSituação\tValor\tItens\tForma de pagamento\tMemória de cálculo\tAções\n' +
    '1111111\t07/05/2024\tCustas Iniciais\tBaixado\tR$ 36,27\t\nItens da guia\nPagamentos\t\nDetalhes\n[Imprimir](https://exemplo.invalid/x?idGuia=1111111&hash=0a1b45095918a27976ee3ba3c9ba4796)\n' +
    '22222222\t10/07/2024\tDiligência\tBaixado\tR$ 1.016,55\t\nItens da guia\nPagamentos\t\nDetalhes\n[Imprimir](https://exemplo.invalid/x?idGuia=22222222&hash=577a39da6d6c8df55dff088e7afeb4f4)\n' +
    '3333333\t25/06/2025\tCustas Iniciais\tCancelada\tR$ 16,53\t\nItens da guia\n';
  const r = C.lerGuias(tjsc);
  assert.deepStrictEqual(r.guias.map((g) => [g.guia, g.data, g.descricao, g.paga, g.valor]),
    [['1111111', '2024-05-07', 'Custas Iniciais', true, 36.27], ['22222222', '2024-07-10', 'Diligência', true, 1016.55], ['3333333', '2025-06-25', 'Custas Iniciais', false, 16.53]]);
  assert.strictEqual(r.total, 1069.35);
  const dois = C.lerGuias('Guia\tEmissão\tPagamento\tDescrição\tValor\tSituação\n123456789\t02/02/2025\t05/02/2025\tTaxa judiciária\tR$ 120,00\tPaga\n987654321\t03/03/2025\t\tDiligência\tR$ 45,10\tPendente\n');
  assert.deepStrictEqual(dois.guias.map((g) => [g.guia, g.data, g.paga, g.valor]), [['123456789', '2025-02-05', true, 120], ['987654321', '2025-03-03', false, 45.1]]);
  assert.strictEqual(C.lerGuias('sem guias aqui').guias.length, 0);
  // sem o item "Pagamentos" aberto: só a emissão (pagamento vazio)
  assert.deepStrictEqual([r.guias[0].emissao, r.guias[0].pagamento], ['2024-05-07', '']);
  // com o item "Pagamentos" aberto: a data do pagamento vem de dentro da guia e passa a ser a data usada
  const aberto = C.lerGuias('Nr Guia\tData\tTipo de guia\tSituação\tValor\n' +
    '1111111\t07/05/2024\tCustas Iniciais\tBaixado\tR$ 36,27\t\nItens da guia\nPagamentos\t\nData do pagamento\tValor pago\tForma\n13/05/2024\tR$ 36,27\tBoleto\nDetalhes\n' +
    '2222222\t10/07/2024\tCustas Iniciais\tBaixado\tR$ 16,55\t\nItens da guia\nPagamentos\t\nDetalhes\n');
  assert.deepStrictEqual(aberto.guias.map((g) => [g.guia, g.emissao, g.pagamento, g.data, g.valor]),
    [['1111111', '2024-05-07', '2024-05-13', '2024-05-13', 36.27], ['2222222', '2024-07-10', '', '2024-07-10', 16.55]]);
  console.log('ok leitura de guias de custas');
}
// regra geral (título sem critério): Selic deduzida a correção até 29/08/2024, Taxa Legal desde 30/08/2024 (índices fictícios)
{
  const ix = {IPCA: {'2024-07': 0.38, '2024-08': -0.02, '2024-09': 0.44}, SELIC: {'2024-07': 0.91, '2024-08': 0.87, '2024-09': 0.84},
    TLEGAL: {'2024-08': 0.605306, '2024-09': 0.6}};
  const proc = (tipo, venc) => ({criterio: {versao: 2, indices: [{indice: 'IPCA', desde: ''}], jurosTipo: tipo, jurosNegativo: 'zerar', multa: 0},
    parcelas: [{vencimento: venc, valor: 1000}]});
  const antesJul = (1.0091 / 1.0038 - 1) * 100, antesAgo = (1.0087 / 0.9998 - 1) * 100;
  const r = C.calcular(proc('regra-geral', '2024-07-15'), '2024-10-01', ix);
  const esperado = antesJul * 17 / 31 + antesAgo * 29 / 31 + 0.605306 * 2 / 31 + 0.6;
  assert.ok(Math.abs(r.linhas[0].taxaJurosAcum - esperado) < 1e-4, r.linhas[0].taxaJurosAcum + ' x ' + esperado);
  const ago = r.jurosMeses.find((x) => x.m === '2024-08');
  assert.strictEqual(ago.origem, 'TRANSICAO'); assert.strictEqual(ago.tl, 0.605306);
  assert.ok(Math.abs(ago.taxa - (antesAgo * 29 + 0.605306 * 2) / 31) < 1e-5);
  assert.strictEqual(r.jurosMeses.find((x) => x.m === '2024-07').origem, 'SELIC-ANTES-LEI');
  assert.strictEqual(r.jurosMeses.find((x) => x.m === '2024-09').origem, 'TLEGAL');
  // vencida em 30/08/2024: só Taxa Legal
  const r2 = C.calcular(proc('regra-geral', '2024-08-30'), '2024-10-01', ix);
  assert.ok(Math.abs(r2.linhas[0].taxaJurosAcum - (0.605306 * 2 / 31 + 0.6)) < 1e-4, r2.linhas[0].taxaJurosAcum);
  // a modalidade 'taxa-legal' continua igual (agosto inteiro pela Taxa Legal)
  const r3 = C.calcular(proc('taxa-legal', '2024-07-15'), '2024-10-01', ix);
  assert.ok(Math.abs(r3.linhas[0].taxaJurosAcum - (antesJul * 17 / 31 + 0.605306 + 0.6)) < 1e-4, r3.linhas[0].taxaJurosAcum);
  // falta a Taxa Legal de agosto: mês sem juros, com observação
  const r4 = C.calcular(proc('regra-geral', '2024-07-15'), '2024-10-01', {...ix, TLEGAL: {'2024-09': 0.6}});
  assert.ok(r4.observacoes.some((o) => /Taxa Legal de 08\/2024/.test(o)), r4.observacoes);
  console.log('ok juros pela regra geral (Lei 14.905/2024)');
}
console.log('todos os testes ok');
