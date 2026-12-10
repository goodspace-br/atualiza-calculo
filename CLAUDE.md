# CLAUDE.md — Nexo (repositório atualiza-calculo)

Instruções e contexto completo para continuar o desenvolvimento desta ferramenta.
Leia tudo antes de mudar qualquer coisa. Responda e documente em **português**.

> **Repositório PÚBLICO.** Nada de dados de processos, nomes de partes, números de processo,
> nomes da instituição credora ou do usuário — nem no código, nem nos testes, nem neste arquivo,
> nem em mensagens de commit. Fixtures de teste usam nomes fictícios.

---

## 0. Regras de segurança do projeto (obrigatórias, desde 10/12/2026)

A Nexo está em uso real. Preservar o que já funciona tem prioridade sobre qualquer melhoria.

1. Nunca trabalhar direto no branch main. Toda mudança é feita num branch novo, com nome que descreva a mudança.
2. Nunca fazer merge no main, push no main ou deploy sem o Rafael pedir explicitamente naquele momento.
3. Antes de começar, explicar o que vai mudar, quais arquivos serão tocados e o que pode quebrar. Esperar o OK.
4. Mudanças pequenas e isoladas. Não refatorar, renomear ou reorganizar código que não faz parte do pedido.
5. Nunca apagar arquivos, funções ou dados sem autorização explícita.
6. Nunca usar git push --force, git reset --hard, git rebase em branch publicado, nem apagar branches.
7. Ao terminar, listar o que mudou e como testar, para o Rafael validar antes do merge.
8. Se algo der errado, parar e avisar. Não tentar consertar mudando mais coisas.
9. Dados de processos, clientes e chaves nunca vão para o repositório nem para commits.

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
- Endereço: https://nexo-jus.pages.dev (Cloudflare Pages, projeto `nexo-jus`, publica sozinho a cada push em
  `main`, raiz, sem build). **Login** pelo Cloudflare Zero Trust (plano Free): aplicação Access
  "nexo-jus - Cloudflare Pages" cobrindo `nexo-jus.pages.dev` e `*.nexo-jus.pages.dev` (prévias), login
  One-time PIN, política Allow só com os e-mails autorizados, sessão de 1 mês. Dar acesso a alguém = incluir
  o e-mail na política. Desde 08/12/2026; o GitHub Pages (goodspace-br.github.io) foi **desligado**
  (origem = None) — não religar, ficaria aberto sem login. O login controla só quem abre o site: os dados
  continuam no navegador de cada pessoa (§6).
- Situação: **em teste pelo usuário**. Pode vir a ser fornecida a terceiros — manter genérica.

## 2. Princípios inegociáveis

1. **Privacidade.** Dados de processos ficam **só no navegador** (IndexedDB, §6). Nenhum servidor
   para dados de processos, nada no repositório. **Única exceção (08/12/2026):** o registro de aceite dos
   Termos de uso (§16) — só e-mail, data, versão e prova técnica, no Cloudflare D1. Nunca acrescentar
   dados de processos a esse registro. Backups são arquivos JSON que o usuário guarda.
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
| `index.html` | Interface inteira (HTML + CSS + JS num arquivo só). ~2100 linhas. |
| `calc.js` | Motor de cálculo e leitor de relatórios. UMD: `window.Calc` no navegador, `require` no Node. |
| `djen.js` | Busca de intimações no DJEN (§11.1). UMD: `window.Djen` / `require`. Carregado com `?v=` como o `calc.js`. |
| `prazos.js` | Contagem de prazos em dias úteis a partir da disponibilização no DJEN (§11.2). UMD: `window.Prazos`. |
| `peticoes.js` | Petições (§14): campos automáticos, extenso, preenchimento de modelos, ZIP, HTML→DOCX, leitura de .docx. UMD: `window.Peticoes`. |
| `modelos.js` | Modelos padrão de petição (§14.2). UMD: `window.Modelos`. |
| `financeiro.js` | Recebimentos, honorários contratuais, repasses e mês da prestação de contas (§15.6). UMD: `window.Financeiro`. |
| `planilha.js` | Leitura de planilha colada/CSV para cadastro em lote (§15.6). UMD: `window.Planilha`. |
| `cobranca.js` | Simulador de acordo, mensagem, PIX "copia e cola" (BR Code) e QR Code sem biblioteca (§15.7). UMD: `window.Cobranca`. |
| `passos.js` | Regras do "Próximo passo" de cada processo (§15.7). UMD: `window.Passos`. |
| `indicadores.js` | Indicadores da carteira (§15.7). UMD: `window.Indicadores`. |
| `agenda.js` | Painel (§15): eventos de prazo e de acordo, processos parados, link do Google Agenda, `.ics`, planilha CSV. UMD: `window.Agenda`. |
| `termos.js` | Texto dos Termos de uso, versão, data e declarações (§16). UMD: `window.Termos`. O SHA-256 do arquivo inteiro identifica o texto aceito. |
| `functions/` | Cloudflare Pages Functions do registro de aceites (§16): `api/aceite.js`, `api/admin/aceites.js`, `_lib/`. Únicas partes que rodam em servidor. |
| `aceites.html` | Página de administração do registro de aceites (só para `ADMIN_EMAILS`). |
| `_routes.json` | Só `/api/*` passa pelas Functions; o resto é arquivo estático. |
| `acordos.js` | Acordos de parcelamento (§15.2): gerar parcelas, resumo, descumprimento, pagamentos para o cálculo. UMD: `window.Acordos`. |
| `indices.json` | Valores mensais (%) de INPC, IPCA, IGP-M, Selic e Taxa Legal. **Gerado pela Action**, não editar à mão. |
| `scripts/atualiza_indices.py` | Baixa as séries do BCB (SGS) e grava `indices.json`. |
| `.github/workflows/indices.yml` | Roda o script todo dia 12:17 UTC (9h17 Brasília), à mão e em push do script. |
| `teste-datajud.html` | Página de teste da API pública do DataJud (ver §11). Falhou por CORS; fica como registro. |
| `scripts/datajud_novidades.py` | Script **local** (não roda no site): backup → DataJud → relatório HTML de movimentações novas (§11). |
| `tests/` | Testes unitários (Node) e de ponta a ponta (Playwright). |
| `.nojekyll` | Pages serve os arquivos como estão. |

Fontes: Google Fonts (Public Sans). Nenhuma outra dependência externa.

### Cache dos scripts — IMPORTANTE
O GitHub Pages servia com `max-age=600` (o Cloudflare Pages revalida, mas o `?v=` continua valendo). Se `index.html` novo carregar `calc.js` antigo, funções novas faltam e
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
- **Juros pela Selic** — quatro modalidades em `criterio.jurosTipo` (versão 2, ver §4.7):
  `'regra-geral'` (10/12/2026, título sem critério: Selic deduzida a correção até 29/08/2024 e Taxa Legal desde
  30/08/2024, agosto/2024 dividido por dia — §4.7, item 1),
  `'selic-correcao'` (Selic deduzida a correção: deduz o **índice da correção vigente no mês**),
  `'taxa-legal'` (Taxa Legal oficial do BCB, só quando a decisão mandar "taxa legal do art. 406") e
  `'selic'` (**regra antiga**, só para reimprimir cálculos salvos antes da v2: Taxa Legal desde
  08/2024; antes, Selic − IPCA do mesmo mês). Juros simples = soma das taxas mensais, pro rata die
  nos meses incompletos (dias/dias do mês). `linhas[].taxaJurosAcum` (% acumulado) e `jurosMeses[]`
  vão para a memória; `indicesUsados` guarda TLEGAL/SELIC/índice usados no `idx` (reimpressão exata).
