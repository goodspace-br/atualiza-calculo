// Partes que dependem do Cloudflare: login (Access), banco (D1) e arquivo dos termos publicado.
// Configuração no projeto do Cloudflare Pages (NÃO no repositório, que é público):
//   DB                  vínculo (binding) com o banco D1 dos aceites
//   ACCESS_TEAM_DOMAIN  ex.: algo.cloudflareaccess.com
//   ACCESS_AUD          "Application Audience (AUD) Tag" da aplicação do Access
//   ADMIN_EMAILS        e-mails que podem ver o registro (separados por vírgula)
import {verificarJwt, sha256, versaoDoArquivo} from './nucleo.mjs';

export const json = (dado, status = 200) => new Response(JSON.stringify(dado), {
  status, headers: {'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store'}
});

let certs = null, certsEm = 0;
async function chavesAccess(time) {
  if (certs && Date.now() - certsEm < 3600e3) return certs;
  const r = await fetch('https://' + time + '/cdn-cgi/access/certs');
  if (!r.ok) throw new Error('não foi possível obter as chaves do Access');
  certs = await r.json(); certsEm = Date.now();
  return certs;
}

const cookie = (req, nome) => {
  const m = new RegExp('(?:^|;\\s*)' + nome + '=([^;]+)').exec(req.headers.get('cookie') || '');
  return m ? decodeURIComponent(m[1]) : null;
};

export class ErroConfig extends Error {}

// Usuário autenticado pelo Cloudflare Access. Nunca confia em e-mail enviado pela página.
export async function usuario(request, env) {
  const time = String(env.ACCESS_TEAM_DOMAIN || '').replace(/^https?:\/\//, '').replace(/\/+$/, '');
  if (!time || !env.ACCESS_AUD) throw new ErroConfig('ACCESS_TEAM_DOMAIN/ACCESS_AUD não configurados');
  const token = request.headers.get('cf-access-jwt-assertion') || cookie(request, 'CF_Authorization');
  const dad = await verificarJwt(token, {chaves: await chavesAccess(time), aud: env.ACCESS_AUD, emissor: 'https://' + time});
  return {email: String(dad.email).toLowerCase(), sub: dad.sub || '', loginEm: dad.iat ? new Date(dad.iat * 1000).toISOString() : ''};
}

export const ehAdmin = (env, email) => String(env.ADMIN_EMAILS || '').toLowerCase().split(/[,;\s]+/).filter(Boolean).includes(email);

// Termos vigentes = o termos.js publicado junto com o site (mesmos bytes que a página baixa).
export async function termosAtuais(request, env) {
  const r = await env.ASSETS.fetch(new URL('/termos.js', request.url));
  if (!r.ok) throw new ErroConfig('termos.js não encontrado');
  const txt = await r.text();
  return {versao: versaoDoArquivo(txt), hash: await sha256(txt), conteudo: txt};
}

// Tabelas criadas na primeira chamada. Os gatilhos impedem alterar ou apagar registros pelo banco.
let pronto = false;
export async function banco(env) {
  if (!env.DB) throw new ErroConfig('banco D1 (DB) não vinculado');
  if (pronto) return env.DB;
  await env.DB.batch([
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS aceites (
      id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT NOT NULL, sub TEXT, versao TEXT NOT NULL, hash_termos TEXT NOT NULL,
      aceito_em TEXT NOT NULL, login_em TEXT, ip TEXT, pais TEXT, user_agent TEXT, leu_ate_o_fim TEXT, segundos_na_tela TEXT,
      declaracoes TEXT, hash_anterior TEXT, hash_registro TEXT NOT NULL)`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS termos (hash TEXT PRIMARY KEY, versao TEXT NOT NULL, conteudo TEXT NOT NULL, arquivado_em TEXT NOT NULL)`),
    env.DB.prepare(`CREATE INDEX IF NOT EXISTS aceites_email ON aceites (email, hash_termos)`),
    env.DB.prepare(`CREATE TRIGGER IF NOT EXISTS aceites_sem_alterar BEFORE UPDATE ON aceites BEGIN SELECT RAISE(ABORT, 'registro de aceite não pode ser alterado'); END`),
    env.DB.prepare(`CREATE TRIGGER IF NOT EXISTS aceites_sem_apagar BEFORE DELETE ON aceites BEGIN SELECT RAISE(ABORT, 'registro de aceite não pode ser apagado'); END`),
    env.DB.prepare(`CREATE TRIGGER IF NOT EXISTS termos_sem_alterar BEFORE UPDATE ON termos BEGIN SELECT RAISE(ABORT, 'texto arquivado não pode ser alterado'); END`),
    env.DB.prepare(`CREATE TRIGGER IF NOT EXISTS termos_sem_apagar BEFORE DELETE ON termos BEGIN SELECT RAISE(ABORT, 'texto arquivado não pode ser apagado'); END`)
  ]);
  pronto = true;
  return env.DB;
}

// Resposta padrão de erro: configuração (500), login inválido (401) e demais (500), sem detalhes internos ao público.
export function falha(e) {
  if (e instanceof ErroConfig) return json({erro: 'Registro de aceite não configurado no servidor: ' + e.message}, 500);
  if (/token|assinatura|chave desconhecida|emissor|aplicação/.test(e.message)) return json({erro: 'Login não reconhecido. Recarregue a página e entre de novo.'}, 401);
  return json({erro: 'Falha no servidor ao registrar o aceite.'}, 500);
}
