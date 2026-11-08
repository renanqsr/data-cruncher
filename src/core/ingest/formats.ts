import type { ColumnType } from "@/core/spec/dataset-schema";

/**
 * Formatos reconhecidos. O perfil (SQL, arquivo inteiro) conta quantos valores de cada coluna
 * casam com cada padrão; `decide()` (puro) escolhe o tipo; `castExpr()` gera o SQL que converte.
 * Regras: valor "vazio" inclui tokens de planilha (-, N/A, #N/D...). Um tipo só é escolhido se
 * pelo menos 98% dos valores preenchidos casarem; senão a coluna fica texto.
 */

export const NULL_TOKENS = ["", "-", "--", "n/a", "na", "n.d.", "#n/d", "#n/a", "#div/0!", "#valor!", "#value!", "#ref!", "null", "nulo", "none"];
export const MATCH_THRESHOLD = 0.98;

const TRUE_TOKENS = ["sim", "s", "verdadeiro", "v", "true", "yes", "y"];
const FALSE_TOKENS = ["não", "nao", "n", "falso", "f", "false", "no"];

export type NumberLocale = "br" | "us";
export type DateOrder = "dmy" | "mdy" | "ymd";

export interface ColumnStats {
  name: string;
  nonNull: number;
  distinct: number;
  leadingZero: number;
  boolean: number;
  /** Valores cujo "núcleo" (sem R$, $, %, parênteses, sinal) é inteiro simples. */
  intPlain: number;
  brOk: number;
  usOk: number;
  /** Têm separador decimal no formato BR (vírgula) / US (ponto). */
  brDecimal: number;
  usDecimal: number;
  brl: number;
  usd: number;
  percent: number;
  maxDecimalsBr: number;
  maxDecimalsUs: number;
  dateSlash: number;
  datetimeSlash: number;
  slashFirstMax: number;
  slashSecondMax: number;
  slashFourDigitYear: number;
  dateIso: number;
  datetimeIso: number;
}

export interface ParseHints {
  /** Idioma do arquivo/tela: desempata formatos ambíguos. */
  locale: "pt-BR" | "en";
  delimiter?: string;
}

export interface ColumnDecision {
  name: string;
  type: ColumnType;
  /** Rótulo legível do formato de origem, mostrado em "De onde veio". */
  sourceFormat?: string;
  unit?: "BRL" | "USD" | "percent";
  numberLocale?: NumberLocale;
  scale?: number;
  dateOrder?: DateOrder;
  twoDigitYear?: boolean;
  /** A decisão dependeu de um palpite: a tela de revisão pede confirmação. */
  ambiguous: boolean;
  /** Fração dos valores preenchidos que casou com o formato escolhido. */
  matchRatio: number;
}

// ---------------------------------------------------------------------------
// SQL do perfil
// ---------------------------------------------------------------------------
export const quoteIdent = (name: string) => `"${name.replace(/"/g, '""')}"`;
const sqlString = (s: string) => `'${s.replace(/'/g, "''")}'`;
const list = (items: string[]) => items.map(sqlString).join(", ");

/** Expressão do valor "limpo" (aparado, com tokens de vazio virando NULL). */
export function cleanExpr(col: string) {
  const c = quoteIdent(col);
  return `CASE WHEN lower(trim(${c})) IN (${list(NULL_TOKENS)}) THEN NULL ELSE trim(${c}) END`;
}

/** Núcleo numérico: sem R$, $, %, espaços, parênteses e sinal. */
function coreExpr(v: string) {
  return `regexp_replace(${v}, '^[-+(]+|[)\\-]+$|R\\$|\\$|%|\\s', '', 'g')`;
}

