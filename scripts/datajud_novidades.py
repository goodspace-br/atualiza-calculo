"""Novidades do DataJud (CNJ) para os processos de um backup do Nexo (atualiza-calculo).

Roda no computador do usuário. Lê o backup exportado pela ferramenta, consulta a API pública
do DataJud processo a processo, compara com a consulta anterior e gera um relatório HTML que
destaca só as movimentações novas.

Uso:
    python scripts/datajud_novidades.py caminho/do/backup-nexo-AAAA-MM-DD.json

Arquivos gerados AO LADO DO BACKUP (nunca no repositório):
    datajud-estado.local.json        movimentações já vistas (base da comparação)
    datajud-novidades-AAAA-MM-DD.html relatório

Privacidade: os números dos processos só são enviados ao CNJ. Nada vai para o GitHub.
O DataJud não é tempo real nem mostra processos em segredo de justiça: serve como alerta;
intimações e prazos continuam valendo pelo eproc.

Só biblioteca padrão do Python (3.8+).
"""

import argparse
import datetime as dt
import html
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
import webbrowser

ENDPOINT = "https://api-publica.datajud.cnj.jus.br/api_publica_tjsc/_search"
# Chave pública divulgada pelo CNJ (muda de tempos em tempos; vigente em
# https://datajud-wiki.cnj.jus.br/api-publica/acesso). Pode ser trocada com --chave
# ou pela variável de ambiente DATAJUD_CHAVE.
CHAVE_PADRAO = "cDZHYzlZa0JadVREZDJCendQbXY6SkJlTzNjLV9TRENyQk1RdnFKZGRQdw=="
ARQ_ESTADO = "datajud-estado.local.json"
SITUACOES_IGNORADAS = {"encerrado"}


class ChaveInvalida(Exception):
    pass


# ---------------------------------------------------------------- funções puras (testadas)

def normalizar_numero(numero):
    """Só os dígitos; válido se tiver 20 (numeração única do CNJ)."""
    d = re.sub(r"\D", "", numero or "")
    return d if len(d) == 20 else None


def formatar_numero(d):
    return f"{d[0:7]}-{d[7:9]}.{d[9:13]}.{d[13]}.{d[14:16]}.{d[16:20]}"


def data_mov(s):
    """dataHora do DataJud ('2024-05-10T14:32:00.000Z' ou '20240510143200') -> datetime ou None."""
    s = str(s or "").strip()
    m = re.match(r"^(\d{4})-?(\d{2})-?(\d{2})(?:[T ]?(\d{2}):?(\d{2}):?(\d{2}))?", s)
    if not m:
        return None
    a, me, d, h, mi, se = m.groups()
    try:
        return dt.datetime(int(a), int(me), int(d), int(h or 0), int(mi or 0), int(se or 0))
    except ValueError:
        return None


def fmt_data(s):
    d = data_mov(s)
    if not d:
        return str(s or "")
    return d.strftime("%d/%m/%Y %H:%M") if (d.hour or d.minute) else d.strftime("%d/%m/%Y")


def complementos(m):
    return "; ".join(
        str(c.get("nome") or c.get("descricao") or "")
        for c in (m.get("complementosTabelados") or [])
        if (c.get("nome") or c.get("descricao"))
    )


def chave_mov(m, grau=""):
    """Identidade de uma movimentação: grau + data/hora + código + nome + complementos."""
    return "|".join([str(grau or ""), str(m.get("dataHora") or ""), str(m.get("codigo") or ""),
                     str(m.get("nome") or ""), complementos(m)])


def movimentos_dos_hits(hits):
    """Junta as movimentações de todos os resultados (1º grau, 2º grau...), mais recentes primeiro."""
    movs = []
    ult = ""
    for h in hits or []:
        s = h.get("_source") or {}
        grau = s.get("grau") or ""
        ult = max(ult, str(s.get("dataHoraUltimaAtualizacao") or ""))
        for m in s.get("movimentos") or []:
            movs.append({
                "chave": chave_mov(m, grau),
                "dataHora": m.get("dataHora") or "",
                "nome": m.get("nome") or "",
                "complementos": complementos(m),
                "grau": grau,
            })
    unicos = {m["chave"]: m for m in movs}
    lista = sorted(unicos.values(), key=lambda m: (data_mov(m["dataHora"]) or dt.datetime.min), reverse=True)
    return lista, ult


