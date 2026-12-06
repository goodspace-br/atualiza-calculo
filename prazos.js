/* Contagem de prazos processuais em dias úteis a partir da disponibilização no DJEN.
   UMD: window.Prazos no navegador, require no Node. Sem dependências.

   Regras (Lei 11.419/2006, art. 4º, §§ 3º e 4º; CPC, arts. 219, 220 e 224):
   - considera-se publicada no 1º dia útil seguinte à disponibilização;
   - o prazo começa no 1º dia útil seguinte à publicação (exclui-se o dia do começo);
   - contam-se só dias úteis (art. 219); de 20/12 a 20/01 os prazos ficam suspensos (art. 220);
   - vence no último dia útil da contagem.

   Feriados: só os NACIONAIS certos entram por padrão. Faltar um feriado faz a data sair ANTES da
   real (lado seguro); incluir um dia que não é feriado faria sair DEPOIS (perigoso). Por isso
   feriados locais, pontos facultativos (Carnaval, Corpus Christi) e o 8/12 ficam a cargo do usuário,
   na lista de feriados extras. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Prazos = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const FIXOS = [['01-01', 'Confraternização Universal'], ['04-21', 'Tiradentes'], ['05-01', 'Dia do Trabalho'],
    ['09-07', 'Independência'], ['10-12', 'Nossa Senhora Aparecida'], ['11-02', 'Finados'],
    ['11-15', 'Proclamação da República'], ['11-20', 'Dia Nacional de Zumbi e da Consciência Negra'], ['12-25', 'Natal']];

  const pad = (n) => String(n).padStart(2, '0');
  const ymd = (d) => d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
  const dt = (s) => { const [a, m, d] = s.split('-').map(Number); return new Date(Date.UTC(a, m - 1, d)); };
  const soma = (s, n) => { const d = dt(s); d.setUTCDate(d.getUTCDate() + n); return ymd(d); };
  const diaSemana = (s) => dt(s).getUTCDay(); // 0 dom … 6 sáb
  const br = (s) => s.split('-').reverse().join('/');

  /** Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher). */
  function pascoa(ano) {
    const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100, d = Math.floor(b / 4), e = b % 4;
    const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
    const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
    const mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1;
    return ano + '-' + pad(mes) + '-' + pad(dia);
  }

  /** Feriados nacionais do ano: {data: descrição}. */
  function feriadosNacionais(ano) {
    const o = {};
    FIXOS.forEach(([md, n]) => (o[ano + '-' + md] = n));
    o[soma(pascoa(ano), -2)] = 'Sexta-feira Santa';
    return o;
  }

  /** Lê a lista de feriados extras do usuário: uma data ou um período por linha, com descrição opcional.
      Aceita "08/12/2026", "08/12/2026 - Dia da Justiça", "20/12/2026 a 06/01/2027 Recesso".
      Devolve {dias: {data: descrição}, erros: [linhas não entendidas]}. */
  function lerExtras(texto) {
    const dias = {}, erros = [];
    const iso = (d, m, a) => a + '-' + pad(m) + '-' + pad(d);
    String(texto || '').split('\n').forEach((linha) => {
      const l = linha.trim(); if (!l) return;
      const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s*(?:a|até|-)\s*(\d{1,2})\/(\d{1,2})\/(\d{4}))?\s*[-–:]?\s*(.*)$/.exec(l);
      if (!m) { erros.push(l); return; }
      const ini = iso(m[1], m[2], m[3]), fim = m[4] ? iso(m[4], m[5], m[6]) : ini;
      if (isNaN(dt(ini)) || isNaN(dt(fim)) || fim < ini || ymd(dt(ini)) !== ini) { erros.push(l); return; }
      for (let d = ini, n = 0; d <= fim && n < 400; d = soma(d, 1), n++) dias[d] = m[7] || 'Feriado/suspensão informado';
    });
    return {dias, erros};
  }

  /** Por que o dia não é útil (texto) ou null se é útil. semSuspensao: ignora o art. 220 (usado para
      a data de publicação e o termo inicial, que podem cair na suspensão; a contagem é que fica parada). */
  function motivoNaoUtil(s, extras, semSuspensao) {
    const ds = diaSemana(s);
    if (ds === 0) return 'domingo';
    if (ds === 6) return 'sábado';
    const nac = feriadosNacionais(Number(s.slice(0, 4)))[s];
    if (nac) return nac;
    if (extras && extras[s]) return extras[s];
    const md = s.slice(5);
    if (!semSuspensao && (md >= '12-20' || md <= '01-20')) return 'suspensão de 20/12 a 20/01 (art. 220 CPC)';
    return null;
  }
  const ehUtil = (s, extras, semSuspensao) => !motivoNaoUtil(s, extras, semSuspensao);
  function proximoUtil(s, extras, semSuspensao) { let d = soma(s, 1); for (let i = 0; i < 400 && !ehUtil(d, extras, semSuspensao); i++) d = soma(d, 1); return d; }

  /** Vencimento a partir da disponibilização no DJEN.
      opts: {disponibilizacao:'AAAA-MM-DD', dias, corridos:false, extras:{data:desc}}
      -> {publicacao, inicio, vencimento, dias, corridos, pulados:[{data,motivo}], explicacao} */
  function vencimento(opts) {
    const extras = opts.extras || {};
    const disp = String(opts.disponibilizacao || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(disp) || !(opts.dias > 0)) return null;
    // Durante a suspensão do art. 220 a publicação e o termo inicial podem ocorrer; a contagem é que
    // só anda em dia útil fora dela (escolha conservadora: nunca empurra a data para depois).
    const publicacao = proximoUtil(disp, extras, true);
    const inicio = proximoUtil(publicacao, extras, true);
    const pulados = [], suspensos = [];
    const naSuspensao = (d) => { const md = d.slice(5); return md >= '12-20' || md <= '01-20'; };
    const anota = (d) => {
      const mot = motivoNaoUtil(d, extras);
      if (mot && naSuspensao(d)) suspensos.push(d);
      else if (mot && !/^(s[áa]bado|domingo)$/.test(mot)) pulados.push({data: d, motivo: mot});
      return mot;
    };
    let venc;
    if (opts.corridos) {
      venc = soma(inicio, opts.dias - 1);
      while (anota(venc)) venc = soma(venc, 1);
    } else {
      let d = inicio, n = 0;
      for (let guarda = 0; guarda < 2000; guarda++, d = soma(d, 1)) {
        if (anota(d)) continue;
        if (++n === opts.dias) break;
      }
      venc = d;
    }
    // período de suspensão atravessado, sempre descrito por inteiro (20/12 a 20/01)
    const susp = suspensos.length ? (() => { const a = suspensos[0], y = Number(a.slice(0, 4)), dez = a.slice(5) >= '12-20';
      return [{data: (dez ? y : y - 1) + '-12-20'}, {data: (dez ? y + 1 : y) + '-01-20'}]; })() : [];
    const outros = pulados;
    const explicacao = 'Disponibilizada em ' + br(disp) + '; considera-se publicada em ' + br(publicacao) +
      '; prazo de ' + opts.dias + (opts.corridos ? ' dias corridos' : ' dias úteis') + ' contado a partir de ' + br(inicio) +
      (susp.length ? '; suspenso de ' + br(susp[0].data) + ' a ' + br(susp[susp.length - 1].data) + ' (art. 220 CPC)' : '') +
      (outros.length ? '; feriados no período: ' + outros.map((p) => br(p.data) + ' (' + p.motivo + ')').join(', ') : '') +
      '; vence em ' + br(venc) + '.';
    return {publicacao, inicio, vencimento: venc, dias: opts.dias, corridos: !!opts.corridos, pulados, suspensao: susp.length ? [susp[0].data, susp[1].data] : null, explicacao};
  }

  return {pascoa, feriadosNacionais, lerExtras, motivoNaoUtil, ehUtil, proximoUtil, vencimento, soma};
});