const RE = {
  intPlain: String.raw`\d+`,
  br: String.raw`(\d{1,3}(\.\d{3})+|\d+)(,\d+)?`,
  us: String.raw`(\d{1,3}(,\d{3})+|\d+)(\.\d+)?`,
  brDec: String.raw`.*,\d+`,
  usDec: String.raw`.*\.\d+`,
  dateSlash: String.raw`\d{1,2}/\d{1,2}/(\d{2}|\d{4})`,
  datetimeSlash: String.raw`\d{1,2}/\d{1,2}/(\d{2}|\d{4})[ T]\d{1,2}:\d{2}(:\d{2})?`,
  dateIso: String.raw`\d{4}-\d{2}-\d{2}`,
  datetimeIso: String.raw`\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?`,
};

const m = (v: string, re: string) => `regexp_full_match(${v}, ${sqlString(re)})`;

/** Uma consulta que devolve, numa linha, as contagens de todas as colunas. */
export function buildProfileSql(table: string, columns: string[]): string {
  const parts = columns.flatMap((name, i) => {
    const v = `v${i}`;
    const core = `c${i}`;
    const p = (k: string) => `"${i}__${k}"`;
    return [
      `count(${v}) AS ${p("nonNull")}`,
      `approx_count_distinct(${v}) AS ${p("distinct")}`,
      `count(*) FILTER (WHERE ${m(v, String.raw`0\d+`)}) AS ${p("leadingZero")}`,
      `count(*) FILTER (WHERE lower(${v}) IN (${list([...TRUE_TOKENS, ...FALSE_TOKENS])})) AS ${p("boolean")}`,
      `count(*) FILTER (WHERE ${m(core, RE.intPlain)}) AS ${p("intPlain")}`,
      `count(*) FILTER (WHERE ${m(core, RE.br)}) AS ${p("brOk")}`,
      `count(*) FILTER (WHERE ${m(core, RE.us)}) AS ${p("usOk")}`,
      `count(*) FILTER (WHERE ${m(core, RE.br)} AND ${m(core, RE.brDec)}) AS ${p("brDecimal")}`,
      `count(*) FILTER (WHERE ${m(core, RE.us)} AND ${m(core, RE.usDec)}) AS ${p("usDecimal")}`,
      `count(*) FILTER (WHERE contains(${v}, 'R$')) AS ${p("brl")}`,
      `count(*) FILTER (WHERE NOT contains(${v}, 'R$') AND contains(${v}, '$')) AS ${p("usd")}`,
      `count(*) FILTER (WHERE ends_with(${v}, '%')) AS ${p("percent")}`,
      `coalesce(max(length(regexp_extract(${core}, ',(\\d+)$', 1))), 0) AS ${p("maxDecimalsBr")}`,
      `coalesce(max(length(regexp_extract(${core}, '\\.(\\d+)$', 1))), 0) AS ${p("maxDecimalsUs")}`,
      `count(*) FILTER (WHERE ${m(v, RE.dateSlash)}) AS ${p("dateSlash")}`,
      `count(*) FILTER (WHERE ${m(v, RE.datetimeSlash)}) AS ${p("datetimeSlash")}`,
      `coalesce(max(TRY_CAST(regexp_extract(${v}, '^(\\d{1,2})/', 1) AS INTEGER)), 0) AS ${p("slashFirstMax")}`,
      `coalesce(max(TRY_CAST(regexp_extract(${v}, '^\\d{1,2}/(\\d{1,2})/', 1) AS INTEGER)), 0) AS ${p("slashSecondMax")}`,
      `count(*) FILTER (WHERE ${m(v, String.raw`\d{1,2}/\d{1,2}/\d{4}.*`)}) AS ${p("slashFourDigitYear")}`,
      `count(*) FILTER (WHERE ${m(v, RE.dateIso)}) AS ${p("dateIso")}`,
      `count(*) FILTER (WHERE ${m(v, RE.datetimeIso)}) AS ${p("datetimeIso")}`,
    ];
  });
  const cleaned = columns.map((name, i) => `${cleanExpr(name)} AS v${i}, ${coreExpr(cleanExpr(name))} AS c${i}`).join(",\n  ");
  return `WITH t AS (SELECT\n  ${cleaned}\nFROM ${quoteIdent(table)})\nSELECT ${parts.join(",\n  ")} FROM t`;
}