- **Multa contratual:** percentual sobre o **principal corrigido**, uma única vez por parcela.
- **Despesas** (custas etc.): só correção desde o desembolso, sem juros; com evento/guia; ordenadas por data.
- **Honorários fixados em decisão** (v2): rubricas próprias com base escolhida (§4.7).
- **Art. 523, §1º** (multa e honorários): sobre o **débito** na data do cálculo = principal corrigido +
  juros + multa contratual. **Não incidem uns sobre os outros** nem sobre despesas (§4.7).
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
// proc: {criterio:{versao, indices, jurosTipo:'fixo'|'selic-correcao'|'taxa-legal'|'regra-geral'|'selic', jurosNegativo:'zerar'|'manter',
//        juros, multa}, parcelas:[{doc,descricao,vencimento,valor}], pagamentos:[{data,valor,descricao}],
//        despesas:[{data,valor,descricao,evento}], honorarios:[{ativo,descricao,percentual,fonte,base:'debito'|'causa'|'fixo',
//        valorCausa,dataAjuizamento,jurosDesde,valorFixo,dataFixo,devedores}],
//        acrescimos:[{descricao,percentual,fonte,ativo,executado,desde,status:'incluida'|'discussao',motivo}]}
// -> {dataCalculo, versao, linhas[], imputacoes[], despesas[], honorarios[], acrescimos[] (rubricas incluídas,
//     com executados[{executado,desde,situacao:'responde'|'prazo-aberto'|'discussao',motivo}]),
//     acrescimosExcluidos[], totais{valorOriginal,principal,juros,multa,debito,despesas,honorarios,acrescimos,credito,total},
//     avisos[] (SÓ TELA), observacoes[] (fatos para a memória), regras, jurosTipo, jurosNegativo,
//     jurosMeses[{m,taxa,origem:'TLEGAL'|'SELIC'|'SELIC-ANTES-TL'|'SELIC-ANTES-LEI'|'TRANSICAO'|'SELIC-IPCA',selic?,indice?,vIndice?,ipca?,antes?,tl?,corte?}], taxaJuros, taxaMulta}
Calc.taxaJurosMes(m, modo, regras, indices, negativo) // -> {taxa, origem, ...} | {falta:'Selic'|'IPCA'|...}
Calc.taxaLegalMes(m, indices) // regra antiga ('selic') -> {taxa, origem, selic?, ipca?} | null
Calc.fator(dataIni, dataFim, regras, indices, cache?) // -> {fator, meses:[{m,indice,v}], faltantes[]}
Calc.lerRelatorio(texto) // -> {parcelas[], problemas[{doc,trecho}], totalRelatorio, qtdRelatorio}
Calc.lerGuias(texto)     // -> {guias[{guia,data,datas[],descricao,situacao,paga:true|false|null,valor}], total} (§5.1)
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
- **Juros "Selic deduzida a atualização monetária"** (revisão do usuário, 06/12/2026, substitui a
  regra anterior): deduz o **mesmo índice da correção** daquele mês (não sempre IPCA), com **uma
  fórmula no período inteiro**; Selic e índice **do mesmo mês**. A Taxa Legal oficial é modalidade
  separada, escolhida expressamente.
- EC 113/2021 (SELIC) **não se aplica**: credora é instituição privada, não Fazenda Pública.
- Cálculo homologado judicialmente: se houver, vira ponto de partida (ainda **não implementado**
  como entrada própria; hoje se registraria como parcelas/pagamentos — ver roadmap).

### 4.5 Fases e acréscimos legais (atalhos na aba "Pagamentos e acréscimos")
- Cumprimento de sentença sem pagamento em 15 dias: **multa 10% + honorários 10%** (art. 523, §1º, CPC)
  → seção "Multa e honorários do art. 523".
- Execução de título extrajudicial: **honorários 10%** do despacho inicial (art. 827; metade se pago em
  3 dias); sucumbência da sentença (normalmente 10%); **art. 701** (5% do valor da causa) → seção
  "Honorários fixados em decisão".
Só incluir os que a fase autoriza — a ferramenta não decide isso.

### 4.7 Versão 2 do critério (revisão do usuário contra um despacho, 06/12/2026)
Despacho-modelo: correção pelo índice contratual comprovado (senão IPCA); juros pela Selic "deduzida
a atualização monetária"; multa contratual só se demonstrada no título e sem duplicidade; despesas e
honorários da monitória em rubricas separadas, com evento e base; multa e honorários do art. 523 por
executado, sem duplicidade. Regras:
1. **Juros** — `'selic-correcao'`: taxa_m = (1 + Selic_m) ÷ (1 + índice da correção vigente em m) − 1,
   no período inteiro; mês com correção "NENHUM" → Selic pura. `'taxa-legal'`: TLEGAL desde 08/2024;
   antes, a fórmula anterior (origem `SELIC-ANTES-TL`) — **decisão do usuário**. Mês negativo:
   `jurosNegativo` `'zerar'` (padrão) ou `'manter'`, dito na memória. **Mês sem Selic ou índice
   divulgado: sem juros + observação na memória** (decisão do usuário: não repetir a última taxa).
   A memória cita `fonteJuros` (não mais o art. 406 fixo, salvo na modalidade Taxa Legal).
   `'regra-geral'` (**decisão do usuário, 10/12/2026**, para título sem critério; as outras modalidades continuam):
   até 29/08/2024, a fórmula de `'selic-correcao'` (art. 406 na redação original = Selic, STJ REsp 1.795.982/SP;
   deduz a correção para não corrigir duas vezes), origem `SELIC-ANTES-LEI`; desde 30/08/2024 (vigência da Lei
   14.905/2024), TLEGAL. Em 08/2024 (origem `TRANSICAO`), dias 1–29 pela fórmula anterior e 30–31 pela Taxa Legal
   (divisão por dia em `taxaSelicPeriodo`; `taxa` do mês = média ponderada, só para a tabela). Mês negativo: zerar
   (padrão). Diferença para `'taxa-legal'`: lá agosto/2024 inteiro já usa a Taxa Legal. Atalho "Regra geral (sem
   critério no título)": INPC até 08/2024 e IPCA desde 09/2024 + esta modalidade + fonte dos juros se vazia.
2. **Fontes por critério**: `fonte` (geral, obrigatória), `fonteCorrecao`, `fonteJuros`, `fonteMulta`,
   cada uma impressa na linha do critério ("Fonte: …").
