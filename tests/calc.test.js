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
console.log('todos os testes ok');
