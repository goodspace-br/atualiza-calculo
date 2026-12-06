# CLAUDE.md — Atualiza Cálculo

Instruções e contexto completo para continuar o desenvolvimento desta ferramenta.
Leia tudo antes de mudar qualquer coisa. Responda e documente em **português**.

> **Repositório PÚBLICO.** Nada de dados de processos, nomes de partes, números de processo,
> nomes da instituição credora ou do usuário — nem no código, nem nos testes, nem neste arquivo,
> nem em mensagens de commit. Fixtures de teste usam nomes fictícios.

---

## 1. O que é e para quem

Ferramenta web estática para **atualizar o valor de cobranças judiciais**, gerar a **memória de
cálculo** que é juntada aos autos e acompanhar a carteira de processos (situação e prazos).

- Usuário: operador do direito que conduz cobranças de **contratos de prestação de serviços
  educacionais** de uma instituição de ensino (credora), no **TJSC (eproc)**.
- Tipos de processo:
  - **Ação monitória → cumprimento de sentença** (a maioria dos casos antigos). Critério vem da sentença.
  - **Execução de título extrajudicial** (casos novos; contratos assinados eletronicamente, ver
    art. 784, §4º, CPC, incluído pela Lei 14.620/2023). Critério vem do contrato.
- Motivação: os cálculos eram refeitos à mão em calculadoras on-line, **atualizando o último total
  geral** recebido da instituição. Isso gerava erros (ver §4.6). A ferramenta recalcula **sempre desde
  a origem**, parcela a parcela.
- Endereço: https://goodspace-br.github.io/atualiza-calculo/ (GitHub Pages, branch `main`, raiz).
- Situação: **em teste pelo usuário**. Pode vir a ser fornecida a terceiros — manter genérica.

## 2. Princípios inegociáveis

1. **Privacidade.** Dados de processos ficam **só no navegador** (localStorage). Nenhum servidor,
   nenhuma API própria, nada no repositório. Backups são arquivos JSON que o usuário guarda.
   Qualquer integração futura não pode expor números de processo em lugar público (ex.: GitHub Action
   com lista de processos = proibido).
2. **Cálculo desde a origem.** Nunca atualizar um total anterior. Cada atualização refaz tudo a partir
   das parcelas originais.
3. **Critério por processo, com fonte.** Não existem "modelos de critério" pré-prontos (decisão
   expressa do usuário, porque contas antigas foram feitas de modo questionável). Cada processo
   registra índice, juros, multa e **a fonte** (cláusula do contrato / evento da sentença). Atalhos
   permitidos: botão INPC→IPCA da CGJ/SC, "copiar critério de outro processo", atalhos de acréscimos
   legais (art. 523, 827, sucumbência).
4. **Cálculos o menos questionáveis possível** (palavras do usuário). Na dúvida, a opção mais
   conservadora e conferível. Nunca juros sobre juros, multa ou honorários.
5. **Gratuito.** Nada pago (APIs, hospedagem, serviços de monitoramento).
6. **Conferível.** A memória de cálculo mostra critérios, fonte, fator de cada parcela e a tabela mensal
   dos índices aplicados, para que qualquer pessoa (inclusive o juiz) refaça a conta.

## 3. Arquitetura

Site estático, sem build e sem dependências de runtime.

| Arquivo | Papel |
|---|---|
| `index.html` | Interface inteira (HTML + CSS + JS num arquivo só). ~630 linhas. |
| `calc.js` | Motor de cálculo e leitor de relatórios. UMD: `window.Calc` no navegador, `require` no Node. |
| `indices.json` | Variações mensais (%) de INPC, IPCA, IGP-M. **Gerado pela Action**, não editar à mão. |
| `scripts/atualiza_indices.py` | Baixa as séries do BCB (SGS) e grava `indices.json`. |
| `.github/workflows/indices.yml` | Roda o script todo dia 12:17 UTC (9h17 Brasília), à mão e em push do script. |
| `teste-datajud.html` | Página de teste da API pública do DataJud (ver §11). Não faz parte da ferramenta. |
| `tests/` | Testes unitários (Node) e de ponta a ponta (Playwright). |
| `.nojekyll` | Pages serve os arquivos como estão. |

