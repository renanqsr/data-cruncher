# Formato dos casos de avaliação do interpretador

Arquivos JSON com um array de casos. Conjuntos:

- `dev.json`: desenvolvimento. Pode ganhar casos à vontade (perguntas antigas + BUG-05).
- `h1.json`: **cego**. Escrito por um agente independente antes das regras. Medido no máximo
  3 vezes; cada medição é registrada em `docs/eval-log.md`. Nunca editar para subir o número.
- `h2.json`: **lacrado**. Hash registrado em `docs/eval-log.md` no dia em que foi escrito. Roda
  uma única vez, na fase 8. Ninguém que escreve regras lê este arquivo.

"Hoje" é sempre **2026-11-08** (para datas relativas: "mês passado" = 2026-10-01 até 2026-11-01).
Os datasets são os esquemas em `tests/fixtures/schemas/` (`vendas`, `chamados`, `sales`,
`support-tickets`). Os specs seguem `src/core/spec/analysis-spec.ts` (AnalysisSpec v1).

```jsonc
{
  "id": "h1-pt-001",
  "lang": "pt",                 // "pt" | "en"
  "dataset": "vendas",          // nome do arquivo em tests/fixtures/schemas, sem .json
  "question": "Qual o faturamento por região em julho?",
  "expect": {
    "outcome": "answer",        // "answer" | "clarify" | "refuse"
    "spec": { "v": 1, "metric": { "kind": "sum", "col": "valor" }, "groupBy": { "col": "regiao" },
              "filters": [{ "col": "data_pedido", "op": "date_range", "range": { "from": "2026-07-01", "to": "2026-08-01" } }] },
    "accept": []                // specs alternativos igualmente corretos (opcional)
  },
  "category": "group+period",   // rótulo livre para o relatório por tipo
  "notes": "julho sem ano = julho mais recente dentro dos dados (2026)"
}
```

- `clarify`: a pergunta faz sentido, mas falta algo que só a pessoa pode dizer. Campos:
  `"missing": "periods" | "column" | "value" | "metric"` e opcional `"partial"` (spec parcial).
  Ex.: "por que as vendas caíram?" sem dizer quando.
- `refuse`: fora do escopo. Campo `"reason": "forecast" | "causal" | "out_of_scope" | "no_such_data"`.
  Ex.: previsões, causas que os dados não mostram, colunas que não existem.

## Como um caso é considerado certo

- `answer`: o interpretador entendeu (confiança acima do limiar) e o spec principal bate com
  `spec` ou com algum de `accept`. Comparação: métrica (tipo e colunas), filtros como conjunto
  (ordem não importa), agrupamento, top N, participação, condição sobre o resultado,
  comparação e explicação. `sort` só conta se estiver no esperado.
- `clarify`: o interpretador NÃO diz "entendi" e indica o que falta (mesmo `missing`).
- `refuse`: o interpretador recusa ou se abstém (não diz "entendi").
- **"Errado com confiança"**: o interpretador disse "entendi" e o spec não bate. É a métrica
  mais importante (meta ≤ 3%).
