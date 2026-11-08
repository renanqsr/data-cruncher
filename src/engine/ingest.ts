import type { ColumnSchema, DatasetSchema } from "@/core/spec/dataset-schema";
import { buildProfileSql, castExpr, cleanExpr, decide, parseProfileRow, quoteIdent, type ColumnDecision, type ParseHints } from "@/core/ingest/formats";
import { detectHeaderRow } from "@/core/ingest/header";
import type { DuckRunner } from "./runner";

export const PARSER_VERSION = "dc-ingest-1";
const MAX_COLUMNS = 500;
const PREVIEW_ROWS = 50;
const TOP_VALUES = 50;

export interface QualityIssue {
  code: "empty_column" | "invalid_values" | "untrimmed" | "case_variants" | "duplicate_rows" | "duplicate_header" | "blank_header" | "reverted_to_text";
  column?: string;
  count: number;
  examples?: string[];
}

export interface IngestResult {
  rowCount: number;
  columnCount: number;
  decisions: ColumnDecision[];
  schema: DatasetSchema;
  quality: { issues: QualityIssue[] };
  preview: { columns: string[]; rows: Array<Array<string | null>> };
  parseSettings: {
    delimiter: string;
    skipRows: number;
    decisions: ColumnDecision[];
    normalizeSql: string;
  };
  parquet: Uint8Array;
}

export class IngestError extends Error {
  constructor(public code: "empty_file" | "too_many_columns" | "unreadable" | "no_rows") {
    super(code);
  }
}

const sqlString = (s: string) => `'${s.replace(/'/g, "''")}'`;
const num = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));

/**
 * Lê um CSV (já decodificado em texto), decide o formato de cada coluna sobre o arquivo INTEIRO,
 * normaliza para tipos de verdade e grava Parquet. Mesmo código no navegador e nos testes.
 * `overrides` permite à pessoa corrigir decisões ambíguas na tela de revisão.
 */
