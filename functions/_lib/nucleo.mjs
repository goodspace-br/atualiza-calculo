// Núcleo do registro de aceites dos Termos (sem dependências; roda no Cloudflare e no Node dos testes).
// Nada de dados de processos aqui: só o aceite (e-mail, data, versão, prova técnica).

const enc = new TextEncoder();
const dec = new TextDecoder();

export const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
export const sha256 = async (dado) => hex(await crypto.subtle.digest('SHA-256', typeof dado === 'string' ? enc.encode(dado) : dado));

const b64u = (s) => {
  s = String(s).replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
};

// Confere o token que o Cloudflare Access coloca em cada requisição (Cf-Access-Jwt-Assertion).
// chaves = JSON de https://<time>.cloudflareaccess.com/cdn-cgi/access/certs
export async function verificarJwt(token, {chaves, aud, emissor, agora = Date.now() / 1000}) {
  if (!token) throw new Error('sem token de acesso');
  const p = String(token).split('.');
  if (p.length !== 3) throw new Error('token malformado');
  let cab, dad;
  try { cab = JSON.parse(dec.decode(b64u(p[0]))); dad = JSON.parse(dec.decode(b64u(p[1]))); } catch (e) { throw new Error('token malformado'); }
  if (cab.alg !== 'RS256') throw new Error('algoritmo inesperado');
  const jwk = ((chaves && chaves.keys) || []).find((k) => k.kid === cab.kid);
  if (!jwk) throw new Error('chave desconhecida');
  const chave = await crypto.subtle.importKey('jwk', {kty: jwk.kty, n: jwk.n, e: jwk.e, alg: 'RS256', ext: true},
    {name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256'}, false, ['verify']);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', chave, b64u(p[2]), enc.encode(p[0] + '.' + p[1]));
  if (!ok) throw new Error('assinatura inválida');
  const auds = Array.isArray(dad.aud) ? dad.aud : [dad.aud];
  if (!aud || !auds.includes(aud)) throw new Error('token de outra aplicação');
  if (emissor && dad.iss !== emissor) throw new Error('emissor inesperado');
  if (!(Number(dad.exp) > agora)) throw new Error('token expirado');
  if (dad.nbf && Number(dad.nbf) > agora + 60) throw new Error('token ainda não válido');
  if (!dad.email) throw new Error('token sem e-mail');
  return dad;
}

// Campos que entram no encadeamento. A ordem não pode mudar (quebraria a verificação dos registros antigos).
export const CAMPOS = ['email', 'sub', 'versao', 'hash_termos', 'aceito_em', 'login_em', 'ip', 'pais', 'user_agent',
  'leu_ate_o_fim', 'segundos_na_tela', 'declaracoes', 'hash_anterior'];

export const textoCanonico = (r) => CAMPOS.map((k) => k + '=' + (r[k] === null || r[k] === undefined ? '' : String(r[k]))).join('\n');
export const hashRegistro = (r) => sha256(textoCanonico(r));

// Confere a cadeia: cada registro aponta o hash do anterior e o próprio hash bate com os campos.
export async function verificarCadeia(regs) {
  const problemas = [];
  let anterior = '';
  for (const r of regs) {
    if ((r.hash_anterior || '') !== anterior) problemas.push({id: r.id, motivo: 'elo com o registro anterior não confere (registro inserido, apagado ou reordenado)'});
    if (await hashRegistro(r) !== r.hash_registro) problemas.push({id: r.id, motivo: 'conteúdo do registro foi alterado'});
    anterior = r.hash_registro;
  }
  return problemas;
}

// Lê a versão de dentro do termos.js publicado (mesmo arquivo cujo SHA-256 é registrado).
export const versaoDoArquivo = (txt) => { const m = /const versao = '([^']+)'/.exec(txt); return m ? m[1] : null; };

// Valida o corpo enviado pela tela de aceite.
export function validarPedido(b, {versao, hash}) {
  if (!b || typeof b !== 'object') return 'pedido vazio';
  if (b.versao !== versao || b.hash !== hash) return 'termos desatualizados';
  if (b.leuAteOFim !== true) return 'o texto não foi percorrido até o fim';
  if (!Array.isArray(b.declaracoes) || !b.declaracoes.length || b.declaracoes.some((d) => typeof d !== 'string' || !d.trim())) return 'declarações ausentes';
  return null;
}

// Planilha (Excel em pt-BR: ; e BOM).
export function csv(regs) {
  const cab = ['id', 'aceito_em', 'email', 'versao', 'hash_termos', 'login_em', 'ip', 'pais', 'user_agent', 'leu_ate_o_fim', 'segundos_na_tela', 'declaracoes', 'hash_anterior', 'hash_registro'];
  const cel = (v) => { const s = v === null || v === undefined ? '' : String(v); return /[;"\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  return '﻿' + [cab.join(';'), ...regs.map((r) => cab.map((k) => cel(r[k])).join(';'))].join('\r\n') + '\r\n';
}