def comparar(estado_proc, movs):
    """Devolve (situação, novos). situação: 'primeira' | 'novidade' | 'sem_novidade'."""
    if not estado_proc or "vistos" not in estado_proc:
        return "primeira", []
    vistos = set(estado_proc["vistos"])
    novos = [m for m in movs if m["chave"] not in vistos]
    return ("novidade" if novos else "sem_novidade"), novos


def processos_do_backup(dados, incluir_encerrados=False):
    """Lista [{numero (20 dígitos ou None), original, partes, fase, prazo}] a partir do backup."""
    procs = dados.get("processos") if isinstance(dados, dict) else None
    if not isinstance(procs, list):
        raise ValueError("Arquivo não parece um backup do Nexo (falta a lista 'processos').")
    saida = []
    for p in procs:
        fase = str(p.get("fase") or "")
        if not incluir_encerrados and fase.strip().lower() in SITUACOES_IGNORADAS:
            continue
        prazo = p.get("prazo") or {}
        saida.append({
            "numero": normalizar_numero(p.get("numero")),
            "original": str(p.get("numero") or ""),
            "partes": str(p.get("partes") or ""),
            "fase": fase,
            "prazo": prazo if prazo.get("data") or prazo.get("descricao") else None,
        })
    return saida


# ---------------------------------------------------------------- rede

def consultar_datajud(numero, chave, tentativas=3):
    """Consulta um processo. Devolve a lista de hits. Lança ChaveInvalida em 401/403."""
    corpo = json.dumps({"query": {"match": {"numeroProcesso": numero}}}).encode("utf-8")
    req = urllib.request.Request(ENDPOINT, data=corpo, method="POST", headers={
        "Authorization": "APIKey " + chave,
        "Content-Type": "application/json",
        "User-Agent": "atualiza-calculo-datajud/1.0",
    })
    ultimo = None
    for i in range(tentativas):
        try:
            with urllib.request.urlopen(req, timeout=40) as r:
                j = json.loads(r.read().decode("utf-8"))
                return (j.get("hits") or {}).get("hits") or []
        except urllib.error.HTTPError as e:
            if e.code in (401, 403):
                raise ChaveInvalida(f"O CNJ recusou a chave (erro {e.code}).")
            ultimo = f"erro HTTP {e.code}"
        except (urllib.error.URLError, TimeoutError, OSError, ValueError) as e:
            ultimo = str(getattr(e, "reason", e))
        time.sleep(2 * (i + 1))
    raise RuntimeError(ultimo or "falha desconhecida")


# ---------------------------------------------------------------- execução

def executar(processos, estado, consultar, agora, pausa=0.5):
    """Consulta todos, compara e atualiza o estado. `consultar(numero) -> hits` (injetável nos testes)."""
    resultados = []
    estado = dict(estado or {})
    for i, p in enumerate(processos):
        r = dict(p)
        if not p["numero"]:
            r.update(situacao="invalido")
            resultados.append(r)
            continue
        try:
            hits = consultar(p["numero"])
        except ChaveInvalida:
            raise
        except Exception as e:  # noqa: BLE001 — erro de um processo não para os outros
            r.update(situacao="erro", erro=str(e))
            resultados.append(r)
            continue
        if not hits:
            r.update(situacao="nao_encontrado")
            resultados.append(r)
            continue
        movs, ult = movimentos_dos_hits(hits)
        situacao, novos = comparar(estado.get(p["numero"]), movs)
        r.update(situacao=situacao, novos=novos, ultima=movs[0] if movs else None,
                 total=len(movs), atualizacao_cnj=ult,
                 consulta_anterior=(estado.get(p["numero"]) or {}).get("consultadoEm"))
        resultados.append(r)
        estado[p["numero"]] = {"vistos": [m["chave"] for m in movs], "consultadoEm": agora}
        if pausa and i < len(processos) - 1:
            time.sleep(pausa)
    return resultados, estado


def _e(v):
    return html.escape(str(v or ""), quote=True)