Fontes: Google Fonts (Public Sans). Nenhuma outra dependência externa.

### Cache do GitHub Pages — IMPORTANTE
Pages serve com `max-age=600`. Se `index.html` novo carregar `calc.js` antigo, funções novas faltam e
botões "não fazem nada" (aconteceu com o botão "Ler linhas"). Por isso:
- `index.html` carrega `calc.js?v=AAAAMMDDx`. **Sempre que mudar `calc.js`, incremente esse `v`**
  (versão atual: ver `grep -o 'calc.js?v=[0-9a-z]*' index.html`).
- Funções novas do motor devem ter checagem defensiva na interface (ex.: `typeof Calc.lerRelatorio`),
  com aviso "Recarregue com Ctrl+F5".

## 4. Regras de cálculo (motor `Calc.calcular`)

### 4.1 Convenções
- **Correção monetária:** variação mensal acumulada do índice, do **mês do vencimento (inclusive)
  até o mês anterior ao da data do cálculo**. O índice de cada mês é o da regra vigente naquele mês
  (lista `criterio.indices = [{indice, desde:'AAAA-MM'|''}]`; `desde` vazio = desde sempre).
  Índices: `INPC`, `IPCA`, `IGPM`, `NENHUM`.
  - ⚠ **PENDENTE:** confirmar que esta convenção bate com a calculadora do TJSC (ver §12).
  - Mês sem índice publicado (normalmente o último) é tratado **sem variação** e gera aviso
    "Índice não disponível: IPCA 11/2026 (mês considerado sem variação)".
- **Juros de mora:** taxa mensal informada, **simples, pro rata die (dias/30)**, contados de **cada
  vencimento**, sobre o **principal corrigido**.
- **Multa contratual:** percentual sobre o **principal corrigido**, uma única vez por parcela.
- **Despesas** (custas etc.): só correção desde o desembolso, sem juros.
- **Acréscimos percentuais** (honorários, multa do art. 523 etc.): sobre o **débito** = principal
  corrigido + juros + multa contratual. **Não incidem uns sobre os outros** nem sobre despesas.
- **Pagamentos / penhoras convertidas / levantamentos:** imputados **na data** em que ocorreram:
  primeiro juros, depois multa, depois principal, da parcela **mais antiga** para a mais nova
  (art. 354 do CC). Sobra vira crédito abatido do total.

### 4.2 Técnica do motor
Cada parcela guarda valores em **"moeda do vencimento"** (nominal): `N` principal, `Jn` juros,
`Mn` multa. Para expressar em uma data D, multiplica-se por `fator(venc, D)`. Assim:
- sem pagamentos, juros = `N × taxa × dias/30 × fator(venc, dataCálculo)` = juros sobre o corrigido;
- pagamento em D: valor ÷ fator(venc, D) reduz o nominal, mantendo a imputação exata.
Arredondamento: só no fim (`r2`, 2 casas), por linha; totais somam as linhas arredondadas.

### 4.3 API
```js
Calc.calcular(proc, dataCalculo /*'AAAA-MM-DD'*/, indices /*{INPC:{'2024-01':0.57,...},...}*/)
// proc: {criterio:{indices,juros,multa}, parcelas:[{doc,descricao,vencimento,valor}],
//        pagamentos:[{data,valor,descricao}], despesas:[...], acrescimos:[{descricao,percentual,fonte,ativo}]}
// -> {dataCalculo, linhas[], imputacoes[], despesas[], acrescimos[], totais{valorOriginal,principal,
//     juros,multa,debito,despesas,acrescimos,credito,total}, avisos[], regras, taxaJuros, taxaMulta}
Calc.fator(dataIni, dataFim, regras, indices, cache?) // -> {fator, meses:[{m,indice,v}], faltantes[]}
Calc.lerRelatorio(texto) // -> {parcelas[], problemas[{doc,trecho}], totalRelatorio, qtdRelatorio}
Calc.regraDoMes, Calc.days, Calc.r2, Calc.fmtYm
```
Na interface, `juros`/`multa` são texto (vírgula); `critParaCalc(p)` converte antes de chamar o motor.

