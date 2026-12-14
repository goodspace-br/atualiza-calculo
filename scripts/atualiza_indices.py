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

# SELIC (4390) = Selic acumulada no mês, % a.m.; TLEGAL (29543) = taxa legal do art. 406 do CC
# (Lei 14.905/2024; Res. CMN 5.171/2024), % a.m., publicada desde 08/2024.
SERIES = {"INPC": 188, "IPCA": 433, "IGPM": 189, "SELIC": 4390, "TLEGAL": 29543}
INICIO = 1995
INICIO_SERIE = {"TLEGAL": 2024}
# A Selic do mês corrente é parcial (acumula dia a dia): só entra depois que o mês termina.
SO_MES_FECHADO = {"SELIC"}
URL = "https://api.bcb.gov.br/dados/serie/bcdata.sgs.{cod}/dados?formato=json&dataInicial={ini}&dataFinal={fim}"
DESTINO = Path(__file__).resolve().parent.parent / "indices.json"


def baixar(cod: int, inicio: int = INICIO) -> dict:
    dados = {}
    hoje = date.today()
    ano = inicio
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
    falhas = []
    # Uma série com problema (API fora do ar, resposta inválida, menos meses que o arquivo) não derruba as outras:
    # ela fica com os valores que já estavam no arquivo e sai um aviso no GitHub Actions (::warning::).
    for nome, cod in SERIES.items():
        try:
            novos = baixar(cod, INICIO_SERIE.get(nome, INICIO))
            if nome in SO_MES_FECHADO:
                novos.pop(date.today().strftime("%Y-%m"), None)
            if len(novos) < len(anterior.get(nome, {})):
                raise RuntimeError("a API devolveu menos meses que o arquivo atual")
        except Exception as e:  # noqa: BLE001
            falhas.append(nome)
            print(f"::warning::{nome}: {e}. Mantidos os valores anteriores desta série.")
            if nome in anterior:
                series[nome] = anterior[nome]
            continue
        series[nome] = novos
    if len(falhas) == len(SERIES):
        print("::error::Nenhuma série foi baixada; indices.json não foi alterado.")
        return 1
    if series == anterior:
        print("Sem novidades.")
        return 0
    saida = {
        "atualizado": date.today().isoformat(),
        "fonte": "Banco Central do Brasil — SGS (INPC 188, IPCA 433, IGP-M 189, Selic mensal 4390, Taxa Legal 29543). Valores mensais em %.",
        "series": series,
    }
    DESTINO.write_text(json.dumps(saida, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print("Atualizado:", {k: list(v)[-1] for k, v in series.items()})
    return 0


if __name__ == "__main__":
    sys.exit(main())
