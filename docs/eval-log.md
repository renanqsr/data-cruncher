# Registro de avaliação do interpretador

Regras em `tests/interpreter/FORMAT.md`. O H1 pode ser medido no máximo 3 vezes. O H2 roda
uma única vez, na fase 8. Quem escreve as regras não lê `h1.json` nem `h2.json`.

## Conjuntos cegos (criados em 08/11/2026 por um agente independente)

Escritos só a partir dos esquemas (`tests/fixtures/schemas/`) e do `AnalysisSpec` v1, antes de
existir qualquer regra. O script que gerou as perguntas foi apagado sem ser lido.

| Conjunto | Casos | Idiomas | Resultados esperados | sha256 (lacre) |
|---|---|---|---|---|
| H1 | 80 | pt 45 · en 35 | answer 71 · clarify 4 · refuse 5 | `b81f57c39615b0f27a09044668ee4a114d107c1a5b0da3026190a6fed0547eba` |
| H2 | 60 | pt 34 · en 26 | answer 53 · clarify 3 · refuse 4 | `4387e2ad42263cf2d6a22134c16a8cb36c939d2988b75ec887336723f15441d3` |

Escolhas de interpretação declaradas pelo autor (sem revelar perguntas):
- "Últimos N meses" espera meses completos; janela móvel é aceita como alternativa.
- "Este ano" espera o ano inteiro; acumulado até hoje é aceito.
- Desconto é guardado como fração (0,05–0,25): "acima de 10%" espera `gt 0.1`.
- Taxa dentro de um recorte espera o filtro no topo; filtro repetido no numerador e no
  denominador é aceito.
- Participação de um grupo espera proporção da soma; `groupBy` + `shareOfTotal` é aceito.
- "Qual X é o maior" espera top 1; ranking completo é aceito.
- Lacunas que o motor precisa cobrir: média de dias entre datas com hora (dias fracionários) e
  ausência de dados no mês corrente (os dados terminam em 31/10/2026).

## Medições

| # | Data | Conjunto | Acerto pt | Acerto en | Errado com confiança | Observação |
|---|---|---|---|---|---|---|
| 1 | 09/11/2026 | H1 | 80,0% (36/45) | 54,3% (19/35) | 21,3% (17/80) | Primeira versão das regras; dev em 100% (62). Fraco em inglês, filtros, tendência, "por que mudou?" e esclarecimentos. Próximo passo: ampliar o dev (sem olhar o H1) e abster-se quando métrica/coluna forem adivinhadas. |
| 2 | 09/11/2026 | H1 | 88,9% (40/45) | 65,7% (23/35) | 10,0% (8/80) | Regras ampliadas usando só o dev (100%) e o dev2 (98,9%, 90 perguntas de outro autor). pt atingiu a meta; en e "errado com confiança" ainda não. Próximo: dev3 focado em inglês (outro autor) antes da 3ª e última medição. |
| 3 | 09/11/2026 | H1 | 91,1% (41/45) | 71,4% (25/35) | 8,8% (7/80) | Última medição permitida do H1. Regras melhoradas só com dev (100%, 62), dev2 (98,9%, 90) e dev3 (98%, 100, foco em inglês), sem nenhum "errado com confiança" nos 252 casos de desenvolvimento. pt atingiu a meta; en e "errado com confiança" não. A distância dev × cego mostra o limite das regras escritas à mão. Mitigação no produto: interpretação sempre exibida como chips editáveis antes do cálculo, e perguntas não entendidas guardadas para melhorar as regras. H2 segue lacrado para a fase 8. |
| 4 | 15/11/2026 | H2 (única) | 64,7% (22/34) | 84,6% (22/26) | 16,7% (10/60) | Medição única do conjunto lacrado (hash conferido antes: 4387e2ad…41d3). Nenhuma regra foi ajustada olhando o H2. Por categoria: agregação 5/7, filtro 5/6, grupo/top 4/6, taxa/participação 3/6, condição sobre resultado 3/3, dias médios 4/4, tendência 3/5, período 5/6, comparação de períodos 3/5, comparação de versões 1/2, esclarecimento 2/3, recusa 4/4, por que mudou 2/3. Metas não atingidas em pt e em errado com confiança: o resultado cego confirma que regras escritas à mão generalizam mal fora dos conjuntos de desenvolvimento. O H2 agora está gasto e não serve mais como medida cega. |
