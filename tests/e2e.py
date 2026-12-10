"""Teste de ponta a ponta da interface (navegador headless).

Requisitos (uma vez):  pip install playwright  &&  python -m playwright install chromium
Uso:                   python tests/e2e.py

Copia o site para uma pasta temporária, troca indices.json por índices sintéticos
(0,40% INPC e 0,35% IPCA ao mês) para o teste não depender da rede, sobe um servidor
local e percorre o fluxo principal. Gera tests/saida/memoria.pdf para inspeção visual.
"""
import datetime
import io
import json
import shutil
import socket
import struct
import subprocess
import sys
import tempfile
import time
import zipfile
import zlib
from pathlib import Path
from xml.dom import minidom

from playwright.sync_api import sync_playwright

RAIZ = Path(__file__).resolve().parent.parent
SAIDA = RAIZ / "tests" / "saida"


def indices_sinteticos():
    s = {"INPC": {}, "IPCA": {}, "SELIC": {}, "TLEGAL": {}}
    y, m = 2015, 1
    while (y, m) <= (2026, 10):
        k = f"{y}-{m:02d}"
        s["INPC"][k], s["IPCA"][k], s["SELIC"][k] = 0.4, 0.35, 0.9
        if k >= "2024-08":
            s["TLEGAL"][k] = 0.55
        m += 1
        if m > 12:
            m, y = 1, y + 1
    return {"atualizado": "2026-12-05", "series": s}


# Processo no formato anterior à versão 2 (sem versão no critério, juros 'selic', acréscimo de
# sucumbência misturado aos do art. 523, cálculo salvo no histórico). Dados fictícios.
def processo_antigo():
    return {"id": "antigo1", "numero": "0000009-99.2025.8.24.0009", "partes": "ESCOLA FICTICIA x FULANO FICTICIO",
            "origem": "cumprimento", "fase": "", "prazo": {"descricao": "", "data": ""}, "anotacoes": "", "criado": "2026-01-01",
            "criterio": {"fonte": "Sentença, evento 10", "indices": [{"indice": "IPCA", "desde": ""}], "jurosTipo": "selic", "juros": "", "multa": "0", "obs": ""},
            "parcelas": [{"id": "a", "doc": "", "descricao": "", "vencimento": "2023-05-10", "valor": 500}],
            "pagamentos": [], "despesas": [],
            "acrescimos": [{"id": "s", "ativo": True, "descricao": "Honorários de sucumbência", "percentual": 10, "fonte": "Sentença"}],
            "historico": [], "valorAnterior": {"valor": "", "data": ""}}


def aba(pg, k):
    """Abas em dois níveis: as etapas do cálculo só aparecem dentro da seção Cálculo."""
    if pg.locator(f"[data-aba={k}]").count() == 0:
        pg.click(f"[data-sec={'calculo' if k in ('criterio', 'parcelas', 'eventos', 'calculo') else k}]")
    if pg.locator(f"[data-aba={k}]").count():
        pg.click(f"[data-aba={k}]")


def png_teste(w=40, h=60):
    """PNG em tons de cinza (moldura preta), sem bibliotecas."""
    raw = b"".join(b"\x00" + bytes(0 if x in (2, 3, w - 4, w - 3) or y in (2, 3, h - 4, h - 3) else 255 for x in range(w)) for y in range(h))
    def chunk(t, d):
        return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xFFFFFFFF)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 0, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b"")


W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"'


def docx_teste():
    """Petição fictícia em .docx (compactada, como as do Word): timbre no cabeçalho, rodapé, data e assinatura."""
    def par(txt, jc=None, ind=None, b=False):
        ppr = (f'<w:jc w:val="{jc}"/>' if jc else "") + (f'<w:ind w:firstLine="{ind}"/>' if ind else "")
        return f'<w:p><w:pPr>{ppr}</w:pPr><w:r>{"<w:rPr><w:b/></w:rPr>" if b else ""}<w:t xml:space="preserve">{txt}</w:t></w:r></w:p>'
    corpo = "".join([
        par("AO JUÍZO DE DIREITO DA 1ª VARA CÍVEL DA COMARCA DE CIDADE FICTÍCIA/SC", "center", b=True), "<w:p/>", "<w:p/>", "<w:p/>", "<w:p/>", "<w:p/>", "<w:p/>",
        par("Autos n. 0000002-22.2025.8.24.0002", b=True), "<w:p/>",
        par("ESCOLA FICTICIA LTDA, já qualificada nos autos, vem requerer a juntada do comprovante do processo 0000003-33.2025.8.24.0003.", "both", 2268),
        par("Termos em que, pede deferimento.", "both", 720), par("Cidade Fictícia, 16 de fevereiro de 2026.", "center"),
        par("Fulana de Teste", "center", b=True), par("OAB/SC nº. 00.000", "center"),
        '<w:sectPr><w:headerReference w:type="default" r:id="rId8"/><w:footerReference w:type="default" r:id="rId9"/></w:sectPr>'])
    arqs = {
        "[Content_Types].xml": '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
        "_rels/.rels": '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
        "word/document.xml": f'<?xml version="1.0"?><w:document {W}><w:body>{corpo}</w:body></w:document>',
        "word/_rels/document.xml.rels": '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId8" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header2.xml"/><Relationship Id="rId9" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/></Relationships>',
        "word/header2.xml": f'<?xml version="1.0"?><w:hdr {W}><w:p><w:r><w:t>Fulana de Teste</w:t></w:r></w:p><w:p><w:r><w:t>OAB/SC 00.000</w:t></w:r></w:p><w:p><w:r><w:t>____________</w:t></w:r></w:p></w:hdr>',
        "word/_rels/header2.xml.rels": '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image1.png"/></Relationships>',
        "word/footer1.xml": f'<?xml version="1.0"?><w:ftr {W}><w:p><w:r><w:t>E-mail: contato@exemplo.com</w:t></w:r></w:p><w:p><w:r><w:t>Contato: (00) 0 0000-0000</w:t></w:r></w:p></w:ftr>',
    }
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for n, t in arqs.items():
            z.writestr(n, t.encode("utf-8"))
        z.writestr("word/media/image1.png", png_teste())
    return buf.getvalue()


MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"]


def data_extenso(d):
    return ("1º" if d.day == 1 else str(d.day)) + " de " + MESES[d.month - 1] + " de " + str(d.year)


def conferir_docx(caminho):
    """O .docx abre como pacote válido: partes obrigatórias e XML bem formado."""
    with zipfile.ZipFile(caminho) as z:
        nomes = set(z.namelist())
        for n in ["[Content_Types].xml", "_rels/.rels", "word/document.xml", "word/styles.xml", "word/numbering.xml",
                  "word/header1.xml", "word/footer1.xml", "word/media/logo.png", "word/media/marca.png"]:
            assert n in nomes, n
        for n in nomes:
            if n.endswith(".xml") or n.endswith(".rels"):
                minidom.parseString(z.read(n))
        doc = z.read("word/document.xml").decode("utf-8")
        cab = z.read("word/header1.xml").decode("utf-8")
        rod = z.read("word/footer1.xml").decode("utf-8")
    return doc, cab, rod


