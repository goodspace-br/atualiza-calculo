"""Testes do script local de novidades do DataJud (sem rede; dados fictícios).

    python tests/datajud_test.py
"""
import importlib.util
import json
import os
import sys
import tempfile

AQUI = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location("dj", os.path.join(AQUI, "..", "scripts", "datajud_novidades.py"))
dj = importlib.util.module_from_spec(spec)
spec.loader.exec_module(dj)

N1 = "00000011120258240001"  # fictícios
N2 = "00000022220258240002"
N3 = "00000033320258240003"


def mov(data, codigo, nome, comps=()):
    return {"dataHora": data, "codigo": codigo, "nome": nome,
            "complementosTabelados": [{"nome": c} for c in comps]}


def hit(movs, grau="G1", ult="2026-12-01T10:00:00.000Z"):
    return {"_source": {"grau": grau, "dataHoraUltimaAtualizacao": ult, "movimentos": movs}}


def ok(cond, nome):
    if not cond:
        print("FALHOU:", nome)
        sys.exit(1)
    print("ok", nome)


# --- funções puras
ok(dj.normalizar_numero("0000001-11.2025.8.24.0001") == N1, "normaliza número formatado")
ok(dj.normalizar_numero("123") is None and dj.normalizar_numero(None) is None, "rejeita número curto/vazio")
ok(dj.formatar_numero(N1) == "0000001-11.2025.8.24.0001", "formata número")
ok(dj.fmt_data("2024-05-10T14:32:00.000Z") == "10/05/2024 14:32", "data ISO")
ok(dj.fmt_data("20240510000000") == "10/05/2024", "data compacta sem hora")

# --- junção de graus e duplicatas
m_a = mov("2026-11-01T09:00:00.000Z", 51, "Conclusão")
m_b = mov("2026-11-20T15:00:00.000Z", 11010, "Mero expediente")
lst, ult = dj.movimentos_dos_hits([hit([m_a, m_b, m_a]), hit([m_a], grau="G2", ult="2026-12-03T00:00:00.000Z")])
ok(len(lst) == 3, "junta graus e remove duplicata")
ok(lst[0]["nome"] == "Mero expediente", "ordena mais recente primeiro")
ok(ult.startswith("2026-12-03"), "última atualização = maior entre os graus")

# --- backup: ignora encerrados, marca inválidos
backup = {"processos": [
    {"numero": "0000001-11.2025.8.24.0001", "partes": "A. B. <script>x</script>", "fase": "Penhora",
     "prazo": {"descricao": "Manifestar", "data": "2026-12-10"}},
    {"numero": "0000002-22.2025.8.24.0002", "partes": "C. D.", "fase": "Aguardando despacho", "prazo": {}},
    {"numero": "0000003-33.2025.8.24.0003", "partes": "E. F.", "fase": "Pesquisa de bens"},
    {"numero": "999", "partes": "Inválido", "fase": ""},
    {"numero": "0000004-44.2025.8.24.0004", "partes": "Encerrado", "fase": "Encerrado"},
]}
procs = dj.processos_do_backup(backup)
ok(len(procs) == 4, "ignora situação Encerrado")
ok(len(dj.processos_do_backup(backup, incluir_encerrados=True)) == 5, "--incluir-encerrados")
ok(procs[3]["numero"] is None, "número inválido vira None")
try:
    dj.processos_do_backup({"x": 1})
    ok(False, "rejeita arquivo que não é backup")
except ValueError:
    ok(True, "rejeita arquivo que não é backup")

# --- fluxo: primeira consulta -> novidade -> sem novidade
respostas = {N1: [hit([m_a])], N2: [], N3: RuntimeError("tempo esgotado")}


def consultar(n):
    r = respostas[n]
    if isinstance(r, Exception):
        raise r
    return r


res, est = dj.executar(procs, {}, consultar, "2026-12-06T09:00:00", pausa=0)
sit = {r.get("numero"): r["situacao"] for r in res}
ok(sit[N1] == "primeira", "1ª consulta vira base")
ok(sit[N2] == "nao_encontrado", "não encontrado")
ok(sit[N3] == "erro" and N3 not in est, "falha num processo não para os outros nem grava estado")
ok(sit[None] == "invalido", "número inválido listado")

respostas[N1] = [hit([m_a, m_b])]
res2, est2 = dj.executar(procs[:1], est, consultar, "2026-12-07T09:00:00", pausa=0)
ok(res2[0]["situacao"] == "novidade" and [m["nome"] for m in res2[0]["novos"]] == ["Mero expediente"], "detecta só a movimentação nova")
ok(res2[0]["consulta_anterior"] == "2026-12-06T09:00:00", "guarda data da consulta anterior")

res3, est3 = dj.executar(procs[:1], est2, consultar, "2026-12-08T09:00:00", pausa=0)
ok(res3[0]["situacao"] == "sem_novidade", "sem novidade na consulta seguinte")

# complemento diferente na mesma data/código = movimentação diferente
respostas[N1] = [hit([m_a, m_b, mov("2026-11-20T15:00:00.000Z", 11010, "Mero expediente", ["intimação"])])]
res4, _ = dj.executar(procs[:1], est3, consultar, "2026-12-09T09:00:00", pausa=0)
ok(res4[0]["situacao"] == "novidade" and len(res4[0]["novos"]) == 1, "complemento distingue movimentações")

# chave inválida interrompe tudo
def recusa(n):
    raise dj.ChaveInvalida("erro 401")
try:
    dj.executar(procs, est3, recusa, "x", pausa=0)
    ok(False, "chave inválida interrompe")
except dj.ChaveInvalida:
    ok(True, "chave inválida interrompe")

# --- HTML
pagina = dj.gerar_html(res + res2, "06/12/2026 09:00")
ok("<script>x</script>" not in pagina and "&lt;script&gt;" in pagina, "HTML escapa dados do backup")
ok("Com movimentação nova (1)" in pagina and "Primeira consulta (1)" in pagina, "seções do relatório")
ok(pagina.index("Com movimentação nova") < pagina.index("Primeira consulta"), "novidades vêm primeiro")
sem_num = dj.gerar_html([{"numero": None, "original": "", "partes": "", "fase": "", "prazo": None, "situacao": "invalido"}], "x")
ok("(sem número)" in sem_num, "processo sem número é identificado no relatório")
os.makedirs(os.path.join(AQUI, "saida"), exist_ok=True)
with open(os.path.join(AQUI, "saida", "datajud.html"), "w", encoding="utf-8") as f:
    f.write(pagina)

# --- main(): arquivos ficam ao lado do backup
with tempfile.TemporaryDirectory() as tmp:
    caminho = os.path.join(tmp, "backup-atualiza-calculo-2026-12-06.json")
    with open(caminho, "w", encoding="utf-8") as f:
        json.dump(backup, f)
    original = dj.consultar_datajud
    dj.consultar_datajud = lambda n, chave: consultar(n)
    dj.time.sleep = lambda s: None
    try:
        codigo = dj.main([caminho, "--nao-abrir"])
    finally:
        dj.consultar_datajud = original
    nomes = os.listdir(tmp)
    ok(codigo == 0, "main termina com sucesso")
    ok(dj.ARQ_ESTADO in nomes and any(n.startswith("datajud-novidades-") for n in nomes), "estado e relatório ao lado do backup")

print("todos os testes ok")