3. **Multa**: `multaDemonstracao` (texto livre) sai na linha da multa ("Inclusão no título e ausência
   de duplicidade: …"). Multa > 0 com o campo vazio → **aviso só na tela**, não bloqueia.
4. **Honorários fixados em decisão** (`p.honorarios`): rubrica única, contada uma vez, nota "devidos
   solidariamente por: …" (`devedores`, padrão = polo passivo); **nunca dividir percentual por
   executado**; não dependem de prazo do art. 523. Base: `debito` (débito atualizado); `causa`
   (valor da causa corrigido pelo índice do critério desde o ajuizamento até a data-base + juros
   opcionais desde `jurosDesde`, na modalidade de juros do critério); `fixo` (valor informado,
   corrigido desde `dataFixo` se houver — **decisão do usuário**; sem data, como informado).
5. **Art. 523** (`p.acrescimos`): linhas com a mesma descrição+percentual = **uma rubrica, contada
   uma vez** (obrigação solidária). Cada linha = um executado com `desde` (fim do prazo para pagamento
   ou impugnação) e `status` (`incluida` | `discussao` + `motivo`). A rubrica entra se ao menos um
   executado "responde" (incluída e `desde` < data do cálculo). Tabela mostra cada executado, fim do
   prazo e situação; "em discussão" e "prazo em curso" saem como nota. A nota de rodapé do art. 523
   só aparece se houver rubrica do art. 523 incluída.
6. **Avisos × observações**: o motor devolve `avisos` (só tela: duplicidade, regra antiga etc.) e
   `observacoes` (fatos: índice/Selic não divulgados, parcelas futuras). `avisosTela(p, r)` acrescenta
   conferências da interface (multa sem demonstração, honorário sem valor da causa, discussão sem
   motivo). **Nada de aviso na memória/PDF.**
7. **Despesas**: campo `evento` (Evento/guia) impresso; ordem por data na tela e na memória.
8. **Memória**: `p.obsFinais` (aba Cálculo) impresso no fim; coluna Documento usa doc → descrição →
   "Parcela venc. MM/AAAA".

**Compatibilidade**: `criterio.versao = 2` em processos novos e migrados (`migrarV2`, ao carregar e ao
importar): `jurosTipo 'selic'` → `'selic-correcao'`; acréscimos que não são do art. 523 (sucumbência,
art. 827) → `honorarios` com base `debito` (mesmo valor); campos novos com padrão. O `snap` do
histórico **não** é migrado: critério sem `versao` → motor usa as regras antigas (cada acréscimo soma;
juros `'selic'` antigos) e a reimpressão continua exata (testado no e2e).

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

### 5.1 Guias de custas (`Calc.lerGuias`, 07/12/2026)
Pedido do usuário: colar a lista de guias do processo (eproc) em vez de digitar as despesas.
- Formato conferido: **TJSC** (colunas Nr Guia, Data, Tipo de guia, Situação, Valor; ao copiar vêm
  "Itens da guia", "Pagamentos", "Detalhes" e um link "[Imprimir](…idGuia=…&hash=…)" por guia).
  Os dois exemplos enviados eram do TJSC. **TJPR ainda não visto** — o usuário vai testar; se falhar,
  pedir o texto colado e criar teste.
- **Data = PAGAMENTO, não emissão** (decisão do usuário, 07/12/2026: o ressarcimento corre desde o
  desembolso). No TJSC a coluna "Data" é a **emissão**; o pagamento só aparece no texto copiado se o
  usuário **abrir "Pagamentos" em cada guia** antes de copiar. Formato exato dessa parte **ainda não
  visto** (teste usa um formato provável: "Data do pagamento / Valor pago" + linha com data e valor).
- Leitura, modo TJSC: cada guia começa numa linha "nº + data" (âncora); o trecho até a próxima guia
  pertence a ela. Valor = primeiro valor após a emissão; datas ≥ emissão no resto da guia (ou antes
  do valor, em coluna própria) = pagamento; com várias, a **mais recente** (conservador). Sem âncoras:
  leitura genérica (datas e valores em sequência; duas datas = emissão e pagamento). Links/URLs
  retirados antes. Situação: paga (baixado, pago…), não paga (cancelada, pendente…) ou desconhecida.
- Prévia (aba Pagamentos e acréscimos, cartão "Importar guias de custas do processo"): colunas
  Emitida em / **Paga em** (campo de data editável; vazio + aviso se não veio na cópia). Pagas e
  desconhecidas marcadas; não pagas desmarcadas. Lançar sem data de pagamento pede confirmação e usa
  a emissão, com "— data de emissão" no evento. **Já lançada** (nº da guia no evento; sem nº, data+valor)
  não se repete; se a nova cópia trouxer pagamento diferente da data lançada, oferece **"Corrigir a
  data"** (atualiza a despesa e tira a marca "data de emissão").
- Testes: `calc.test.js` (13: TJSC sem e com "Pagamentos" aberto, duas datas na linha) e `e2e.py`
  (lançar, guia sem pagamento com confirmação, colar de novo com pagamento → corrigir), texto fictício.

## 6. Dados (IndexedDB)

Banco IndexedDB `atualiza-calculo`, store `dados`, chave `db` (desde 06/12/2026, por causa do tamanho das
petições e imagens do timbre). Migração automática da chave antiga do localStorage `atualiza-calculo:v1`
(apagada só depois de reler o que foi gravado); sem IndexedDB, cai no localStorage. A inicialização é
assíncrona (`const pronto = carregar()`); `window.__ac = {dados(), substituir(d)}` existe para os testes.

Conteúdo → `{processos:[...], ultimoBackup:'AAAA-MM-DD'|null, djen:{...}, perfil:{...}, modelos:[...], config:{diasParado, agendaParte, janela}}` (perfil/modelos: §14; config: §15).

```js
djen = {oab, uf, ultimaBusca:'AAAA-MM-DD'|'', itens:[{id /*do DJEN*/, data, tribunal, tipo, documento,
        orgao, classe, processo /*20 dígitos*/, mascara, texto /*texto plano*/, link, lida, achadaEm}]}
```
Ligação item ↔ processo: dígitos de `processo.numero` === `item.processo`. `garantirDjen()` cria o
campo em dados antigos. Importar "juntar" mescla itens por `id`.

```js
processo = {
  id, numero, ativo, passivo, partes /*derivado: "ativo x passivo"*/,
  origem: 'cumprimento'|'execucao'|'outra', fase /*texto livre com sugestões*/,
  prazo: {descricao, data}, anotacoes, criado,
  criterio: {versao: 2, fonte, indices:[{indice, desde}], fonteCorrecao, jurosTipo:'fixo'|'selic-correcao'|'taxa-legal',
             juros /*texto*/, jurosNegativo:'zerar'|'manter', fonteJuros, multa /*texto*/, fonteMulta, multaDemonstracao, obs},
  honorarios: [{id, ativo, descricao, percentual, fonte, base, valorCausa, dataAjuizamento, jurosDesde, valorFixo, dataFixo, devedores}],
  obsFinais,   // despesas[].evento; acrescimos[] = art. 523 com executado, desde, status, motivo
  parcelas: [{id, doc, descricao, vencimento, valor}],
  pagamentos: [{id, data, valor, descricao}], despesas: [...],
  acrescimos: [{id, ativo, descricao, percentual, fonte}],
  historico: [{dataCalculo, total, salvoEm, totais, snap, idx}],
  faseEm,      // data da última mudança de situação (conta como movimentação no Painel)
  acordos: [{id, data, evento, situacao:'cumprimento'|'descumprido'|'quitado', multa, obs,
             parcelas:[{id, venc, valor, pagoEm, valorPago /*'' = o mesmo valor*/, entrada}]}],
  bens: [{id, data, sistema, resultado:'requerida'|'deferida'|'positiva'|'parcial'|'negativa', valor, evento, obs}],
  tarefas: [{id, descricao, data:'AAAA-MM-DD'|'', feita, feitaEm, criada}],              // §15.6
  financeiro: [{id, data, valor, origem:'acordo'|'alvara'|'deposito'|'outra', evento, honorPct, repassadoEm, obs, acordoParcela?, pagamentoId?}],
  prescricao: {termo, anos, suspensaoUsada, antecedencia},                                // §15.6
  contato: {telefone, email},   // do devedor, para a proposta de acordo (§15.7)
  propostas: [{em, canal:'WhatsApp'|'e-mail'|'copiada', total, desconto, entrada, n, parcela, validade}],   // §15.7
  passosIgn: {chave: 'AAAA-MM-DD'},   // passos ignorados até a data (§15.7)
  audiencias: [{id, criada, data, hora 'HH:MM', tipo:'conciliacao'|'instrucao'|'saneamento'|'outra', descricao, modalidade:'virtual'|'presencial'|'hibrida',
                link, local, evento, participantes, situacao:'designada'|'realizada'|'nao-realizada'|'cancelada', resultado, ataEvento, obs,
                proposta, checklist:{i:true}, historico:[{data, hora, em, motivo}], calculo:{data, total, em}|null, fonte, acordoId}],  // §15.5
  valorAnterior: {data, valor}   // valor apresentado nos autos pelo método antigo (comparação)
}
```
- **Partes em dois campos** (pedido do usuário, 06/12/2026): `ativo` (exequente/autor) e `passivo`
  (executado/réu); rótulos mudam com a origem (`rotPolos`). `partes` é mantido por `syncPartes` para
  busca e telas antigas; `migrarPartes` (em `garantirDjen`) separa dados antigos pelo " x ".
- `historico[].snap` = cópia de `numero, partes, ativo, passivo, origem, criterio, parcelas, pagamentos, despesas, honorarios, obsFinais,
  acrescimos` no momento do salvamento; `idx` = **só os meses de índice usados** naquele cálculo.
  Permite **reimpressão exata** mesmo após revisão de índice ou edição do processo (testado).
  Registros antigos sem `snap` não têm botão de reimprimir.
- Gravação com debounce de 250 ms; `salvar(true)` grava na hora (usado ao salvar no histórico);
  `pagehide`/`visibilitychange` descarregam pendências.
- Mudança de esquema: manter compatibilidade (campos ausentes tratados com `|| {}`); se quebrar,
  criar `v2` com migração automática a partir de `v1`.
- **Backup automático** (09/12/2026): §15.6. **Backup:** exportar baixa `backup-nexo-AAAA-MM-DD.json` (até 10/12/2026: `backup-atualiza-calculo-…`, ainda reconhecido); importar substitui ou junta
  (por `id`). Faixa de aviso se nunca exportou ou há mais de 7 dias. `.gitignore` bloqueia `backup-*.json`.
- Trocar o domínio do site = armazenamento vazio no endereço novo (exportar/importar).

## 7. Interface (index.html)

- Nome exibido: **Nexo** (escolhido pelo usuário em 06/12/2026; antes "Atualiza Cálculo" e, por pouco tempo, "Cobrança Judicial"; subtítulo "Processos · cálculos · petições · intimações"),
  desde 06/12/2026 — a ferramenta deixou de ser só de cálculo. O endereço/repositório continua
  `atualiza-calculo`. Clicar no nome volta à página inicial.
- **Símbolo** (desenho do usuário, redesenhado em vetor em 06/12/2026): N entrelaçado sobre a balança.
  `logo.svg` (original, teal), `favicon.svg` (sobre quadrado azul-escuro) e cópia inline no cabeçalho com
  `currentColor` (`light-dark(#4fc1bf,#0f6e6e)`, conforme o cabeçalho escuro/claro); a página inicial
  clona o do cabeçalho. Ao mudar o desenho, atualizar os três.
- Cabeçalho **fixo** (`position:sticky`), menu: Intimações, Modelos de petição, Meus dados | Exportar
  e Importar backup (item ativo com `aria-current`). A altura vai para `--hdr` (ResizeObserver), usada
  pela lateral e pela barra do editor.
- Lateral **fixa com rolagem própria** (pedido do usuário: era ruim chegar aos processos de baixo):
  `aside` sticky com altura `100vh − --hdr`; `#lista` com `overflow-y:auto`. Status dos índices
  (resumo; detalhe no `title`) e aviso de backup no rodapé da lateral. No celular empilha.
- Lateral: novo processo, busca (número, partes, anotações), filtro por situação (lista padrão +
  situações livres já usadas), ordenação (prazo mais próximo [padrão] / número / cálculo mais antigo).
  Cada item mostra prazo colorido (vencido vermelho, ≤5 dias âmbar, ok verde) e último cálculo.
- Processo aberto: faixa "Último cálculo salvo … (há N dias) [Atualizar para hoje]". Processo com
  histórico abre direto na aba Cálculo.
- Abas:
  1. **Processo** — número, origem, polo ativo e polo passivo (campos separados), situação (datalist livre), prazo
     em curso (descrição + data, botão "cumprido/limpar"), anotações.
  2. **Critério** — fonte (obrigatória), regras de índice por período, atalhos CGJ/SC e "IPCA + juros
     pela Selic", tipo de juros (fixo/Selic−IPCA), juros e multa (obrigatórios; 0 se não houver;
     juros dispensado no modo Selic), observações, copiar de outro processo.
  3. **Parcelas** — tabela editável, importar do relatório (com conferência), remover todas.
  4. **Pagamentos e acréscimos** — pagamentos, despesas (com evento/guia, ordenadas por data),
     honorários fixados em decisão (cartões com base débito/valor da causa/valor fixo + atalhos
     sucumbência, art. 827, art. 701), multa e honorários do art. 523 (tabela por executado com fim do
     prazo, situação e motivo + atalhos). A aba Critério tem cartões separados para correção, juros
     (tipo, mês negativo, fonte) e multa (%, fonte, demonstração). A aba Cálculo tem "Observações finais".
  5. **Cálculo** — data (padrão hoje), total grande, composição, salvar no histórico, imprimir/PDF,
     copiar texto; quadro Comparação (último salvo, diferença, **o que mudou desde então**, valor do
     método antigo); histórico com "Ver / reimprimir".
  6. **Intimações (n)** — intimações do DJEN deste processo, novas destacadas. Processo com intimação
     nova abre direto nesta aba; a lista lateral mostra "● N intimações novas".
