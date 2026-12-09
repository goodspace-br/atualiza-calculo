/* Consulta de intimações no DJEN (Diário de Justiça Eletrônico Nacional, CNJ).
   API pública, sem chave, com CORS liberado: a consulta sai do navegador direto para o CNJ.
   UMD: window.Djen no navegador, require no Node (testes). Sem dependências. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Djen = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const API = 'https://comunicaapi.pje.jus.br/api/v1/comunicacao';
  const POR_PAGINA = 100;
  const DIAS_PRIMEIRA = 60;   // primeira busca: últimos 60 dias
  const SOBREPOSICAO = 7;     // buscas seguintes: repete os últimos 7 dias (publicações que chegam atrasadas)

  // ---------- texto ----------
  const ENT = {amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ordm: 'º', ordf: 'ª', sect: '§', deg: '°',
    ndash: '–', mdash: '—', laquo: '«', raquo: '»', ldquo: '“', rdquo: '”', lsquo: '‘', rsquo: '’', hellip: '…', middot: '·',
    ccedil: 'ç', Ccedil: 'Ç', ntilde: 'ñ', Ntilde: 'Ñ'};
  const ACENTOS = {acute: '́', grave: '̀', circ: '̂', tilde: '̃', uml: '̈'};
  function entidade(nome) {
    if (ENT[nome]) return ENT[nome];
    const m = /^([a-zA-Z])(acute|grave|circ|tilde|uml)$/.exec(nome);
    if (m) return (m[1] + ACENTOS[m[2]]).normalize('NFC');
    return null;
  }
  function textoPlano(html) {
    let s = String(html || '')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      // link com texto diferente do endereço (ex.: link da videoconferência): mantém o endereço no texto
      .replace(/<a\b[^>]*?href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (m, u, t) => (t.includes(u) ? t : t + ' (' + u + ') '))
      .replace(/[\w.#\-, ]+\{[^{}]*:[^{}]*\}/g, ' ') // CSS solto no texto (ex.: "body{ padding: … }")
      .replace(/<\s*br\s*\/?>/gi, '\n')
      .replace(/<\/\s*(p|div|li|tr|h\d)\s*>/gi, '\n')
      .replace(/<[^>]*>/g, ' ');
    s = s.replace(/&(#x[0-9a-f]+|#\d+|[a-zA-Z]+);/gi, (t, e) => {
      if (e[0] === '#') { const c = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return isNaN(c) ? t : String.fromCodePoint(c); }
      const r = entidade(e); return r === null ? t : r;
    });
    return s.replace(/[ \t ]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  // ---------- datas ----------
  const iso = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  function somaDias(ymd, n) { const [a, m, d] = ymd.split('-').map(Number); return iso(new Date(a, m - 1, d + n)); }
  /** Janela da próxima busca: desde a última (com sobreposição) ou os últimos 60 dias. */
  function janela(ultimaBusca, hoje) {
    const inicio = ultimaBusca ? somaDias(ultimaBusca, -SOBREPOSICAO) : somaDias(hoje, -DIAS_PRIMEIRA);
    return {inicio, fim: hoje};
  }

  // ---------- itens ----------
  const digitos = (s) => String(s || '').replace(/\D/g, '');
  function normalizarItem(r) {
    const proc = digitos(r.numero_processo || r.numeroprocessocommascara);
    return {
      id: String(r.id),
      data: String(r.data_disponibilizacao || r.datadisponibilizacao || '').slice(0, 10),
      tribunal: r.siglaTribunal || '',
      tipo: r.tipoComunicacao || '',
      documento: r.tipoDocumento || '',
      orgao: r.nomeOrgao || '',
      classe: r.nomeClasse || '',
      codClasse: r.codigoClasse != null ? String(r.codigoClasse) : '',
      destinatarios: (r.destinatarios || []).map((d) => ({nome: String(d.nome || ''), polo: String(d.polo || '')})).filter((d) => d.nome),
      processo: proc,
      mascara: r.numeroprocessocommascara || mascarar(proc),
      texto: textoPlano(r.texto),
      link: /^https?:\/\//i.test(r.link || '') ? r.link : '',
      lida: false,
    };
  }
  function mascarar(d) {
    return d.length === 20 ? d.slice(0, 7) + '-' + d.slice(7, 9) + '.' + d.slice(9, 13) + '.' + d[13] + '.' + d.slice(14, 16) + '.' + d.slice(16) : d;
  }
  /** Junta itens novos aos existentes, sem duplicar (chave: id do DJEN). Itens já existentes mantêm "lida". */
  function mesclar(existentes, brutos, agora) {
    const porId = new Map((existentes || []).map((x) => [x.id, x]));
    let novos = 0;
    for (const r of brutos || []) {
      const it = normalizarItem(r);
      if (!it.id || porId.has(it.id)) continue;
      it.achadaEm = agora || '';
      porId.set(it.id, it);
      novos++;
    }
    const itens = [...porId.values()].sort((a, b) => b.data.localeCompare(a.data) || b.id.localeCompare(a.id));
    return {itens, novos};
  }

  // ---------- extração (para cadastro e sugestões) ----------
  const semAcento = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
  const ATIVO = ['EXEQUENTE', 'AUTOR', 'AUTORA', 'REQUERENTE', 'CREDOR', 'CREDORA'];
  const PASSIVO = ['EXECUTADO', 'EXECUTADA', 'REU', 'RE', 'REQUERIDO', 'REQUERIDA', 'DEVEDOR', 'DEVEDORA'];
  const ROTULO = /^([A-ZÀ-Ü]+)(?:\s*\((?:A|AS|OS|S)\)|S)?\s*(?::\s*(.*))?$/;

  /** Partes pelo cabeçalho do texto ("EXEQUENTE : NOME" na mesma linha ou na seguinte). */
  function partes(it) {
    const linhas = String(it.texto || '').split('\n').map((l) => l.trim()).filter(Boolean);
    const ativo = [], passivo = [];
    for (let i = 0; i < linhas.length && i < 40; i++) {
      const m = ROTULO.exec(linhas[i]);
      if (!m) continue;
      const r0 = semAcento(m[1]), r = /S$/.test(r0) && !ATIVO.includes(r0) && !PASSIVO.includes(r0) ? r0.slice(0, -1) : r0; // plural
      const lista = ATIVO.includes(r) ? ativo : PASSIVO.includes(r) ? passivo : null;
      if (!lista) continue;
      let nome = m[2];
      if (!nome && /^:/.test(linhas[i + 1] || '')) { nome = linhas[i + 1].replace(/^:\s*/, ''); i++; }
      nome = String(nome || '').replace(/\s*\(OAB[^)]*\)/gi, '').trim();
      if (nome && !lista.includes(nome)) lista.push(nome);
    }
    if (!passivo.length) {
      // corpo da decisão: "... proposto por X em face de NOME EM CAIXA ALTA ..."
      const m = /\bem face de\s+([A-ZÀ-Ü][A-ZÀ-Ü'.\- ]{3,90}?[A-ZÀ-Ü])(?=\s*(?:[,.;]|\s(?:em|no|na|para|que|referente|objetivando|visando)\b))/.exec(String(it.texto || '').replace(/\s+/g, ' '));
      if (m && !/\bLTDA\b|\bS\.?A\.?$/.test(m[1])) passivo.push(m[1].trim());
    }
    if (!ativo.length) (it.destinatarios || []).filter((d) => d.polo === 'A').forEach((d) => ativo.includes(d.nome) || ativo.push(d.nome));
    if (!passivo.length) (it.destinatarios || []).filter((d) => d.polo === 'P').forEach((d) => passivo.includes(d.nome) || passivo.push(d.nome));
    return {ativo, passivo};
  }
  function partesTexto(p) {
    const j = (l) => l.join(' e ');
    return p.ativo.length || p.passivo.length ? [j(p.ativo), j(p.passivo)].filter(Boolean).join(' x ') : '';
  }

  /** Origem da ferramenta a partir da classe processual. */
  function origem(it) {
    const c = semAcento(it.classe);
    if (it.codClasse === '12154' || /EXECUCAO DE TITULO EXTRAJUDICIAL/.test(c)) return 'execucao';
    if (it.codClasse === '156' || it.codClasse === '40' || /CUMPRIMENTO DE SENTENCA|MONITORIA/.test(c)) return 'cumprimento';
    return 'outra';
  }

  /** Prazo mencionado na intimação: {dias, uteis, descricao, incerto} ou null.
      Prefere a frase que dá uma ordem à parte (intime-se / fica intimada / providencie…);
      sem ela, usa a primeira menção a prazo e marca incerto (pode ser prazo de terceiro). */
  const RE_PRAZO = /(?:prazo(?:\s+(?:legal|comum))?\s*(?:de|:)?|\bem|\bdentro de)\s*(\d{1,3})\s*(?:\([^)]{0,30}\))?\s*dias?(\s*[uú]teis|\s*corridos)?/i;
  const RE_ORDEM = /\b(?:intime(?:m)?-se|fica(?:m)?\s+intimad[ao]s?|intimad[ao]s?|providencie(?:m)?|manifeste(?:m)?-se|comprove(?:m)?|recolha(?:m)?|junte(?:m)?|apresente(?:m)?|emende(?:m)?|indique(?:m)?|especifique(?:m)?|diga(?:m)?|informe(?:m)?)\b/i;
  const VAGO = /^(?:tanto|isso|isto|tal fim|esse fim|este fim|o fim)\b/i;
  function descricaoDaOrdem(frase) {
    const f = frase.replace(/,?\s*(?:no prazo|dentro do prazo|em)\s+(?:de\s+)?\d{1,3}\s*(?:\([^)]{0,30}\))?\s*dias?(?:\s*[uú]teis|\s*corridos)?\s*,?/gi, ' ').replace(/\s+/g, ' ');
    let m = /\bpara\s*,?\s*(?:que\s*,?\s*)?([^,.;:()]{4,120})/i.exec(f.slice(f.search(RE_ORDEM)));
    let d = m ? m[1].trim() : '';
    if (!d || VAGO.test(d)) {
      m = /\b(providencie(?:m)?|manifeste(?:m)?-se|comprove(?:m)?|recolha(?:m)?|junte(?:m)?|apresente(?:m)?|emende(?:m)?|indique(?:m)?|especifique(?:m)?|diga(?:m)?|informe(?:m)?)\b([^.;:()]{0,110})/i.exec(f);
      d = m ? (m[1] + m[2]).replace(/^(\S+)\s+(?:a|o)\s+parte\s+\S+\s*,?\s*/i, '$1 ').trim() : '';
    }
    d = d.replace(/\s+(?:sob pena|sob as penas)\b.*$/i, '').replace(/[\s,]+$/, '');
    if (d.length > 90) d = d.slice(0, 90).replace(/\s+\S*$/, '') + '…';
    return VAGO.test(d) ? '' : d;
  }
  function prazo(it) {
    const frases = String(it.texto || '').split(/\n|(?<=[.;])\s+(?=[A-ZÀ-Ü0-9])/).map((f) => f.replace(/\s+/g, ' ').trim()).filter(Boolean);
    let frase = frases.find((f) => RE_PRAZO.test(f) && RE_ORDEM.test(f));
    let ordem = frase, incerto = !frase;
    if (!frase) {
      frase = frases.find((f) => RE_PRAZO.test(f));
      if (!frase) return null;
      // ato ordinatório padrão: "Fica intimada … para X." + "Prazo: 15 dias." em frases separadas
      if (frase.trim().length <= 40) { ordem = frases.find((f) => RE_ORDEM.test(f)); incerto = !ordem; }
    }
    const m = RE_PRAZO.exec(frase);
    const dias = Number(m[1]);
    if (!dias || dias > 365) return null;
    let desc = ordem ? descricaoDaOrdem(ordem) : '';
    if (!desc) desc = (it.documento || it.tipo || 'Intimação').trim();
    desc = desc.charAt(0).toUpperCase() + desc.slice(1);
    // destinatário da ordem: trecho entre o verbo ("intime-se", "fica intimada"…) e o "para"
    const ini = ordem ? ordem.search(RE_ORDEM) : -1, fimP = ordem ? ordem.slice(ini).search(/\bpara\b/i) : -1;
    const contraria = ini >= 0 && fimP > 0 && /\b(?:parte\s+(?:vencida|executada|devedora|requerida|r[ée])|executad[oa]s?|devedor(?:a|es)?)\b/i.test(ordem.slice(ini, ini + fimP));
    if (contraria) desc = 'Prazo da parte contrária: ' + desc.charAt(0).toLowerCase() + desc.slice(1);
    return {dias, uteis: m[2] ? /[uú]teis/i.test(m[2]) : null, descricao: desc, incerto, contraria: !!contraria};
  }

  /** Situação sugerida pelo texto (conservador; null se nada claro). */
  const SITUACOES = [
    [/\bart\.?\s*921\b|suspens[aã]o d[ao] (?:execu[cç][aã]o|processo|feito)\s+(?:nos termos|com fundamento)/i, 'Suspenso (execução frustrada)'],
    [/\b(?:apresentou|op[oô]s|ofereceu|interp[oô]s)\s+(?:a\s+)?(?:impugna[cç][aã]o|embargos)\b|\b(?:impugna[cç][aã]o|embargos)\s+(?:apresentad|opost|oferecid)/i, 'Embargos/impugnação em andamento'],
    // Só sinais fortes: leilão, penhora, SISBAJUD etc. aparecem em textos-padrão (art. 523, acordos) e erravam.
    [/\bcita[cç][aã]o (?:negativa|frustrada)|\bmandado (?:de cita[cç][aã]o )?n[aã]o cumprido|\bAR(?:MP)? (?:negativo|devolvido)/i, 'Aguardando citação'],
  ];
  function situacao(it) {
    const t = String(it.texto || '');
    for (const [re, s] of SITUACOES) if (re.test(t)) return s;
    return null;
  }

  /** Audiência mencionada na intimação (designação, redesignação ou cancelamento), ou null.
      {data, hora 'HH:MM'|'', tipo 'conciliacao'|'instrucao'|'saneamento'|'outra', modalidade 'virtual'|'presencial'|'hibrida'|'',
       link, local, redesignada, cancelada, trecho}. Só aceita data igual ou posterior à disponibilização
      (evita "audiência realizada em …"). Sempre sugestão: o usuário confere e aplica. */
  const MESES = {janeiro: 1, fevereiro: 2, 'março': 3, marco: 3, abril: 4, maio: 5, junho: 6, julho: 7, agosto: 8, setembro: 9, outubro: 10, novembro: 11, dezembro: 12};
  const RE_DATA_AUD = /\b(\d{1,2})\s*\/\s*(\d{1,2})\s*\/\s*(\d{4})\b|\b(\d{1,2})(?:º|°|o)?\s+de\s+(janeiro|fevereiro|mar[çc]o|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)\s+de\s+(\d{4})\b/gi;
  const RE_HORA_AUD = /(?:(?:^|[\s,;(])[àa]s|\bhor[áa]rio(?:\s+de)?|\bhora\s*:)\s*(\d{1,2})\s*(?:h(?:oras?)?|:)\s*(\d{2})?/i;
  const pad2 = (n) => String(n).padStart(2, '0');
  function datasEm(trecho) {
    const out = []; let m; RE_DATA_AUD.lastIndex = 0;
    while ((m = RE_DATA_AUD.exec(trecho))) {
      const d = Number(m[1] || m[4]), mes = m[2] ? Number(m[2]) : MESES[semAcento(m[5]).toLowerCase()] || MESES[m[5].toLowerCase()], a = Number(m[3] || m[6]);
      if (d >= 1 && d <= 31 && mes >= 1 && mes <= 12) out.push({data: a + '-' + pad2(mes) + '-' + pad2(d), i: m.index, fim: m.index + m[0].length});
    }
    return out;
  }
  function horaEm(trecho) {
    const m = RE_HORA_AUD.exec(trecho);
    if (!m) return '';
    const h = Number(m[1]), mi = Number(m[2] || 0);
    return h <= 23 && mi <= 59 ? pad2(h) + ':' + pad2(mi) : '';
  }
  function audiencia(it) {
    const t = String(it.texto || '').replace(/\s+/g, ' ');
    if (!/audi[êe]ncia/i.test(t)) return null;
    const desde = String(it.data || '').slice(0, 10);
    const cancelada = /cancel(?:o|a-se|ad[ao]|amento)\b[^.]{0,80}audi[êe]ncia|audi[êe]ncia[^.]{0,120}\b(?:cancelad|sem efeito|retirad[ao] de pauta)/i.test(t);
    const re = /audi[êe]ncia/gi; let m, achou = null;
    while ((m = re.exec(t)) && !achou) {
      // data depois da palavra (até 400 caracteres) ou, sem ela, logo antes ("designo o dia X para a audiência")
      const depois = t.slice(m.index, m.index + 400), antes = t.slice(Math.max(0, m.index - 160), m.index);
      const ok = (x) => !desde || x.data >= desde;
      let d = datasEm(depois).find(ok), base = depois;
      if (!d) { d = datasEm(antes).filter(ok).pop(); base = antes; }
      if (!d) continue;
      const hora = horaEm(base.slice(d.fim, d.fim + 90)) || horaEm(base.slice(Math.max(0, d.i - 60), d.i)) || horaEm(depois);
      achou = {data: d.data, hora, trecho: t.slice(Math.max(0, m.index - 80), m.index + 320).trim(), janela: antes + depois};
    }
    if (!achou && !cancelada) return null;
    const ctx = semAcento(achou ? achou.janela : t);
    const tipo = /CONCILIA|MEDIA/.test(ctx) ? 'conciliacao' : /INSTRU/.test(ctx) ? 'instrucao' : /SANEAMENTO/.test(ctx) ? 'saneamento' : 'outra';
    const modalidade = /HIBRID/.test(semAcento(t)) ? 'hibrida'
      : /VIDEOCONFER|VIRTUAL|TELEPRESENCIAL|\bTEAMS\b|\bZOOM\b|GOOGLE MEET|WEBEX|\bON-?LINE\b/.test(semAcento(t)) ? 'virtual'
      : /\bPRESENCIAL\b|\bSALA\b/.test(semAcento(t)) ? 'presencial' : '';
    const links = (t.match(/https?:\/\/[^\s<>"')]+/g) || []).map((u) => u.replace(/[.,;:]+$/, ''));
    const link = links.find((u) => /teams|zoom|meet\.|webex|jitsi|videoconf|audiencia|scheduler/i.test(u)) || '';
    const lm = /\b(sala\s+[^.;]{1,120}|local\s*:?\s*[^.;]{3,120})/i.exec(achou ? achou.janela : t);
    return {data: achou ? achou.data : '', hora: achou ? achou.hora : '', tipo, modalidade, link,
      local: modalidade !== 'virtual' && lm ? lm[1].replace(/^local\s*:?\s*/i, '').trim() : '', redesignada: /redesign|remarc|nova data/i.test(t), cancelada: cancelada && !(achou && /redesign/i.test(t)),
      trecho: achou ? achou.trecho : ''};
  }

  /** Dados para cadastrar um processo a partir das intimações dele (mais recente primeiro). */
  function dadosCadastro(itens) {
    const ord = [...itens].sort((a, b) => b.data.localeCompare(a.data));
    let pt = {ativo: [], passivo: []};
    for (const it of ord) { const p = partes(it); if (p.ativo.length + p.passivo.length > pt.ativo.length + pt.passivo.length) pt = p; if (pt.ativo.length && pt.passivo.length) break; }
    const ult = ord[0] || {};
    return {
      numero: ult.mascara || '',
      partes: partesTexto(pt),
      ativo: pt.ativo.join(' e '),
      passivo: pt.passivo.join(' e '),
      origem: ord.map(origem).find((o) => o !== 'outra') || 'outra',
      orgao: ult.orgao ? ult.orgao + (ult.tribunal ? ' (' + ult.tribunal + ')' : '') : '',
      classe: String(ult.classe || '').toLocaleUpperCase('pt-BR'), // o CNJ manda caixa quebrada ("EXECUçãO")
    };
  }

  // ---------- rede ----------
  function url(p) {
    const q = new URLSearchParams({numeroOab: digitos(p.oab), ufOab: String(p.uf || '').toUpperCase(),
      dataDisponibilizacaoInicio: p.inicio, dataDisponibilizacaoFim: p.fim, itensPorPagina: String(POR_PAGINA), pagina: String(p.pagina || 1)});
    return API + '?' + q.toString();
  }
  const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

  /** Busca todas as páginas. fetchFn e aviso são injetáveis (testes / mensagens na tela). */
  async function buscar(p, opts) {
    const o = Object.assign({fetchFn: (typeof fetch !== 'undefined' ? fetch.bind(globalThis) : null), aviso: () => {}, esperarFn: esperar, tentativas: 4}, opts || {});
    if (!digitos(p.oab) || !p.uf) throw new Error('Informe o número e a UF da OAB.');
    const todos = [];
    let pagina = 1, total = null;
    while (true) {
      let r, tent = 0;
      while (true) {
        try { r = await o.fetchFn(url(Object.assign({}, p, {pagina}))); }
        catch (e) { throw new Error('Não foi possível falar com o DJEN (verifique a internet).'); }
        if (r.status === 429 && ++tent < o.tentativas) {
          const ra = Number(r.headers && r.headers.get && r.headers.get('Retry-After'));
          const s = ra > 0 && ra < 300 ? ra : 30;
          o.aviso('Limite de consultas do CNJ atingido. Tentando de novo em ' + s + ' s…');
          await o.esperarFn(s * 1000);
          continue;
        }
        break;
      }
      if (r.status === 429) throw new Error('O CNJ limitou as consultas. Tente de novo em alguns minutos.');
      if (!r.ok) throw new Error('O DJEN respondeu com erro ' + r.status + '.');
      const j = await r.json();
      const itens = j.items || [];
      if (total === null) total = Number(j.count) || 0;
      todos.push(...itens);
      if (!itens.length || todos.length >= total || itens.length < POR_PAGINA || pagina >= 50) break;
      pagina++;
    }
    return {itens: todos, total: total || 0};
  }

  return {API, janela, normalizarItem, mesclar, textoPlano, buscar, url, mascarar, digitos, somaDias,
    partes, partesTexto, origem, prazo, situacao, audiencia, dadosCadastro};
});
