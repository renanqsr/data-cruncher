import { z } from "zod";

/**
 * AnalysisSpec v1 — a descrição tipada de UMA análise. É o contrato entre o interpretador,
 * o construtor guiado (chips), o compilador SQL e os relatórios. Congelado na fase 0:
 * mudanças incompatíveis exigem `v: 2` e migração dos snapshots.
 *
 * O spec não conhece versões de arquivo: a análise gravada guarda a(s) versão(ões) usadas.
 * Colunas são referenciadas pelo nome exato da coluna no arquivo.
 */

export const MAX_FILTERS = 5;
export const MAX_LIMIT = 100;

const Col = z.string().min(1).max(200);
const IsoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "data ISO AAAA-MM-DD");
const Scalar = z.union([z.string().max(500), z.number().finite(), z.boolean()]);

/** Intervalo de datas com início inclusivo e fim EXCLUSIVO (ex.: julho = 2026-07-01 até 2026-08-01). */
export const DateRange = z
  .object({ from: IsoDate.optional(), to: IsoDate.optional() })
  .refine((r) => r.from !== undefined || r.to !== undefined, "informe início ou fim")
  .refine((r) => !r.from || !r.to || r.from < r.to, "início precisa ser antes do fim");

export const Filter = z.discriminatedUnion("op", [
  z.object({ col: Col, op: z.enum(["eq", "neq"]), value: Scalar }),
  z.object({ col: Col, op: z.enum(["in", "not_in"]), values: z.array(Scalar).min(1).max(50) }),
  z.object({ col: Col, op: z.enum(["gt", "gte", "lt", "lte"]), value: z.number().finite() }),
  z.object({ col: Col, op: z.literal("between"), min: z.number().finite(), max: z.number().finite() }),
  z.object({ col: Col, op: z.literal("date_range"), range: DateRange }),
  z.object({ col: Col, op: z.enum(["is_null", "not_null"]) }),
]);

const Filters = z.array(Filter).max(MAX_FILTERS);

export const Metric = z.discriminatedUnion("kind", [
  /** Quantidade de linhas. */
  z.object({ kind: z.literal("count") }),
  /** Agregações sobre uma coluna. sum/avg/min/max: numéricas; date_min/date_max: datas; distinct: qualquer. */
  z.object({ kind: z.enum(["sum", "avg", "min", "max", "distinct", "date_min", "date_max"]), col: Col }),
  /** Média de dias entre duas colunas de data (fim − início), ignorando pares incompletos. */
  z.object({ kind: z.literal("avg_days_between"), start: Col, end: Col }),
  /**
   * Proporção: numerador (linhas que atendem `numerator`) ÷ denominador (linhas que atendem
   * `denominator`, ou todas). `of` diz o que se conta: linhas, soma de uma coluna ou distintos.
   * Ex.: taxa de cancelamento = ratio(of: rows, numerator: [status = cancelado]).
   */
  z.object({
    kind: z.literal("ratio"),
    of: z.union([z.literal("rows"), z.object({ sum: Col }), z.object({ distinct: Col })]),
    numerator: Filters.min(1),
    denominator: Filters.optional(),
  }),
]);

export const GroupBy = z.object({
  col: Col,
  /** Agrupa uma coluna de data por período. */
  bucket: z.enum(["month", "quarter", "year"]).optional(),
});

export const Compare = z.discriminatedUnion("kind", [
  /** Mesma análise em duas versões do mesmo arquivo. "previous" = a versão anterior à atual. */
  z.object({ kind: z.literal("versions"), base: z.union([z.literal("previous"), z.string().uuid()]) }),
  /** Mesma análise em dois períodos do mesmo arquivo, pela coluna de data `col`. */
  z.object({ kind: z.literal("periods"), col: Col, base: DateRange, current: DateRange }),
]);

export const AnalysisSpecV1 = z
  .object({
    v: z.literal(1),
    metric: Metric,
    filters: Filters.default([]),
    groupBy: GroupBy.optional(),
    /** "Participação": cada grupo como fração do total (só contagem e soma). */
    shareOfTotal: z.boolean().optional(),
    /** Condição sobre o resultado de cada grupo (ex.: vendedores com soma acima de 5.000). */
    having: z.object({ op: z.enum(["gt", "gte", "lt", "lte"]), value: z.number().finite() }).optional(),
    sort: z.object({ by: z.enum(["value", "key"]), dir: z.enum(["asc", "desc"]) }).optional(),
    /** Top N. */
    limit: z.number().int().min(1).max(MAX_LIMIT).optional(),
    compare: Compare.optional(),
    /** "Por que mudou?": decompõe a variação da comparação pelas dimensões (vazio = automático). */
    explain: z.object({ dimensions: z.array(Col).max(5) }).optional(),
  })
  .superRefine((spec, ctx) => {
    const issue = (message: string, path: string) => ctx.addIssue({ code: "custom", message, path: [path] });
    if (spec.having && !spec.groupBy) issue("condição sobre o resultado exige agrupamento", "having");
    if (spec.limit && !spec.groupBy) issue("top N exige agrupamento", "limit");
    if (spec.shareOfTotal) {
      if (!spec.groupBy) issue("participação exige agrupamento", "shareOfTotal");
      if (spec.metric.kind !== "count" && spec.metric.kind !== "sum") issue("participação só vale para contagem e soma", "shareOfTotal");
    }
    if (spec.explain && !spec.compare) issue('"Por que mudou?" exige uma comparação', "explain");
    if (spec.groupBy && (spec.metric.kind === "date_min" || spec.metric.kind === "date_max")) {
      issue("data mais antiga/recente não é agrupável na v1", "groupBy");
    }
  });

export type Filter = z.infer<typeof Filter>;
export type Metric = z.infer<typeof Metric>;
export type DateRange = z.infer<typeof DateRange>;
export type AnalysisSpec = z.infer<typeof AnalysisSpecV1>;
export type AnalysisSpecInput = z.input<typeof AnalysisSpecV1>;

export function parseAnalysisSpec(input: unknown) {
  return AnalysisSpecV1.safeParse(input);
}
