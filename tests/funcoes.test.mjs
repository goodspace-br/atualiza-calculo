// Funções do Cloudflare Pages (/api/aceite e /api/admin/aceites) com SQLite real no lugar do D1,
// login simulado do Access e o termos.js do repositório. Sem rede.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {createRequire} from 'node:module';
import * as aceite from '../functions/api/aceite.js';
import * as admin from '../functions/api/admin/aceites.js';
import {sha256} from '../functions/_lib/nucleo.mjs';

const require = createRequire(import.meta.url);
const Termos = require('../termos.js');
let n = 0;
const ok = (nome) => { n++; console.log('  ok  ' + nome); };

// ---------- D1 simulado sobre SQLite ----------
function d1(sqlite) {
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    first: async () => sqlite.prepare(sql).get(...args) ?? null,
    all: async () => ({results: sqlite.prepare(sql).all(...args)}),
    run: async () => { const r = sqlite.prepare(sql).run(...args); return {meta: {last_row_id: Number(r.lastInsertRowid)}}; },
    _exec: () => sqlite.prepare(sql).run(...args)
  });
  return {prepare: (sql) => stmt(sql), batch: async (lista) => lista.map((s) => s._exec())};
}

// ---------- login do Access simulado ----------
const TIME = 'time-teste.cloudflareaccess.com', AUD = 'aud-teste';
const b64u = (b) => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const par = await crypto.subtle.generateKey({name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256'}, true, ['sign', 'verify']);
const jwk = {...(await crypto.subtle.exportKey('jwk', par.publicKey)), kid: 'k1'};
globalThis.fetch = async (url) => {
  if (String(url) === 'https://' + TIME + '/cdn-cgi/access/certs') return new Response(JSON.stringify({keys: [jwk]}));
  throw new Error('rede não permitida no teste: ' + url);
};
async function token(email) {
  const agora = Math.floor(Date.now() / 1000);
  const cab = b64u(JSON.stringify({alg: 'RS256', kid: 'k1'})), corpo = b64u(JSON.stringify({aud: [AUD], iss: 'https://' + TIME, email, sub: 's-' + email, iat: agora - 60, exp: agora + 3600}));
  return cab + '.' + corpo + '.' + b64u(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', par.privateKey, new TextEncoder().encode(cab + '.' + corpo)));
}

const termosTxt = readFileSync(new URL('../termos.js', import.meta.url), 'utf8');
const hashVig = await sha256(termosTxt);
const sqlite = new DatabaseSync(':memory:');
const env = {
  DB: d1(sqlite), ACCESS_TEAM_DOMAIN: TIME, ACCESS_AUD: AUD, ADMIN_EMAILS: 'Dono@Exemplo.com, outro@exemplo.com',
  ASSETS: {fetch: async (u) => new URL(u).pathname === '/termos.js' ? new Response(termosTxt) : new Response('', {status: 404})}
};
async function chamar(mod, metodo, {email, corpo, url = 'https://nexo.exemplo/api/aceite', semLogin} = {}) {
  const h = {'user-agent': 'Navegador de teste', 'cf-connecting-ip': '203.0.113.7', 'cf-ipcountry': 'BR', 'content-type': 'application/json'};
  if (!semLogin) h['cf-access-jwt-assertion'] = await token(email);
  const request = new Request(url, {method: metodo, headers: h, body: corpo === undefined ? undefined : JSON.stringify(corpo)});
  const r = await mod['onRequest' + metodo[0] + metodo.slice(1).toLowerCase()]({request, env});
  const tipo = r.headers.get('content-type') || '';
  return {status: r.status, dado: tipo.includes('json') ? await r.json() : await r.text(), r};
}
const pedido = (extra = {}) => ({versao: Termos.versao, hash: hashVig, leuAteOFim: true, segundos: 37, declaracoes: Termos.declaracoes, ...extra});

// ---------- fluxo ----------
let r = await chamar(aceite, 'GET', {email: 'fulana@exemplo.com'});
assert.equal(r.status, 200);
assert.deepEqual([r.dado.aceito, r.dado.admin, r.dado.versao, r.dado.hash], [false, false, Termos.versao, hashVig]);
ok('GET antes do aceite: não aceito, versão e hash do termos.js publicado');

r = await chamar(aceite, 'GET', {semLogin: true});
assert.equal(r.status, 401);
ok('sem login do Access: 401');

r = await chamar(aceite, 'POST', {email: 'fulana@exemplo.com', corpo: pedido({hash: 'antigo'})});
assert.equal(r.status, 409);
r = await chamar(aceite, 'POST', {email: 'fulana@exemplo.com', corpo: pedido({leuAteOFim: false})});
assert.equal(r.status, 400);
assert.equal(sqlite.prepare('SELECT count(*) n FROM aceites').get().n, 0);
ok('POST com termos desatualizados (409) ou incompleto (400) não grava nada');

r = await chamar(aceite, 'POST', {email: 'Fulana@Exemplo.com', corpo: pedido({email: 'falso@exemplo.com'})});
assert.equal(r.status, 201);
const reg1 = r.dado.registro;
assert.equal(reg1.email, 'fulana@exemplo.com'); // vem do login, nunca do corpo
assert.equal(reg1.ip, '203.0.113.7');
assert.equal(reg1.hash_termos, hashVig);
assert.deepEqual(JSON.parse(reg1.declaracoes), Termos.declaracoes);
const linha = sqlite.prepare('SELECT * FROM aceites WHERE id = ?').get(reg1.id);
assert.deepEqual([linha.pais, linha.segundos_na_tela, linha.leu_ate_o_fim, linha.hash_anterior, linha.user_agent], ['BR', '37', 'sim', '', 'Navegador de teste']);
assert.ok(Math.abs(Date.parse(linha.aceito_em) - Date.now()) < 60000);
assert.equal(sqlite.prepare('SELECT conteudo FROM termos WHERE hash = ?').get(hashVig).conteudo, termosTxt);
ok('POST grava e-mail do login (não o enviado), IP, país, navegador, tempo, declarações e arquiva o texto');

r = await chamar(aceite, 'GET', {email: 'fulana@exemplo.com'});
assert.equal(r.dado.aceito, true);
assert.equal(r.dado.registro.hash_registro, reg1.hash_registro);
ok('GET depois do aceite: aceito, com o protocolo');

r = await chamar(aceite, 'POST', {email: 'beltrano@exemplo.com', corpo: pedido()});
assert.equal(r.status, 201);
assert.equal(sqlite.prepare('SELECT hash_anterior FROM aceites WHERE id = ?').get(r.dado.registro.id).hash_anterior, reg1.hash_registro);
ok('segundo aceite encadeado ao primeiro');

assert.throws(() => sqlite.prepare("UPDATE aceites SET email = 'x' WHERE id = 1").run(), /não pode ser alterado/);
assert.throws(() => sqlite.prepare('DELETE FROM aceites').run(), /não pode ser apagado/);
assert.throws(() => sqlite.prepare("UPDATE termos SET conteudo = 'x'").run(), /não pode ser alterado/);
ok('o banco recusa alterar ou apagar aceites e textos arquivados');

r = await chamar(admin, 'GET', {email: 'fulana@exemplo.com', url: 'https://nexo.exemplo/api/admin/aceites'});
assert.equal(r.status, 403);
r = await chamar(admin, 'GET', {email: 'dono@exemplo.com', url: 'https://nexo.exemplo/api/admin/aceites'});
assert.equal(r.status, 200);
assert.deepEqual([r.dado.total, r.dado.integridade, r.dado.termos.length], [2, 'ok', 1]);
r = await chamar(aceite, 'GET', {email: 'dono@exemplo.com'});
assert.equal(r.dado.admin, true);
r = await chamar(admin, 'GET', {email: 'outro@exemplo.com', url: 'https://nexo.exemplo/api/admin/aceites?formato=csv'});
assert.match(r.r.headers.get('content-disposition'), /nexo-aceites-\d{4}-\d{2}-\d{2}\.csv/);
assert.equal(r.dado.trim().split('\r\n').length, 3);
ok('administração só para ADMIN_EMAILS: lista, integridade, textos e planilha');

const semConfig = await aceite.onRequestGet({request: new Request('https://nexo.exemplo/api/aceite'), env: {...env, ACCESS_AUD: ''}});
assert.equal(semConfig.status, 500);
assert.match((await semConfig.json()).erro, /não configurado/);
ok('sem configuração no Cloudflare: erro claro (500)');

console.log(`funcoes: ${n} testes ok`);
