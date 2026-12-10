const C=require('../calc.js'); const assert=require('assert');
const rows=[['7684162','6/2017/1','10/06/2017','592,00','682,54'],['7684163','7/2017/1','10/07/2017','592,00','676,50'],['7684164','8/2017/1','10/08/2017','592,00','670,26'],['7684165','9/2017/1','10/09/2017','592,00','664,02'],['7684166','10/2017/1','10/10/2017','592,00','657,98'],['7684167','11/2017/1','10/11/2017','592,00','651,74'],['7684168','12/2017/1','10/12/2017','592,00','645,71'],['8386281','1/2017/1','10/05/2017','184,00','214,08']];
const head='Impresso em 06/07/2018 10:00\nALUNO = 4952\nVENCIMENTO = DE 01/01/2015 ATE 06/07/2018\nU.E. = ESCOLA EXEMPLO\nDocumento Nome Nome do Resp. Telefone Vencimento Vl. Líquido Vl. Corrigido\n';
const foot='Total em: Cód.: 4952 Acumulado: Líq.: 4.328,00 Corrig.: 4.862,83 Aluno: Liq.: 4.32 Corrig.: 4.862,83\nTotal de Títulos a receber no período: 8\nTotal Geral do período Líquido: 4.328,00\nTotal Geral do período Corrigido: 4.862,83\n';
const variantes={
 umaLinha: rows.map(r=>`${r[0]} ALUNA EXEMPLO DA SILVA (4952) - INFANTIL II A ${r[1]} RESPONSAVEL EXEMPLO ${r[2]} ${r[3]} ${r[4]}`).join('\n'),
 quebrada: rows.map((r,i)=>i%2?`${r[0]} ALUNA EXEMPLO DA SILVA (4952) -\nRESPONSAVEL EXEMPLO ${r[2]}\n${r[3]} ${r[4]}\nINFANTIL II A ${r[1]}`:`${r[0]} ALUNA EXEMPLO DA SILVA (4952) - RESPONSAVEL EXEMPLO ${r[2]} ${r[3]} ${r[4]}\nINFANTIL II A ${r[1]}`).join('\n'),
 tabs: rows.map(r=>`${r[0]}\tALUNA EXEMPLO DA SILVA (4952) -\tRESPONSAVEL EXEMPLO\t\t${r[2]}\t${r[3]}\t${r[4]}\n\tINFANTIL II A ${r[1]}`).join('\n'),
};
for(const [k,v] of Object.entries(variantes)){
  const r=C.lerRelatorio(head+v+'\n'+foot);
  assert.strictEqual(r.parcelas.length,8,k); assert.strictEqual(r.totalRelatorio,4328); assert.strictEqual(r.qtdRelatorio,8);
  r.parcelas.forEach((p,i)=>{assert.strictEqual(p.doc,rows[i][0],k+i); assert.strictEqual(p.descricao,'Parcela '+rows[i][1],k+i); assert.strictEqual(p.valor,+rows[i][3].replace(',','.'))});
  console.log('ok',k, r.parcelas.reduce((s,p)=>s+p.valor,0));
}
// relatório do primeiro exemplo (nome com (100000) e ALUNO = 100000 no cabeçalho)
const r2=C.lerRelatorio('ALUNO = 100000\nVENCIMENTO = DE 01/01/2020 ATE 31/08/2021\n1234567 ALUNO EXEMPLO (100000) - EM RESPONSAVEL EXEMPLO 16/03/2020 922,00 1.104,86\n1 SERIE 2 3/2020/1\n1234568 ALUNO EXEMPLO (100000) - EM RESPONSAVEL EXEMPLO 15/04/2020 922,00 1.095,64\n1 SERIE 2 4/2020/1');
assert.deepStrictEqual(r2.parcelas.map(p=>p.doc),['1234567','1234568']); console.log(r2.parcelas);
// ruído de OCR e diagnóstico
const ruido=C.lerRelatorio("7684162 ALUNA EXEMPLO (4952) - RESPONSAVEL EXEMPLO 10 /06/2017 592,00' 682,54\nINFANTIL II A 6/2017/1\n7684166 ALUNA EXEMPLO (4952) - RESPONSAVEL EXEMPLO 10/10/2017 R$ 592.00 657,98\nINFANTIL II A 10/2017/1\n7684199 ALUNA EXEMPLO (4952) - sem data aqui\n");
assert.deepStrictEqual(ruido.parcelas.map(p=>[p.doc,p.vencimento,p.valor,p.descricao]),[['7684162','2017-06-10',592,'Parcela 6/2017/1'],['7684166','2017-10-10',592,'Parcela 10/2017/1']]);
assert.strictEqual(ruido.problemas[0].doc,'7684199'); console.log('ok ruído + diagnóstico');
const real=C.lerRelatorio(require('fs').readFileSync(require('path').join(__dirname,'fixtures','relatorio-ocr.txt'),'utf8'));
assert.strictEqual(real.parcelas.length,8); assert.strictEqual(real.totalRelatorio,4328); console.log('ok texto real');
// linha de total/subtotal sem número de documento não vira parcela (10/12/2026, dados fictícios)
const semDoc=C.lerRelatorio('NOME DO ALUNO\n10/01/2024 500,00 520,00\n10/02/2024 500,00 515,00\nSubtotal do aluno 31/12/2024 1.000,00\nTOTAL 31/12/2024 1.000,00 1.035,00\nTotal: 1.000,00');
assert.deepStrictEqual(semDoc.parcelas.map(p=>[p.vencimento,p.valor]),[['2024-01-10',500],['2024-02-10',500]]);
const comDoc=C.lerRelatorio('1234567 ALUNO FICTICIO 10/01/2024 500,00 520,00\n1234568 ALUNO FICTICIO 10/02/2024 500,00 515,00\nTotal do aluno 31/12/2024 1.000,00 1.035,00\nTotal: 1.000,00');
assert.deepStrictEqual(comDoc.parcelas.map(p=>[p.doc,p.valor]),[['1234567',500],['1234568',500]]); console.log('ok linha de total ignorada');
// linha "Total" simples serve para conferir a soma (10/12/2026, dados fictícios)
assert.strictEqual(semDoc.totalRelatorio, 1000);   // última linha "Total: 1.000,00"
assert.strictEqual(comDoc.totalRelatorio, 1000);
const naoBate=C.lerRelatorio('10/01/2024 500,00\n10/02/2024 500,00\nTOTAL 31/12/2024 1.500,00 1.560,00');
assert.strictEqual(naoBate.totalRelatorio, 1500); assert.strictEqual(naoBate.parcelas.length, 2);
const semTotal=C.lerRelatorio('10/01/2024 500,00\n10/02/2024 500,00');
assert.strictEqual(semTotal.totalRelatorio, null);
const comGeral=C.lerRelatorio('1234567 ALUNO FICTICIO 10/01/2024 500,00\nTotal Geral do período Líquido: 500,00\nTotal: 999,99');
assert.strictEqual(comGeral.totalRelatorio, 500);  // o total geral do relatório continua tendo prioridade
console.log('ok total do relatório pela linha "Total"');