def aceitar_termos(pg):
    """Tela de aceite dos termos: botão só libera depois de rolar até o fim e marcar todas as declarações."""
    pg.wait_for_selector("#termos")
    assert pg.is_disabled("#bTermosOk")
    for c in pg.locator("[data-decl]").all():
        c.check()
    pg.wait_for_timeout(100)
    assert pg.is_disabled("#bTermosOk"), "não pode aceitar sem rolar o texto até o fim"
    pg.eval_on_selector("#termosTxt", "e => { e.scrollTop = e.scrollHeight; e.dispatchEvent(new Event('scroll')); }")
    pg.locator("[data-decl]").first.uncheck()
    assert pg.is_disabled("#bTermosOk"), "não pode aceitar com declaração desmarcada"
    pg.locator("[data-decl]").first.check()
    assert pg.is_enabled("#bTermosOk")
    pg.click("#bTermosOk")
    pg.wait_for_selector("#termos", state="detached")


def porta_livre():
    with socket.socket() as so:
        so.bind(("127.0.0.1", 0))
        return so.getsockname()[1]


def main():
    tmp = Path(tempfile.mkdtemp())
    site = tmp / "site"
    shutil.copytree(RAIZ, site, ignore=shutil.ignore_patterns(".git", "tests"))
    (site / "indices.json").write_text(json.dumps(indices_sinteticos()))
    porta = porta_livre()
    srv = subprocess.Popen([sys.executable, "-m", "http.server", str(porta)], cwd=site,
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(1)
    erros = []
    relatorio = (RAIZ / "tests" / "fixtures" / "relatorio-ocr.txt").read_text(encoding="utf-8")
    try:
        with sync_playwright() as p:
            b = p.chromium.launch()
            pg = b.new_page(viewport={"width": 1280, "height": 900})
            pg.on("pageerror", lambda e: erros.append(str(e)))
            pg.goto(f"http://127.0.0.1:{porta}/")
            pg.wait_for_timeout(400)
            aceitar_termos(pg)

            pg.click("#bNovo")
            pg.fill("[data-k=numero]", "0000000-00.2026.8.24.0000")
            pg.fill("[data-k=fase]", "Aguardando manifestação")
            pg.fill("#pzDesc", "Manifestar")
            pg.fill("#pzData", "2026-12-20")
            pg.dispatch_event("#pzData", "change")

            aba(pg, "parcelas")
            pg.fill("#colar", relatorio)
            pg.click("#bImp")
            msg = pg.inner_text("#impMsg")
            assert "8 parcela(s)" in msg and "Confere" in msg, msg

            aba(pg, "criterio")
            pg.fill("[data-c=fonte]", "Sentença, evento 120")
            pg.click("#bCGJ")
            pg.fill("[data-c=juros]", "1")
            pg.fill("[data-c=multa]", "2")

            aba(pg, "eventos")
            pg.click('[data-ath="0"]')  # honorários de sucumbência (honorários fixados em decisão)

            aba(pg, "calculo")
            pg.wait_for_timeout(300)
            pg.fill("#dCalc", "2025-06-01")
            pg.click("#bCalc")
            total_antigo = pg.inner_text(".big")
            pg.click("#bSalvarH")

            pg.reload()
            pg.wait_for_timeout(500)
            pg.click("#lista button[data-id]")
            assert pg.eval_on_selector("[data-sec][aria-selected=true]", "e => e.textContent") == "Cálculo"
            pg.click("#bAtualizar")
            pg.wait_for_timeout(300)
            total_novo = pg.inner_text(".big")
            assert total_novo != total_antigo
            pg.click("[data-hver]")
            assert "Reprodução exata" in pg.inner_text("#saida .card")

            pg.click("#bVoltar")
            SAIDA.mkdir(exist_ok=True)
            pg.emulate_media(media="print")
            pg.pdf(path=str(SAIDA / "memoria.pdf"), prefer_css_page_size=True)
            pg.emulate_media(media="screen")

            # ---------- versão 2 do critério (itens 1 a 8 da revisão) ----------
            pg.click("#bNovo")
            pg.fill("[data-k=numero]", "0000001-11.2025.8.24.0001")
            pg.fill('[data-pt="ativo"]', "ESCOLA FICTICIA LTDA")
            pg.fill('[data-pt="passivo"]', "FULANO FICTICIO e BELTRANA FICTICIA")
            aba(pg, "parcelas")
            pg.click("#bAddP")
            pg.fill('[data-pi="0"][data-pk="descricao"]', "Mensalidade 10/2022")
            pg.dispatch_event('[data-pi="0"][data-pk="descricao"]', "change")
            pg.fill('[data-pi="0"][data-pk="vencimento"]', "2022-10-10")
            pg.dispatch_event('[data-pi="0"][data-pk="vencimento"]', "change")
            pg.fill('[data-pi="0"][data-pk="valor"]', "1000")
            pg.dispatch_event('[data-pi="0"][data-pk="valor"]', "change")
            pg.click("#bAddP")
            pg.fill('[data-pi="1"][data-pk="vencimento"]', "2022-11-10")
            pg.dispatch_event('[data-pi="1"][data-pk="vencimento"]', "change")
            pg.fill('[data-pi="1"][data-pk="valor"]', "1000")
            pg.dispatch_event('[data-pi="1"][data-pk="valor"]', "change")

            aba(pg, "criterio")
            pg.fill("[data-c=fonte]", "Despacho, evento 83")
            # atalho da regra geral (título sem critério): INPC→IPCA e juros pela Taxa Legal
            pg.click("#bRegraGeral")
            assert pg.eval_on_selector("[data-c=jurosTipo]", "e => e.value") == "taxa-legal"
            assert "Lei 14.905/2024" in pg.input_value("[data-c=fonteJuros]")
            assert pg.locator("[data-c=jurosNegativo]").count() == 1
            # trocar para taxa fixa apaga o texto automático da fonte dos juros; texto digitado fica
            pg.select_option("[data-c=jurosTipo]", "fixo")
            assert pg.input_value("[data-c=fonteJuros]") == ""
            pg.fill("[data-c=fonteJuros]", "Sentença, evento 10")
            pg.select_option("[data-c=jurosTipo]", "taxa-legal")
            assert pg.input_value("[data-c=fonteJuros]") == "Sentença, evento 10"
            pg.fill("[data-c=fonteJuros]", "")
            pg.click("#bIpcaSelic")
            assert pg.eval_on_selector("[data-c=jurosTipo]", "e => e.value") == "selic-correcao"
            pg.fill("[data-c=fonteCorrecao]", "Contrato, cláusula 5ª (evento 1)")
            pg.fill("[data-c=fonteJuros]", "Despacho, evento 83, item 2")
            pg.select_option("[data-c=jurosNegativo]", "manter")
            pg.fill("[data-c=multa]", "2")
            pg.fill("[data-c=fonteMulta]", "Contrato, cláusula 7ª")

            aba(pg, "eventos")
            pg.click('[data-add="despesas"]')
            pg.click('[data-add="despesas"]')
            for i, (d, v, ds, ev) in enumerate([("2024-03-01", "80", "Diligência", "guia, evento 30"), ("2023-02-01", "200", "Custas iniciais", "evento 3")]):
                pg.fill(f'[data-l="despesas"][data-i="{i}"][data-k="valor"]', v)
                pg.dispatch_event(f'[data-l="despesas"][data-i="{i}"][data-k="valor"]', "change")
                pg.fill(f'[data-l="despesas"][data-i="{i}"][data-k="descricao"]', ds)
                pg.dispatch_event(f'[data-l="despesas"][data-i="{i}"][data-k="descricao"]', "change")
                pg.fill(f'[data-l="despesas"][data-i="{i}"][data-k="evento"]', ev)
                pg.dispatch_event(f'[data-l="despesas"][data-i="{i}"][data-k="evento"]', "change")
            for i, d in enumerate(["2024-03-01", "2023-02-01"]):
                sel = f'[data-l="despesas"][data-k="data"]'
                pg.locator(sel).nth(i).fill(d)
                pg.locator(sel).nth(i).dispatch_event("change")
                pg.wait_for_timeout(100)
            datas = pg.eval_on_selector_all('[data-l="despesas"][data-k="data"]', "es => es.map(e => e.value)")
            assert datas == sorted(datas), datas  # despesas em ordem de data na tela
            pg.click('[data-ath="2"]')  # honorários art. 701, base valor da causa
            pg.fill('[data-h="0"][data-hk="valorCausa"]', "2000")
            pg.dispatch_event('[data-h="0"][data-hk="valorCausa"]', "change")
            pg.fill('[data-h="0"][data-hk="dataAjuizamento"]', "2023-01-15")
            pg.dispatch_event('[data-h="0"][data-hk="dataAjuizamento"]', "change")
            pg.fill('[data-h="0"][data-hk="fonte"]', "Decisão inicial da monitória, evento 4")
            pg.dispatch_event('[data-h="0"][data-hk="fonte"]', "change")
            pg.click("#b523Exec")
            fins = pg.locator('[data-l="acrescimos"][data-k="desde"]')
            for i in range(fins.count()):
                fins.nth(i).fill("2026-10-01")
                fins.nth(i).dispatch_event("change")
            # honorários do art. 523 da segunda executada: em discussão
            st = pg.locator('[data-l="acrescimos"][data-k="status"]')
            st.nth(3).select_option("discussao")
            st.nth(3).dispatch_event("change")
            mt = pg.locator('[data-l="acrescimos"][data-k="motivo"]')
            mt.nth(3).fill("impugnação, evento 120")
            mt.nth(3).dispatch_event("change")

            aba(pg, "calculo")
            pg.wait_for_timeout(300)
            pg.fill("#obsFinais", "Cálculo elaborado conforme o despacho do evento 83.")
            pg.dispatch_event("#obsFinais", "change")
            pg.fill("#dCalc", "2026-12-01")
            pg.click("#bCalc")
            pg.wait_for_timeout(300)
            aviso = pg.inner_text("#saida .aviso")
            assert "sem a demonstração" in aviso, aviso       # item 3: aviso na tela
            mem = pg.inner_text("#memoria")
            assert "sem a demonstração" not in mem              # item 6: aviso nunca na memória
            assert "Fonte: Despacho, evento 83, item 2." in mem and "Fonte: Contrato, cláusula 5ª (evento 1)." in mem  # itens 1-2
            assert "mantida quando negativa" in mem and "índice da correção monetária do mesmo mês" in mem          # item 1
            assert "Selic 0,90 − IPCA 0,35" in mem
            assert "Valor da causa R$ 2.000,00" in mem and "devidos solidariamente por FULANO FICTICIO, BELTRANA FICTICIA" in mem  # item 4
            assert "não incluída — em discussão (impugnação, evento 120)" in mem and "obrigação solidária" in mem  # item 5
            assert mem.index("Custas iniciais") < mem.index("Diligência") and "guia, evento 30" in mem          # item 7
            assert "Mensalidade 10/2022" in mem and "Parcela venc. 11/2022" in mem                                # item 8
            assert "Cálculo elaborado conforme o despacho do evento 83." in mem
            assert "Observação:" in mem and "Selic de 11/2026 ainda não divulgada" in mem                       # observação factual
            # art. 523: duas linhas por rubrica (uma por executado), valor contado uma vez
            linhas523 = pg.eval_on_selector_all("#memoria h4", "hs => hs.map(h => h.textContent)")
            assert any("art. 523" in h for h in linhas523)
            aba(pg, "criterio")
            pg.fill("[data-c=multaDemonstracao]", "acolhida na sentença, evento 50; valor de partida sem multa")
            aba(pg, "calculo")
            pg.fill("#dCalc", "2026-12-01")
            pg.click("#bCalc")
            pg.wait_for_timeout(300)
            assert pg.locator("#saida .aviso").count() == 0
            assert "Inclusão no título e ausência de duplicidade: acolhida na sentença" in pg.inner_text("#memoria")
            pg.emulate_media(media="print")
            pg.pdf(path=str(SAIDA / "memoria-v2.pdf"), prefer_css_page_size=True)
            pg.emulate_media(media="screen")
            pg.click("#bSalvarH")
            total_v2 = pg.inner_text(".big").replace("\xa0", " ")

            # ---------- petições ----------
            respostas = []  # respostas para prompt/confirm, na ordem; alert só é aceito
            def dialogo(d):
                if d.type == "prompt":
                    d.accept(respostas.pop(0) if respostas else d.default_value)
                else:
                    d.accept()
            pg.on("dialog", dialogo)
            # Meus dados: advogado, cidade, cliente e logo
            pg.click("#bPerfil")
            pg.click("#bAddAdv")
            pg.fill('[data-adv="0"][data-ak="nome"]', "Fulana de Teste")
            pg.fill('[data-adv="0"][data-ak="oab"]', "00.000")
            pg.select_option('[data-adv="0"][data-ak="tratamento"]', "advogada")
            pg.dispatch_event('[data-adv="0"][data-ak="tratamento"]', "input")
            pg.fill("[data-pf=cidade]", "Cidade Fictícia")
            pg.fill("[data-pf=email]", "contato@exemplo.com")
            pg.click("#bAddCli")
            pg.fill('[data-cli="0"][data-ck="nome"]', "ESCOLA FICTICIA LTDA")
            pg.fill('[data-cli="0"][data-ck="qualificacao"]', "pessoa jurídica de direito privado, inscrita no CNPJ sob o nº 00.000.000/0001-00")
            pg.fill('[data-cli="0"][data-ck="banco"]', "ESCOLA FICTICIA LTDA\nBanco: 000\nAgência: 0000\nConta: 00000-0")
            pg.set_input_files("#fLogo", files=[{"name": "logo.png", "mimeType": "image/png", "buffer": png_teste()}])
            pg.wait_for_selector(".logo-prev img")
            pg.wait_for_selector("#tbPrev .f-marca img")  # marca d'água na prévia
            # processo: juízo e petição a partir do modelo
            pg.click("#lista button:has-text('0000001-11.2025')")
            aba(pg, "processo")
            pg.fill("[data-k=juizo]", "2ª Vara Cível da Comarca de Cidade Fictícia/SC")
            # lista lateral com rolagem própria (não rola junto com a página)
            assert pg.eval_on_selector("aside", "e => getComputedStyle(e).position") == "sticky"
            assert pg.eval_on_selector("#lista", "e => getComputedStyle(e).overflowY") == "auto"
            # petição a partir do cálculo: os valores vão direto para a petição
            aba(pg, "calculo")
            pg.fill("#dCalc", "2026-12-01")
            pg.click("#bCalc")
            pg.wait_for_selector("#bPetCalc")
            n_hist = pg.evaluate("__ac.dados().processos.find(p => p.numero.startsWith('0000001-11')).historico.length")
            pg.click("#bPetCalc")
            pg.wait_for_selector("#selCalcNova")
            assert pg.evaluate("__ac.dados().processos.find(p => p.numero.startsWith('0000001-11')).historico.length") == n_hist, "não deve duplicar cálculo igual"
            assert pg.locator(".mod.sug").count() == 1
            pg.click('.mod.sug [data-usarmod="pad-juntada-calculo"]')
            pg.wait_for_selector("#petCorpo [data-campo]")
            assert total_v2 in pg.inner_text("#petCorpo"), pg.inner_text("#petCorpo")[:600]
            pg.select_option("#selCalc", "nenhum")
            pg.wait_for_function("document.querySelector('#petCorpo').innerText.includes('[Total devido')")
            sel = pg.eval_on_selector("#selCalc", "e => e.options[0].value")
            pg.select_option("#selCalc", sel)
            pg.wait_for_function("!document.querySelector('#petCorpo').innerText.includes('[Total devido')")
            assert total_v2 in pg.inner_text("#petCorpo")
            pg.click("#bVoltaPet")
            aba(pg, "peticoes")
            pg.click("#bNovaPet")
            pg.click('[data-usarmod="pad-alvara-pesquisa-bens"]')
            pg.wait_for_selector("#petCorpo [data-campo]")
            txt = pg.inner_text("#petCorpo")
            hoje_ext = data_extenso(datetime.date.today())
            for esperado in ["AO JUÍZO DE DIREITO DA 2ª VARA CÍVEL DA COMARCA DE CIDADE FICTÍCIA/SC", "Autos n. 0000001-11.2025.8.24.0001",
                             "ESCOLA FICTICIA LTDA", "FULANO FICTICIO e BELTRANA FICTICIA", "por meio de sua advogada que esta subscreve",
                             "em execução de título extrajudicial que move contra", "Agência: 0000", "Total devido", total_v2,
                             "Cidade Fictícia, " + hoje_ext + ".", "Fulana de Teste", "OAB/SC nº 00.000", "[número do evento]"]:
                assert esperado in txt, (esperado, txt[:400])
            pend = pg.inner_text("#petPend")
            assert "[número do evento]" in pend, pend
            # completar o trecho amarelo: clicar seleciona; digitar por cima tira o destaque
            pg.click("#petCorpo .preencher")
            pg.keyboard.type("86")
            pg.wait_for_timeout(700)
            assert pg.locator("#petCorpo .preencher").count() == 0
            assert "Nada pendente" in pg.inner_text("#petPend")
            # barra de formatação: valor por extenso (prompt) e maiúsculas
            pg.click("#petCorpo p:has-text('Termos em que')")
            pg.keyboard.press("End")
            respostas.append("517,67")
            pg.click('[data-ed="extenso"]')
            assert "R$ 517,67 (quinhentos e dezessete reais e sessenta e sete centavos)" in pg.inner_text("#petCorpo")
            pg.wait_for_timeout(700)  # salvamento automático
            pg.reload()
            pg.wait_for_timeout(500)
            pg.click("#lista button:has-text('0000001-11.2025')")
            aba(pg, "peticoes")
            pg.click("[data-petabrir]")
            pg.wait_for_selector("#petCorpo [data-campo]")
            t2 = pg.inner_text("#petCorpo")
            assert "evento 86" in t2 and "quinhentos e dezessete" in t2, t2[:3000]
            # Word
            with pg.expect_download() as dl:
                pg.click("#bPetWord")
            dl.value.save_as(str(SAIDA / "peticao.docx"))
            doc, cab, rod = conferir_docx(SAIDA / "peticao.docx")
            assert "AO JUÍZO DE DIREITO DA 2ª VARA CÍVEL" in doc and "<w:tbl>" in doc and "evento 86" in doc and "w:firstLine=\"2268\"" in doc
            assert "Fulana de Teste" in cab and 'name="Marca"' in cab and 'behindDoc="1"' in cab and "contato@exemplo.com" in rod
            # PDF (impressão com timbre e marca d'água em cada página)
            pg.evaluate("window.print = () => {}")
            pg.click("#bPetPdf")
            pg.wait_for_selector("body.imp-pet")
            pg.emulate_media(media="print")
            pg.pdf(path=str(SAIDA / "peticao.pdf"), prefer_css_page_size=True)
            pg.emulate_media(media="screen")
            pg.evaluate("document.body.classList.remove('imp-pet')")
            # salvar como modelo: campos voltam a ser campos
            respostas.append("Meu modelo de alvará")
            pg.click("#bPetModelo")
            pg.click("#bModelos")
            assert "Meu modelo de alvará" in pg.inner_text("#main")
            pg.click(".mod:has-text('Meu modelo de alvará') [data-modver]")
            pg.wait_for_selector("#modCorpo .chip")
            chips = pg.eval_on_selector_all("#modCorpo .chip", "cs => cs.map(c => c.dataset.campo)")
            assert {"enderecamento", "autos", "exequente", "resumo_calculo", "dados_bancarios", "local_data", "assinatura"} <= set(chips), chips
            pg.click("#bSalvaMod")
            # modelo da ferramenta: "Ver" abre só para leitura; "Duplicar para editar" abre a cópia no editor
            n_mod = pg.evaluate("() => window.__ac.dados().modelos.length")
            pg.click(".mod:has-text('Modelo da ferramenta') [data-modver] >> nth=0")
            pg.wait_for_selector("#modCorpo .chip")
            assert pg.locator("#bSalvaMod").count() == 0 and pg.locator("#modCat").count() == 0
            assert pg.get_attribute("#modCorpo", "contenteditable") is None
            pg.click("#bDupMod")
            pg.wait_for_selector("#bSalvaMod")
            assert pg.input_value("#modCat") == "Meus modelos" and pg.get_attribute("#modCorpo", "contenteditable") == "true"
            assert pg.evaluate("() => window.__ac.dados().modelos.length") == n_mod + 1
            pg.click("#bVoltaMod")
            # importar modelo do Word
            pg.set_input_files("#fDocxMod", files=[{"name": "Pedido de juntada.docx", "mimeType": "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "buffer": docx_teste()}])
            pg.wait_for_selector("#modCorpo .chip")
            chips = pg.eval_on_selector_all("#modCorpo .chip", "cs => cs.map(c => c.dataset.campo)")
            assert {"enderecamento", "autos", "exequente", "local_data", "assinatura"} <= set(chips), chips
            assert "[número do processo]" in pg.inner_text("#modCorpo") and "0000003-33" not in pg.inner_text("#modCorpo")
            assert pg.locator("#modCorpo p.q").count() == 1  # recuo de 4 cm reconhecido
            pg.click("#bSalvaMod")
            assert "Pedido de juntada" in pg.inner_text("#main")
            pg.remove_listener("dialog", dialogo)

            # ---------- migração de dados antigos e reimpressão exata ----------
            antigo = processo_antigo()
            # salva um cálculo no histórico pela regra antiga, como se tivesse sido feito antes da versão 2
            pg.evaluate("""async p => {
                const snap = JSON.parse(JSON.stringify({numero: p.numero, partes: p.partes, origem: p.origem, criterio: p.criterio, parcelas: p.parcelas, pagamentos: p.pagamentos, despesas: p.despesas, acrescimos: p.acrescimos}));
                const ix = (await (await fetch('indices.json')).json()).series;
                const r = Calc.calcular({...snap}, '2026-06-01', ix);
                p.historico = [{dataCalculo: '2026-06-01', total: r.totais.total, salvoEm: '2026-06-01', totais: r.totais, snap, idx: ix}];
                const d = __ac.dados(); d.processos.push(p); await __ac.substituir(d); }""", antigo)
            pg.reload()
            pg.wait_for_timeout(500)
            pg.click('#lista button[data-id="antigo1"]')
            pg.wait_for_timeout(300)
            aba(pg, "criterio")
            assert pg.eval_on_selector("[data-c=jurosTipo]", "e => e.value") == "selic-correcao"  # migrado
            aba(pg, "eventos")
            assert pg.locator(".hon").count() == 1  # sucumbência foi para honorários fixados em decisão
            aba(pg, "calculo")
            pg.wait_for_timeout(300)
            pg.click("[data-hver]")
            assert "Reprodução exata" in pg.inner_text("#saida .card")  # histórico antigo reimpresso pela regra antiga

            # ---------- guias de custas coladas do eproc (texto fictício) ----------
            aba(pg, "eventos")
            n_desp = pg.locator('[data-l="despesas"][data-k="valor"]').count()
            # guia 1 com "Pagamentos" aberto (data do pagamento); guia 2 sem; guia 3 cancelada
            guias = ("Nr Guia\tData\tTipo de guia\tSituação\tValor\tItens\n"
                     "1111111\t07/05/2024\tCustas Iniciais\tBaixado\tR$ 36,27\t\nItens da guia\nPagamentos\t\n"
                     "Data do pagamento\tValor pago\n13/05/2024\tR$ 36,27\nDetalhes\n"
                     "[Imprimir](https://exemplo.invalid/x?idGuia=1111111&hash=0a1b4509)\n"
                     "2222222\t10/07/2024\tDiligência\tBaixado\tR$ 16,55\t\nItens da guia\nPagamentos\t\n"
                     "3333333\t25/06/2025\tCustas Iniciais\tCancelada\tR$ 16,53\t\n")
            pg.fill("#colarGuias", guias)
            pg.click("#bLerGuias")
            assert pg.locator("[data-guia]").count() == 3
            assert pg.locator("[data-guia]:checked").count() == 2  # cancelada vem desmarcada
            assert pg.eval_on_selector('[data-gpag="0"]', "e => e.value") == "2024-05-13"  # data do pagamento
            assert pg.eval_on_selector('[data-gpag="1"]', "e => e.value") == ""  # sem pagamento na cópia
            assert "sem data de pagamento" in pg.inner_text("#painel")
            assert "52,82" in pg.inner_text("#bLancarGuias"), pg.inner_text("#bLancarGuias")
            pg.once("dialog", lambda d: d.accept())
            pg.click("#bLancarGuias")  # confirma lançar a guia 2 com a emissão
            assert pg.locator('[data-l="despesas"][data-k="valor"]').count() == n_desp + 2
            assert pg.eval_on_selector('[data-l="despesas"][data-k="evento"][value="Guia 1111111"]', "e => e.closest('tr').querySelector('[data-k=data]').value") == "2024-05-13"
            assert pg.locator('[data-l="despesas"][data-k="evento"][value="Guia 2222222 — data de emissão"]').count() == 1
            # colar de novo, agora com o pagamento da guia 2: não duplica e oferece corrigir a data
            pg.fill("#colarGuias", guias.replace("Diligência\tBaixado\tR$ 16,55\t\nItens da guia\nPagamentos\t\n",
                                                 "Diligência\tBaixado\tR$ 16,55\t\nItens da guia\nPagamentos\t\n15/07/2024\tR$ 16,55\n"))
            pg.click("#bLerGuias")
            assert pg.locator("[data-guia]:disabled").count() == 1 and pg.locator("[data-guia]:checked").count() == 1
            assert not pg.locator("#bLancarGuias").count()
            pg.click("#bCorrigirGuias")
            assert pg.eval_on_selector('[data-l="despesas"][data-k="evento"][value="Guia 2222222"]', "e => e.closest('tr').querySelector('[data-k=data]').value") == "2024-07-15"
            assert pg.locator('[data-l="despesas"][data-k="valor"]').count() == n_desp + 2

            # ---------- acordo, bens, painel e carteira (07/12/2026) ----------
            pg.click('[data-sec="acordo"]')
            pg.fill("#naEnt", "100"); pg.fill("#naEntD", "2026-01-05")
            pg.fill("#naN", "2"); pg.fill("#naV", "50"); pg.fill("#naPri", "2026-02-05"); pg.fill("#naMulta", "10")
            pg.click("#bGerarAc")
            assert pg.locator("[data-acp][data-k=venc]").count() == 3
            pg.locator("[data-acpg]").first.click()
            pg.once("dialog", lambda d: d.accept())
            pg.click("[data-aclancar]")
            pg.wait_for_timeout(200)
            pags = pg.evaluate("() => window.__ac.dados().processos.find(p => p.acordos.length).pagamentos.map(x => x.descricao)")
            assert "Acordo — entrada" in pags, pags
            assert pg.locator('[data-acpet="pad-descumprimento-acordo"]').count() == 1  # as duas parcelas de 2026 estão vencidas
            pg.click('[data-sec="bens"]')
            pg.click('[data-bnovo="SISBAJUD"]')
            assert pg.locator("[data-bi][data-k=sistema]").count() == 1

            # ---------- audiências (09/12/2026) ----------
            d_aud = (datetime.date.today() + datetime.timedelta(days=30)).isoformat()
            d_red = (datetime.date.today() + datetime.timedelta(days=40)).isoformat()
            br = lambda iso: "/".join(reversed(iso.split("-")))
            # intimação fictícia do DJEN designando audiência neste processo
            pg.evaluate("""([d, br]) => { const db = window.__ac.dados(), p = db.processos.find(p => p.acordos.length), n = p.numero.replace(/\\D/g, '');
              db.djen.itens.push({id: 'aud-e2e', data: new Date().toISOString().slice(0, 10), tribunal: 'TJSC', tipo: 'Intimação', documento: 'DESPACHO', orgao: 'Vara Fictícia', classe: '', processo: n, mascara: p.numero,
                texto: 'Designo audiência de conciliação para o dia ' + br + ', às 14h30min, a ser realizada por videoconferência pelo link (https://teams.microsoft.com/l/e2e).', link: '', lida: false, achadaEm: ''}); }""", [d_aud, br(d_aud)])
            pg.click('[data-sec="audiencias"]')
            assert "Encontrado nas intimações" in pg.inner_text("#painel")
            assert pg.input_value('[data-auddata="aud-e2e"]') == d_aud and pg.input_value('[data-audhora="aud-e2e"]') == "14:30"
            pg.click('[data-audapl="aud-e2e"]')
            pg.wait_for_selector(".aud")
            au = pg.evaluate("() => window.__ac.dados().processos.find(p => p.acordos.length).audiencias[0]")
            assert (au["data"], au["hora"], au["tipo"], au["modalidade"], au["link"]) == (d_aud, "14:30", "conciliacao", "virtual", "https://teams.microsoft.com/l/e2e"), au
            assert "Encontrado nas intimações" not in pg.inner_text("#painel")  # sugestão tratada
            assert pg.get_attribute(".aud a.btn.pri", "href") == "https://teams.microsoft.com/l/e2e"  # Entrar na audiência
            g = pg.get_attribute(".aud a[href^='https://calendar.google.com/']", "href")
            assert "T143000" in g and "ctz=America/Sao_Paulo" in g, g
            with pg.expect_download() as dl:
                pg.click("[data-audics]")
            assert "DTSTART:" + d_aud.replace("-", "") + "T173000Z" in Path(dl.value.path()).read_text(encoding="utf-8")
            # preparação (recolhida: faltam mais de 7 dias): cálculo para a data da audiência
            pg.click(".aud details summary")
            pg.click("[data-audcalc]")
            assert "Débito em " + br(d_aud) in pg.inner_text(".aud")
            # redesignação guarda a data anterior
            pg.click("[data-audredes]")
            pg.fill("#rdData", d_red); pg.fill("#rdHora", "09:00"); pg.fill("#rdMotivo", "evento 99")
            pg.click("[data-audredok]")
            assert "Datas anteriores: " + br(d_aud) + " às 14:30 (evento 99)" in pg.inner_text(".aud")
            # petição com os dados da audiência (a preparação continua aberta depois de recalcular e redesignar)
            pg.click('[data-audpet="pad-carta-preposicao"]')
            pg.wait_for_selector('.mod.sug')
            assert "Carta de preposição" in pg.inner_text(".mod.sug")
            pg.click('[data-sec="audiencias"]')
            # resultado: realizada com acordo → registrar o acordo ligado à audiência
            pg.select_option('.aud [data-ak="situacao"]', "realizada")
            pg.select_option('.aud [data-ak="resultado"]', "acordo")
            pg.click("[data-audacordo]")
            assert pg.input_value("#naData") == d_red
            pg.click("#bCancAc")
            pg.click('[data-sec="audiencias"]')
            pg.select_option('.aud [data-ak="situacao"]', "designada")  # volta a designada para conferir o Painel
            pg.click("#bPainel")
            pg.wait_for_selector(".kpis")
            painel_txt = pg.text_content("#main")  # 40 dias: fica em "Mais adiante" (recolhido)
            assert "Audiência de conciliação/mediação (virtual)" in painel_txt and br(d_red) + " às 09:00" in painel_txt, painel_txt[:600]
            pg.click("#bPainel")
            pg.wait_for_selector(".kpis")
            assert "Acordo: parcela 1/2" in pg.inner_text("#main")
            assert pg.locator("a.btn[href^='https://calendar.google.com/']").count() >= 1
            with pg.expect_download() as dl:
                pg.click("#bIcs")
            pg.click("#bCarteira")
            pg.click("#bRecalc")
            assert pg.locator(".cart tbody tr").count() >= 1
            with pg.expect_download() as dl:
                pg.click("#bPlanilha")
            assert dl.value.suggested_filename.endswith(".csv")

            # ---------- petições em lote (09/12/2026) ----------
            n_cart = pg.locator("[data-lote]").count()
            assert n_cart >= 2, n_cart
            pet_antes = pg.evaluate("() => window.__ac.dados().processos.reduce((s, p) => s + p.peticoes.length, 0)")
            assert pg.is_disabled("#bLote")
            pg.check("#loteTodos")
            pg.select_option("#loteMod", "pad-juntada-calculo")
            pg.once("dialog", lambda d: d.accept())
            with pg.expect_download() as dl:
                pg.click("#bLote")
            assert dl.value.suggested_filename.endswith(".zip")
            with zipfile.ZipFile(dl.value.path()) as z:
                nomes_z = z.namelist()
                assert len(nomes_z) == n_cart and len(set(nomes_z)) == n_cart, nomes_z
                for n in nomes_z:
                    with zipfile.ZipFile(io.BytesIO(z.read(n))) as d:
                        minidom.parseString(d.read("word/document.xml"))  # cada Word é válido
            pg.wait_for_selector(".aviso:has-text('petição(ões) gerada(s)')")
            pet_depois = pg.evaluate("() => window.__ac.dados().processos.reduce((s, p) => s + p.peticoes.length, 0)")
            assert pet_depois == pet_antes + n_cart, (pet_antes, pet_depois)

            # ---------- financeiro e prestação de contas (09/12/2026) ----------
            pg.click("#bPerfil")
            pg.fill('[data-pf="honorariosPct"]', "20")
            pid_ac = pg.evaluate("() => window.__ac.dados().processos.find((p) => p.acordos.length).id")
            pg.click(f'#lista [data-id="{pid_ac}"]')
            pg.click('[data-sec="financeiro"]')
            assert "Honorários contratuais: 20%" in pg.inner_text("#painel")
            n_pag_ac = pg.evaluate("(id) => window.__ac.dados().processos.find((p) => p.id === id).acordos[0].parcelas.filter((x) => x.pagoEm).length", pid_ac)
            if n_pag_ac:
                pg.click("#bFinAcordo")
                assert pg.locator("#bFinAcordo").count() == 0
            pg.click("#bFinNovo")
            linha = pg.locator(".tbl.fin tbody tr").last
            linha.locator('[data-fk="valor"]').fill("1.000,00")
            linha.locator('[data-fk="valor"]').dispatch_event("change")
            linha = pg.locator(".tbl.fin tbody tr").last
            lt = linha.inner_text().replace(" ", " ")
            assert "R$ 200,00" in lt and "R$ 800,00" in lt, lt
            n_pg = pg.evaluate("(id) => window.__ac.dados().processos.find((p) => p.id === id).pagamentos.length", pid_ac)
            linha.locator("[data-fcalc]").click()
            assert pg.evaluate("(id) => window.__ac.dados().processos.find((p) => p.id === id).pagamentos.length", pid_ac) == n_pg + 1
            pg.locator(".tbl.fin tbody tr").last.locator("[data-fhoje]").click()
            fin = pg.evaluate("(id) => window.__ac.dados().processos.find((p) => p.id === id).financeiro", pid_ac)
            assert fin[-1]["repassadoEm"] == datetime.date.today().isoformat() and fin[-1]["pagamentoId"], fin
            pg.click("#bCarteira"); pg.click("#bPrestacao")
            rel = pg.inner_text("#memoria")
            assert "Relatório de prestação de contas" in rel and "Alvará / levantamento" in rel, rel[:500]
            with pg.expect_download() as dl:
                pg.click("#bPrCsv")
            assert "1000,00" in Path(dl.value.path()).read_text(encoding="utf-8-sig").replace(".", "")

            # ---------- linha do tempo (09/12/2026) ----------
            pg.click(f'#lista [data-id="{pid_ac}"]')
            pg.click('[data-sec="linha"]')
            lt_txt = pg.inner_text("#memoria")
            for esperado in ["Acordo celebrado", "Pesquisa de bens", "Valor recebido", "Repasse ao cliente", "Audiência designada", "Processo cadastrado no Nexo"]:
                assert esperado in lt_txt, (esperado, lt_txt[:800])
            pg.uncheck('[data-ltt="financeiro"]')
            assert "Repasse ao cliente" not in pg.inner_text("#memoria")
            pg.check('[data-ltt="financeiro"]')

            # ---------- prescrição intercorrente (09/12/2026) ----------
            pg.click('[data-sec="processo"]')
            if not pg.is_visible("#prTermo"):
                pg.click("summary:has-text('Prescrição intercorrente')")
            hj = datetime.date.today()
            termo = hj.replace(year=hj.year - 6) + datetime.timedelta(days=90)  # + 1 ano de suspensão + 5 anos = daqui a ~90 dias
            pg.fill("#prTermo", termo.isoformat()); pg.dispatch_event("#prTermo", "change")
            assert "Prescrição provável em" in pg.inner_text("#painel")
            pg.click("#bPainel")
            assert "em risco de prescrição" in pg.inner_text(".kpis")
            assert "Prescrição intercorrente" in pg.inner_text("#main")

            # ---------- cadastro por planilha (09/12/2026) ----------
            n_proc = pg.evaluate("() => window.__ac.dados().processos.length")
            num_existente = pg.evaluate("() => window.__ac.dados().processos.find((p) => p.numero).numero")
            pg.click("#bCarteira"); pg.click("#bImportar")
            pg.fill("#impTxt", "Número do processo\tExecutado\tSituação\tData do prazo\n"
                    "9999999-11.2026.8.24.0009\tPessoa Fictícia Um\tAguardando citação\t20/01/2027\n"
                    + num_existente + "\tJá Existe\tPenhora\t\n"
                    "9999999-11.2026.8.24.0009\tRepetida\t\t\n")
            pg.click("#bImpLer")
            conf = pg.inner_text("#main")
            assert "já cadastrado" in conf and "repetido na planilha" in conf, conf[:800]
            pg.fill("#impAtivo", "Instituição Fictícia")
            pg.click("#bImpOk")
            pg.wait_for_selector(".aviso:has-text('1 processo(s) cadastrado(s)')")
            novo = pg.evaluate("() => window.__ac.dados().processos.find((p) => p.numero === '9999999-11.2026.8.24.0009')")
            assert pg.evaluate("() => window.__ac.dados().processos.length") == n_proc + 1
            assert (novo["ativo"], novo["passivo"], novo["prazo"]["data"], novo["partes"]) == ("Instituição Fictícia", "Pessoa Fictícia Um", "2027-01-20", "Instituição Fictícia x Pessoa Fictícia Um"), novo

            # ---------- tarefas e "Meu dia" (09/12/2026) ----------
            pg.click("#bPainel")
            pg.wait_for_selector("#bMdTarefa")
            pg.fill("#mdTarefa", "Cobrar comprovante do cliente")
            pg.click("#bMdTarefa")  # anotada para hoje, no primeiro processo
            assert pg.locator(".md .ev-tar").filter(has_text="Cobrar comprovante do cliente").count() == 1
            pg.locator(".md .ev-tar [data-tconc]").first.click()
            assert "Cobrar comprovante do cliente" not in pg.inner_text(".md")
            pid_t = pg.evaluate("() => window.__ac.dados().processos.find((p) => p.tarefas.length).id")
            t0 = pg.evaluate("(id) => window.__ac.dados().processos.find((p) => p.id === id).tarefas[0]", pid_t)
            assert t0["feita"] and t0["feitaEm"] == datetime.date.today().isoformat(), t0
            pg.click(f'#lista [data-id="{pid_t}"]')
            pg.click('[data-sec="processo"]')
            pg.fill("#tNova", "Reiterar o SISBAJUD")
            pg.click('[data-tmais="30"]')
            pg.press("#tNova", "Enter")
            d30 = (datetime.date.today() + datetime.timedelta(days=30)).isoformat()
            assert pg.input_value('.tar-l [data-tk="data"]') == d30
            assert "Feitas (1)" in pg.inner_text("#painel")
            with pg.expect_download() as dl:
                pg.click("#bPainel"); pg.click("#bIcs")
            assert "SUMMARY:Tarefa: Reiterar o SISBAJUD" in Path(dl.value.path()).read_text(encoding="utf-8")

            # ---------- backup automático numa pasta (09/12/2026) ----------
            # a pasta escolhida é simulada pelo sistema de arquivos privado do navegador (OPFS)
            pg.evaluate("""async () => { window.showDirectoryPicker = async () => navigator.storage.getDirectory();
              const r = await navigator.storage.getDirectory();
              await (await (await r.getFileHandle('backup-atualiza-calculo-2000-01-01.json', {create: true})).createWritable()).close();
              await (await (await r.getFileHandle('outro-arquivo.txt', {create: true})).createWritable()).close(); }""")
            pg.click("#bPerfil")
            pg.select_option("[data-bk-manter]", "7")
            pg.click('[data-bk="pasta"]')
            pg.wait_for_selector('[data-bk="desativar"]')
            arqs = pg.evaluate("""async () => { const r = await navigator.storage.getDirectory(), out = {};
              for await (const [n, h] of r.entries()) { const t = await (await h.getFile()).text(); out[n] = t ? JSON.parse(t).processos.length : 0; } return out; }""")
            hoje_iso = datetime.date.today().isoformat()
            assert arqs.get(f"backup-nexo-{hoje_iso}.json", 0) >= 1, arqs  # nome novo; os antigos seguem reconhecidos
            assert "outro-arquivo.txt" in arqs  # só mexe nos arquivos de backup do Nexo
            pg.evaluate("""async () => { const r = await navigator.storage.getDirectory();
              for (let i = 1; i <= 9; i++) await (await (await r.getFileHandle('backup-atualiza-calculo-2001-01-0' + i + '.json', {create: true})).createWritable()).close(); }""")
            pg.click('[data-bk="agora"]')
            pg.wait_for_timeout(300)
            n_bk = pg.evaluate("""async () => { const r = await navigator.storage.getDirectory(); let n = 0; for await (const [k] of r.entries()) if (/^backup-(nexo|atualiza-calculo)-/.test(k)) n++; return n; }""")
            assert n_bk == 7, n_bk  # mantém só os 7 mais recentes, com nomes antigos e novos misturados
            assert pg.evaluate("""async (n) => { const r = await navigator.storage.getDirectory(); try { await r.getFileHandle(n); return true; } catch (e) { return false; } }""", f"backup-nexo-{hoje_iso}.json")  # o de hoje fica
            assert "Último backup: " + "/".join(reversed(hoje_iso.split("-"))) in pg.inner_text("#main")
            assert pg.locator("#bkAviso").is_hidden()
            pg.reload(); pg.wait_for_timeout(500)
            pg.click("#bPerfil")
            assert pg.locator('[data-bk="desativar"]').count() == 1  # pasta lembrada depois de recarregar

            # ---------- simulador de acordo, PIX, próximo passo, busca e indicadores (09/12/2026) ----------
            pg.fill('[data-pix="chave"]', "fulano@exemplo.com")
            pg.fill('[data-pix="nome"]', "Escritório Fictício")
            pg.fill('[data-pix="cidade"]', "Florianópolis")
            pid_s = pg.evaluate("() => window.__ac.dados().processos.find((p) => p.historico.length).id")
            num_s = pg.evaluate("(id) => window.__ac.dados().processos.find((p) => p.id === id).numero", pid_s)
            pg.click(f'#lista [data-id="{pid_s}"]')
            pg.click('[data-sec="acordo"]')
            pg.evaluate("() => { const d = document.querySelector('#simDet'); if (!d.open) d.open = true; }")
            # datas sugeridas de pagamento caem em dia útil (sem a suspensão de fim de ano, que não vale para pagamento)
            pg.fill("#smDesc", "10"); pg.press("#smDesc", "Tab")
            pg.select_option("#smN", "3")
            pg.fill("#smEnt", "100"); pg.press("#smEnt", "Tab")
            datas_sim = [pg.input_value("#smEntD"), pg.input_value("#smPri")]
            assert pg.evaluate("(ds) => ds.every((d) => Prazos.ehUtil(d, {}, true))", datas_sim), datas_sim
            pg.fill("#smTel", "(48) 99999-0000"); pg.press("#smTel", "Tab")
            assert pg.locator(".pix-qr svg").count() == 1
            msg = pg.input_value("#smMsg")
            assert "entrada de R$ 100,00" in msg and "3 parcelas mensais" in msg, msg
            codigo = msg.split("PIX copia e cola: ")[1].splitlines()[0].strip()
            assert codigo.startswith("000201") and "5406100.00" in codigo and "br.gov.bcb.pix" in codigo, codigo

            def crc16(t):
                c = 0xFFFF
                for b in t.encode():
                    c ^= b << 8
                    for _ in range(8):
                        c = ((c << 1) ^ 0x1021) & 0xFFFF if c & 0x8000 else (c << 1) & 0xFFFF
                return f"{c:04X}"
            assert crc16(codigo[:-4]) == codigo[-4:], codigo  # CRC do BR Code conferido de forma independente
            pg.evaluate("() => { window.open = (u) => { window.__aberto = u; }; }")
            pg.click("#smWhats")
            assert pg.evaluate("() => window.__aberto").startswith("https://wa.me/5548999990000?text=Ol%C3%A1")
            assert pg.evaluate("(id) => window.__ac.dados().processos.find((p) => p.id === id).propostas.length", pid_s) == 1
            pg.click("#smAcordo")
            assert pg.input_value("#naN") == "3" and pg.input_value("#naEnt") == "100,00"
            # próximo passo: prazo vencido aparece no Painel e vira tarefa
            pg.click('[data-sec="processo"]')
            ontem = (datetime.date.today() - datetime.timedelta(days=1)).isoformat()
            pg.fill("#pzDesc", "Manifestar sobre o laudo fictício")
            pg.fill("#pzData", ontem); pg.press("#pzData", "Tab")
            pg.click('[data-sec="linha"]'); pg.click('[data-sec="processo"]')
            assert "Prazo vencido: Manifestar sobre o laudo fictício" in pg.inner_text(".passos")
            pg.click("#bPainel")
            linha = pg.locator("tr:has([data-pstar])").filter(has_text="Prazo vencido: Manifestar sobre o laudo fictício")
            assert linha.count() == 1
            linha.locator("[data-pstar]").click()
            assert pg.locator("tr:has([data-pstar])").filter(has_text="Prazo vencido: Manifestar sobre o laudo fictício").count() == 0  # some por 30 dias
            assert pg.evaluate("(id) => window.__ac.dados().processos.find((p) => p.id === id).tarefas.some((t) => t.descricao.startsWith('Prazo vencido'))", pid_s)
            # busca rápida (Ctrl+K) pelo final do número
            pg.keyboard.press("Control+k")
            pg.keyboard.type(num_s)
            pg.wait_for_selector(".bq-i")
            pg.keyboard.press("Enter")
            assert pg.inner_text("#main h2") == num_s
            assert pg.locator("#bqDlg").is_hidden()
            # indicadores
            pg.click("#bIndic")
            assert pg.locator(".tile").count() == 6
            assert pg.locator("svg.viz").count() >= 1

            # ---------- termos de uso: aceite lembrado, tela própria e comprovante ----------
            pg.reload()
            pg.wait_for_timeout(500)
            assert pg.locator("#termos").count() == 0  # já aceito neste navegador
            pg.click("#bTermos")
            assert "Seu aceite" in pg.inner_text("#main") and "Limitação de responsabilidade" in pg.inner_text("#main")
            with pg.expect_download() as dl:
                pg.click("#bComprov")
            comp = Path(dl.value.path()).read_text(encoding="utf-8")
            assert "COMPROVANTE DE ACEITE" in comp and "ÍNTEGRA DO TEXTO ACEITO" in comp and "8.2. Se o Nexo" in comp, comp[:400]
            assert "Concordo com estes Termos" in comp
            # termos mudaram (outra versão): pede aceite de novo
            pg.evaluate("() => { const t = JSON.parse(localStorage.getItem('nexo:termos')); t.versao = '0'; localStorage.setItem('nexo:termos', JSON.stringify(t)); }")
            pg.reload()
            aceitar_termos(pg)

            # ---------- dados no localStorage (versões anteriores) passam para o IndexedDB ----------
            ctx = b.new_context()
            pg2 = ctx.new_page()
            pg2.on("pageerror", lambda e: erros.append(str(e)))
            pg2.goto(f"http://127.0.0.1:{porta}/")
            pg2.wait_for_timeout(400)
            aceitar_termos(pg2)  # outro navegador (contexto novo): pede o aceite de novo
            pg2.evaluate("p => localStorage.setItem('atualiza-calculo:v1', JSON.stringify({processos: [p], ultimoBackup: null}))", processo_antigo())
            pg2.reload()
            pg2.wait_for_timeout(600)
            assert pg2.locator('#lista button[data-id="antigo1"]').count() == 1
            assert pg2.evaluate("localStorage.getItem('atualiza-calculo:v1')") is None  # copiado e retirado do localStorage
            pg2.reload()
            pg2.wait_for_timeout(500)
            assert pg2.locator('#lista button[data-id="antigo1"]').count() == 1  # continua lá (IndexedDB)
            # timbre importado de um Word: logo, advogado, e-mail e telefone
            pg2.click("#bPerfil")
            pg2.set_input_files("#fTimbreDocx", files=[{"name": "timbre.docx", "mimeType": "application/octet-stream", "buffer": docx_teste()}])
            pg2.wait_for_selector(".logo-prev img")
            assert pg2.input_value('[data-adv="0"][data-ak="nome"]') == "Fulana de Teste"
            assert pg2.input_value('[data-adv="0"][data-ak="oab"]') == "00.000"
            assert pg2.input_value("[data-pf=email]") == "contato@exemplo.com"
            assert pg2.input_value("[data-pf=telefone]") == "(00) 0 0000-0000"
            ctx.close()
            b.close()
    finally:
        srv.terminate()
        shutil.rmtree(tmp, ignore_errors=True)
    if erros:
        print("ERROS NA PÁGINA:", erros)
        sys.exit(1)
    print(f"ok — total em 01/06/2025: {total_antigo}; atualizado: {total_novo}; saídas em tests/saida/ (memoria.pdf, memoria-v2.pdf, peticao.docx, peticao.pdf)")


if __name__ == "__main__":
    main()
