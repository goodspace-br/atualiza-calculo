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
            pg.click('[data-ath="0"]')  # honorários de sucumbência (honorários fixados em decisão)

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
            pg.emulate_media(media="screen")

            # ---------- versão 2 do critério (itens 1 a 8 da revisão) ----------
            pg.click("#bNovo")
            pg.fill("[data-k=numero]", "0000001-11.2025.8.24.0001")
            pg.fill('[data-pt="ativo"]', "ESCOLA FICTICIA LTDA")
            pg.fill('[data-pt="passivo"]', "FULANO FICTICIO e BELTRANA FICTICIA")
            pg.click("[data-aba=parcelas]")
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

            pg.click("[data-aba=criterio]")
            pg.fill("[data-c=fonte]", "Despacho, evento 83")
            pg.click("#bIpcaSelic")
            assert pg.eval_on_selector("[data-c=jurosTipo]", "e => e.value") == "selic-correcao"
            pg.fill("[data-c=fonteCorrecao]", "Contrato, cláusula 5ª (evento 1)")
            pg.fill("[data-c=fonteJuros]", "Despacho, evento 83, item 2")
            pg.select_option("[data-c=jurosNegativo]", "manter")
            pg.fill("[data-c=multa]", "2")
            pg.fill("[data-c=fonteMulta]", "Contrato, cláusula 7ª")

            pg.click("[data-aba=eventos]")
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

            pg.click("[data-aba=calculo]")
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
            pg.click("[data-aba=criterio]")
            pg.fill("[data-c=multaDemonstracao]", "acolhida na sentença, evento 50; valor de partida sem multa")
            pg.click("[data-aba=calculo]")
            pg.fill("#dCalc", "2026-12-01")
            pg.click("#bCalc")
            pg.wait_for_timeout(300)
            assert pg.locator("#saida .aviso").count() == 0
            assert "Inclusão no título e ausência de duplicidade: acolhida na sentença" in pg.inner_text("#memoria")
            pg.emulate_media(media="print")
            pg.pdf(path=str(SAIDA / "memoria-v2.pdf"), prefer_css_page_size=True)
            pg.emulate_media(media="screen")

            # ---------- migração de dados antigos e reimpressão exata ----------
            antigo = processo_antigo()
            pg.evaluate("""p => { const d = JSON.parse(localStorage.getItem('atualiza-calculo:v1')); d.processos.push(p);
                                  localStorage.setItem('atualiza-calculo:v1', JSON.stringify(d)); }""", antigo)
            # salva um cálculo no histórico pela regra antiga, como se tivesse sido feito antes da versão 2
            pg.evaluate("""() => { const d = JSON.parse(localStorage.getItem('atualiza-calculo:v1')); const p = d.processos.find(x => x.id === 'antigo1');
                const snap = JSON.parse(JSON.stringify({numero: p.numero, partes: p.partes, origem: p.origem, criterio: p.criterio, parcelas: p.parcelas, pagamentos: p.pagamentos, despesas: p.despesas, acrescimos: p.acrescimos}));
                localStorage.setItem('e2e-snap', JSON.stringify(snap)); }""")
            pg.reload()
            pg.wait_for_timeout(500)
            pg.evaluate("""async () => { const snap = JSON.parse(localStorage.getItem('e2e-snap')); localStorage.removeItem('e2e-snap');
                const ix = (await (await fetch('indices.json')).json()).series;
                const r = Calc.calcular({...snap}, '2026-06-01', ix);
                const d = JSON.parse(localStorage.getItem('atualiza-calculo:v1')); const p = d.processos.find(x => x.id === 'antigo1');
                p.historico = [{dataCalculo: '2026-06-01', total: r.totais.total, salvoEm: '2026-06-01', totais: r.totais, snap, idx: ix}];
                localStorage.setItem('atualiza-calculo:v1', JSON.stringify(d)); }""")
            pg.reload()
            pg.wait_for_timeout(500)
            pg.click('#lista button[data-id="antigo1"]')
            pg.wait_for_timeout(300)
            pg.click("[data-aba=criterio]")
            assert pg.eval_on_selector("[data-c=jurosTipo]", "e => e.value") == "selic-correcao"  # migrado
            pg.click("[data-aba=eventos]")
            assert pg.locator(".hon").count() == 1  # sucumbência foi para honorários fixados em decisão
            pg.click("[data-aba=calculo]")
            pg.wait_for_timeout(300)
            pg.click("[data-hver]")
            assert "Reprodução exata" in pg.inner_text("#saida .card")  # histórico antigo reimpresso pela regra antiga
            b.close()
    finally:
        srv.terminate()
        shutil.rmtree(tmp, ignore_errors=True)
    if erros:
        print("ERROS NA PÁGINA:", erros)
        sys.exit(1)
    print(f"ok — total em 01/06/2025: {total_antigo}; atualizado: {total_novo}; PDFs em tests/saida/memoria.pdf e memoria-v2.pdf")


if __name__ == "__main__":
    main()
