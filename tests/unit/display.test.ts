import { describe, expect, it } from "vitest";
import { canonicalJson } from "@/core/format/canonical";
import { formatKey, formatRange, formatSigned, formatValue } from "@/core/format/display";
import { barPath, horizontalBars, niceTicks, timeColumns } from "@/core/report/chart-geometry";

const nb = (s: string) => s.replace(/ /g, " ");

describe("formatação para leitura", () => {
  it("moeda, percentual e dias nos dois idiomas", () => {
    expect(nb(formatValue("1234.5", "BRL", "pt-BR"))).toBe("R$ 1.234,50");
    expect(formatValue("1234.5", "USD", "en")).toBe("$1,234.50");
    expect(nb(formatValue("0.479", "percent", "pt-BR"))).toBe("47,9%");
    expect(formatValue("3.25", "days", "en")).toBe("3.3 days");
    expect(formatValue(null, "number", "pt-BR")).toBe("—");
  });

  it("variação com sinal explícito", () => {
    expect(nb(formatSigned("-0.142", "percent", "pt-BR"))).toBe("−14,2%");
    expect(formatSigned("12", "integer", "en")).toBe("+12");
  });

  it("períodos com fim exclusivo viram rótulos legíveis", () => {
    expect(formatRange({ from: "2026-09-01", to: "2026-10-01" }, "pt-BR")).toBe("set/2026");
    expect(formatRange({ from: "2026-01-01", to: "2027-01-01" }, "en")).toBe("2026");
    expect(formatRange({ from: "2026-07-01", to: "2026-10-01" }, "pt-BR")).toBe("3º tri/2026");
    expect(formatRange({ from: "2026-09-01", to: "2026-09-16" }, "pt-BR")).toBe("01/09/2026 – 15/09/2026");
  });

  it("chaves de grupo: meses, trimestres, sim/não", () => {
    expect(formatKey("2026-09", undefined, "month", "en")).toBe("Sep/2026");
    expect(formatKey("2026-T3", undefined, "quarter", "pt-BR")).toBe("3º tri/2026");
    expect(formatKey("true", { name: "x", type: "boolean", nullCount: 0, distinctCount: 2 }, undefined, "pt-BR")).toBe("sim");
    expect(formatKey(null, undefined, undefined, "pt-BR")).toBe("(vazio)");
  });

  it("JSON canônico não depende da ordem das chaves", () => {
    expect(canonicalJson({ b: 1, a: [{ d: 2, c: null }] })).toBe(canonicalJson({ a: [{ c: null, d: 2 }], b: 1 }));
  });
});

describe("geometria dos gráficos", () => {
  it("marcas redondas cobrem o intervalo e incluem o zero", () => {
    expect(niceTicks(0, 97)).toEqual([0, 25, 50, 75, 100]);
    const t = niceTicks(-30, 70);
    expect(t[0]).toBeLessThanOrEqual(-30);
    expect(t).toContain(0);
  });

  it("barras respeitam 24px de espessura e crescem a partir do zero", () => {
    const geo = horizontalBars(
      [
        { label: "Sul", value: -50 },
        { label: "Norte", value: 100 },
      ],
      { width: 600, labelWidth: 120, valueWidth: 80, row: 40 },
    );
    expect(geo.hasNegative).toBe(true);
    expect(geo.bars[0]!.sign).toBe(-1);
    expect(geo.bars[0]!.valueAnchor).toBe("end");
    // Só negativos: o texto do valor nunca invade a coluna de rótulos.
    const neg = horizontalBars(
      [
        { label: "Informática", value: -16725 },
        { label: "Móveis", value: -2913 },
      ],
      { width: 600, labelWidth: 120, valueWidth: 90 },
    );
    for (const b of neg.bars) expect(b.valueX - 90).toBeGreaterThanOrEqual(120);
    const cols = timeColumns(Array.from({ length: 3 }, (_, i) => ({ label: String(i), value: i * 10 })), { width: 900, height: 240 });
    for (const c of cols.columns) expect(c.hit.w).toBeGreaterThan(0);
    expect(barPath(0, 0, 0, 10, "right")).toBe("");
  });
});
