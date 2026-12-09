/* Painel da página inicial: prazos de todos os processos, parcelas de acordo, processos parados e
   exportação para agenda (link do Google Agenda e arquivo .ics). Sem dependências.
   UMD: window.Agenda no navegador, require() no Node. Datas sempre 'AAAA-MM-DD'. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Agenda = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const ISO = /^\d{4}-\d{2}-\d{2}/;
  const utc = (s) => { const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return Date.UTC(y, m - 1, d); };
  // dias de "de" até "ate" (positivo se "ate" é depois)
  const entre = (de, ate) => Math.round((utc(ate) - utc(de)) / 864e5);
  function somaDias(s, n) { const d = new Date(utc(s) + n * 864e5); return d.toISOString().slice(0, 10); }
  const dBR = (s) => s ? String(s).slice(0, 10).split('-').reverse().join('/') : '';
  const soDig = (s) => String(s || '').replace(/\D/g, '');
  const encerrado = (p) => /encerrad|arquivad|extint/i.test(String(p.fase || ''));

  // ---------- audiências ----------
  const TIPOS_AUD = {conciliacao: 'Conciliação/mediação', instrucao: 'Instrução e julgamento', saneamento: 'Saneamento', outra: 'Outra'};
  const MODALIDADES_AUD = {virtual: 'Virtual (videoconferência)', presencial: 'Presencial', hibrida: 'Híbrida'};
  const HORA = /^\d{2}:\d{2}$/;
  function tituloAudiencia(a) {
    const t = {conciliacao: 'Audiência de conciliação/mediação', instrucao: 'Audiência de instrução e julgamento', saneamento: 'Audiência de saneamento'}[a.tipo] || (a.descricao ? 'Audiência: ' + a.descricao : 'Audiência');
    return t + (a.modalidade === 'virtual' ? ' (virtual)' : a.modalidade === 'hibrida' ? ' (híbrida)' : '');
  }
  // Audiências ainda designadas, da mais próxima para a mais distante.
  const designadas = (p) => (p.audiencias || []).filter((a) => (a.situacao || 'designada') === 'designada' && a.data && ISO.test(a.data))
    .sort((x, y) => (x.data + (x.hora || '')).localeCompare(y.data + (y.hora || '')));

  // Eventos com data: prazo em curso de cada processo, audiências designadas e parcelas de acordo em aberto (acordo em cumprimento).
  function eventos(processos) {
    const out = [];
    (processos || []).forEach((p) => {
      const z = p.prazo || {};
      if (z.data && ISO.test(z.data)) out.push({tipo: 'prazo', pid: p.id, numero: p.numero || '', passivo: p.passivo || '', data: z.data.slice(0, 10), titulo: z.descricao || 'Prazo'});
      designadas(p).forEach((a) => out.push({tipo: 'audiencia', pid: p.id, audId: a.id, numero: p.numero || '', passivo: p.passivo || '', data: a.data.slice(0, 10),
        hora: HORA.test(a.hora || '') ? a.hora : '', titulo: tituloAudiencia(a), link: String(a.link || '').trim(), local: String(a.local || '').trim(),
        modalidade: a.modalidade || ''}));
      (p.acordos || []).filter((a) => (a.situacao || 'cumprimento') === 'cumprimento').forEach((a) => {
        const abertas = (a.parcelas || []).filter((x) => !x.pagoEm && x.venc && ISO.test(x.venc));
        const P = (a.parcelas || []).filter((y) => !y.entrada);
        abertas.forEach((x) => {
          const rot = x.entrada ? 'entrada' : 'parcela ' + (P.indexOf(x) + 1) + '/' + P.length;
          out.push({tipo: 'acordo', pid: p.id, aid: a.id, parcelaId: x.id, numero: p.numero || '', passivo: p.passivo || '', data: x.venc,
            titulo: 'Acordo: ' + rot + ' (conferir pagamento)', valor: Number(x.valor) || 0});
        });
      });
    });
    return out.sort((a, b) => a.data.localeCompare(b.data) || (a.hora || '').localeCompare(b.hora || '') || String(a.numero).localeCompare(String(b.numero)));
  }

  // Separa por urgência. Das parcelas de acordo, só a vencida mais antiga e a próxima de cada acordo
  // entram no painel (as outras só na exportação), para não lotar a tela.
  function grupos(evs, hoje, janela) {
    const j = janela || 7, g = {vencidos: [], hoje: [], proximos: [], depois: []};
    const vistos = {};
    (evs || []).forEach((e) => {
      const d = entre(hoje, e.data);
      if (e.tipo === 'acordo') {
        const k = e.aid + (d < 0 ? ':v' : ':f');
        if (vistos[k]) return; vistos[k] = true;
      }
      const x = Object.assign({}, e, {dias: d});
      if (d < 0) g.vencidos.push(x); else if (d === 0) g.hoje.push(x); else if (d <= j) g.proximos.push(x); else g.depois.push(x);
    });
    return g;
  }

  // Última movimentação conhecida do processo: intimação do DJEN, cálculo salvo, petição, pesquisa de
  // bens, pagamento de acordo, mudança de situação ou cadastro. Devolve {data, oque}.
  function ultimaMov(p, itensDjen) {
    const c = [];
    const add = (d, oque) => { if (d && ISO.test(d)) c.push({data: String(d).slice(0, 10), oque}); };
    const n = soDig(p.numero);
    if (n) (itensDjen || []).filter((x) => x.processo === n).forEach((x) => add(x.data, 'Intimação no DJEN'));
    (p.historico || []).forEach((h) => add(h.salvoEm, 'Cálculo salvo'));
    (p.peticoes || []).forEach((x) => { add(x.protocoladaEm, 'Petição protocolada'); add(x.criada, 'Petição criada'); });
    (p.bens || []).forEach((b) => add(b.data, 'Pesquisa de bens (' + (b.sistema || 'sistema') + ')'));
    (p.acordos || []).forEach((a) => { add(a.data, 'Acordo'); (a.parcelas || []).forEach((x) => add(x.pagoEm, 'Pagamento de acordo')); });
    (p.audiencias || []).forEach((a) => { add(a.criada, 'Audiência designada'); if (a.situacao === 'realizada') add(a.data, 'Audiência realizada'); });
    add(p.faseEm, 'Situação alterada');
    add(p.criado, 'Cadastro');
    if (!c.length) return null;
    return c.sort((a, b) => b.data.localeCompare(a.data))[0];
  }

  // Processos sem movimentação há "limite" dias ou mais (encerrados ficam de fora), do mais parado ao menos.
  function parados(processos, itensDjen, hoje, limite) {
    const L = Number(limite) > 0 ? Number(limite) : 90;
    return (processos || []).filter((p) => !encerrado(p)).map((p) => {
      const u = ultimaMov(p, itensDjen);
      return {p, data: u ? u.data : '', oque: u ? u.oque : 'Sem registro', dias: u ? entre(u.data, hoje) : Infinity};
    }).filter((x) => x.dias >= L).sort((a, b) => b.dias - a.dias);
  }

  // ---------- agenda ----------
  function textoEvento(e, opt) {
    const o = opt || {};
    const proc = e.numero ? 'Proc. ' + e.numero : 'Processo sem número';
    if (e.tipo === 'audiencia') {
      const det = [e.hora ? 'Horário: ' + e.hora + ' (horário de Brasília).' : 'Horário não informado: conferir no eproc.',
        e.modalidade ? 'Modalidade: ' + (MODALIDADES_AUD[e.modalidade] || e.modalidade) + '.' : '', e.link ? 'Link: ' + e.link : '', e.local ? 'Local: ' + e.local : '',
        o.comParte && e.passivo ? 'Parte: ' + e.passivo : '', 'Conferir data, hora e link no eproc. Gerado pelo Nexo.'].filter(Boolean).join('\n');
      return {titulo: e.titulo + ' — ' + proc, det, local: e.link || e.local || ''};
    }
    const titulo = (e.tipo === 'acordo' ? '' : 'Prazo: ') + e.titulo + ' — ' + proc;
    const det = [e.tipo === 'acordo' ? 'Vencimento de parcela de acordo: conferir se foi paga.' : 'Data final do prazo (conferir no eproc).',
      o.comParte && e.passivo ? 'Parte: ' + e.passivo : '', e.valor ? 'Valor: R$ ' + e.valor.toLocaleString('pt-BR', {minimumFractionDigits: 2}) : '', 'Gerado pelo Nexo.'].filter(Boolean).join('\n');
    return {titulo, det, local: ''};
  }
  const compacta = (s) => String(s).slice(0, 10).replace(/-/g, '');
  // Início e fim de um evento com hora (duração padrão de 1 h), como 'AAAAMMDDTHHMMSS' no horário local informado.
  // Brasília não tem horário de verão desde 2019: UTC = local + 3 h (usado no .ics, em UTC).
  function horario(e, minutos, utc) {
    const [y, m, d] = e.data.split('-').map(Number), [h, mi] = e.hora.split(':').map(Number);
    const f = (dt) => dt.toISOString().replace(/[-:]/g, '').slice(0, 15) + (utc ? 'Z' : '');
    const ini = new Date(Date.UTC(y, m - 1, d, h + (utc ? 3 : 0), mi));
    return [f(ini), f(new Date(ini.getTime() + (minutos || 60) * 60000))];
  }
  // Abre o formulário de novo evento do Google Agenda já preenchido; o usuário confere e salva.
  // Prazos e parcelas: dia inteiro. Audiência com hora: evento de 1 h no fuso de Brasília.
  function linkGoogle(e, opt) {
    const t = textoEvento(e, opt);
    const datas = e.hora ? horario(e, 60).join('/') + '&ctz=America/Sao_Paulo' : compacta(e.data) + '/' + compacta(somaDias(e.data, 1));
    const q = 'action=TEMPLATE&text=' + encodeURIComponent(t.titulo) + '&dates=' + datas + '&details=' + encodeURIComponent(t.det) + (t.local ? '&location=' + encodeURIComponent(t.local) : '');
    return 'https://calendar.google.com/calendar/render?' + q;
  }
  // Arquivo .ics (iCalendar) com eventos de dia inteiro e lembrete na véspera. O UID é estável para o
  // mesmo processo, tipo e data: importar de novo não duplica no Google Agenda.
  const escIcs = (s) => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
  function dobra(l) { const out = []; let s = l; while (s.length > 74) { out.push(s.slice(0, 74)); s = ' ' + s.slice(74); } out.push(s); return out.join('\r\n'); }
  function ics(evs, opt) {
    const o = opt || {}, agora = (o.agora || new Date().toISOString()).replace(/[-:]/g, '').replace(/\.\d+/, '').slice(0, 15) + 'Z';
    const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Nexo//Prazos//PT-BR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:Nexo — prazos'];
    const alarme = (t, gatilho) => ['BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + escIcs(t.titulo), 'TRIGGER:' + gatilho, 'END:VALARM'];
    (evs || []).forEach((e) => {
      const t = textoEvento(e, o);
      if (e.tipo === 'audiencia') {
        // UID só pelo id da audiência: se for redesignada, reimportar atualiza o mesmo evento
        const quando = e.hora ? (([i, f]) => ['DTSTART:' + i, 'DTEND:' + f])(horario(e, 60, true)) : ['DTSTART;VALUE=DATE:' + compacta(e.data), 'DTEND;VALUE=DATE:' + compacta(somaDias(e.data, 1))];
        L.push('BEGIN:VEVENT', 'UID:nexo-audiencia-' + (e.audId || e.pid) + '@nexo', 'DTSTAMP:' + agora, ...quando,
          'SUMMARY:' + escIcs(t.titulo), 'DESCRIPTION:' + escIcs(t.det), ...(t.local ? ['LOCATION:' + escIcs(t.local)] : []), ...(e.link ? ['URL:' + e.link] : []),
          'TRANSP:OPAQUE', ...alarme(t, '-P1D'), ...(e.hora ? alarme(t, '-PT1H') : []), 'END:VEVENT');
        return;
      }
      L.push('BEGIN:VEVENT', 'UID:nexo-' + e.tipo + '-' + (e.parcelaId || e.pid) + '-' + compacta(e.data) + '@nexo', 'DTSTAMP:' + agora,
        'DTSTART;VALUE=DATE:' + compacta(e.data), 'DTEND;VALUE=DATE:' + compacta(somaDias(e.data, 1)),
        'SUMMARY:' + escIcs(t.titulo), 'DESCRIPTION:' + escIcs(t.det), 'TRANSP:TRANSPARENT',
        ...alarme(t, '-PT15H'), 'END:VEVENT');
    });
    L.push('END:VCALENDAR');
    return L.map(dobra).join('\r\n') + '\r\n';
  }

  // Planilha CSV no formato do Excel em português: separador ";", números com vírgula, datas dd/mm/aaaa,
  // BOM para os acentos. Células: string, número (vira 1234,56) ou {data:'AAAA-MM-DD'}.
  function csv(cab, linhas) {
    const cel = (v) => {
      if (v === null || v === undefined) return '';
      if (typeof v === 'number') return isFinite(v) ? v.toFixed(2).replace('.', ',') : '';
      if (typeof v === 'object' && 'data' in v) return dBR(v.data);
      const s = String(v);
      return /[";\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    return '﻿' + [cab, ...linhas].map((l) => l.map(cel).join(';')).join('\r\n') + '\r\n';
  }

  return {eventos, grupos, ultimaMov, parados, linkGoogle, ics, csv, entre, somaDias, dBR, encerrado,
    TIPOS_AUD, MODALIDADES_AUD, tituloAudiencia, designadas};
});
