// Testes do simulador de acordo, do PIX (BR Code) e do QR Code. Dados fictícios.
const assert = require('assert');
const C = require('../cobranca.js');
const ok = (nome, fn) => { fn(); console.log('ok', nome); };

ok('simulação parcelada e à vista', () => {
  const s = C.simular({base: '10.000,00', desconto: '20', entrada: '1000', n: 7, dataEntrada: '2027-01-10', primeira: '2027-01-31'});
  assert.deepStrictEqual([s.total, s.economia, s.entrada, s.parcela, s.ultima], [8000, 2000, 1000, 1000, 1000]);
  assert.strictEqual(s.parcelas.length, 8);
  assert.deepStrictEqual(s.parcelas.slice(1, 3).map((x) => x.venc), ['2027-01-31', '2027-02-28']);
  const t = C.simular({base: 1000, desconto: 0, entrada: 0, n: 3, primeira: '2027-02-01'});
  assert.deepStrictEqual([t.parcela, t.ultima], [333.33, 333.34]);
  const v = C.simular({base: 5000, desconto: '30', n: 0, dataEntrada: '2027-01-05'});
  assert.ok(v.aVista); assert.strictEqual(v.entrada, 3500); assert.strictEqual(v.parcelas.length, 1);
  assert.strictEqual(C.textoProposta(v), 'pagamento à vista de R$ 3.500,00 (desconto de 30%), até 05/01/2027');
  assert.ok(C.textoProposta(s).startsWith('total de R$ 8.000,00 (desconto de 20%), em entrada de R$ 1.000,00 até 10/01/2027 e 7 parcelas mensais de R$ 1.000,00'));
});

ok('limites do cliente', () => {
  const lim = {descVista: '30', descParcelado: '15', maxParcelas: '6', entradaMin: '20'};
  assert.deepStrictEqual(C.conferirLimites(C.simular({base: 1000, desconto: 30, n: 0}), lim), []);
  assert.strictEqual(C.conferirLimites(C.simular({base: 1000, desconto: 31, n: 0}), lim).length, 1);
  const av = C.conferirLimites(C.simular({base: 1000, desconto: 20, entrada: 100, n: 10, primeira: '2027-01-01'}), lim);
  assert.strictEqual(av.length, 3, av.join(' | '));
  assert.deepStrictEqual(C.conferirLimites(C.simular({base: 1000, desconto: 50, n: 0}), {}), []); // sem limites cadastrados
});

ok('mensagem', () => {
  const m = C.mensagem('Olá, {nome}. Débito: {debito}. {pix_texto}\nFim', {nome: 'Fulano', debito: 'R$ 1,00'});
  assert.strictEqual(m, 'Olá, Fulano. Débito: R$ 1,00.\nFim');
});

ok('PIX: CRC e BR Code', () => {
  // exemplo do manual do BR Code (Banco Central)
  const ex = '00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***6304';
  assert.strictEqual(C.crc16(ex), '1D3D');
  const p = C.pix({chave: '123e4567-e12b-12d1-a456-426655440000', nome: 'Fulano de Tal', cidade: 'Brasília', valor: 1234.5, txid: 'P0000001'});
  assert.strictEqual(p, (() => { const s = '000201' + '2658' + '0014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-426655440000' + '52040000' + '5303986' + '54071234.50' + '5802BR' + '5913FULANO DE TAL' + '6008BRASILIA' + '62120508P0000001' + '6304'; return s + C.crc16(s); })());
  assert.strictEqual(C.normalizarChave('(48) 99999-0000'), '+5548999990000');
  assert.strictEqual(C.normalizarChave('123.456.789-09'), '12345678909');
  assert.strictEqual(C.normalizarChave('Fulano@Exemplo.COM'), 'fulano@exemplo.com');
  assert.throws(() => C.pix({chave: ''}));
});

