// GET  /api/aceite  → o usuário logado já aceitou os termos vigentes? (e se é administrador)
// POST /api/aceite  → registra o aceite (dados do servidor + prova técnica), encadeado ao anterior.
import {hashRegistro, validarPedido} from '../_lib/nucleo.mjs';
import {json, usuario, ehAdmin, termosAtuais, banco, falha} from '../_lib/servidor.mjs';

const publico = (r) => r && {id: r.id, aceito_em: r.aceito_em, versao: r.versao, hash_termos: r.hash_termos, hash_registro: r.hash_registro,
  email: r.email, login_em: r.login_em, ip: r.ip, pais: r.pais, user_agent: r.user_agent, declaracoes: r.declaracoes};

export async function onRequestGet({request, env}) {
  try {
    const u = await usuario(request, env), t = await termosAtuais(request, env), db = await banco(env);
    const r = await db.prepare('SELECT * FROM aceites WHERE email = ? AND hash_termos = ? ORDER BY id DESC LIMIT 1').bind(u.email, t.hash).first();
    return json({email: u.email, admin: ehAdmin(env, u.email), versao: t.versao, hash: t.hash, aceito: !!r, registro: publico(r)});
  } catch (e) { return falha(e); }
}

export async function onRequestPost({request, env}) {
  try {
    const u = await usuario(request, env), t = await termosAtuais(request, env), db = await banco(env);
    let b = null; try { b = await request.json(); } catch (e) { /* inválido */ }
    const erro = validarPedido(b, t);
    if (erro === 'termos desatualizados') return json({erro: 'Os termos foram atualizados. Recarregue a página (Ctrl+F5) e leia a versão nova.'}, 409);
    if (erro) return json({erro: 'Aceite incompleto: ' + erro + '.'}, 400);
    await db.prepare('INSERT OR IGNORE INTO termos (hash, versao, conteudo, arquivado_em) VALUES (?, ?, ?, ?)').bind(t.hash, t.versao, t.conteudo, new Date().toISOString()).run();
    const ult = await db.prepare('SELECT hash_registro FROM aceites ORDER BY id DESC LIMIT 1').first();
    const cf = request.cf || {};
    const reg = {
      email: u.email, sub: u.sub, versao: t.versao, hash_termos: t.hash,
      aceito_em: new Date().toISOString(), login_em: u.loginEm,
      ip: request.headers.get('cf-connecting-ip') || '', pais: cf.country || request.headers.get('cf-ipcountry') || '',
      user_agent: (request.headers.get('user-agent') || '').slice(0, 400),
      leu_ate_o_fim: 'sim', segundos_na_tela: String(Math.max(0, Math.round(Number(b.segundos) || 0))),
      declaracoes: JSON.stringify(b.declaracoes.map((d) => String(d).slice(0, 500))),
      hash_anterior: ult ? ult.hash_registro : ''
    };
    reg.hash_registro = await hashRegistro(reg);
    const cols = Object.keys(reg);
    const res = await db.prepare('INSERT INTO aceites (' + cols.join(', ') + ') VALUES (' + cols.map(() => '?').join(', ') + ')').bind(...cols.map((k) => reg[k])).run();
    reg.id = res.meta && res.meta.last_row_id;
    return json({ok: true, registro: publico(reg)}, 201);
  } catch (e) { return falha(e); }
}