- Botão **Intimações** no cabeçalho (com contador de não lidas): tela própria (`tela='intimacoes'`)
  com OAB/UF, "Buscar no DJEN", novas agrupadas por processo (cadastrados primeiro; não cadastrados
  com botão "Cadastrar processo"), "Marcar todas como lidas" e "Já lidas" recolhido. Marcar como
  lida é sempre ação do usuário.
- Validações antes de calcular: parcelas, juros (só no tipo fixo)/multa preenchidos, fonte, ao menos uma
  regra de índice. Conferências que não bloqueiam vão no quadro "Confira antes de imprimir" (`.aviso.noprint`).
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
- Avisos de tela (`.aviso`, `.noprint`) não saem no PDF. A memória só imprime `r.observacoes` (fatos).
- Ordem da memória (v2): critérios (cada um com sua fonte) + quadro-resumo; parcelas; pagamentos;
  despesas (evento/guia, total); honorários fixados em decisão (base descrita, nota de solidariedade);
  art. 523 (uma linha por executado, valor uma vez; notas de discussão/prazo em curso); observação;
  índices; taxas de juros; observações finais; "Elaborado em".
- Impressão: `.mc-t` com fonte 11px, cabeçalhos quebrando linha e padding menor, para a coluna
  "Juros %" caber em A4 (antes a tabela de parcelas passava da margem).
- Quadro-resumo (`.mc-res`): rótulo com `min-width:0` + `overflow-wrap:anywhere` e valor `flex:0 0 auto`;
  o executado das rubricas vai em `<small>` abaixo. Antes, rótulos longos empurravam o valor para
  fora da caixa no PDF (bug real, 06/12/2026).
- Conferir sempre com `python tests/e2e.py` → `tests/saida/memoria.pdf`.

## 9. Índices (BCB/SGS)

- Séries: INPC **188**, IPCA **433**, IGP-M **189** — variação mensal em %. Para juros: Selic mensal
  **4390** (`SELIC`; o mês corrente é parcial e é descartado) e Taxa Legal **29543** (`TLEGAL`, desde
  08/2024; publicada antes do mês começar). Conferido: TLEGAL 08/2024 = 0,605306; 12/2026 = 0,747751.
- API: `https://api.bcb.gov.br/dados/serie/bcdata.sgs.{cod}/dados?formato=json&dataInicial=dd/MM/aaaa&dataFinal=dd/MM/aaaa`,
  em janelas de 5 anos desde 1995, com retentativas.
- Salvaguarda: se a API devolver **menos meses** que o arquivo atual, o script falha sem gravar.
- O navegador **não** consulta o BCB; só lê `indices.json` (mesma origem).
- Valores conferidos manualmente na criação (ex.: IPCA 08/2024 = −0,02; INPC 01/2023 = 0,46).

## 10. Testes e fluxo de trabalho

```bash
npm test                 # calc, leitor, djen, prazos, peticoes, agenda, financeiro, planilha, cobranca, passos, indicadores, aceite, funcoes (Node) e datajud_test.py (Python); nenhum usa rede
python tests/e2e.py      # requer: pip install playwright && python -m playwright install chromium
python -m http.server 8790   # abrir http://localhost:8790 (não abrir por file://: indices.json não carrega). NÃO usar 8765: conflita com outro programa local do usuário
```
- `calc.test.js`: reproduz a fórmula da instituição; troca de índice; juros/multa sobre corrigido;
  imputação de pagamento; acréscimos sem cascata; despesas; juros Selic (regra antiga, Selic deduzida a
  correção do mês, Taxa Legal, mês negativo, mês não divulgado); art. 523 v2 (uma vez, por executado,
  em discussão, prazo em curso); honorários com base débito/valor da causa/valor fixo; despesas com
  evento e por data; regra antiga dos acréscimos (reimpressão).
- `leitor.test.js`: três formatos de cópia, OCR, diagnóstico, texto real anonimizado.
- `e2e.py`: fluxo completo com índices sintéticos (cadastro, prazo, importação com conferência,
  critério, cálculo, histórico, recarregar página, atualizar, reimpressão exata, PDF `memoria.pdf`);
  cenário da versão 2 (itens 1–8 de §4.7, aviso só na tela, PDF `memoria-v2.pdf`); migração de
  processo antigo + reimpressão exata do histórico antigo; petições (perfil, logo, criar do modelo,
  preencher marcador, extenso, recarregar, Word `peticao.docx` validado, PDF `peticao.pdf`, salvar como
  modelo, importar .docx fictício); migração localStorage→IndexedDB; timbre copiado de .docx. Playwright instalado nesta máquina em 06/12/2026.
- `agenda.test.js`: grupos de urgência, parcelas de acordo no painel, última movimentação/parados, link do
  Google Agenda, `.ics`, CSV; acordos (gerar, resumo, pagamento a menor, multa, pagamentos sem duplicar).
- `e2e.py` também cobre (07/12/2026): acordo pelo formulário, lançar pagamentos, bens, Painel (.ics), Carteira (recalcular e planilha).
  E (09/12/2026) audiências: sugestão lida de intimação fictícia, registrar, Entrar, Google com hora, .ics em UTC, cálculo para a data,
  redesignação com histórico, carta de preposição, resultado com acordo, Painel. E (09/12/2026, §15.6) petições em lote (zip com
  Word válidos, guardadas nos processos), financeiro (trazer do acordo, honorários, abater no cálculo, repasse, prestação de contas
  e CSV), linha do tempo, prescrição no Painel, cadastro por planilha (já cadastrado/repetido), tarefas e Meu dia, backup em pasta (OPFS).
- `peticoes.test.js`: extenso, data, máscara CNJ, valores automáticos, preencher, modelos padrão só
  com campos conhecidos, ZIP/unzip (inclusive deflate).
- Todo bug corrigido ganha um teste. Rodar `npm test` e `e2e.py` antes de publicar.
- Publicar: trabalho em branch próprio (§0); merge/push no `main` só quando o usuário pedir — o Cloudflare Pages publica o `main` em ~1 min. Lembrar do `?v=` do `calc.js`.
- Mensagens de commit em português, descrevendo o porquê.

## 11. Integração com o tribunal (em estudo)

