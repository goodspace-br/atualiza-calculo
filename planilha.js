// Cadastro de processos por planilha (09/12/2026): lê o texto colado do Excel (colunas separadas por tabulação)
// ou um arquivo .csv (; ou ,). Reconhece as colunas pelo cabeçalho; sem cabeçalho, usa a ordem
// número, polo ativo, polo passivo, situação. UMD: window.Planilha no navegador, require no Node.
(function (raiz, fab) {
  if (typeof module === 'object' && module.exports) module.exports = fab();
  else raiz.Planilha = fab();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  // campo -> expressões que reconhecem o cabeçalho (já normalizado)
  const COLUNAS = [
    ['numero', /^(n|no|num|numero)( (do|de))?( processo| autos| cnj)?$|^processo$|^autos$|numero (do )?processo/],
    ['ativo', /polo ativo|exequente|credor|^autor|requerente|^cliente/],
    ['passivo', /polo passivo|executad|devedor|^reu|requerid|^parte( contraria)?$|^aluno|^nome$/],
    ['fase', /situacao|^fase|^status|andamento/],
    ['origem', /origem|^tipo( de acao| do processo)?$|^classe|^acao$/],
    ['prazoData', /data (do |final do )?prazo|^vencimento( do prazo)?$|^prazo final/],
    ['prazo', /^prazo( em curso)?$|descricao do prazo/],
    ['juizo', /juizo|^vara|^orgao|comarca/],
    ['anotacoes', /anotac|observac|^obs$|nota/],
  ];
  const ORDEM_SEM_CAB = ['numero', 'ativo', 'passivo', 'fase'];

  function separar(linha, sep) {
    if (sep === '\t') return linha.split('\t');
    const out = []; let cur = '', q = false;
    for (let i = 0; i < linha.length; i++) {
      const c = linha[i];
      if (q) { if (c === '"' && linha[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
      else if (c === '"' && !cur.trim()) q = true;
      else if (c === sep) { out.push(cur); cur = ''; }
      else cur += c;
    }
    out.push(cur);
    return out;
  }
  function data(s) {
    const t = String(s || '').trim();
    let m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/);
    if (m) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; return y + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0'); }
    m = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? m[0] : '';
  }
  function origem(s) {
    const t = norm(s);
    if (!t) return '';
    if (/execu/.test(t) && !/cumpr/.test(t)) return 'execucao';
    if (/cumpr|monit|senten/.test(t)) return 'cumprimento';
    return 'outra';
  }
  const mascara = (d) => d.replace(/^(\d{7})(\d{2})(\d{4})(\d)(\d{2})(\d{4})$/, '$1-$2.$3.$4.$5.$6');

  // -> {colunas:[campo|null], cabecalho:bool, linhas:[{numero, digitos, ativo, passivo, fase, origem, prazo, prazoData, juizo, anotacoes, avisos[]}]}
  function ler(texto) {
    const brutas = String(texto || '').replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim());
    if (!brutas.length) return {colunas: [], cabecalho: false, linhas: []};
    const sep = brutas[0].includes('\t') ? '\t' : (brutas[0].split(';').length >= brutas[0].split(',').length ? ';' : ',');
    const rows = brutas.map((l) => separar(l, sep).map((c) => c.trim()));
    const usados = new Set();
    const cab = rows[0].map((h) => {
      const n = norm(h);
      const c = COLUNAS.find(([k, re]) => !usados.has(k) && re.test(n));
      if (c) usados.add(c[0]);
      return c ? c[0] : null;
    });
    // cabeçalho = reconhece colunas e não tem algarismos (a linha de dados traz o número do processo)
    const temCab = !rows[0].some((c) => /\d/.test(c)) && (cab.includes('numero') || cab.filter(Boolean).length >= 2);
    const colunas = temCab ? cab : rows[0].map((_, i) => ORDEM_SEM_CAB[i] || null);
    const linhas = (temCab ? rows.slice(1) : rows).map((r) => {
      const o = {numero: '', ativo: '', passivo: '', fase: '', origem: '', prazo: '', prazoData: '', juizo: '', anotacoes: '', avisos: []};
      colunas.forEach((k, i) => { if (k && r[i] != null && r[i] !== '') o[k] = o[k] ? o[k] + ' ' + r[i] : r[i]; });
      o.digitos = o.numero.replace(/\D/g, '');
      if (o.digitos.length === 20) o.numero = mascara(o.digitos);
      else if (o.numero) o.avisos.push('número fora do padrão CNJ (20 dígitos)');
      const orig = o.origem; o.origem = origem(orig);
      if (o.prazoData) { const d = data(o.prazoData); if (!d) o.avisos.push('data do prazo não reconhecida: ' + o.prazoData); o.prazoData = d; }
      return o;
    }).filter((o) => o.numero || o.passivo || o.ativo);
    return {colunas, cabecalho: temCab, linhas};
  }

  return {ler, data, origem, norm};
});