### 4.4 Decisões jurídicas tomadas pelo usuário (não alterar sem perguntar)
- **Juros: 1% ao mês.** O contrato-modelo (cláusula 7ª) prevê 1% de juros + 1% de "dobra legal dos
  juros" (= 2% a.m.). Decidiu-se **não** aplicar a dobra: cláusula frágil em relação de consumo e a
  própria instituição não a aplica.
- **"Ao mês ou fração":** calcular **pro rata die**, não mês cheio por fração.
- **Multa de 2% sobre o principal corrigido** (a sentença diz "sobre o montante devido", ambíguo;
  escolheu-se a leitura menos questionável). Teto de 2% do art. 52, §1º, do CDC.
- **Base da parcela:** usar o valor líquido do relatório. Uma base diferente (ex.: perda de desconto,
  cláusula 7ª §2º) só com documentação da instituição — ver pendência §12.
- Monitória/cumprimento: critério **da sentença** prevalece sobre o contrato. No modelo visto:
  correção **INPC até 29/08/2024 e IPCA depois** (Provimento 13/96 e Circular 345/2024 da CGJ/SC,
  aplicável quando o contrato é omisso), juros 1% a.m., multa 2%, honorários 10%.
- Execução de título: contrato-modelo de 2025 fixa **INPC até o pagamento** → usar só INPC (a troca
  da CGJ/SC é para quando o contrato é omisso).
- Lei 14.905/2024 (arts. 389 e 406 do CC: IPCA e SELIC−IPCA) importa quando o título manda aplicar
  "juros legais"/"correção" sem fixar critério — o motor aceita troca de regra por período para isso.
- EC 113/2021 (SELIC) **não se aplica**: credora é instituição privada, não Fazenda Pública.
- Cálculo homologado judicialmente: se houver, vira ponto de partida (ainda **não implementado**
  como entrada própria; hoje se registraria como parcelas/pagamentos — ver roadmap).

### 4.5 Fases e acréscimos legais (atalhos na aba "Pagamentos e acréscimos")
- Cumprimento de sentença sem pagamento em 15 dias: **multa 10% + honorários 10%** (art. 523, §1º, CPC).
- Execução de título extrajudicial: **honorários 10%** do despacho inicial (art. 827; metade se pago em 3 dias).
- Honorários de sucumbência da sentença (normalmente 10%).
Só incluir os que a fase autoriza — a ferramenta não decide isso.

### 4.6 O que a instituição envia (e por que não se usa o "corrigido" dela)
Relatório "Inadimplentes por aluno" com colunas Documento, Nome, Resp., Vencimento, **Vl. Líquido**,
**Vl. Corrigido**. Engenharia reversa (bate ao centavo em todas as linhas testadas):

```
Vl. Corrigido = Vl. Líquido × (1 + 2% + 1% × dias_de_atraso ÷ 30)
```
Ou seja: **sem correção monetária nenhuma** (contrariando contrato e sentença) — o "corrigido" não é
corrigido. O método antigo ainda aplicava correção+juros **sobre esse total** (juros sobre juros).
Dois erros em sentidos opostos. Por isso: a instituição passou a enviar **o histórico das parcelas
em atraso** e a ferramenta calcula tudo. O teste `calc.test.js` reproduz a fórmula da instituição
com índice `NENHUM` (garantia de que o motor está certo nessa parte).

## 5. Leitor do relatório (`Calc.lerRelatorio`)

O usuário cola o texto copiado do PDF (frequentemente **escaneado + OCR**). Lições aprendidas:
- Não ler linha a linha: ao copiar de PDF, um registro quebra em 2–3 linhas, às vezes fora de ordem
  (data/valor numa linha, código da parcela na seguinte, ou o nome antes).