def gerar_html(resultados, agora_txt):
    grupos = {k: [r for r in resultados if r["situacao"] == k]
              for k in ("novidade", "primeira", "sem_novidade", "nao_encontrado", "erro", "invalido")}
    grupos["novidade"].sort(key=lambda r: (data_mov(r["novos"][0]["dataHora"]) or dt.datetime.min), reverse=True)

    def cab(r):
        num = formatar_numero(r["numero"]) if r.get("numero") else (r["original"].strip() or "(sem número)")
        extra = " · ".join(x for x in [_e(r["partes"]), _e(r["fase"])] if x)
        prazo = ""
        if r.get("prazo"):
            pz = r["prazo"]
            prazo = f'<div class="prazo">Prazo registrado: {_e(pz.get("descricao"))} {_e(fmt_data(pz.get("data")))}</div>'
        return f'<div class="num">{_e(num)}</div><div class="sub">{extra}</div>{prazo}'

    def mov_li(m):
        comp = f'<div class="sub">{_e(m["complementos"])}</div>' if m["complementos"] else ""
        grau = f' <span class="tag">{_e(m["grau"])}</span>' if m.get("grau") else ""
        return f'<li><span class="dt">{_e(fmt_data(m["dataHora"]))}</span> {_e(m["nome"])}{grau}{comp}</li>'

    partes = []
    n_nov = len(grupos["novidade"])
    partes.append(f'<h2 class="{"alerta" if n_nov else ""}">Com movimentação nova ({n_nov})</h2>')
    if not n_nov:
        partes.append('<p class="vazio">Nenhuma movimentação nova desde a consulta anterior.</p>')
    for r in grupos["novidade"]:
        ant = f' <span class="sub">desde a consulta de {_e(fmt_data(r["consulta_anterior"]))}</span>' if r.get("consulta_anterior") else ""
        partes.append(f'<div class="card novo">{cab(r)}<div class="qtd">{len(r["novos"])} nova(s){ant}</div>'
                      f'<ul>{"".join(mov_li(m) for m in r["novos"])}</ul></div>')

    def secao_simples(chave, titulo, texto, corpo_fn, aberto=False):
        lst = grupos[chave]
        if not lst:
            return
        partes.append(f'<details{" open" if aberto else ""}><summary>{titulo} ({len(lst)})</summary>'
                      f'<p class="sub">{texto}</p>')
        for r in lst:
            partes.append(f'<div class="card">{cab(r)}{corpo_fn(r)}</div>')
        partes.append('</details>')

    ult = lambda r: f'<ul>{mov_li(r["ultima"])}</ul>' if r.get("ultima") else '<p class="sub">Sem movimentações.</p>'
    secao_simples("primeira", "Primeira consulta",
                  "Ainda não havia consulta anterior: estas movimentações passam a ser a base. A partir da próxima vez, só o que for novo aparece acima. Abaixo, a movimentação mais recente de cada um.",
                  ult, aberto=True)
    secao_simples("erro", "Falha na consulta", "Tente de novo mais tarde. O estado destes processos não foi alterado.",
                  lambda r: f'<p class="erro">{_e(r.get("erro"))}</p>', aberto=True)
    secao_simples("invalido", "Número inválido", "O número cadastrado na ferramenta não tem 20 dígitos (numeração única do CNJ). Corrija na aba Processo.",
                  lambda r: "", aberto=True)
    secao_simples("nao_encontrado", "Não encontrados no DataJud",
                  "Pode estar em segredo de justiça, ainda não ter sido enviado ao CNJ ou o número estar errado.", lambda r: "")
    secao_simples("sem_novidade", "Sem novidade", "Movimentação mais recente de cada um.", ult)

    return f"""<!DOCTYPE html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title>Novidades DataJud {_e(agora_txt[:10])}</title>
<style>
:root{{color-scheme:light dark;--bg:light-dark(#f4f5f7,#0f141b);--paper:light-dark(#fff,#161d27);--ink:light-dark(#14213d,#e6ebf2);--muted:light-dark(#5b6678,#93a0b3);--line:light-dark(#dfe3ea,#2a3443);--acc:light-dark(#0f6e6e,#4fc1bf);--warn:light-dark(#b54708,#fdb022);--bad:light-dark(#b42318,#ff8a80)}}
*{{box-sizing:border-box}}body{{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 system-ui,sans-serif}}
main{{max-width:900px;margin:0 auto;padding:24px 16px 60px}}h1{{font-size:22px;margin:0 0 4px}}
h2{{font-size:18px;margin:24px 0 8px}}h2.alerta{{color:var(--warn)}}
.card{{background:var(--paper);border:1px solid var(--line);border-radius:10px;padding:12px 14px;margin:10px 0}}
.card.novo{{border-left:4px solid var(--warn)}}.num{{font-weight:700;font-variant-numeric:tabular-nums}}
.sub{{color:var(--muted);font-size:13px}}.prazo{{font-size:13px;margin-top:2px}}.qtd{{margin-top:6px;font-weight:600}}
ul{{margin:6px 0 0;padding-left:18px}}li{{margin:4px 0}}.dt{{font-variant-numeric:tabular-nums;color:var(--muted);margin-right:4px}}
.tag{{font-size:11px;border:1px solid var(--line);border-radius:4px;padding:0 4px;color:var(--muted)}}
details{{margin:14px 0}}summary{{cursor:pointer;font-weight:600;font-size:16px}}.erro{{color:var(--bad)}}.vazio{{color:var(--muted)}}
.aviso{{font-size:13px;color:var(--muted);border-top:1px solid var(--line);margin-top:28px;padding-top:10px}}
</style></head><body><main>
<h1>Novidades do DataJud</h1>
<p class="sub">Consulta feita em {_e(agora_txt)} · {len(resultados)} processo(s)</p>
{"".join(partes)}
<p class="aviso">Fonte: API pública do DataJud (CNJ). Os dados chegam ao CNJ em lotes e podem atrasar dias; processos em segredo de justiça não aparecem. Use como alerta: intimações e prazos valem pelo eproc.</p>
</main></body></html>"""