const STAT_KEYS = [
  "nonNull", "distinct", "leadingZero", "boolean", "intPlain", "brOk", "usOk", "brDecimal", "usDecimal", "brl", "usd",
  "percent", "maxDecimalsBr", "maxDecimalsUs", "dateSlash", "datetimeSlash", "slashFirstMax", "slashSecondMax",
  "slashFourDigitYear", "dateIso", "datetimeIso",
] as const satisfies ReadonlyArray<keyof ColumnStats>;

export function parseProfileRow(row: Record<string, unknown>, columns: string[]): ColumnStats[] {
  return columns.map((name, i) => {
    const stats = { name } as ColumnStats;
    for (const key of STAT_KEYS) stats[key] = Number(row[`${i}__${key}`] ?? 0);
    return stats;
  });
}

// ---------------------------------------------------------------------------
// Decisão (pura)
// ---------------------------------------------------------------------------
const NUMBER_LABEL: Record<NumberLocale, { int: string; dec: string }> = {
  br: { int: "1.234", dec: "1.234,56" },
  us: { int: "1,234", dec: "1,234.56" },
};

export function decide(s: ColumnStats, hints: ParseHints): ColumnDecision {
  const base = { name: s.name, ambiguous: false };
  if (s.nonNull === 0) return { ...base, type: "text", matchRatio: 1 };
  const r = (n: number) => n / s.nonNull;

  if (r(s.boolean) >= MATCH_THRESHOLD && s.distinct <= 4) {
    return { ...base, type: "boolean", sourceFormat: hints.locale === "en" ? "yes/no" : "sim/não", matchRatio: r(s.boolean) };
  }

  // Zeros à esquerda (CEP, códigos) indicam identificador: continua texto.
  const looksLikeCode = s.leadingZero > 0 && r(s.leadingZero) > 0.01;

  const brOk = r(s.brOk) >= MATCH_THRESHOLD;
  const usOk = r(s.usOk) >= MATCH_THRESHOLD;
  if (!looksLikeCode && (brOk || usOk)) {
    let locale: NumberLocale;
    let ambiguous = false;
    if (brOk && !usOk) locale = "br";
    else if (usOk && !brOk) locale = "us";
    else {
      // Todos os valores servem nos dois formatos (ex.: só inteiros, ou "1.234" sem casas).
      locale = hints.delimiter === ";" || hints.locale === "pt-BR" ? "br" : "us";
      ambiguous = s.intPlain < s.nonNull && (locale === "br" ? s.brDecimal + s.usDecimal > 0 : true);
      if (s.intPlain === s.nonNull) ambiguous = false;
    }
    const decimals = locale === "br" ? s.brDecimal : s.usDecimal;
    const isPercent = r(s.percent) >= MATCH_THRESHOLD;
    const isMoney = r(locale === "br" ? s.brl : s.usd) >= 0.5;
    const unit = isPercent ? "percent" : isMoney ? (locale === "br" ? "BRL" : "USD") : undefined;
    const matchRatio = r(locale === "br" ? s.brOk : s.usOk);
    if (decimals === 0 && !isPercent) {
      return { ...base, ambiguous, type: "integer", numberLocale: locale, unit, sourceFormat: unit === "BRL" ? "R$ 1.234" : NUMBER_LABEL[locale].int, matchRatio };
    }
    const scale = Math.min(6, Math.max(locale === "br" ? s.maxDecimalsBr : s.maxDecimalsUs, isPercent ? 2 : 0) + (isPercent ? 2 : 0));
    const label = unit === "BRL" ? "R$ 1.234,56" : unit === "USD" ? "$1,234.56" : unit === "percent" ? (locale === "br" ? "12,5%" : "12.5%") : NUMBER_LABEL[locale].dec;
    return { ...base, ambiguous, type: "decimal", numberLocale: locale, unit, scale, sourceFormat: label, matchRatio };
  }

  const slashOrder = (): { order: DateOrder; ambiguous: boolean } => {
    if (s.slashFirstMax > 12) return { order: "dmy", ambiguous: false };
    if (s.slashSecondMax > 12) return { order: "mdy", ambiguous: false };
    return { order: hints.locale === "en" ? "mdy" : "dmy", ambiguous: true };
  };
  if (r(s.datetimeSlash) >= MATCH_THRESHOLD) {
    const { order, ambiguous } = slashOrder();
    return { ...base, type: "datetime", dateOrder: order, ambiguous, twoDigitYear: s.slashFourDigitYear === 0, sourceFormat: order === "dmy" ? "dd/mm/aaaa hh:mm" : "MM/DD/YYYY hh:mm", matchRatio: r(s.datetimeSlash) };
  }
  if (r(s.dateSlash) >= MATCH_THRESHOLD) {
    const { order, ambiguous } = slashOrder();
    return { ...base, type: "date", dateOrder: order, ambiguous, twoDigitYear: s.slashFourDigitYear === 0, sourceFormat: order === "dmy" ? "dd/mm/aaaa" : "MM/DD/YYYY", matchRatio: r(s.dateSlash) };
  }
  if (r(s.dateIso) >= MATCH_THRESHOLD) return { ...base, type: "date", dateOrder: "ymd", sourceFormat: "aaaa-mm-dd", matchRatio: r(s.dateIso) };
  if (r(s.datetimeIso + s.dateIso) >= MATCH_THRESHOLD && s.datetimeIso > 0) {
    return { ...base, type: "datetime", dateOrder: "ymd", sourceFormat: "aaaa-mm-ddThh:mm", matchRatio: r(s.datetimeIso + s.dateIso) };
  }
  return { ...base, type: "text", matchRatio: 1 };
}