- **Segmentação pelo número do documento** (6–9 dígitos seguidos de nome). Em cada segmento: primeira
  data válida seguida de valor (até 40 caracteres depois, sem outra data no meio) e código da parcela
  `N/AAAA/N` (ex.: `7/2017/1`) → descrição "Parcela 7/2017/1". Sem documentos: fallback por datas.
- Tolerâncias de OCR: valor com **ponto decimal** (`592.00`, causa real de parcelas perdidas),
  espaço na data (`10 /06/2017`), `R$` antes do valor, apóstrofo depois.
- Pega o valor **líquido** (primeiro após a data); o "corrigido" é ignorado.
- Fim dos dados: primeira linha "Total em" / "Total de Títulos" / "Total Geral".
- **Conferência:** lê "Total de Títulos a receber no período: N" e "Total Geral do período Líquido: X"
  ou "Acumulado: Líq.: X" e compara quantidade e soma. Mensagem verde se confere, vermelha se não.
- **Diagnóstico:** documentos sem data/valor legíveis aparecem com o trecho do texto, nunca são
  descartados em silêncio.
- Importação **não duplica** (chave: documento; sem documento, vencimento+valor) e ordena por vencimento.
- Fixture real anonimizada: `tests/fixtures/relatorio-ocr.txt`. Qualquer novo formato que falhar:
  anonimizar e adicionar como teste antes de corrigir.

## 6. Dados (localStorage)

Chave: `atualiza-calculo:v1` → `{processos:[...], ultimoBackup:'AAAA-MM-DD'|null}`.

```js
processo = {
  id, numero, partes, origem: 'cumprimento'|'execucao'|'outra', fase /*texto livre com sugestões*/,
  prazo: {descricao, data}, anotacoes, criado,
  criterio: {fonte, indices:[{indice, desde}], juros /*texto*/, multa /*texto*/, obs},
  parcelas: [{id, doc, descricao, vencimento, valor}],
  pagamentos: [{id, data, valor, descricao}], despesas: [...],
  acrescimos: [{id, ativo, descricao, percentual, fonte}],
  historico: [{dataCalculo, total, salvoEm, totais, snap, idx}],
  valorAnterior: {data, valor}   // valor apresentado nos autos pelo método antigo (comparação)
}
```
- `historico[].snap` = cópia de `numero, partes, origem, criterio, parcelas, pagamentos, despesas,
  acrescimos` no momento do salvamento; `idx` = **só os meses de índice usados** naquele cálculo.
  Permite **reimpressão exata** mesmo após revisão de índice ou edição do processo (testado).
  Registros antigos sem `snap` não têm botão de reimprimir.
- Gravação com debounce de 250 ms; `salvar(true)` grava na hora (usado ao salvar no histórico);
  `pagehide`/`visibilitychange` descarregam pendências.
- Mudança de esquema: manter compatibilidade (campos ausentes tratados com `|| {}`); se quebrar,
  criar `v2` com migração automática a partir de `v1`.
- **Backup:** exportar baixa `backup-atualiza-calculo-AAAA-MM-DD.json`; importar substitui ou junta
  (por `id`). Faixa de aviso se nunca exportou ou há mais de 7 dias. `.gitignore` bloqueia `backup-*.json`.
- Trocar o domínio do site = localStorage vazio no endereço novo (exportar/importar).

## 7. Interface (index.html)

- Cabeçalho: status dos índices (último mês de cada série), exportar/importar backup.
- Lateral: novo processo, busca (número, partes, anotações), filtro por situação (lista padrão +
  situações livres já usadas), ordenação (prazo mais próximo [padrão] / número / cálculo mais antigo).
  Cada item mostra prazo colorido (vencido vermelho, ≤5 dias âmbar, ok verde) e último cálculo.
- Processo aberto: faixa "Último cálculo salvo … (há N dias) [Atualizar para hoje]". Processo com
  histórico abre direto na aba Cálculo.
