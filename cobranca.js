// Simulador de acordo, mensagem ao devedor, PIX "copia e cola" (BR Code do Banco Central) e QR Code (09/12/2026).
// Tudo no navegador, sem serviço externo. UMD: window.Cobranca no navegador, require no Node.
(function (raiz, fab) {
  if (typeof module === 'object' && module.exports) module.exports = fab();
  else raiz.Cobranca = fab();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const r2 = (v) => Math.round((Number(v) || 0) * 100 + Number.EPSILON * 100) / 100;
  const num = (s) => { const t = String(s == null ? '' : s).replace(/[R$\s%]/g, ''); if (!t) return null; const n = Number(t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t); return Number.isFinite(n) ? n : null; };
  const moeda = (v) => 'R$ ' + (Number(v) || 0).toLocaleString('pt-BR', {minimumFractionDigits: 2, maximumFractionDigits: 2});
  const dBR = (s) => s ? String(s).slice(0, 10).split('-').reverse().join('/') : '';
  function somaMeses(s, n) {
    const [y, m, d] = String(s).slice(0, 10).split('-').map(Number), t = (m - 1) + n, ano = y + Math.floor(t / 12), mes = ((t % 12) + 12) % 12;
    const ult = new Date(Date.UTC(ano, mes + 1, 0)).getUTCDate();
    return new Date(Date.UTC(ano, mes, Math.min(d, ult))).toISOString().slice(0, 10);
  }

  // ---------- simulação ----------
  // o = {base, desconto (%), entrada (R$), n (parcelas, 0 = à vista), dataEntrada, primeira}
  // -> {base, desconto, total, economia, aVista, entrada, n, parcela, ultima, parcelas[{venc, valor, entrada}]}
  function simular(o) {
    const base = r2(num(o.base) || 0), desc = Math.min(100, Math.max(0, num(o.desconto) || 0));
    const total = r2(base * (1 - desc / 100)), n = Math.max(0, Math.floor(Number(o.n) || 0));
    const aVista = n === 0;
    const entrada = aVista ? total : Math.min(total, r2(num(o.entrada) || 0));
    const resto = r2(total - entrada), parcela = n ? Math.floor(resto / n * 100) / 100 : 0;
    const ultima = n ? r2(resto - parcela * (n - 1)) : 0;
    const parcelas = [];
    if (entrada > 0) parcelas.push({venc: o.dataEntrada || '', valor: entrada, entrada: true});
    for (let i = 0; i < n; i++) parcelas.push({venc: o.primeira ? somaMeses(o.primeira, i) : '', valor: i === n - 1 ? ultima : parcela, entrada: false});
    return {base, desconto: desc, total, economia: r2(base - total), aVista, entrada, n, parcela, ultima, parcelas};
  }
  // Limites autorizados pelo cliente: {descVista, descParcelado, maxParcelas, entradaMin (% do total)} (texto). -> avisos[]
  function conferirLimites(s, lim) {
    const L = lim || {}, av = [];
    const dv = num(L.descVista), dp = num(L.descParcelado), mx = num(L.maxParcelas), em = num(L.entradaMin);
    if (s.aVista && dv !== null && s.desconto > dv + 1e-9) av.push('Desconto de ' + fmtPct(s.desconto) + ' acima do limite à vista (' + fmtPct(dv) + ').');
    if (!s.aVista && dp !== null && s.desconto > dp + 1e-9) av.push('Desconto de ' + fmtPct(s.desconto) + ' acima do limite parcelado (' + fmtPct(dp) + ').');
    if (!s.aVista && mx !== null && s.n > mx) av.push(s.n + ' parcelas: acima do máximo autorizado (' + mx + ').');
    if (!s.aVista && em !== null && s.total > 0 && s.entrada < r2(s.total * em / 100) - 0.004) av.push('Entrada abaixo do mínimo (' + fmtPct(em) + ' do total = ' + moeda(s.total * em / 100) + ').');
    return av;
  }
  const fmtPct = (v) => String(r2(v)).replace('.', ',') + '%';
  function textoProposta(s) {
    if (!s.total) return '';
    if (s.aVista) return 'pagamento à vista de ' + moeda(s.total) + (s.desconto ? ' (desconto de ' + fmtPct(s.desconto) + ')' : '') + (s.parcelas[0] && s.parcelas[0].venc ? ', até ' + dBR(s.parcelas[0].venc) : '');
    const ent = s.entrada > 0 ? 'entrada de ' + moeda(s.entrada) + (s.parcelas[0].venc ? ' até ' + dBR(s.parcelas[0].venc) : '') + ' e ' : '';
    const par = s.n + (s.n === 1 ? ' parcela' : ' parcelas mensais') + ' de ' + moeda(s.parcela) + (s.ultima !== s.parcela ? ' (a última de ' + moeda(s.ultima) + ')' : '');
    const pri = s.parcelas.find((x) => !x.entrada);
    return 'total de ' + moeda(s.total) + (s.desconto ? ' (desconto de ' + fmtPct(s.desconto) + ')' : '') + ', em ' + ent + par + (pri && pri.venc ? ', a primeira em ' + dBR(pri.venc) : '');
  }
  // Troca {chave} pelos valores; chave sem valor some (e a linha fica limpa de espaços duplos).
  function mensagem(modelo, vars) {
    // valor que já termina em . ! ? seguido do ponto do modelo ("{nome}." com "F. T.") não ganha outro ponto
    return String(modelo || '').replace(/\{([a-z_]+)\}(\.?)/g, (m, k, ponto) => {
      const v = vars[k] == null ? '' : String(vars[k]);
      return v + (ponto && /[.!?]\s*$/.test(v) ? '' : ponto);
    }).replace(/[ \t]{2,}/g, ' ').replace(/ +([.,;])/g, '$1').replace(/[ \t]+\n/g, '\n')
      // sem advogado cadastrado, "Sou {advogado}, representante" viraria "Sou, representante"
      .replace(/\bSou,?\s+representante\b/g, 'Escrevo como representante').trim();
  }
  const MSG_PADRAO = 'Olá, {nome}. Sou {advogado}, representante de {credor} no processo nº {processo}.\n\n' +
    'O débito atualizado em {data_calculo} é de {debito}. Para encerrar a cobrança, propomos: {proposta}.\n\n' +
    'A proposta vale até {validade}. {pix_texto}\n\nFico à disposição para conversarmos.';

  // ---------- PIX (BR Code / EMV MPM, manual do Banco Central) ----------
  const semAcento = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9 .\-/@+]/g, '');
  const campo = (id, v) => id + String(v.length).padStart(2, '0') + v;
  function crc16(s) {
    let c = 0xFFFF;
    for (const b of new TextEncoder().encode(s)) { c ^= b << 8; for (let i = 0; i < 8; i++) c = c & 0x8000 ? ((c << 1) ^ 0x1021) & 0xFFFF : (c << 1) & 0xFFFF; }
    return c.toString(16).toUpperCase().padStart(4, '0');
  }
  // Chave: CPF/CNPJ (só dígitos), telefone (+55…), e-mail (minúsculas) ou aleatória (como está).
  function normalizarChave(k) {
    const t = String(k || '').trim();
    if (/@/.test(t)) return t.toLowerCase();
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(t)) return t.toLowerCase();
    const d = t.replace(/\D/g, '');
    if (/^\d{3}\.\d{3}\.\d{3}-\d{2}$/.test(t) || /^\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}$/.test(t)) return d; // CPF / CNPJ com pontuação
    // telefone: com +, ou com parênteses/espaço/hífen (só dígitos e 11 = CPF, que é o caso mais comum de chave)
    if (/^\+/.test(t) || (/[()\s-]/.test(t) && (d.length === 10 || d.length === 11 || d.length === 13))) return '+' + (d.length <= 11 ? '55' + d : d);
    if (d.length === 11 || d.length === 14) return d;
    return t;
  }
  // {chave, nome, cidade, valor, txid, descricao} -> texto "copia e cola"
  function pix(o) {
    const chave = normalizarChave(o.chave);
    if (!chave) throw new Error('Informe a chave PIX.');
    let desc = semAcento(o.descricao || '').slice(0, 40);
    const conta = () => campo('00', 'br.gov.bcb.pix') + campo('01', chave) + (desc ? campo('02', desc) : '');
    while (conta().length > 99 && desc) desc = desc.slice(0, -1);
    if (conta().length > 99) throw new Error('Chave PIX longa demais.');
    const nome = semAcento(o.nome || 'RECEBEDOR').toUpperCase().slice(0, 25).trim() || 'RECEBEDOR';
    const cidade = semAcento(o.cidade || 'BRASIL').toUpperCase().slice(0, 15).trim() || 'BRASIL';
    const txid = (String(o.txid || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 25)) || '***';
    const v = Number(o.valor) > 0 ? r2(o.valor).toFixed(2) : '';
    const sem = campo('00', '01') + campo('26', conta()) + campo('52', '0000') + campo('53', '986') + (v ? campo('54', v) : '') +
      campo('58', 'BR') + campo('59', nome) + campo('60', cidade) + campo('62', campo('05', txid)) + '6304';
    return sem + crc16(sem);
  }

  // ---------- QR Code (modo byte, correção M; algoritmo da norma ISO/IEC 18004) ----------
  const ECC_M = [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28];
  const BLOCOS_M = [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49];
  function modulosBrutos(v) {
    let r = (16 * v + 128) * v + 64;
    if (v >= 2) { const na = Math.floor(v / 7) + 2; r -= (25 * na - 10) * na - 55; if (v >= 7) r -= 36; }
    return r;
  }
  const palavrasDados = (v) => Math.floor(modulosBrutos(v) / 8) - ECC_M[v] * BLOCOS_M[v];
  function gfMul(x, y) { let z = 0; for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11D); z ^= ((y >>> i) & 1) * x; } return z & 0xFF; }
  function rsDivisor(n) {
    const r = new Array(n).fill(0); r[n - 1] = 1; let raiz = 1;
    for (let i = 0; i < n; i++) { for (let j = 0; j < n; j++) { r[j] = gfMul(r[j], raiz); if (j + 1 < n) r[j] ^= r[j + 1]; } raiz = gfMul(raiz, 0x02); }
    return r;
  }
  function rsResto(dados, div) {
    const r = new Array(div.length).fill(0);
    for (const b of dados) { const f = b ^ r.shift(); r.push(0); div.forEach((c, i) => { r[i] ^= gfMul(c, f); }); }
    return r;
  }
  function posAlinhamento(v) {
    if (v === 1) return [];
    const na = Math.floor(v / 7) + 2, tam = v * 4 + 17;
    const passo = v === 32 ? 26 : Math.ceil((v * 4 + 4) / (na * 2 - 2)) * 2;
    const r = [6];
    for (let p = tam - 7; r.length < na; p -= passo) r.splice(1, 0, p);
    return r;
  }
  // -> {tamanho, versao, mascara, m: boolean[y][x]}. opt.versao / opt.mascara forçam (para testes).
  function qr(texto, opt) {
    const o = opt || {}, bytes = Array.from(new TextEncoder().encode(texto));
    let v = o.versao || 1;
    const bitsDados = (ver) => 4 + (ver <= 9 ? 8 : 16) + bytes.length * 8;
    if (!o.versao) { while (v <= 40 && bitsDados(v) > palavrasDados(v) * 8) v++; }
    if (v > 40 || bitsDados(v) > palavrasDados(v) * 8) throw new Error('Texto grande demais para QR Code.');
    // fluxo de bits
    const bb = [], put = (val, len) => { for (let i = len - 1; i >= 0; i--) bb.push((val >>> i) & 1); };
    put(4, 4); put(bytes.length, v <= 9 ? 8 : 16); bytes.forEach((b) => put(b, 8));
    const cap = palavrasDados(v) * 8;
    put(0, Math.min(4, cap - bb.length)); put(0, (8 - bb.length % 8) % 8);
    for (let pad = 0xEC; bb.length < cap; pad ^= 0xEC ^ 0x11) put(pad, 8);
    const dados = []; for (let i = 0; i < bb.length; i += 8) dados.push(bb.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));
    // correção de erros e intercalação
    const nb = BLOCOS_M[v], le = ECC_M[v], brutas = Math.floor(modulosBrutos(v) / 8);
    const curtos = nb - brutas % nb, lenCurto = Math.floor(brutas / nb), div = rsDivisor(le), blocos = [];
    for (let i = 0, k = 0; i < nb; i++) {
      const d = dados.slice(k, k + lenCurto - le + (i < curtos ? 0 : 1)); k += d.length;
      const e = rsResto(d, div); if (i < curtos) d.push(0); blocos.push(d.concat(e));
    }
    const fim = [];
    for (let i = 0; i < blocos[0].length; i++) blocos.forEach((b, j) => { if (i !== lenCurto - le || j >= curtos) fim.push(b[i]); });
    // matriz
    const n = v * 4 + 17, M = Array.from({length: n}, () => new Array(n).fill(false)), F = Array.from({length: n}, () => new Array(n).fill(false));
    const fx = (x, y, d) => { M[y][x] = d; F[y][x] = true; };
    for (let i = 0; i < n; i++) { fx(6, i, i % 2 === 0); fx(i, 6, i % 2 === 0); }
    [[3, 3], [n - 4, 3], [3, n - 4]].forEach(([x, y]) => {
      for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
        const d = Math.max(Math.abs(dx), Math.abs(dy)), xx = x + dx, yy = y + dy;
        if (xx >= 0 && xx < n && yy >= 0 && yy < n) fx(xx, yy, d !== 2 && d !== 4);
      }
    });
    const al = posAlinhamento(v), na = al.length;
    for (let i = 0; i < na; i++) for (let j = 0; j < na; j++) {
      if ((i === 0 && j === 0) || (i === 0 && j === na - 1) || (i === na - 1 && j === 0)) continue;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) fx(al[i] + dx, al[j] + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }
    const formato = (mask) => {
      const d = (0 << 3) | mask; let r = d; // correção M = 00
      for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
      const bits = ((d << 10) | r) ^ 0x5412, b = (i) => ((bits >>> i) & 1) !== 0;
      for (let i = 0; i <= 5; i++) fx(8, i, b(i));
      fx(8, 7, b(6)); fx(8, 8, b(7)); fx(7, 8, b(8));
      for (let i = 9; i < 15; i++) fx(14 - i, 8, b(i));
      for (let i = 0; i < 8; i++) fx(n - 1 - i, 8, b(i));
      for (let i = 8; i < 15; i++) fx(8, n - 15 + i, b(i));
      fx(8, n - 8, true);
    };
    formato(0);
    if (v >= 7) {
      let r = v; for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1F25);
      const bits = (v << 12) | r;
      for (let i = 0; i < 18; i++) { const bt = ((bits >>> i) & 1) !== 0, a = n - 11 + i % 3, b = Math.floor(i / 3); fx(a, b, bt); fx(b, a, bt); }
    }
    let i = 0;
    for (let dir = n - 1; dir >= 1; dir -= 2) {
      if (dir === 6) dir = 5;
      for (let vert = 0; vert < n; vert++) for (let j = 0; j < 2; j++) {
        const x = dir - j, sobe = ((dir + 1) & 2) === 0, y = sobe ? n - 1 - vert : vert;
        if (!F[y][x] && i < fim.length * 8) { M[y][x] = ((fim[i >>> 3] >>> (7 - (i & 7))) & 1) !== 0; i++; }
      }
    }
    const COND = [(x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
      (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => x * y % 2 + x * y % 3 === 0,
      (x, y) => (x * y % 2 + x * y % 3) % 2 === 0, (x, y) => ((x + y) % 2 + x * y % 3) % 2 === 0];
    const mascarar = (k) => { for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!F[y][x] && COND[k](x, y)) M[y][x] = !M[y][x]; };
    let mk = o.mascara;
    if (mk == null) {
      let melhor = Infinity;
      for (let k = 0; k < 8; k++) { mascarar(k); formato(k); const p = penalidade(M, n); if (p < melhor) { melhor = p; mk = k; } mascarar(k); }
    }
    mascarar(mk); formato(mk);
    return {tamanho: n, versao: v, mascara: mk, m: M};
  }
  // Penalidade da norma (regras 1, 2, 3 e 4), para escolher a máscara mais legível.
  function penalidade(M, n) {
    let p = 0;
    const linha = (get) => {
      for (let a = 0; a < n; a++) {
        let cor = null, run = 0;
        for (let b = 0; b < n; b++) { const c = get(a, b); if (c === cor) { run++; if (run === 5) p += 3; else if (run > 5) p++; } else { cor = c; run = 1; } }
        for (let b = 0; b + 10 < n + 1; b++) {
          const s = []; for (let k = 0; k < 11 && b + k < n; k++) s.push(get(a, b + k) ? 1 : 0);
          const t = s.join('');
          if (t === '10111010000' || t === '00001011101') p += 40;
        }
      }
    };
    linha((a, b) => M[a][b]); linha((a, b) => M[b][a]);
    for (let y = 0; y < n - 1; y++) for (let x = 0; x < n - 1; x++) { const c = M[y][x]; if (c === M[y][x + 1] && c === M[y + 1][x] && c === M[y + 1][x + 1]) p += 3; }
    let esc = 0; M.forEach((r) => r.forEach((c) => { if (c) esc++; }));
    const tot = n * n, k = Math.ceil(Math.abs(esc * 20 - tot * 10) / tot) - 1;
    return p + Math.max(0, k) * 10;
  }
  function qrSvg(texto, px) {
    const q = qr(texto), b = 4, s = q.tamanho + b * 2;
    let d = '';
    q.m.forEach((row, y) => row.forEach((c, x) => { if (c) d += 'M' + (x + b) + ',' + (y + b) + 'h1v1h-1z'; }));
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + s + ' ' + s + '" width="' + (px || 220) + '" height="' + (px || 220) + '" shape-rendering="crispEdges" role="img" aria-label="QR Code do PIX">' +
      '<rect width="100%" height="100%" fill="#fff"/><path d="' + d + '" fill="#000"/></svg>';
  }
  // Link do WhatsApp com a mensagem: telefone com DDD (Brasil por padrão).
  function linkWhats(tel, texto) {
    let d = String(tel || '').replace(/\D/g, '');
    if (d.length === 10 || d.length === 11) d = '55' + d;
    return 'https://wa.me/' + d + '?text=' + encodeURIComponent(texto || '');
  }
  const linkEmail = (email, assunto, texto) => 'mailto:' + encodeURIComponent(String(email || '').trim()) + '?subject=' + encodeURIComponent(assunto || '') + '&body=' + encodeURIComponent(texto || '');

  return {simular, conferirLimites, textoProposta, mensagem, MSG_PADRAO, pix, crc16, normalizarChave, qr, qrSvg, linkWhats, linkEmail, num, somaMeses};
});