// ---------- leitor independente da matriz (como um leitor de QR faria) ----------
function gfMul(x, y) { let z = 0; for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11D); z ^= ((y >>> i) & 1) * x; } return z & 0xFF; }
const EXP = []; { let x = 1; for (let i = 0; i < 255; i++) { EXP.push(x); x = gfMul(x, 2); } }
function sindromesZeradas(bloco, nEcc) {
  for (let i = 0; i < nEcc; i++) { let s = 0; for (const b of bloco) s = gfMul(s, EXP[i]) ^ b; if (s) return false; }
  return true;
}
const ALINH = {1: [], 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30], 6: [6, 34], 7: [6, 22, 38], 8: [6, 24, 42], 9: [6, 26, 46], 10: [6, 28, 50], 11: [6, 30, 54], 14: [6, 26, 46, 66]}; // tabela da norma
const ECC_M = {1: [10, 1], 2: [16, 1], 3: [26, 1], 4: [18, 2], 5: [24, 2], 6: [16, 4], 7: [18, 4], 8: [22, 2, 2], 9: [22, 3, 2], 10: [26, 4, 1], 11: [30, 1, 4], 14: [24, 4, 5]}; // [ecc por bloco, blocos curtos, blocos longos]
function ler(q) {
  const n = q.tamanho, M = q.m, v = (n - 17) / 4;
  // formato (cópia 1) com BCH e máscara 0x5412
  let f = 0;
  for (let i = 0; i <= 5; i++) f |= (M[i][8] ? 1 : 0) << i;
  f |= (M[7][8] ? 1 : 0) << 6; f |= (M[8][8] ? 1 : 0) << 7; f |= (M[8][7] ? 1 : 0) << 8;
  for (let i = 9; i < 15; i++) f |= (M[8][14 - i] ? 1 : 0) << i;
  f ^= 0x5412;
  const ecl = f >>> 13, mask = (f >>> 10) & 7;
  let r = f >>> 10; for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
  assert.strictEqual(r & 0x3FF, f & 0x3FF, 'BCH do formato');
  assert.strictEqual(ecl, 0, 'correção M');
  // padrões fixos
  const reservado = Array.from({length: n}, () => new Array(n).fill(false));
  const res = (x, y) => { if (x >= 0 && y >= 0 && x < n && y < n) reservado[y][x] = true; };
  for (let i = 0; i < n; i++) { res(6, i); res(i, 6); }
  for (const [cx, cy] of [[3, 3], [n - 4, 3], [3, n - 4]]) for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) res(cx + dx, cy + dy);
  for (let i = 0; i < 9; i++) { res(8, i); res(i, 8); } for (let i = 0; i < 8; i++) { res(n - 1 - i, 8); res(8, n - 1 - i); }
  const al = ALINH[v]; assert.ok(al, 'versão sem tabela no teste: ' + v);
  al.forEach((ax, i) => al.forEach((ay, j) => { if ((i === 0 && j === 0) || (i === 0 && j === al.length - 1) || (i === al.length - 1 && j === 0)) return;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { res(ax + dx, ay + dy); assert.strictEqual(M[ay + dy][ax + dx], Math.max(Math.abs(dx), Math.abs(dy)) !== 1, 'alinhamento'); } }));
  if (v >= 7) {
    let vi = 0; for (let i = 0; i < 18; i++) { const a = n - 11 + i % 3, b = Math.floor(i / 3); vi |= (M[b][a] ? 1 : 0) << i; res(a, b); res(b, a); }
    assert.strictEqual(vi, {7: 0x07C94, 8: 0x085BC, 9: 0x09A99, 10: 0x0A4D3, 11: 0x0BBF6, 14: 0x0E60D}[v], 'informação de versão');
  }
  for (let i = 8; i < n - 8; i++) { assert.strictEqual(M[6][i], i % 2 === 0, 'temporização'); assert.strictEqual(M[i][6], i % 2 === 0, 'temporização'); }
  const COND = [(x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
    (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => x * y % 2 + x * y % 3 === 0,
    (x, y) => (x * y % 2 + x * y % 3) % 2 === 0, (x, y) => ((x + y) % 2 + x * y % 3) % 2 === 0];
  // leitura em zigue-zague
  const bits = [];
  for (let dir = n - 1; dir >= 1; dir -= 2) {
    if (dir === 6) dir = 5;
    for (let k = 0; k < n; k++) for (let j = 0; j < 2; j++) {
      const x = dir - j, y = ((dir + 1) & 2) === 0 ? n - 1 - k : k;
      if (!reservado[y][x]) bits.push(M[y][x] !== COND[mask](x, y) ? 1 : 0);
    }
  }
  const cw = []; for (let i = 0; i + 8 <= bits.length; i += 8) cw.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));
  // desintercalar e conferir Reed-Solomon
  const [ecc, curtos, longos = 0] = ECC_M[v], nb = curtos + longos, total = cw.length, lenCurto = Math.floor(total / nb);
  const tams = Array.from({length: nb}, (_, i) => lenCurto - ecc + (i < curtos ? 0 : 1)), blocos = tams.map(() => []);
  let p = 0;
  for (let i = 0; i < Math.max(...tams); i++) for (let b = 0; b < nb; b++) if (i < tams[b]) blocos[b].push(cw[p++]);
  for (let i = 0; i < ecc; i++) for (let b = 0; b < nb; b++) blocos[b].push(cw[p++]);
  blocos.forEach((b) => assert.ok(sindromesZeradas(b, ecc), 'Reed-Solomon'));
  const dados = [].concat(...blocos.map((b, i) => b.slice(0, tams[i])));
  const db = []; dados.forEach((b) => { for (let i = 7; i >= 0; i--) db.push((b >>> i) & 1); });
  let k = 0; const take = (len) => { let x = 0; for (let i = 0; i < len; i++) x = (x << 1) | db[k++]; return x; };
  assert.strictEqual(take(4), 4, 'modo byte');
  const len = take(v <= 9 ? 8 : 16), out = [];
  for (let i = 0; i < len; i++) out.push(take(8));
  return new TextDecoder().decode(new Uint8Array(out));
}