- eproc não tem API aberta; integração oficial (MNI) exige credenciamento/certificado → fora de escopo.
- **API pública do DataJud (CNJ):** capa + movimentações (códigos TPU) por número único; header
  `Authorization: APIKey <chave pública>` (chave muda de tempos em tempos — vigente em
  https://datajud-wiki.cnj.jus.br/api-publica/acesso); endpoint TJSC
  `POST https://api-publica.datajud.cnj.jus.br/api_publica_tjsc/_search` com
  `{"query":{"match":{"numeroProcesso":"<20 dígitos>"}}}`. Não é tempo real (envio em lotes);
  segredo de justiça não aparece.
- **Teste do navegador: FALHOU (06/12/2026).** `teste-datajud.html` → "Failed to fetch". Conferido
  à parte: o preflight `OPTIONS` do endpoint TJSC responde 200 **sem nenhum cabeçalho
  `Access-Control-Allow-*`** → qualquer navegador bloqueia (CORS). Não depende de chave nem de rede.
  Consulta direta pela ferramenta (GitHub Pages) está **descartada**. A página de teste fica no
  repositório só como registro.
- **DataJud DESCARTADO (06/12/2026) por atraso.** Teste real com o script local: processo com
  evento 44 no eproc tinha 24 movimentos no DataJud, o mais recente de 29/09/2026 (mais de 2 meses
  de atraso). Uma segunda consulta logo depois levou erro 429 (limite de consultas). Não serve como
  alerta. O registro abaixo fica só como histórico; a alternativa em estudo é o DJEN (§11.1).
- Script local (histórico) `scripts/datajud_novidades.py` (Python, só biblioteca padrão),
  rodando no computador do usuário: lê um backup exportado, consulta o DataJud processo a processo,
  compara com a consulta anterior e gera um relatório HTML local destacando **só o que é novo**.
  O estado (movimentos já vistos) fica em `datajud-estado.local.json` ao lado do backup, fora do
  repositório. Nunca GitHub Action (exporia números no repositório público). Nada pago.
  - Uso: `python scripts/datajud_novidades.py <backup.json>` (opções: `--chave`, `--incluir-encerrados`,
    `--nao-abrir`; chave também por `DATAJUD_CHAVE`). Chamada pelo Python **funciona** (testado com
    número fictício: resposta 200, 0 resultados).
  - Relatório: "Com movimentação nova" no topo (só as novas); depois primeira consulta (vira base),
    falhas, número inválido, não encontrados e sem novidade (recolhidos). Ignora situação "Encerrado".
  - Identidade da movimentação: grau + dataHora + código + nome + complementos. Junta 1º/2º grau.
  - Falha de um processo não altera o estado dele (aparece de novo na próxima). 401/403 interrompe
    tudo sem gravar e manda atualizar a chave.
  - Testes: `tests/datajud_test.py` (sem rede, dados fictícios; gera `tests/saida/datajud.html`).
- Serve como **alerta**; intimações e prazos continuam valendo pelo eproc.

### 11.1 DJEN — Diário de Justiça Eletrônico Nacional (testado 06/12/2026: VIÁVEL)
- API pública do CNJ (Comunica): `GET https://comunicaapi.pje.jus.br/api/v1/comunicacao?...`
  **sem chave** e com **CORS liberado** (`Access-Control-Allow-Origin: *`) → dá para consultar
  **direto do navegador**, dentro da ferramenta, sem script.
- Parâmetros testados: `numeroOab` (com ou sem zero à esquerda) + `ufOab`, `numeroProcesso`
  (só dígitos), `siglaTribunal`, `dataDisponibilizacaoInicio`/`Fim` (AAAA-MM-DD), `pagina`,
  `itensPorPagina` (≤100). Resposta `{count, items[]}`; item: `id`, `data_disponibilizacao`,
  `siglaTribunal`, `tipoComunicacao` (Intimação, Lista de distribuição, Pauta…), `tipoDocumento`
  (DESPACHO/DECISÃO, Ato ordinatório…), `nomeOrgao`, `numero_processo`, `numeroprocessocommascara`,
  `texto` (HTML com entidades), `link`, `destinatarios`, `destinatarioadvogados`, `hash`.
- **Está em dia:** no processo de teste, intimações até 2 dias antes da consulta (o DataJud parava
  2 meses antes). Pela OAB do usuário vieram publicações de TJSC, TJPR e TJSP.
- Limite: cabeçalhos `X-RateLimit-Limit: 20` / `X-RateLimit-Remaining`. Preferir **uma consulta
  pela OAB** (paginada, janela de datas) a uma por processo.
- Cuidado ao testar no PowerShell: `(...)[0]` sobre uma string única pega o primeiro caractere —
  causou um falso "0 resultados" por número de processo.
- O `texto` traz nomes das partes: tratar como dado sigiloso (só no navegador/localStorage).
- **Integrado (06/12/2026)** em `djen.js` + tela Intimações. Janela: primeira busca = últimos 60 dias;
  seguintes = desde `ultimaBusca − 7 dias` (publicações atrasadas). Paginação de 100; 429 → espera
  `Retry-After` (ou 30 s) e tenta até 4 vezes. Sem duplicar (id); "lida" preservada. Teste real: 27
  publicações em 60 dias, 18 processos; o processo de teste trouxe as mesmas intimações vistas na API.
  Testes: `tests/djen.test.js` (sem rede).
- **Preenchimento automático (06/12/2026)** — decisões do usuário: partes com **nome completo**
  (ficam só no navegador/backup); prazo **sugerido** com botão Aplicar, **data final informada pelo
  usuário** — depois substituído pela data calculada (§11.2).
  - `Djen.dadosCadastro(itens)`: número, partes, origem (classe: 12154 → execução; 156/40 ou
    "cumprimento de sentença"/"monitória" → cumprimento; resto → outra), órgão e classe nas anotações.
    "Cadastrar processo" e "Cadastrar todos os não cadastrados" usam isso; nunca duplica número.
  - **Limitação real:** o cabeçalho da intimação traz **só a parte intimada** (exequente + advogada).
    O executado só sai quando o corpo diz "em face de NOME" (6 de 18 processos no teste). Processo
    cadastrado assim mostra aviso para completar as partes (`p.criadoDjen`).
  - `Djen.prazo(it)`: procura a frase com ordem à parte (intime-se / fica intimada / providencie…) e
    prazo; junta "Fica intimada… para X." + "Prazo: 15 dias." separados; `incerto` se não acha ordem
    (pode ser prazo de terceiro, ex.: ordem à Serasa); `contraria` se a ordem é à parte vencida/
    executada (art. 523 → "Prazo da parte contrária: …"). Aplicar exige data final; substituir prazo
    em curso pede confirmação; marca a intimação como lida.
  - `Djen.situacao(it)`: **só sinais fortes** (art. 921, impugnação/embargos já apresentados, citação
    negativa/mandado não cumprido). Leilão, penhora, SISBAJUD etc. foram **retirados**: aparecem em
    textos-padrão (intimação do art. 523, sentença de acordo) e erravam no teste real.
  - Flags por item: `prazoTratado`, `sitTratada` (Aplicar/Ignorar some a sugestão).
  - Texto: o CNJ às vezes manda CSS solto ("body{ padding… }") e caixa quebrada na classe
    ("EXECUçãO") — tratados.

### 11.2 Data final sugerida (`prazos.js`) — decisão do usuário (06/12/2026)
- O usuário decidiu: **contar da disponibilização no DJEN, em dias úteis**, e a ferramenta
  **preenche a data final** na sugestão (ele confere e clica Aplicar). Termo pelo portal do eproc
  não é considerado.
- Regras: publicada no 1º dia útil após a disponibilização (Lei 11.419, art. 4º, §3º); prazo começa
  no 1º dia útil após a publicação (§4º; CPC 224); só dias úteis (CPC 219; "dias corridos" no texto →
  corridos, terminando em dia útil); **suspensão 20/12–20/01** (CPC 220). Se a disponibilização cai
  na suspensão, publicação/termo inicial acontecem e a contagem começa em 21/01 (conservador).
- **Feriados:** por padrão só os **nacionais certos** (fixos, inclusive 20/11 desde a Lei
  14.759/2023, e Sexta-feira Santa calculada pela Páscoa). Carnaval, Corpus Christi, 8/12, feriados
  do TJSC/comarca e indisponibilidades: **lista do usuário** (`db.feriadosExtras`, texto, uma data ou
  período por linha) na tela Intimações. Princípio: faltar feriado → data **antes** da real (seguro);
  nunca incluir por padrão dia duvidoso (data depois = perigoso).
- Prazo da **parte contrária** (`contraria`) não ganha data: conta da intimação dela.
- A explicação completa da contagem aparece na sugestão (publicação, início, suspensão, feriados).
- Testes: `tests/prazos.test.js` (casos conferidos à mão no calendário).
- Conferido com dados reais: "especificar provas", disponibilizada 16/11/2026, 15 dias úteis →
  09/12/2026 (pula 20/11); intimação de 02/12/2026, 15 dias → 26/01/2027 (27/01 com 8/12 na lista).

## 12. Pendências e roadmap

Pendências:
1. **Validar a convenção de correção** com a calculadora do TJSC num caso real (§4.1).
2. ~~Resultado do teste do DataJud~~ — navegador bloqueado por CORS; script local funcionou, mas os
   dados chegam com meses de atraso → **descartado** (§11). **DJEN integrado** com cadastro automático
   e sugestão de prazo com data final calculada (§11.1, §11.2). Falta o usuário cadastrar os
   feriados do TJSC/comarca na lista de feriados extras.
3. **Base oculta**: em um relatório, parcelas de R$ 580,51 foram "corrigidas" pela instituição sobre
   R$ 716,07 (provável perda de desconto). Exigir da instituição o valor sem desconto + motivo antes
   de usar base diferente do líquido.
4. Entrada própria para **valor homologado judicialmente** (principal/juros/acréscimos em uma data)
   como ponto de partida, quando houver decisão fixando o valor.
5. ~~Rubricas do art. 523 por executado~~ — **feito em 06/12/2026** (ver §4.5).

**Guardadas para depois (decisão do usuário, 09/12/2026 — "as demais pendências guarde para frente"):**
- Lista de preparação da audiência **editável** (itens próprios e lista padrão) — único item da proposta de audiências não feito.
- Valor homologado (pendência 4), senha/criptografia dos dados e backups, feriados do TJSC na lista de feriados extras,
  assinatura (nome/OAB/cargo) no fim da memória de cálculo. Domínio próprio e sincronização automática com o Google Agenda
  dependem de contas do usuário.

Roadmap (ideias do usuário, sem decisão de escopo ainda):
- ~~Abas por função e petições pré-definidas~~ — **feito em 06/12/2026** (§14).
- ~~**"Atualizar todos"**~~ — **feito em 07/12/2026** (Carteira, §15.3). Texto original: recalcular para hoje todos os processos de uma situação, com lista antigo/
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

## 14. Petições (06/12/2026)

> Os modelos originais do usuário (Word/PDF) têm **dados reais** e ficam **fora do repositório** (pasta
> local dele). Foram usados só para texto, layout e estilo. Nunca copiar trechos com nomes, números de
> processo, OAB, e-mail, telefone, endereço ou dados bancários reais para cá. Teste com dados fictícios.

### 14.1 Interface
- Processo aberto tem **seções** (`data-sec`): Processo, Cálculo (sub-abas `data-aba`: Critério, Parcelas,
  Pagamentos e acréscimos, Cálculo), Petições, Intimações. Intimação ganha "Responder com petição"
  (sugere modelo pelo texto, `sugerirModelo`).
- Aba Processo, cartão "Dados para as petições": juízo (botões "Usar …" com o órgão do DJEN), autos
  originários, como chamar o polo passivo (`tratamento`: neutro/o/a/os/as), qualificação das partes.
- **Meus dados** (`tela='perfil'`, `db.perfil`): advogados (nome, OAB, UF, tratamento, padrão — vários
  permitidos), cidade, e-mail, telefone, clientes (nome, qualificação, dados bancários), papel timbrado
  (logo PNG, marca d'água on/off + intensidade, textos de cabeçalho/rodapé; ou copiar de um .docx).
- **Modelos de petição** (`tela='modelos'`, `db.modelos`): padrão (só leitura; "Personalizar" cria
  cópia), próprios (editar/duplicar/excluir), "Importar do Word (.docx)".
- Editor (`montarEditor`): `contenteditable` + `execCommand`, barra estilo Word (fonte, tamanho, Aa,
  negrito…, realce, cor, listas, recuo, estilo de parágrafo, alinhamento, espaçamento, inserir campo,
  [ ] a preencher, R$ por extenso, desfazer/refazer, Ampliar, zoom, destaques). Página = `.folha` com
  timbre. Lateral: Baixar (Word/PDF), Marcar como protocolada, Pendências (clicáveis), Assinam,
  Campos automáticos (Atualizar campos), Salvar como meu modelo, Excluir. Salva sozinho (500 ms).
- Marcador amarelo (`.preencher`/`span.falta`): ao digitar dentro, **só a classe é removida** (não
  desembrulhar o span: o cursor pulava e "86" virava "68" — bug real, testado no e2e).

### 14.2 Modelos e campos
- Modelo = HTML com `{{campo}}` (automático, azul) e `[[texto]]` (a preencher, amarelo). Campo sem
  valor vira marcador amarelo com o nome. Campo de bloco sozinho num parágrafo substitui o parágrafo.
- Campos (`Peticoes.CAMPOS`): enderecamento, juizo, autos, numero_processo, autos_originarios, acao,
  exequente, qualificacao_exequente, executado, qualificacao_executado, parte_executada,
  da_parte_executada (contraída: "em nome **da** parte executada" — nunca escrever "de {{parte_executada}}"
  antes de substantivo), valor_total, valor_sem_custas, valor_custas, data_calculo, resumo_calculo
  (tabela), dados_bancarios, por_procurador, local_data, data_extenso, assinatura (nome + OAB/UF,
  decisão do usuário), audiencia_tipo/data/hora/link (§15.5). Valores vêm do **último cálculo salvo no histórico**.
- `modelos.js`: mini-marcação por parágrafo (`c|` centro, `s|` sem recuo, `q|` qualificação 4 cm,
  `cit|` citação, `d|` direita, `''` linha em branco). Modelos: cumprimento de sentença, impugnação aos
  embargos monitórios, CAGED/PrevJud, suspensão por inventário, dados bancários p/ alvará, juntada de
  cálculo, alvará + pesquisa de bens, RENAJUD, intimação em novo endereço, acordo, petição simples.
  Em 07/12/2026 (pedido: "mais modelos prontos editáveis"), 32 no total. Novos: SISBAJUD com reiteração,
  descumprimento de acordo, **iniciais** de execução de título extrajudicial (art. 784, III/§4º; 829;
  827; 828) e de monitória (700/701) — usam `INICIO` (sem número dos autos) —, pesquisa de endereço,
  citação por edital (256/257, curador art. 72, II), INFOJUD, CNIB (139, IV), SERASAJUD (782, §§3º-4º),
  protesto (517), penhora de salário (833, IV e §2º; STJ EREsp 1.874.222/DF), adjudicação/leilão
  (876, 879, 882, 885), manifestação sobre impugnação ao cumprimento (525, §§4º-5º), impugnação aos
  embargos à execução (920, I; 917, §§3º-4º), impenhorabilidade do bloqueio (854, §§3º e 5º),
  suspensão do art. 921, III, desarquivamento (921, §3º), extinção pela quitação (924, II), desistência
  (775), juntada de custas, prazo suplementar. Escolhas do caso concreto ficam em `[[...]]`. Novas
  categorias: "Citação e endereço", "Suspensão e encerramento". `sugerirModelo` (intimações) e os
  cartões de Bens apontam para os novos.
- Petição salva em `p.peticoes[]`: `{id, modeloId, titulo, html, criada, atualizada, status
  'rascunho'|'protocolada', protocoladaEm, signatarios, calculoId}`.
- **Cálculo usado na petição** (pedido do usuário): `calculoId` aponta para uma entrada do histórico
  (`historico[].id`, criado por `migrarPet` nas antigas); `'nenhum'` = sem cálculo; ausente = último
  salvo. Escolha ao criar (quadro "Cálculo para a petição") e na lateral do editor ("Cálculo usado";
  trocar refaz só os campos de valor, `CAMPOS_CALC`). "Calcular para hoje e usar" calcula e salva no
  histórico (`calcularHojeParaPet`). Na aba Cálculo, **"Fazer petição com este cálculo"** salva (sem
  duplicar igual, `guardarCalculo`) e abre os modelos com "Juntada de cálculo atualizado" sugerido.
  A memória de cálculo continua sendo juntada à parte.

### 14.3 Word e PDF
- `.docx` gerado no navegador, sem biblioteca: ZIP sem compressão próprio (CRC32) + conversor
  HTML→OOXML. Página copiada do modelo do usuário: A4, margens sup. 1843 / lat. 1134 / inf. 1276 twips,
  cabeçalho 426, rodapé 368, Times New Roman 12, entrelinha 1,5, recuo de 1ª linha 1,25 cm. Logo
  ancorado no cabeçalho; marca d'água = mesma imagem clareada (canvas), atrás do texto, centrada.
- Leitura de .docx (`lerDocx`): unzip com `DecompressionStream('deflate-raw')`; `modeloDeParagrafos`
  reconhece endereçamento, autos, data, assinatura, "Termos em que…", troca número CNJ por marcador,
  nomes de clientes por `{{exequente}}`, imagens por marcador.
- PDF: impressão do navegador com `body.imp-pet` e `#impPet` (cabeçalho/rodapé/marca fixos; linhas
  vazias em `thead`/`tfoot` reservam o espaço em cada página).
- **Lembrar do `?v=`** de `peticoes.js` e `modelos.js` no `index.html` ao mudar esses arquivos.

## 15. Painel, acordos, carteira e bens (07/12/2026)

Pedido do usuário (escolheu 4 de 5 sugestões, em etapas; a sugestão "prescrição das parcelas antes de
ajuizar" foi **recusada** — não implementar sem novo pedido). Menores (valor homologado, senha, domínio): depois.

### 15.1 Painel (página inicial, `tela='painel'`)
- Com processos cadastrados, a página inicial é o Painel (menu "Painel"; o logo também leva a ele).
- **Prazos e vencimentos** (`Agenda.eventos/grupos`): "Prazo em curso" de cada processo + parcelas em
  aberto de acordos **em cumprimento**. Grupos: vencidos, hoje, próximos 7 dias, mais adiante. Do acordo,
  só a parcela vencida mais antiga e a próxima aparecem (as outras só no .ics).
- **Google Agenda** (pedido do usuário): sem servidor não há sincronização automática. Feito: (a) botão
  por linha que abre `calendar.google.com/calendar/render?action=TEMPLATE…` com evento de dia inteiro
  (o usuário confere e salva); (b) `.ics` com os eventos de hoje em diante, lembrete na véspera, UID
  estável (`nexo-<tipo>-<id>-<data>@nexo`) para reimportar sem duplicar. Por padrão o evento leva **só
  número do processo, descrição e data**; o nome da parte só com a opção marcada (`config.agendaParte`).
  A tela avisa que os dados passam a ficar na conta Google — é ação do usuário, não da ferramenta.
  Sincronização real exigiria OAuth (projeto no Google Cloud com Client ID do usuário): não feito.
- **Processos parados** (`Agenda.parados`): sem movimentação há `config.diasParado` dias (padrão 90,
  editável na tela). Movimentação = intimação do DJEN, cálculo salvo, petição criada/protocolada,
  pesquisa de bens, acordo/pagamento de acordo, `faseEm`, cadastro. Encerrados ("encerrad|arquivad|extint") fora.

### 15.2 Acordos (seção "Acordo" do processo)
- Registrar: data, total (opcional), entrada + data, nº de parcelas, valor, 1º vencimento (mesmo dia nos
  meses seguintes; 31 → último dia do mês), multa (% sobre o saldo). Total sem valor da parcela: divide e
  joga os centavos na última. Entrada não conta na numeração ("entrada", "parcela 1/10").
- Resumo: total, pago, saldo (inclui diferença de pagamento a menor), em atraso (vencida e sem `pagoEm`),
  multa e **saldo + multa = valor em caso de descumprimento — nominal, sem correção** (premissa; se o
  acordo previr correção, faz-se pelo cálculo).
- "Lançar pagamentos no cálculo": parcelas pagas viram `pagamentos` (`acordoParcela` evita duplicar),
  para abater do débito original se a execução for retomada.
- Petições: homologação (`pad-acordo`, agora com `{{acordo_valor_total}}`, `{{acordo_parcelas}}`,
  `{{acordo_multa}}`) e **descumprimento** (`pad-descumprimento-acordo`, novo: art. 922, parágrafo único,
  CPC, quadro das parcelas não pagas, saldo + multa). Campos do grupo "Acordo" em `peticoes.js`
  (`ctx.acordo = {a, r}`, acordo em cumprimento mais recente, senão o último).
- Situação do acordo: em cumprimento / descumprido / quitado (sugere "quitado" quando tudo pago).

### 15.3 Carteira (menu "Carteira")
- Filtro por situação (+ incluir encerrados). "Atualizar todos para hoje" recalcula desde a origem **sem
  salvar**; "Salvar no histórico (n)" grava todos (`guardarCalculo` não duplica igual). Pendências do
  cálculo aparecem com o motivo. Total da carteira (último salvo × hoje).
- "Baixar planilha (Excel)": CSV com `;`, vírgula decimal, dd/mm/aaaa e BOM (abre direto no Excel em pt-BR).

### 15.4 Pesquisa de bens (seção "Bens" do processo)
- Cartões por sistema (SISBAJUD, reiteração automática, RENAJUD, INFOJUD, imóveis ONR/SREI, PrevJud/CAGED,
  CNIB, SERASAJUD, protesto) com o último registro e atalho para a petição sugerida; tabela de registros
  (data, sistema, resultado, valor encontrado, evento, observações). Valores encontrados **não** entram
  no cálculo (levantamento vai em Pagamentos).
- Modelo novo `pad-sisbajud` (penhora on-line com repetição programada; arts. 835, I, e 854, §§ 2º e 5º, CPC).

### 15.5 Audiências (seção "Audiências" do processo, 09/12/2026)
Pedido do usuário: aba para audiências "eventuais", o mais prática possível. Proposta aprovada por inteiro.
- Cartão por audiência (`cartaoAudiencia`), editável no lugar: data, hora, tipo, modalidade, link (virtual/híbrida) ou local
  (presencial/híbrida), evento que designou, quem participa, situação. Designadas primeiro (da mais próxima), depois as demais.
  Aba com "!" quando há designada em até 7 dias ou que já passou sem resultado (`audProxima`).
- Botões: Entrar na audiência (link), + Google Agenda (com hora), .ics da audiência, Redesignar (data anterior vai para
  `historico`), Excluir. Preparação (`<details>`, aberta a 7 dias ou menos; estado guardado em `audUi.prep`): lista
  `CHECK_AUD`, limites da proposta de acordo, **"Calcular o débito para a data da audiência"** (só mostra; não vai para o
  histórico — evita confundir o "último cálculo salvo" das petições), atalhos para os 3 modelos.
- Resultado (situação ≠ designada, ou designada que já passou): resultado, evento da ata, observações; "Acordo celebrado" →
  "Registrar o acordo" abre a aba Acordo com a data da audiência; o acordo guarda `audienciaId` e a audiência, `acordoId`.
- **DJEN** (`Djen.audiencia(it)`): acha "audiência" + data (dd/mm/aaaa ou por extenso) depois da palavra (ou logo antes),
  hora ("às 14h30min", "às 9 horas", "Hora: 13:45"), tipo, modalidade, link de videoconferência (Teams/Zoom/Meet/Webex…;
  `textoPlano` passou a manter o endereço de `<a href>`), local/sala, redesignação e cancelamento. **Só datas ≥ disponibilização**
  (ignora "audiência realizada em…"). Sugestão na intimação e no topo da aba ("Encontrado nas intimações"), com data e hora
  editáveis; Registrar cria ou, se já houver designada do mesmo tipo (ou só uma), **atualiza** guardando a anterior no histórico.
  Cancelamento só marca se houver audiência designada. Flag `audTratada` no item.
- **Painel/agenda** (`agenda.js`): evento `tipo:'audiencia'` com hora; "já passou: registre o resultado" quando vencida.
  Google: evento de 1 h com `ctz=America/Sao_Paulo` e `location`. `.ics`: horário em UTC (Brasília = UTC−3, sem horário de
  verão desde 2019 — rever se voltar), lembretes na véspera e 1 h antes, UID **só pelo id da audiência** (reimportar após
  redesignação atualiza o mesmo evento). Designação e audiência realizada contam como movimentação.
- Petições: campos `audiencia_tipo` ("audiência de conciliação"…), `audiencia_data`, `audiencia_hora` (14h30), `audiencia_link`;
  `audienciaCtx(p)` = a do cartão onde se clicou no modelo, senão a próxima designada. Modelos (categoria "Audiência"):
  `pad-carta-preposicao` (art. 334, § 10; **assinada pelo representante legal do cliente**, sem `{{assinatura}}` — exceção
  no teste), `pad-audiencia-videoconferencia` (arts. 236, § 3º, e 334, § 7º; Res. CNJ 354/2020), `pad-audiencia-redesignacao`
  (art. 362, II e § 1º). `sugerirModelo`: intimação com "audiência" sugere a carta de preposição.
- Testes: `djen.test.js` (designação com link, redesignação por extenso com sala, formato "Data:/Hora:", cancelamento,
  audiência passada → null), `agenda.test.js` (eventos com hora, Google com fuso, .ics em UTC e lembretes, movimentação),
  `peticoes.test.js` (campos e modelos).

### 15.6 Sugestões aprovadas em 09/12/2026 ("pode começar a fazer na ordem que você me mandou")
1. **Backup automático numa pasta** (Meus dados, cartão "Backup automático"): File System Access API (Chrome/Edge; outros
   navegadores veem o aviso e continuam com "Exportar backup"). O identificador da pasta fica no IndexedDB (`pastaBackup`, fora
   do backup); config em `db.backupAuto = {ativo, nome, ultimo, manter, erro}`. Grava `backup-nexo-AAAA-MM-DD.json` (nome antigo `backup-atualiza-calculo-…` também entra na limpeza, ordenado pela data)
   ao abrir (se ainda não houver o do dia) e depois de cada gravação (no máximo a cada 10 min, só se a permissão já estiver
   concedida); apaga só os arquivos do Nexo além dos `manter` mais recentes. Sem permissão (o navegador pode pedir de novo ao
   reabrir): faixa `#bkAviso` com "Fazer o backup". Conta como backup exportado para a faixa de aviso de 7 dias.
2. **Tarefas** (`p.tarefas`, cartão na seção Processo, atalhos +7/+15/+30 dias) e **"Meu dia"** (topo do Painel): intimações
   novas por processo, vencidos e atrasados, hoje, tarefas sem data e "Anotar tarefa" rápido. Tarefa com data = evento
   `tipo:'tarefa'` (Painel, Google, .ics com UID pelo id); tarefa feita conta como movimentação.
3. **Petições em lote** (Carteira): caixas por processo + modelo + opções "guardar como rascunho em cada processo" (padrão) e
   "calcular para hoje e salvar antes" (senão, último cálculo salvo). Gera um .zip com um Word por processo (nomes sem repetir) e
   mostra o relatório com as pendências em amarelo por processo. Petição guardada leva `lote: true`.
4. **Financeiro** (seção "Financeiro"): recebimentos (acordo, alvará/levantamento, depósito/PIX, outra), % de honorários
   contratuais (do recebimento, senão do cliente em Meus dados — `clientes[].honorariosPct` —, senão `perfil.honorariosPct`),
   honorários, valor a repassar, "Repassado em". "Trazer do acordo" (parcelas pagas, `acordoParcela`), "Abater no cálculo" (cria
   pagamento, `pagamentoId`). Valores **nominais**. **Prestação de contas** (`tela='prestacao'`, botão na Carteira): mês e
   cliente; resumo (recebido, honorários, repassado no mês, saldo a repassar no fim do mês), recebimentos do mês, repasses de
   valores antigos, situação de cada processo com último cálculo, acordo e "No mês" (`Financeiro.atosNoMes`). Imprime pelo CSS da
   memória (`#memoria`); CSV. Percentual dos honorários é **dado do usuário** (não há padrão).
5. **Linha do tempo** (seção "Linha do tempo", `Agenda.linhaDoTempo`): cadastro, situação, intimações, petições, cálculos, bens,
   acordo e pagamentos, audiências (designação, redesignação, resultado), tarefas feitas, recebimentos e repasses. Filtros por
   tipo e período; imprimir (título "Histórico do processo") e copiar como texto (ordem cronológica).
6. **Prescrição intercorrente** (`Agenda.prescricao`, cartão na seção Processo): termo inicial = ciência da 1ª tentativa
   infrutífera (botão sugere a 1ª pesquisa de bens negativa) + 1 ano de suspensão (uma vez; caixa "já usada") + prazo em anos
   (padrão 5, art. 206, § 5º, I, CC — **critério do usuário, editável**), anos civis (CC art. 132, § 3º). Aviso no Painel
   (cartão + indicador) a partir de `antecedencia` meses antes (padrão 12) e evento no .ics na data provável. Interrupção
   (§ 4º-A): o usuário informa novo termo inicial. Encerrados ficam fora. É alerta, não decisão.
7. **Cadastro por planilha** (`tela='importar'`, Carteira e tela inicial): colar do Excel (tabulação) ou .csv (`;`/`,`, aspas,
   UTF-8 ou Windows-1252). Colunas pelo título (`Planilha.COLUNAS`); sem títulos (linha com algarismos), ordem número/ativo/
   passivo/situação. Conferência: já cadastrado (mesmo número) e repetido na planilha não entram; número fora do CNJ e data não
   reconhecida aparecem para conferir; polo ativo único quando a planilha não tem a coluna.
- Testes: `financeiro.test.js`, `planilha.test.js`, `agenda.test.js` (tarefas, linha do tempo, prescrição) e `e2e.py`.

### 15.7 Segunda rodada (09/12/2026: "vamos fazer, por enquanto, o 1, 2, 5 e 6")
Escolhidos 4 de 7. **Sincronização entre computadores (OneDrive + senha) ficou para depois** ("interessante, mas vamos ver pra frente");
lembretes automáticos ao devedor e versão para celular não foram escolhidos.
1. **Simulador de acordo** (topo da seção Acordo, `cartaoSimulador`): base = último cálculo salvo (ou "Calcular para hoje", sem salvar),
   desconto, à vista ou entrada + N parcelas (centavos na última), vencimentos e validade (`Cobranca.simular`). Confere os **limites
   autorizados pelo cliente** (Meus dados → cliente: desconto máx. à vista/parcelado, máx. de parcelas, entrada mínima em %; vazio = sem
   limite) e avisa, sem bloquear. Mensagem pelo modelo `perfil.msgProposta` (campos `{nome}`, `{advogado}`, `{credor}`, `{processo}`,
   `{data_calculo}`, `{debito}`, `{proposta}`, `{validade}`, `{pix_texto}`), editável; WhatsApp (`wa.me`, telefone do devedor em
   `p.contato`), e-mail (`mailto:`) ou copiar — cada envio fica em `p.propostas` (e na linha do tempo). **PIX** (`perfil.pix = {chave,
   nome, cidade}`): BR Code estático do Banco Central com o valor da entrada/à vista, txid derivado do número do processo, CRC16-CCITT;
   QR Code gerado no navegador (modo byte, correção M, ISO 18004). "Registrar como acordo" preenche o formulário do acordo.
   Testes: `cobranca.test.js` (o QR é **lido de volta** por um leitor independente no teste: formato/BCH, versão, alinhamento,
   Reed-Solomon e conteúdo, nas 8 máscaras; CRC conferido com o exemplo do manual do BC) e o e2e (CRC recalculado em Python).
2. **Próximo passo** (`Passos.sugerir`; cartão na seção Processo e "Próximos passos" no Painel, um por processo, o mais urgente):
   intimação nova; prazo vencido; audiência passada sem resultado; parcela de acordo atrasada (cobrar; ≥ 30 dias → petição de
   descumprimento); acordo todo pago/quitado → extinção; sem cálculo; pesquisa de bens pendente há > 30 dias; sequência SISBAJUD →
   RENAJUD → INFOJUD → suspensão do art. 921, III (lembra o termo da prescrição) — só em cumprimento/execução com cálculo, sem acordo em
   curso e sem bem encontrado; parado há `config.diasParado`. Ações: abrir a seção/modelo, "Virar tarefa" (tarefa para hoje + some
   30 dias), "Ignorar 30 dias" (`p.passosIgn`). "Sem nada agendado": ativos sem prazo futuro, tarefa aberta, audiência designada
   ou acordo em cumprimento. São sugestões; o cartão diz para conferir nos autos.
3. **Busca rápida** (Ctrl+K ou botão "Buscar"; `<dialog id="bqDlg">` — **não usar o id `busca`, é o campo da lateral**): telas,
   processos, tarefas abertas, petições, intimações e modelos; todos os termos, sem acento; 4+ algarismos casam com o número sem
   pontuação; ↑/↓/Enter/Esc.
4. **Indicadores** (menu "Indicadores", `tela='indicadores'`): recuperado por mês (Financeiro + parcelas de acordo pagas ainda não
   lançadas lá, sem contar duas vezes; nominal), acordos e taxa de cumprimento (quitados ÷ quitados + descumpridos), dias do cadastro ao
   1º recebimento (mediana), processos por situação, taxa de pesquisas de bens positivas por sistema, petições protocoladas por mês.
   Período 6/12/24 meses. Gráficos em SVG próprio (uma série, cor de destaque, dica ao passar o mouse, "Ver em tabela").
   Testes: `indicadores.test.js`.

## 16. Termos de uso e registro de aceite (08/12/2026)

Pedido do usuário: isenção de responsabilidade "bem completa" e **o máximo de prova** de que cada usuário
aceitou. Texto aprovado por ele em 08/12/2026 (com ajustes: 6.1 e 6.8 descrevem o registro; 8.2 sem colchetes,
porque ele pode vender a ferramenta). Ele foi alertado de que o CDC alcança fornecedor pessoa física e de que
um contrato com cada cliente é a prova mais forte; a cláusula 8.1 tem a ressalva "na máxima extensão permitida".

- **Texto**: `termos.js` (`versao`, `data`, `declaracoes[]`, `html`). **Mudar qualquer byte = texto novo**:
  aumentar `versao` e `data` (e o `?v=` no `index.html`); todos aceitam de novo. Nada de dados reais no texto.
- **Tela de aceite** (`telaAceite`, antes do primeiro `render`): texto rolável, cinco declarações em caixas
  separadas, botão "Concordo" só depois de rolar até o fim e marcar todas. Por cima de tudo (z-index 1000).
- **Registro central** (`functions/api/aceite.js`): GET diz se o e-mail logado já aceitou o texto vigente
  (e se é administrador); POST grava. O e-mail vem do **token do Cloudflare Access** (`Cf-Access-Jwt-Assertion`,
  assinatura RS256 conferida com as chaves do time, `aud` e `iss` conferidos) — nunca do corpo. Data/hora do
  servidor, login (iat), IP (`cf-connecting-ip`), país, navegador, segundos na tela, leitura até o fim,
  declarações (texto exato), SHA-256 do `termos.js` publicado (o servidor recalcula pelo `ASSETS` e recusa
  hash/versão diferentes com 409) e **íntegra do texto arquivada** na tabela `termos`.
- **Prova de integridade**: cada registro guarda `hash_anterior` e `hash_registro` = SHA-256 dos campos em
  ordem fixa (`CAMPOS` em `_lib/nucleo.mjs` — **não mudar a ordem**). Gatilhos no banco recusam UPDATE/DELETE
  em `aceites` e `termos`. `verificarCadeia` aponta registro alterado, apagado ou inserido fora de ordem.
  Limite honesto: quem administra a conta do Cloudflare pode apagar os gatilhos; a cadeia denuncia alterações
  no meio, mas não a remoção dos últimos registros — por isso, baixar o JSON completo periodicamente.
- **Administração**: `aceites.html` + `GET /api/admin/aceites` (JSON com integridade e textos; `?formato=csv`).
  Só para e-mails em `ADMIN_EMAILS`. Link aparece na tela "Termos de uso" para o administrador.
- **Comprovante do usuário**: tela "Termos de uso" (link no rodapé da lateral) mostra o aceite e baixa um .txt
  com os dados do registro e a íntegra do texto.
- **Navegador**: `localStorage['nexo:termos']` = `{versao, hash, em, protocolo, id}` (fora do backup). Em
  produção, o servidor é a fonte da verdade; se o servidor falhar e este navegador já tiver protocolo da mesma
  versão, o Nexo abre. Em localhost/file:// não há servidor: aceite só local (é o que o e2e testa).
- **Configuração no Cloudflare (não vai para o repositório público)**: banco D1 vinculado como `DB` ao projeto
  `nexo-jus` (só produção; prévias não usam o registro — configurar lá também se passar a usar prévias); variáveis `ACCESS_TEAM_DOMAIN` (domínio do time do Access),
  `ACCESS_AUD` (AUD tag da aplicação "nexo-jus - Cloudflare Pages") e `ADMIN_EMAILS`. Sem isso, o POST responde
  500 "não configurado" e ninguém consegue aceitar (logo, ninguém entra).
- Testes: `tests/aceite.test.mjs` (JWT válido/forjado/expirado/de outra aplicação, cadeia, pedido, termos sem
  colchetes, CSV) e `tests/funcoes.test.mjs` (as duas Functions com SQLite real via `node:sqlite` no lugar do D1:
  e-mail do login e não do corpo, 409/400 sem gravar, encadeamento, gatilhos, admin 403/200, CSV, sem
  configuração). `e2e.py`: botão travado até rolar e marcar, aceite lembrado, comprovante, versão nova pede de
  novo, contexto novo pede de novo. As Functions **não foram compiladas pelo wrangler localmente** (download
  bloqueado); a compilação real é a do Cloudflare ao publicar.