export async function ingestCsvText(
  runner: DuckRunner,
  input: { text: string; datasetName: string; hints: ParseHints; declaredDelimiter?: string; overrides?: Record<string, Partial<ColumnDecision>> },
): Promise<IngestResult> {
  if (!input.text.trim()) throw new IngestError("empty_file");
  const file = `src_${crypto.randomUUID().slice(0, 8)}.csv`;
  const out = `norm_${crypto.randomUUID().slice(0, 8)}.parquet`;
  await runner.registerText(file, input.text);
  try {
    // 1. Estrutura: delimitador e linhas de título acima do cabeçalho.
    let delimiter = input.declaredDelimiter;
    let skipRows = 0;
    try {
      const sniff = (await runner.query(`SELECT "Delimiter" AS d, "SkipRows" AS s FROM sniff_csv(${sqlString(file)}, all_varchar = true, sample_size = 20480)`))[0];
      delimiter = delimiter ?? String(sniff?.d ?? ",");
      skipRows = num(sniff?.s);
    } catch {
      delimiter = delimiter ?? ",";
    }
    // O sniffer não reconhece linhas de título de ERP; a detecção própria complementa.
    skipRows = Math.max(skipRows, detectHeaderRow(input.text, delimiter));
    if (skipRows > 0) {
      // Com linhas puladas, o sniffer pode ter escolhido o delimitador pela linha de título.
      const sample = input.text.split(/\r?\n/).slice(skipRows, skipRows + 20).join("\n");
      const candidates = [";", ",", "\t", "|"].map((d) => ({ d, n: sample.split(d).length }));
      if (!input.declaredDelimiter) delimiter = candidates.sort((a, b) => b.n - a.n)[0]!.d;
    }
    const hints: ParseHints = { ...input.hints, delimiter };

    // 2. Tudo como texto (nenhuma conversão escondida do DuckDB).
    await runner.query(
      `CREATE OR REPLACE TEMP TABLE raw AS SELECT * FROM read_csv(${sqlString(file)}, delim = ${sqlString(delimiter)}, header = true, skip = ${skipRows}, all_varchar = true, null_padding = true, strict_mode = false, parallel = false)`,
    );
    const columns = (await runner.query(`SELECT column_name AS c FROM (DESCRIBE raw)`)).map((r) => String(r.c));
    if (columns.length > MAX_COLUMNS) throw new IngestError("too_many_columns");
    const rowCount = num((await runner.query(`SELECT count(*) AS n FROM raw`))[0]?.n);
    if (rowCount === 0) throw new IngestError("no_rows");

    const issues: QualityIssue[] = [];
    for (const c of columns) {
      if (/^column\d+$/i.test(c)) issues.push({ code: "blank_header", column: c, count: 1 });
      if (/_\d+$/.test(c) && columns.includes(c.replace(/_\d+$/, ""))) issues.push({ code: "duplicate_header", column: c, count: 1 });
    }

    // 3. Perfil do arquivo inteiro → decisão por coluna (com correções da pessoa).
    const profile = (await runner.query(buildProfileSql("raw", columns)))[0] ?? {};
    const stats = parseProfileRow(profile, columns);
    let decisions = stats.map((s) => {
      const d = decide(s, hints);
      const o = input.overrides?.[s.name];
      return o ? { ...d, ...o, ambiguous: false } : d;
    });

    // 4. Normaliza; colunas com mais de 2% de valores que não converteram voltam a ser texto.
    const buildTyped = async () => {
      const select = decisions.map((d) => `${castExpr(d)} AS ${quoteIdent(d.name)}`).join(", ");
      const sql = `CREATE OR REPLACE TEMP TABLE typed AS SELECT ${select} FROM raw`;
      await runner.query(sql);
      return sql;
    };
    let normalizeSql = await buildTyped();
    const typedCols = decisions.filter((d) => d.type !== "text");
    if (typedCols.length) {
      // Compara quantos valores estavam preenchidos antes e depois da conversão.
      const counts = (await runner.query(
        `SELECT ${typedCols.map((d, i) => `(SELECT count(${cleanExpr(d.name)}) FROM raw) AS "s${i}", (SELECT count(${quoteIdent(d.name)}) FROM typed) AS "t${i}"`).join(", ")}`,
      ))[0] ?? {};
      let reverted = false;
      typedCols.forEach((d, i) => {
        const source = num(counts[`s${i}`]);
        const typed = num(counts[`t${i}`]);
        const invalid = source - typed;
        if (source > 0 && invalid / source > 0.02) {
          issues.push({ code: "reverted_to_text", column: d.name, count: invalid });
          decisions = decisions.map((x) => (x.name === d.name ? { name: x.name, type: "text", ambiguous: true, matchRatio: typed / source } : x));
          reverted = true;
        } else if (invalid > 0) {
          issues.push({ code: "invalid_values", column: d.name, count: invalid });
        }
      });
      if (reverted) normalizeSql = await buildTyped();
    }

    // 5. Esquema com estatísticas do arquivo inteiro (vazios, distintos, mínimo/máximo, mais frequentes).
    const statParts = decisions.map((d, i) => {
      const c = quoteIdent(d.name);
      const minmax = ["integer", "decimal", "date", "datetime"].includes(d.type)
        ? `CAST(min(${c}) AS VARCHAR) AS "min${i}", CAST(max(${c}) AS VARCHAR) AS "max${i}"`
        : `NULL AS "min${i}", NULL AS "max${i}"`;
      return `count(*) - count(${c}) AS "null${i}", count(DISTINCT ${c}) AS "dist${i}", ${minmax}`;
    });
    const statRow = (await runner.query(`SELECT ${statParts.join(", ")} FROM typed`))[0] ?? {};
    const schemaColumns: ColumnSchema[] = [];
    for (const [i, d] of decisions.entries()) {
      const col: ColumnSchema = {
        name: d.name,
        type: d.type,
        nullCount: num(statRow[`null${i}`]),
        distinctCount: num(statRow[`dist${i}`]),
        ...(d.sourceFormat ? { sourceFormat: d.sourceFormat } : {}),
        ...(d.unit ? { unit: d.unit } : {}),
      };
      if (statRow[`min${i}`] != null) col.min = String(statRow[`min${i}`]);
      if (statRow[`max${i}`] != null) col.max = String(statRow[`max${i}`]);
      if ((d.type === "text" || d.type === "boolean") && col.distinctCount > 0) {
        const top = await runner.query(
          `SELECT ${quoteIdent(d.name)} AS v, count(*) AS n FROM typed WHERE ${quoteIdent(d.name)} IS NOT NULL GROUP BY 1 ORDER BY n DESC, v LIMIT ${TOP_VALUES}`,
        );
        col.topValues = top.map((r) => ({ value: d.type === "boolean" ? Boolean(r.v) : String(r.v), count: num(r.n) }));
      }
      if (col.nullCount === rowCount) issues.push({ code: "empty_column", column: d.name, count: rowCount });
      schemaColumns.push(col);
    }

    // 6. Qualidade: espaços nas pontas, variações de maiúsculas, linhas duplicadas.
    for (const d of decisions.filter((x) => x.type === "text")) {
      const c = quoteIdent(d.name);
      const q = (await runner.query(
        `SELECT (SELECT count(*) FROM raw WHERE ${c} <> trim(${c})) AS untrimmed,
                (SELECT count(*) FROM (SELECT lower(${c}) k FROM typed WHERE ${c} IS NOT NULL GROUP BY 1 HAVING count(DISTINCT ${c}) > 1)) AS variants`,
      ))[0] ?? {};
      if (num(q.untrimmed) > 0) issues.push({ code: "untrimmed", column: d.name, count: num(q.untrimmed) });
      if (num(q.variants) > 0) {
        const ex = await runner.query(
          `SELECT string_agg(DISTINCT ${c}, ' / ') AS e FROM typed WHERE lower(${c}) IN (SELECT lower(${c}) FROM typed WHERE ${c} IS NOT NULL GROUP BY 1 HAVING count(DISTINCT ${c}) > 1) GROUP BY lower(${c}) LIMIT 3`,
        );
        issues.push({ code: "case_variants", column: d.name, count: num(q.variants), examples: ex.map((r) => String(r.e)) });
      }
    }
    const dup = num((await runner.query(`SELECT count(*) - (SELECT count(*) FROM (SELECT DISTINCT * FROM raw)) AS d FROM raw`))[0]?.d);
    if (dup > 0) issues.push({ code: "duplicate_rows", count: dup });

    // 7. Prévia e Parquet.
    const previewRows = await runner.query(
      `SELECT ${decisions.map((d) => `CAST(${quoteIdent(d.name)} AS VARCHAR) AS ${quoteIdent(d.name)}`).join(", ")} FROM typed LIMIT ${PREVIEW_ROWS}`,
    );
    await runner.query(`COPY typed TO ${sqlString(out)} (FORMAT parquet, COMPRESSION zstd)`);
    const parquet = await runner.readFile(out);

    return {
      rowCount,
      columnCount: columns.length,
      decisions,
      schema: { datasetName: input.datasetName, locale: input.hints.locale, rowCount, columns: schemaColumns },
      quality: { issues },
      preview: { columns, rows: previewRows.map((r) => columns.map((c) => (r[c] == null ? null : String(r[c])))) },
      parseSettings: { delimiter, skipRows, decisions, normalizeSql },
      parquet,
    };
  } finally {
    await runner.query("DROP TABLE IF EXISTS raw; DROP TABLE IF EXISTS typed;").catch(() => undefined);
    await runner.dropFile(file);
    await runner.dropFile(out);
  }
}