ok('QR Code legível: formato, versão, alinhamento, Reed-Solomon e conteúdo', () => {
  const pix = C.pix({chave: 'fulano@exemplo.com', nome: 'Escritório Fictício', cidade: 'Florianópolis', valor: 1500, txid: 'P00000011120268240001'});
  for (const t of ['Nexo', 'https://exemplo.com/a', pix, pix + pix.slice(0, 60), 'Ação nº 1 — teste ç'.repeat(6)]) {
    const q = C.qr(t);
    assert.strictEqual(ler(q), t, 'versão ' + q.versao);
  }
  for (let m = 0; m < 8; m++) assert.strictEqual(ler(C.qr(pix, {mascara: m})), pix, 'máscara ' + m);
  // formato conhecido da norma: correção M, máscara 0 = 101010000010010
  const q0 = C.qr('A', {mascara: 0});
  const f = [0, 1, 2, 3, 4, 5].map((i) => q0.m[i][8] ? 1 : 0).concat([q0.m[7][8], q0.m[8][8], q0.m[8][7]].map((b) => b ? 1 : 0)).concat([9, 10, 11, 12, 13, 14].map((i) => q0.m[8][14 - i] ? 1 : 0));
  assert.strictEqual(f.reverse().join(''), '101010000010010');
  assert.ok(C.qrSvg(pix).startsWith('<svg'));
});

ok('links do WhatsApp e e-mail', () => {
  assert.strictEqual(C.linkWhats('(48) 99999-0000', 'Olá & até'), 'https://wa.me/5548999990000?text=Ol%C3%A1%20%26%20at%C3%A9');
  assert.strictEqual(C.linkEmail('a@b.com', 'Proposta', 'x y'), 'mailto:a%40b.com?subject=Proposta&body=x%20y');
});
ok('mensagem sem advogado cadastrado não fica "Sou, representante"', () => {
  const sem = C.mensagem(C.MSG_PADRAO, {nome: 'Fulano', advogado: '', credor: 'Escola Exemplo', processo: '0000001-00.2024.8.24.0001'});
  assert.ok(sem.includes('Escrevo como representante de Escola Exemplo'), sem);
  assert.ok(!/Sou,/.test(sem));
  const com = C.mensagem(C.MSG_PADRAO, {nome: 'Fulano', advogado: 'Dra. Exemplo', credor: 'Escola Exemplo'});
  assert.ok(com.includes('Sou Dra. Exemplo, representante de Escola Exemplo'), com);
});
ok('nome que termina em ponto não duplica a pontuação', () => {
  const m = C.mensagem(C.MSG_PADRAO, {nome: 'F. T.', advogado: 'Dra. Exemplo', credor: 'Escola Exemplo', processo: '1'});
  assert.ok(m.startsWith('Olá, F. T. Sou Dra. Exemplo'), m);
  assert.ok(!/\.\./.test(m), m);
  assert.ok(C.mensagem('Olá, {nome}.', {nome: 'Fulano'}) === 'Olá, Fulano.');
  assert.ok(C.mensagem('Olá, {nome}.', {nome: 'Fulano Jr. '}) === 'Olá, Fulano Jr.');
  assert.ok(C.mensagem('Valor: {v}...', {v: '10'}) === 'Valor: 10...');  // reticências do modelo ficam
});
