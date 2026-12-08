// Registro de aceite dos Termos: conferência do login (JWT do Access), encadeamento e planilha. Sem rede.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {verificarJwt, hashRegistro, verificarCadeia, validarPedido, versaoDoArquivo, sha256, csv, textoCanonico} from '../functions/_lib/nucleo.mjs';

const require = createRequire(import.meta.url);
let n = 0;
const ok = (nome) => { n++; console.log('  ok  ' + nome); };

const b64u = (b) => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const par = await crypto.subtle.generateKey({name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256'}, true, ['sign', 'verify']);
const pub = await crypto.subtle.exportKey('jwk', par.publicKey);
const chaves = {keys: [{...pub, kid: 'k1', alg: 'RS256', use: 'sig'}]};
const AUD = 'aud-teste', ISS = 'https://time-teste.cloudflareaccess.com';
const agora = 1_800_000_000;
async function token(dados, {kid = 'k1', chave = par.privateKey, alg = 'RS256'} = {}) {
  const cab = b64u(JSON.stringify({alg, kid, typ: 'JWT'}));
  const corpo = b64u(JSON.stringify({aud: [AUD], iss: ISS, email: 'fulana@exemplo.com', sub: 'u1', iat: agora - 100, exp: agora + 3600, ...dados}));
  const ass = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', chave, new TextEncoder().encode(cab + '.' + corpo));
  return cab + '.' + corpo + '.' + b64u(ass);
}
const opc = {chaves, aud: AUD, emissor: ISS, agora};

// ---------- login ----------
assert.equal((await verificarJwt(await token({}), opc)).email, 'fulana@exemplo.com');
ok('token válido do Access é aceito e traz o e-mail');

const recusa = async (tk, msg, o = opc) => { await assert.rejects(() => verificarJwt(tk, o), (e) => { assert.match(e.message, msg); return true; }); };
await recusa(await token({aud: ['outra']}), /outra aplicação/);
await recusa(await token({iss: 'https://outro.cloudflareaccess.com'}), /emissor/);
await recusa(await token({exp: agora - 1}), /expirado/);
await recusa(await token({email: undefined}), /sem e-mail/);
await recusa(await token({}, {kid: 'k9'}), /chave desconhecida/);
await recusa(await token({}, {alg: 'none'}), /algoritmo/);
await recusa('', /sem token/);
await recusa('abc.def', /malformado/);
const outroPar = await crypto.subtle.generateKey({name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256'}, true, ['sign', 'verify']);
await recusa(await token({}, {chave: outroPar.privateKey}), /assinatura inválida/);
const t = await token({}), [c1, c2, c3] = t.split('.');
const corpoAdulterado = b64u(JSON.stringify({...JSON.parse(Buffer.from(c2, 'base64')), email: 'intruso@exemplo.com'}));
await recusa(c1 + '.' + corpoAdulterado + '.' + c3, /assinatura inválida/);
ok('recusa token de outra aplicação, outro emissor, expirado, sem e-mail, chave/algoritmo errados, forjado ou adulterado');

// ---------- encadeamento ----------
const base = {sub: 'u1', versao: '1', hash_termos: 'h', login_em: '2026-12-08T10:00:00.000Z', ip: '203.0.113.1', pais: 'BR',
  user_agent: 'Navegador de teste', leu_ate_o_fim: 'sim', segundos_na_tela: '42', declaracoes: '["Li"]'};
const regs = [];
for (const [i, email] of ['a@exemplo.com', 'b@exemplo.com', 'c@exemplo.com'].entries()) {
  const r = {...base, id: i + 1, email, aceito_em: '2026-12-08T1' + i + ':00:00.000Z', hash_anterior: regs.length ? regs[regs.length - 1].hash_registro : ''};
  r.hash_registro = await hashRegistro(r);
  regs.push(r);
}
assert.deepEqual(await verificarCadeia(regs), []);
ok('cadeia íntegra confere');

const alterado = regs.map((r) => ({...r})); alterado[1].email = 'x@exemplo.com';
assert.deepEqual((await verificarCadeia(alterado)).map((p) => p.id), [2]);
const semMeio = [regs[0], regs[2]];
assert.match((await verificarCadeia(semMeio))[0].motivo, /elo/);
const semPrimeiro = regs.slice(1);
assert.equal((await verificarCadeia(semPrimeiro))[0].id, 2);
ok('detecta registro alterado, apagado no meio e apagado no início');

assert.ok(textoCanonico({email: 'a'}).startsWith('email=a\nsub=\n'));
assert.notEqual(await hashRegistro({...base, email: 'a'}), await hashRegistro({...base, email: 'a', ip: '203.0.113.2'}));
ok('hash do registro depende de todos os campos');

// ---------- pedido e termos ----------
const termosTxt = readFileSync(new URL('../termos.js', import.meta.url), 'utf8');
const Termos = require('../termos.js');
assert.equal(versaoDoArquivo(termosTxt), Termos.versao);
const vig = {versao: Termos.versao, hash: await sha256(termosTxt)};
assert.match(vig.hash, /^[0-9a-f]{64}$/);
const pedido = {versao: vig.versao, hash: vig.hash, leuAteOFim: true, segundos: 30, declaracoes: Termos.declaracoes};
assert.equal(validarPedido(pedido, vig), null);
assert.equal(validarPedido({...pedido, hash: 'x'}, vig), 'termos desatualizados');
assert.equal(validarPedido({...pedido, versao: '0'}, vig), 'termos desatualizados');
assert.match(validarPedido({...pedido, leuAteOFim: false}, vig), /até o fim/);
assert.match(validarPedido({...pedido, declaracoes: []}, vig), /declarações/);
assert.match(validarPedido(null, vig), /vazio/);
ok('pedido de aceite exige versão/hash vigentes, leitura até o fim e declarações');

assert.ok(Termos.declaracoes.length >= 4 && /6\.8/.test(Termos.html) && /art\. 32/.test(Termos.html));
assert.ok(!/\[[^\]]*\]/.test(Termos.html.replace(/<[^>]+>/g, '')), 'sem colchetes a preencher no texto publicado');
ok('termos publicados têm declarações, registro do aceite (6.8) e nenhum trecho a preencher');

// ---------- planilha ----------
const p = csv([{...regs[0], user_agent: 'Nav; "x"'}]);
assert.ok(p.startsWith('﻿id;aceito_em;email;'));
assert.ok(p.includes('"Nav; ""x"""'));
ok('planilha com BOM, ; e aspas escapadas');

console.log(`aceite: ${n} testes ok`);