- Abas:
  1. **Processo** — número, partes (pode ser só iniciais), origem, situação (datalist livre), prazo
     em curso (descrição + data, botão "cumprido/limpar"), anotações.
  2. **Critério** — fonte (obrigatória), regras de índice por período, atalho CGJ/SC, juros e multa
     (obrigatórios; 0 se não houver), observações, copiar de outro processo.
  3. **Parcelas** — tabela editável, importar do relatório (com conferência), remover todas.
  4. **Pagamentos e acréscimos** — pagamentos, despesas, acréscimos (+ atalhos legais).
  5. **Cálculo** — data (padrão hoje), total grande, composição, salvar no histórico, imprimir/PDF,
     copiar texto; quadro Comparação (último salvo, diferença, **o que mudou desde então**, valor do
     método antigo); histórico com "Ver / reimprimir".
- Validações antes de calcular: parcelas, juros/multa preenchidos, fonte, ao menos uma regra de índice.
- Situações padrão: `FASES` no início do script.

## 8. Memória de cálculo e impressão

Função `memoria(p, r, opt)` (`opt.idx` e `opt.elaborado` para reimpressão). Layout atual (aprovado
pelo usuário): cabeçalho (processo, partes, origem | "Débito atualizado até"), critérios em lista à
esquerda + quadro-resumo com **Total devido** à direita, tabela de parcelas **uma linha por parcela**
(Documento, Vencimento, Valor original, [Saldo*], Fator, Principal corrigido, Dias, Juros, Multa,
Total), nota "Fator: INPC de … a …; IPCA de … a …", pagamentos/imputação, despesas, acréscimos,
observações, tabela mensal dos índices (3 colunas), "Elaborado em".

Impressão (lições):
- `@page{margin:0}` remove cabeçalho/rodapé do navegador (URL do github.io — pedido do usuário).
  Margens via `#memoria{padding:14mm; box-decoration-break:clone}` (repete em cada página).
  No Firefox pode ser preciso desmarcar "Cabeçalhos e rodapés".
- **Não usar a classe `.wrap` em células**: `.wrap` é o contêiner da página e o CSS de impressão o
  torna `display:block` → desmontou tabelas (bug real). Células com quebra usam `.txt`.
- `h4{break-after:avoid}` e `.mc-t tr{break-inside:avoid}` funcionam; o thead das tabelas repete.
- Avisos de tela (`.aviso`, `.noprint`) não saem no PDF.
- Conferir sempre com `python tests/e2e.py` → `tests/saida/memoria.pdf`.

## 9. Índices (BCB/SGS)

- Séries: INPC **188**, IPCA **433**, IGP-M **189** — variação mensal em %.
- API: `https://api.bcb.gov.br/dados/serie/bcdata.sgs.{cod}/dados?formato=json&dataInicial=dd/MM/aaaa&dataFinal=dd/MM/aaaa`,
  em janelas de 5 anos desde 1995, com retentativas.
- Salvaguarda: se a API devolver **menos meses** que o arquivo atual, o script falha sem gravar.
- O navegador **não** consulta o BCB; só lê `indices.json` (mesma origem).
- Valores conferidos manualmente na criação (ex.: IPCA 08/2024 = −0,02; INPC 01/2023 = 0,46).

## 10. Testes e fluxo de trabalho

```bash
npm test                 # node tests/calc.test.js && node tests/leitor.test.js
python tests/e2e.py      # requer: pip install playwright && python -m playwright install chromium
python -m http.server 8765   # abrir http://localhost:8765 (não abrir por file://: indices.json não carrega)
```
- `calc.test.js`: reproduz a fórmula da instituição; troca de índice; juros/multa sobre corrigido;
  imputação de pagamento; acréscimos sem cascata; despesas.
- `leitor.test.js`: três formatos de cópia, OCR, diagnóstico, texto real anonimizado.
- `e2e.py`: fluxo completo com índices sintéticos (cadastro, prazo, importação com conferência,
  critério, cálculo, histórico, recarregar página, atualizar, reimpressão exata, PDF).
