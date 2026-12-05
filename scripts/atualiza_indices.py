"""Baixa as variações mensais (%) de INPC, IPCA e IGP-M da API SGS do Banco Central
e grava indices.json. Roda na GitHub Action (o navegador não consulta o BCB direto).

Uso: python scripts/atualiza_indices.py
"""
import json
import sys
import time
import urllib.request
from datetime import date
from pathlib import Path

SERIES = {"INPC": 188, "IPCA": 433, "IGPM": 189}
INICIO = 1995
URL = "https://api.bcb.gov.br/dados/serie/bcdata.sgs.{cod}/dados?formato=json&dataInicial={ini}&dataFinal={fim}"
DESTINO = Path(__file__).resolve().parent.parent / "indices.json"


def baixar(cod: int) -> dict:
    dados = {}
    hoje = date.today()
    ano = INICIO
    while ano <= hoje.year:  # janelas de 5 anos (a API limita o período por consulta)
        fim = min(ano + 4, hoje.year)
        url = URL.format(cod=cod, ini=f"01/01/{ano}", fim=f"31/12/{fim}")
        for tentativa in range(4):
            try:
                req = urllib.request.Request(url, headers={"Accept": "application/json", "User-Agent": "atualiza-calculo"})
                with urllib.request.urlopen(req, timeout=60) as r:
                    linhas = json.load(r)
                break
            except Exception as e:  # noqa: BLE001
                if tentativa == 3:
                    raise RuntimeError(f"Falha ao baixar série {cod} ({ano}-{fim}): {e}") from e
                time.sleep(5 * (tentativa + 1))
        for item in linhas:
            d, m, a = item["data"].split("/")
            dados[f"{a}-{m}"] = float(item["valor"])
        ano = fim + 1
    return dict(sorted(dados.items()))


def main() -> int:
    anterior = {}
    if DESTINO.exists():
        anterior = json.loads(DESTINO.read_text(encoding="utf-8")).get("series", {})
    series = {}
    for nome, cod in SERIES.items():
        novos = baixar(cod)
        if len(novos) < len(anterior.get(nome, {})):
            raise RuntimeError(f"{nome}: a API devolveu menos meses que o arquivo atual; nada foi gravado.")
        series[nome] = novos
    if series == anterior:
        print("Sem novidades.")
        return 0
    saida = {
        "atualizado": date.today().isoformat(),
        "fonte": "Banco Central do Brasil — SGS (INPC 188, IPCA 433, IGP-M 189). Variação mensal em %.",
        "series": series,
    }
    DESTINO.write_text(json.dumps(saida, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print("Atualizado:", {k: list(v)[-1] for k, v in series.items()})
    return 0


if __name__ == "__main__":
    sys.exit(main())
