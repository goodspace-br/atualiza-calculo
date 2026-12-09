# Nexo (atualiza-calculo)

**Acesso restrito:** a ferramenta é publicada no Cloudflare Pages com login (código enviado ao e-mail autorizado).

Ferramenta para conduzir cobranças judiciais: carteira de processos, cálculo atualizado, petições a partir de modelos e intimações do DJEN. O cálculo é feito **sempre desde a origem**, parcela por parcela, e gera a memória de cálculo pronta para juntar aos autos.

## Privacidade

- Este repositório guarda **só o código e a tabela pública de índices**.
- Os processos cadastrados, as petições, os modelos próprios e o papel timbrado ficam **no navegador de quem usa** (IndexedDB), no próprio computador. Nada é enviado a servidor algum, e quem abre o link vê só o que ele mesmo cadastrou.
- Como os dados ficam no navegador, limpar os dados de navegação apaga os processos. Use **Exportar backup** com frequência e guarde o arquivo em local seguro. O arquivo de backup contém os dados dos processos: trate-o como documento sigiloso.
- **Única informação guardada fora do navegador:** o registro de aceite dos Termos de uso (e-mail do login, data, versão e prova técnica), no Cloudflare. Nunca dados de processos.
- **Nunca grave dados de processos neste repositório.**

## Como o cálculo é feito

| Item | Regra |
|---|---|
| Correção monetária | Variação mensal acumulada do índice escolhido (INPC, IPCA ou IGP-M), do mês do vencimento até o mês anterior à data-base. Permite troca de índice por período (ex.: INPC até 08/2024, IPCA a partir de 09/2024). |
| Juros de mora | Taxa mensal informada, simples, pro rata die (dias/30), desde o vencimento, sobre o principal corrigido. Ou **Selic deduzida a correção monetária**: (1 + Selic do mês) ÷ (1 + índice da correção daquele mês) − 1, zerada ou mantida quando negativa. Ou **Taxa Legal oficial** (BCB, art. 406 do CC) desde 08/2024. Soma das taxas mensais, pro rata die; mês sem dado divulgado fica sem juros, com observação. |
| Honorários fixados em decisão | Rubrica única por decisão (devedores solidários), com base no débito atualizado, no valor da causa corrigido (juros opcionais) ou em valor fixo. |
| Multa contratual | Percentual sobre o principal corrigido, uma única vez. |
| Pagamentos | Imputados na data: juros, depois multa, depois principal, da parcela mais antiga para a mais nova (art. 354 do CC). |
| Despesas | Só correção, desde o desembolso. |
| Multa e honorários do art. 523, §1º | Percentual sobre o débito na data do cálculo (principal corrigido + juros + multa), contado uma vez; cada executado responde após o fim do próprio prazo; rubrica em discussão sai só como nota. |

O critério de cada processo (índice, juros, multa) é informado caso a caso, com a fonte: cláusula do contrato ou evento da sentença.

## Petições

