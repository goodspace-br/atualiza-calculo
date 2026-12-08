// GET /api/admin/aceites            → todos os aceites + conferência da cadeia + textos arquivados (JSON)
// GET /api/admin/aceites?formato=csv → planilha para Excel
// Só para os e-mails em ADMIN_EMAILS (configurado no Cloudflare, fora do repositório).
import {verificarCadeia, csv} from '../../_lib/nucleo.mjs';
import {json, usuario, ehAdmin, banco, falha} from '../../_lib/servidor.mjs';

export async function onRequestGet({request, env}) {
  try {
    const u = await usuario(request, env);
    if (!ehAdmin(env, u.email)) return json({erro: 'Acesso restrito ao administrador.'}, 403);
    const db = await banco(env);
    const regs = (await db.prepare('SELECT * FROM aceites ORDER BY id').all()).results || [];
    const formato = new URL(request.url).searchParams.get('formato');
    const dia = new Date().toISOString().slice(0, 10);
    if (formato === 'csv') {
      return new Response(csv(regs), {headers: {'content-type': 'text/csv; charset=utf-8', 'cache-control': 'no-store',
        'content-disposition': 'attachment; filename="nexo-aceites-' + dia + '.csv"'}});
    }
    const termos = (await db.prepare('SELECT * FROM termos ORDER BY arquivado_em').all()).results || [];
    const problemas = await verificarCadeia(regs);
    return json({gerado_em: new Date().toISOString(), gerado_por: u.email, total: regs.length, integridade: problemas.length ? 'problemas' : 'ok', problemas, aceites: regs, termos});
  } catch (e) { return falha(e); }
}