def main(argv=None):
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:  # noqa: BLE001
        pass
    ap = argparse.ArgumentParser(description="Relatório de movimentações novas no DataJud para os processos de um backup.")
    ap.add_argument("backup", help="arquivo backup-nexo-AAAA-MM-DD.json exportado pela ferramenta (ou o nome antigo backup-atualiza-calculo-…)")
    ap.add_argument("--chave", default=os.environ.get("DATAJUD_CHAVE") or CHAVE_PADRAO, help="chave pública vigente do CNJ")
    ap.add_argument("--incluir-encerrados", action="store_true", help="consultar também processos com situação 'Encerrado'")
    ap.add_argument("--nao-abrir", action="store_true", help="não abrir o relatório no navegador ao final")
    a = ap.parse_args(argv)

    pasta = os.path.dirname(os.path.abspath(a.backup))
    with open(a.backup, encoding="utf-8") as f:
        processos = processos_do_backup(json.load(f), a.incluir_encerrados)
    caminho_estado = os.path.join(pasta, ARQ_ESTADO)
    estado = {}
    if os.path.exists(caminho_estado):
        with open(caminho_estado, encoding="utf-8") as f:
            estado = json.load(f)

    agora = dt.datetime.now().replace(microsecond=0)
    print(f"Consultando {len(processos)} processo(s) no DataJud…")

    def consultar(n):
        print(f"  {formatar_numero(n)}", flush=True)
        return consultar_datajud(n, a.chave.strip())

    try:
        resultados, novo_estado = executar(processos, estado, consultar, agora.isoformat())
    except ChaveInvalida as e:
        print(f"\n{e}\nCopie a chave vigente em https://datajud-wiki.cnj.jus.br/api-publica/acesso e rode de novo com --chave \"...\".")
        return 2

    tmp = caminho_estado + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(novo_estado, f, ensure_ascii=False, indent=1)
    os.replace(tmp, caminho_estado)

    saida = os.path.join(pasta, f"datajud-novidades-{agora:%Y-%m-%d}.html")
    with open(saida, "w", encoding="utf-8") as f:
        f.write(gerar_html(resultados, agora.strftime("%d/%m/%Y %H:%M")))

    cont = {}
    for r in resultados:
        cont[r["situacao"]] = cont.get(r["situacao"], 0) + 1
    print(f"\nCom movimentação nova: {cont.get('novidade', 0)} · primeira consulta: {cont.get('primeira', 0)} · "
          f"sem novidade: {cont.get('sem_novidade', 0)} · não encontrados: {cont.get('nao_encontrado', 0)} · "
          f"falhas: {cont.get('erro', 0)} · número inválido: {cont.get('invalido', 0)}")
    print(f"Relatório: {saida}")
    if not a.nao_abrir:
        webbrowser.open("file:///" + saida.replace(os.sep, "/"))
    return 0


if __name__ == "__main__":
    sys.exit(main())