Dentro de cada processo, a aba **Petições** cria petições a partir de modelos. Os dados do processo, das partes, do cálculo escolhido (ou use "Fazer petição com este cálculo", na aba Cálculo) e da advogada (botão **Meus dados**) entram sozinhos (em azul); o que falta completar aparece em amarelo. O texto é editável como num editor de texto, com o papel timbrado (logo, marca d'água, cabeçalho e rodapé). **Ampliar** abre a página em tela cheia.

- Baixar em **Word (.docx)** ou **PDF** (pela impressão do navegador: "Salvar como PDF"). A petição fica salva para continuar depois.
- **Modelos de petição**: modelos padrão (que podem ser personalizados), modelos próprios e **importação de um .docx** já existente (vira modelo com os campos automáticos reconhecidos). O papel timbrado também pode ser copiado de um .docx.
- Os modelos importados e as petições ficam só no navegador. **Nunca grave modelos com dados reais neste repositório.**

## Painel, acordos, carteira e bens

- **Painel** (página inicial): prazos vencidos, de hoje e dos próximos 7 dias de todos os processos, parcelas de acordo a vencer ou em atraso e processos parados há muito tempo. Cada prazo pode ir para o **Google Agenda** (um por um, ou todos de uma vez por arquivo .ics).
- **Acordo** (dentro do processo): parcelas, pagamentos, atraso, saldo com multa em caso de descumprimento, lançamento dos pagamentos no cálculo e petições de homologação e de descumprimento.
- **Carteira**: recalcula todos os processos para hoje (sem salvar, até você pedir) e baixa uma planilha para o Excel.
- **Bens** (dentro do processo): registro das pesquisas por sistema (SISBAJUD, RENAJUD, INFOJUD, CNIB…), com o resultado e a petição sugerida.
- **Backup automático** (Meus dados): grava o backup do dia, sozinho, numa pasta escolhida (de preferência do OneDrive/Google Drive). Chrome e Edge.
- **Tarefas e "Meu dia"**: tarefas com data em cada processo; o Painel abre com intimações novas, vencidos, o que é para hoje e tarefas sem data.
- **Petições em lote** (Carteira): o mesmo modelo para vários processos, cada um com seus dados, num .zip com os Word.
- **Financeiro e prestação de contas**: recebimentos, honorários contratuais e repasses por processo; relatório mensal para o cliente (PDF e Excel).
- **Linha do tempo** (dentro do processo): tudo o que foi registrado, em ordem de data, para imprimir ou copiar.
- **Prescrição intercorrente**: data provável (art. 921, CPC) a partir do termo inicial informado, com aviso no Painel.
- **Cadastro por planilha**: colar do Excel ou abrir um .csv e cadastrar vários processos de uma vez.
- **Simulador de acordo** (seção Acordo): desconto, entrada e parcelas sobre o débito atualizado, conferência dos limites autorizados pelo cliente, mensagem pronta para WhatsApp ou e-mail e PIX "copia e cola" com QR Code.
- **Próximo passo**: o Nexo sugere o que fazer em cada processo (intimação nova, prazo vencido, acordo atrasado, próxima pesquisa de bens…) e mostra no Painel os processos sem nada agendado.
- **Busca rápida** (Ctrl+K): processos, intimações, petições, modelos e tarefas num só lugar.
- **Indicadores**: valor recuperado por mês, acordos e taxa de cumprimento, tempo até o primeiro recebimento, processos por situação e resultado das pesquisas de bens.
- **Audiências** (dentro do processo): data, hora, tipo, modalidade e link; leitura da intimação do DJEN que designa ou redesigna; Painel e Google Agenda com hora e lembretes; preparação com cálculo para a data; resultado e registro do acordo; carta de preposição e outros modelos.

## Índices

A rotina `.github/workflows/indices.yml` roda todo dia, consulta a API SGS do Banco Central (INPC 188, IPCA 433, IGP-M 189, Selic mensal 4390, Taxa Legal 29543) e atualiza `indices.json`. Também pode ser rodada à mão em **Actions → Atualizar índices → Run workflow**.

Quando o índice do último mês ainda não foi divulgado, a ferramenta avisa e considera esse mês sem variação.

## Intimações (DJEN)

O botão **Intimações**, no topo, consulta o Diário de Justiça Eletrônico Nacional (CNJ) pelo número da OAB, direto do navegador. As intimações aparecem agrupadas por processo, as novas destacadas, e cada processo cadastrado ganha a aba **Intimações**. Processos que ainda não estão na ferramenta podem ser cadastrados a partir da intimação.

Só o número da OAB é enviado ao CNJ; as intimações ficam guardadas no navegador, junto com os processos (e entram no backup). É um alerta: prazos e intimações valem pelo eproc.

### Histórico: DataJud (descartado)

O DataJud foi testado antes e descartado: os dados chegavam com meses de atraso. O script abaixo fica como registro.

A API pública do DataJud (CNJ) não aceita consultas feitas direto do navegador, por isso a verificação de movimentações era um script que roda **no seu computador**:

1. Na ferramenta, clique em **Exportar backup**.
2. Rode (Python 3, nada a instalar):
   ```bash
   python scripts/datajud_novidades.py caminho/do/backup-atualiza-calculo-AAAA-MM-DD.json
   ```
3. Abre um relatório com **só as movimentações novas** desde a consulta anterior. Na primeira vez, as movimentações atuais viram a base.

O relatório (`datajud-novidades-AAAA-MM-DD.html`) e o histórico das consultas (`datajud-estado.local.json`) são gravados **na mesma pasta do backup**, nunca no repositório. Os números dos processos só são enviados ao CNJ. Processos com situação "Encerrado" são ignorados (`--incluir-encerrados` para incluir). Se aparecer erro de chave, copie a vigente em https://datajud-wiki.cnj.jus.br/api-publica/acesso e use `--chave "..."`.

O DataJud recebe os dados em lotes e pode atrasar alguns dias. Use como alerta: intimações e prazos valem pelo eproc.

## Arquivos

- `index.html`: interface.
- `calc.js`: motor de cálculo, sem dependências.
- `peticoes.js`: campos automáticos, valor/data por extenso, geração e leitura de .docx (sem bibliotecas).
- `modelos.js`: modelos padrão de petição (sem dados reais).
- `djen.js`: busca de intimações no DJEN.
- `agenda.js`: painel, processos parados, Google Agenda (.ics) e planilha.
- `acordos.js`: acordos de parcelamento.
- `cobranca.js`: simulador de acordo, PIX e QR Code.
- `passos.js`: sugestões de próximo passo.
- `indicadores.js`: indicadores da carteira.
- `termos.js`: Termos de uso e isenção de responsabilidade (aceite obrigatório).
- `functions/`, `_routes.json`, `aceites.html`: registro central dos aceites (Cloudflare Pages Functions + D1) e página de administração.
- `indices.json`: variações mensais dos índices (gerado pela rotina).
- `scripts/atualiza_indices.py`: script da rotina.
- `tests/`: testes do motor, do leitor de relatórios e de ponta a ponta.
- `scripts/datajud_novidades.py`: relatório local de movimentações novas no DataJud.
- `teste-datajud.html`: teste da consulta ao DataJud pelo navegador (bloqueada pelo CNJ; mantido como registro).

## Desenvolvimento

Contexto completo, regras de cálculo, decisões e pendências: **[CLAUDE.md](CLAUDE.md)**.

```bash
npm test                     # testes do motor, do leitor e do script do DataJud
python tests/e2e.py          # teste de ponta a ponta (requer Playwright)
python -m http.server 8790   # rodar localmente: http://localhost:8790
```

Ao mudar `calc.js`, incremente o `?v=` em `index.html` (cache do navegador).

