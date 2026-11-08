import { describe, expect, it } from "vitest";
import { parseAnalysisSpec } from "@/core/spec/analysis-spec";

const ok = (spec: unknown) => expect(parseAnalysisSpec(spec).success).toBe(true);
const bad = (spec: unknown) => expect(parseAnalysisSpec(spec).success).toBe(false);

describe("AnalysisSpec v1", () => {
  it("aceita as formas principais", () => {
    ok({ v: 1, metric: { kind: "count" } });
    ok({ v: 1, metric: { kind: "sum", col: "valor" }, groupBy: { col: "regiao" }, limit: 5 });
    ok({ v: 1, metric: { kind: "sum", col: "valor" }, groupBy: { col: "data_pedido", bucket: "month" } });
    ok({ v: 1, metric: { kind: "ratio", of: "rows", numerator: [{ col: "status", op: "eq", value: "cancelado" }] }, groupBy: { col: "vendedor" } });
    ok({ v: 1, metric: { kind: "sum", col: "valor" }, groupBy: { col: "regiao" }, shareOfTotal: true });
    ok({ v: 1, metric: { kind: "sum", col: "valor" }, groupBy: { col: "vendedor" }, having: { op: "gt", value: 5000 } });
    ok({ v: 1, metric: { kind: "avg_days_between", start: "data_pedido", end: "data_entrega" }, filters: [{ col: "regiao", op: "eq", value: "Nordeste" }] });
    ok({
      v: 1,
      metric: { kind: "sum", col: "valor" },
      compare: { kind: "periods", col: "data_pedido", base: { from: "2026-08-01", to: "2026-09-01" }, current: { from: "2026-09-01", to: "2026-10-01" } },
      explain: { dimensions: [] },
    });
    ok({ v: 1, metric: { kind: "count" }, compare: { kind: "versions", base: "previous" } });
  });

  it("recusa combinações sem sentido", () => {
    bad({ v: 1, metric: { kind: "sum", col: "valor" }, limit: 5 }); // top N sem agrupamento
    bad({ v: 1, metric: { kind: "avg", col: "valor" }, groupBy: { col: "regiao" }, shareOfTotal: true }); // participação de média
    bad({ v: 1, metric: { kind: "sum", col: "valor" }, explain: { dimensions: [] } }); // explicar sem comparar
    bad({ v: 1, metric: { kind: "count" }, having: { op: "gt", value: 1 } }); // having sem grupo
    bad({ v: 1, metric: { kind: "ratio", of: "rows", numerator: [] } }); // proporção sem numerador
    bad({ v: 1, metric: { kind: "count" }, filters: Array(6).fill({ col: "a", op: "is_null" }) }); // > 5 filtros
    bad({ v: 1, metric: { kind: "count" }, filters: [{ col: "d", op: "date_range", range: { from: "2026-09-01", to: "2026-08-01" } }] });
    bad({ v: 2, metric: { kind: "count" } });
  });
});
