import type { AnalysisSpec, Metric } from "@/core/spec/analysis-spec";
import type { ColumnSchema, DatasetSchema } from "@/core/spec/dataset-schema";

/**
 * Formatação para LEITURA. Os resultados guardados continuam como texto decimal canônico;
 * aqui só se decide como mostrar (idioma, moeda, percentual). Nenhum número é recalculado.
 */
export type Locale = "pt-BR" | "en";
export type ValueKind = "number" | "integer" | "BRL" | "USD" | "percent" | "days" | "date";

/** "set/2026" em português, "Sep 2026" em inglês. */
const monthYear = (m: number, y: number | string, locale: Locale) => (locale === "en" ? `${MONTHS.en[m - 1]} ${y}` : `${MONTHS["pt-BR"][m - 1]}/${y}`);

const MONTHS: Record<Locale, string[]> = {
  "pt-BR": ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"],
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
};

/** Que tipo de número a métrica produz (define moeda, percentual, dias…). */
export function metricKind(metric: Metric, schema: DatasetSchema): ValueKind {
  const col = (name: string) => schema.columns.find((c) => c.name === name);
  switch (metric.kind) {
    case "count":
    case "distinct":
      return "integer";
    case "ratio":
      return "percent";
    case "avg_days_between":
      return "days";
    case "date_min":
    case "date_max":
      return "date";
    default: {
      const c = col(metric.col);
      if (c?.unit === "BRL" || c?.unit === "USD" || c?.unit === "percent") return c.unit;
      return c?.type === "integer" && metric.kind !== "avg" ? "integer" : "number";
    }
  }
}

function decimals(value: number, kind: ValueKind): number {
  if (kind === "integer") return 0;
  if (kind === "BRL" || kind === "USD") return 2;
  if (kind === "percent" || kind === "days") return 1;
  return Math.abs(value) >= 100 ? 1 : 2;
}

export function formatValue(value: string | null | undefined, kind: ValueKind, locale: Locale): string {
  if (value === null || value === undefined || value === "") return "—";
  if (kind === "date") return formatDate(value, locale);
  const n = Number(value);
  if (!Number.isFinite(n)) return value;
  const d = decimals(n, kind);
  if (kind === "BRL" || kind === "USD") {
    return new Intl.NumberFormat(locale, { style: "currency", currency: kind, minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
  }
  if (kind === "percent") return new Intl.NumberFormat(locale, { style: "percent", minimumFractionDigits: 0, maximumFractionDigits: d }).format(n);
  const text = new Intl.NumberFormat(locale, { maximumFractionDigits: d, minimumFractionDigits: 0 }).format(n);
  return kind === "days" ? (locale === "en" ? `${text} days` : `${text} dias`) : text;
}

/** Variação com sinal explícito ("+12,3%", "−R$ 1.234,00"). */
export function formatSigned(value: string | null | undefined, kind: ValueKind, locale: Locale): string {
  if (value === null || value === undefined) return "—";
  const n = Number(value);
  if (!Number.isFinite(n)) return value;
  const abs = formatValue(String(Math.abs(n)), kind, locale);
  return n > 0 ? `+${abs}` : n < 0 ? `−${abs}` : abs;
}

/** Valores compactos para eixos de gráfico ("1,2 mil", "1.2K"). */
export function formatCompact(n: number, kind: ValueKind, locale: Locale): string {
  if (kind === "percent") return new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 0 }).format(n);
  const text = new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 1 }).format(n);
  if (kind === "BRL") return `R$ ${text}`;
  if (kind === "USD") return `$${text}`;
  return text;
}

export function formatDate(iso: string, locale: Locale): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(iso);
  if (!m) return iso;
  const [, y, mo, d, hh, mm] = m;
  const date = locale === "en" ? `${mo}/${d}/${y}` : `${d}/${mo}/${y}`;
  return hh ? `${date} ${hh}:${mm}` : date;
}

/** Intervalo [from, to) legível: "set/2026", "2026", "01/09/2026 – 15/09/2026". */
export function formatRange(range: { from?: string; to?: string }, locale: Locale): string {
  const { from, to } = range;
  if (from && to) {
    const [fy, fm, fd] = from.split("-").map(Number) as [number, number, number];
    const [ty, tm, td] = to.split("-").map(Number) as [number, number, number];
    if (fd === 1 && td === 1) {
      const months = (ty - fy) * 12 + (tm - fm);
      if (months === 1) return monthYear(fm, fy, locale);
      if (months === 12 && fm === 1) return String(fy);
      if (months === 3 && (fm - 1) % 3 === 0) return locale === "en" ? `Q${(fm + 2) / 3} ${fy}` : `${(fm + 2) / 3}º tri/${fy}`;
      const last = new Date(Date.UTC(ty, tm - 1, 0));
      return `${monthYear(fm, fy, locale)} – ${monthYear(last.getUTCMonth() + 1, last.getUTCFullYear(), locale)}`;
    }
    const end = new Date(Date.UTC(ty, tm - 1, td - 1)).toISOString().slice(0, 10);
    return `${formatDate(from, locale)} – ${formatDate(end, locale)}`;
  }
  if (from) return locale === "en" ? `since ${formatDate(from, locale)}` : `desde ${formatDate(from, locale)}`;
  return locale === "en" ? `before ${formatDate(to!, locale)}` : `antes de ${formatDate(to!, locale)}`;
}

/** Chave de grupo legível: meses, trimestres, sim/não, datas. */
export function formatKey(key: string | null, column: ColumnSchema | undefined, bucket: "month" | "quarter" | "year" | undefined, locale: Locale): string {
  if (key === null) return locale === "en" ? "(empty)" : "(vazio)";
  if (bucket === "month") {
    const [y, m] = key.split("-");
    return Number(m) >= 1 && Number(m) <= 12 ? monthYear(Number(m), y!, locale) : key;
  }
  if (bucket === "quarter") {
    const [y, q] = key.split("-T");
    return locale === "en" ? `Q${q} ${y}` : `${q}º tri/${y}`;
  }
  if (column?.type === "boolean") return key === "true" ? (locale === "en" ? "yes" : "sim") : key === "false" ? (locale === "en" ? "no" : "não") : key;
  if (column?.type === "date" || column?.type === "datetime") return formatDate(key, locale);
  return key;
}

/** A coluna de agrupamento e o tipo de número de uma análise, para quem desenha o resultado. */
export function resultContext(spec: AnalysisSpec, schema: DatasetSchema) {
  return {
    kind: metricKind(spec.metric, schema),
    groupColumn: spec.groupBy ? schema.columns.find((c) => c.name === spec.groupBy!.col) : undefined,
    bucket: spec.groupBy?.bucket,
  };
}