- Todo bug corrigido ganha um teste. Rodar `npm test` e `e2e.py` antes de publicar.
- Publicar = commit em `main` + push (Pages publica em ~1 min). Lembrar do `?v=` do `calc.js`.
- Mensagens de commit em português, descrevendo o porquê.

## 11. Integração com o tribunal (em estudo)

- eproc não tem API aberta; integração oficial (MNI) exige credenciamento/certificado → fora de escopo.
- **API pública do DataJud (CNJ):** capa + movimentações (códigos TPU) por número único; header
  `Authorization: APIKey <chave pública>` (chave muda de tempos em tempos — vigente em
  https://datajud-wiki.cnj.jus.br/api-publica/acesso); endpoint TJSC
  `POST https://api-publica.datajud.cnj.jus.br/api_publica_tjsc/_search` com
  `{"query":{"match":{"numeroProcesso":"<20 dígitos>"}}}`. Não é tempo real (envio em lotes);
  segredo de justiça não aparece.
- **Teste pendente:** `teste-datajud.html` verifica se o **navegador** consegue chamar a API (CORS).
  - Se funcionar: aba/indicador "há movimentação nova desde a última consulta" dentro da ferramenta,
    consulta disparada pelo usuário, números nunca saem do navegador exceto para o CNJ.
  - Se o navegador bloquear: alternativa é um **script local** (Python) rodando no computador do
    usuário, lendo um backup exportado e gerando relatório de novidades. Nunca GitHub Action
    (exporia números no repositório público). Nada pago.
- Serve como **alerta**; intimações e prazos continuam valendo pelo eproc.

## 12. Pendências e roadmap

Pendências:
1. **Validar a convenção de correção** com a calculadora do TJSC num caso real (§4.1).
2. **Resultado do teste do DataJud** (§11).
3. **Base oculta**: em um relatório, parcelas de R$ 580,51 foram "corrigidas" pela instituição sobre
   R$ 716,07 (provável perda de desconto). Exigir da instituição o valor sem desconto + motivo antes
   de usar base diferente do líquido.
4. Entrada própria para **valor homologado judicialmente** (principal/juros/acréscimos em uma data)
   como ponto de partida, quando houver decisão fixando o valor.

Roadmap (ideias do usuário, sem decisão de escopo ainda):
- Sistema mais completo, com **abas por função** (calculadora, carteira de processos, petições…).
- **Petições pré-definidas**: modelos com campos (`{{processo}}`, `{{executado}}`,
  `{{valor_atualizado}}`, `{{data_base}}`…) preenchidos pelos dados do processo; saída "copiar texto"
  (mais simples, primeiro) e depois `.docx`. Candidatas: juntada de cálculo atualizado, Sisbajud/
  Renajud, suspensão art. 921 CPC, manifestação sobre impugnação, desarquivamento. Aguardando o
  usuário trazer a lista e modelos anonimizados. Modelos (sem dados) podem ficar no repositório.
- **"Atualizar todos"**: recalcular para hoje todos os processos de uma situação, com lista antigo/
  novo/diferença.
- Espaço para **assinatura** (nome/cargo) no fim da memória — oferecido, não pedido ainda.
- **Domínio próprio** (ex.: .com.br no Registro.br) se for fornecer a terceiros; exige migrar backup.
- Possível: criptografia opcional dos dados/backups com senha (WebCrypto) para computadores compartilhados.

## 13. Como trabalhar com este usuário

- **Declarar premissas** antes de tarefas não triviais.
- Havendo **dúvida ou múltiplas interpretações**, perguntar ou apresentar opções — não escolher calado.
- Se houver **caminho mais simples**, dizer.
- **Discordar** quando for o caso; não concordar para agradar.
- Responder só com convicção; se não souber, dizer **"não sei"**.
- É formado em Direito: discussões jurídicas podem ser técnicas, mas **decisões de critério são dele**.
- Prefere testar na prática e trazer prints/PDFs; quando reportar erro de leitura, pedir o texto colado.
- Respostas em português, diretas; interface e textos da ferramenta em português formal.
