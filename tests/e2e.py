"""Teste de ponta a ponta da interface (navegador headless).

Requisitos (uma vez):  pip install playwright  &&  python -m playwright install chromium
Uso:                   python tests/e2e.py

Copia o site para uma pasta temporária, troca indices.json por índices sintéticos
(0,40% INPC e 0,35% IPCA ao mês) para o teste não depender da rede, sobe um servidor
local e percorre o fluxo principal. Gera tests/saida/memoria.pdf para inspeção visual.
"""
import json
import shutil
import socket
import subprocess
import sys
import tempfile
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

RAIZ = Path(__file__).resolve().parent.parent
SAIDA = RAIZ / "tests" / "saida"


def indices_sinteticos():
    s = {"INPC": {}, "IPCA": {}}
    y, m = 2015, 1
    while (y, m) <= (2026, 10):
        k = f"{y}-{m:02d}"
        s["INPC"][k], s["IPCA"][k] = 0.4, 0.35
        m += 1
        if m > 12:
            m, y = 1, y + 1
    return {"atualizado": "2026-12-05", "series": s}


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

            pg.click("#bNovo")
            pg.fill("[data-k=numero]", "0000000-00.2026.8.24.0000")
            pg.fill("[data-k=fase]", "Aguardando manifestação")
            pg.fill("#pzDesc", "Manifestar")
            pg.fill("#pzData", "2026-12-20")
            pg.dispatch_event("#pzData", "change")

            pg.click("[data-aba=parcelas]")
            pg.fill("#colar", relatorio)
            pg.click("#bImp")
            msg = pg.inner_text("#impMsg")
            assert "8 parcela(s)" in msg and "Confere" in msg, msg

            pg.click("[data-aba=criterio]")
            pg.fill("[data-c=fonte]", "Sentença, evento 120")
            pg.click("#bCGJ")
            pg.fill("[data-c=juros]", "1")
            pg.fill("[data-c=multa]", "2")

            pg.click("[data-aba=eventos]")
            pg.click('[data-at="2"]')

            pg.click("[data-aba=calculo]")
            pg.wait_for_timeout(300)
            pg.fill("#dCalc", "2025-06-01")
            pg.click("#bCalc")
            total_antigo = pg.inner_text(".big")
            pg.click("#bSalvarH")

            pg.reload()
            pg.wait_for_timeout(500)
            pg.click("#lista button[data-id]")
            assert pg.eval_on_selector("[role=tab][aria-selected=true]", "e => e.textContent") == "Cálculo"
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
            b.close()
    finally:
        srv.terminate()
        shutil.rmtree(tmp, ignore_errors=True)
    if erros:
        print("ERROS NA PÁGINA:", erros)
        sys.exit(1)
    print(f"ok — total em 01/06/2025: {total_antigo}; atualizado: {total_novo}; PDF em tests/saida/memoria.pdf")


if __name__ == "__main__":
    main()