// ---------------------------------------------------------------------------
// SQL de normalização (por coluna)
// ---------------------------------------------------------------------------
export function castExpr(d: ColumnDecision): string {
  const v = cleanExpr(d.name);
  switch (d.type) {
    case "boolean":
      return `CASE WHEN lower(${v}) IN (${list(TRUE_TOKENS)}) THEN true WHEN lower(${v}) IN (${list(FALSE_TOKENS)}) THEN false END`;
    case "integer":
    case "decimal": {
      const negative = `(starts_with(${v}, '-') OR starts_with(${v}, '(') OR ends_with(${v}, '-') OR contains(${v}, '-R$') OR contains(${v}, 'R$ -') OR contains(${v}, 'R$-'))`;
      let core = coreExpr(v);
      core = d.numberLocale === "br" ? `replace(replace(${core}, '.', ''), ',', '.')` : `replace(${core}, ',', '')`;
      const signed = `CASE WHEN ${negative} THEN '-' || ${core} ELSE ${core} END`;
      if (d.type === "integer") return `TRY_CAST(${signed} AS BIGINT)`;
      const scale = d.scale ?? 2;
      const num = `TRY_CAST(${signed} AS DECIMAL(38, ${Math.max(0, scale - (d.unit === "percent" ? 2 : 0))}))`;
      return d.unit === "percent" ? `CAST(${num} / 100 AS DECIMAL(38, ${scale}))` : num;
    }
    case "date": {
      if (d.dateOrder === "ymd") return `TRY_CAST(${v} AS DATE)`;
      const y = d.twoDigitYear ? "%y" : "%Y";
      const fmt = d.dateOrder === "mdy" ? `%m/%d/${y}` : `%d/%m/${y}`;
      return `CAST(try_strptime(${v}, '${fmt}') AS DATE)`;
    }
    case "datetime": {
      if (d.dateOrder === "ymd") return `TRY_CAST(replace(${v}, 'T', ' ') AS TIMESTAMP)`;
      const y = d.twoDigitYear ? "%y" : "%Y";
      const dm = d.dateOrder === "mdy" ? `%m/%d/${y}` : `%d/%m/${y}`;
      return `try_strptime(replace(${v}, 'T', ' '), ['${dm} %H:%M:%S', '${dm} %H:%M'])`;
    }
    default:
      return v;
  }
}
