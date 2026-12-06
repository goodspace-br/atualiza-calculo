# Atualiza Cálculo

**➡ Abrir a ferramenta: https://goodspace-br.github.io/atualiza-calculo/**

Ferramenta para atualizar o valor de cobranças em processos judiciais. O cálculo é feito **sempre desde a origem**, parcela por parcela, e gera a memória de cálculo pronta para juntar aos autos.

## Privacidade

- Este repositório guarda **só o código e a tabela pública de índices**.
- Os processos cadastrados ficam **no navegador de quem usa**, no próprio computador. Nada é enviado a servidor algum, e quem abre o link vê só o que ele mesmo cadastrou.
- Como os dados ficam no navegador, limpar os dados de navegação apaga os processos. Use **Exportar backup** com frequência e guarde o arquivo em local seguro. O arquivo de backup contém os dados dos processos: trate-o como documento sigiloso.
- **Nunca grave dados de processos neste repositório.**

## Como o cálculo é feito

| Item | Regra |
|---|---|
| Correção monetária | Variação mensal acumulada do índice escolhido (INPC, IPCA ou IGP-M), do mês do vencimento até o mês anterior à data-base. Permite troca de índice por período (ex.: INPC até 08/2024, IPCA a partir de 09/2024). |
| Juros de mora | Taxa mensal informada, simples, pro rata die (dias/30), desde o vencimento, sobre o principal corrigido. |
| Multa contratual | Percentual sobre o principal corrigido, uma única vez. |
| Pagamentos | Imputados na data: juros, depois multa, depois principal, da parcela mais antiga para a mais nova (art. 354 do CC). |
| Despesas | Só correção, desde o desembolso. |
| Acréscimos (honorários, multa do art. 523 etc.) | Percentual sobre o débito (principal corrigido + juros + multa), sem incidirem uns sobre os outros. |

O critério de cada processo (índice, juros, multa) é informado caso a caso, com a fonte: cláusula do contrato ou evento da sentença.

## Índices

A rotina `.github/workflows/indices.yml` roda todo dia, consulta a API SGS do Banco Central (INPC 188, IPCA 433, IGP-M 189) e atualiza `indices.json`. Também pode ser rodada à mão em **Actions → Atualizar índices → Run workflow**.

Quando o índice do último mês ainda não foi divulgado, a ferramenta avisa e considera esse mês sem variação.

## Arquivos

- `index.html`: interface.
- `calc.js`: motor de cálculo, sem dependências.
- `indices.json`: variações mensais dos índices (gerado pela rotina).
- `scripts/atualiza_indices.py`: script da rotina.
- `tests/`: testes do motor, do leitor de relatórios e de ponta a ponta.
- `teste-datajud.html`: página de teste da API pública do DataJud (não faz parte da ferramenta).

## Desenvolvimento

Contexto completo, regras de cálculo, decisões e pendências: **[CLAUDE.md](CLAUDE.md)**.

```bash
npm test                     # testes do motor e do leitor
python tests/e2e.py          # teste de ponta a ponta (requer Playwright)
python -m http.server 8765   # rodar localmente: http://localhost:8765
```

Ao mudar `calc.js`, incremente o `?v=` em `index.html` (cache do GitHub Pages).

