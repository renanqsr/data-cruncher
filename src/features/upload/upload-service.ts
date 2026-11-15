import { decodeBytes, sha256Hex, type SourceEncoding } from "@/core/ingest/decode";
import type { ColumnDecision } from "@/core/ingest/formats";
import type { Workbook } from "@/core/ingest/xlsx";
import { rpc, RpcError } from "@/data/rpc";
import { getBrowserSupabase } from "@/data/supabase/browser";
import { getBrowserRunner } from "@/engine/browser-runner";
import { putCached } from "@/engine/cache";
import { DUCKDB_CORE, DUCKDB_WASM_PACKAGE } from "@/engine/duckdb-version";
import { ingestCsvText, PARSER_VERSION, type IngestResult } from "@/engine/ingest";

export const MAX_CSV_BYTES = 25 * 1024 * 1024;
export const MAX_XLSX_BYTES = 10 * 1024 * 1024;

export class UploadError extends Error {
  constructor(public code: "unsupported_type" | "file_too_large" | "empty_file" | "too_many_columns" | "no_rows" | "unreadable" | "upload_failed") {
    super(code);
  }
}

export interface PreparedFile {
  file: { name: string; size: number; format: "csv" | "xlsx"; type: string };
  bytes: Uint8Array;
  sha256: string;
  encoding: SourceEncoding | "xlsx";
  /** Abas do .xlsx (a pessoa escolhe quando há mais de uma). */
  sheets?: string[];
  sheet?: string;
  workbook?: Workbook;
  csvText: string;
  declaredDelimiter?: string;
  possibleMojibake: boolean;
}

export async function readFile(file: File, sheet?: string, maxCsv = MAX_CSV_BYTES, maxXlsx = MAX_XLSX_BYTES): Promise<PreparedFile> {
  const lower = file.name.toLowerCase();
  const format = lower.endsWith(".xlsx") ? "xlsx" : lower.endsWith(".csv") || lower.endsWith(".txt") || lower.endsWith(".tsv") ? "csv" : null;
  if (!format) throw new UploadError("unsupported_type");
  if (file.size === 0) throw new UploadError("empty_file");
  if (file.size > (format === "xlsx" ? maxXlsx : maxCsv)) throw new UploadError("file_too_large");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const sha256 = await sha256Hex(bytes);
  const meta = { name: file.name, size: file.size, format, type: file.type || (format === "xlsx" ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" : "text/csv") } as const;
  if (format === "xlsx") {
    // O leitor de Excel (~360 KB) só baixa quando alguém envia um .xlsx.
    const { readWorkbook, sheetToCsv } = await import("@/core/ingest/xlsx");
    let workbook: Workbook;
    try {
      workbook = readWorkbook(bytes);
    } catch (error) {
      console.error("readWorkbook", error);
      throw new UploadError("unreadable");
    }
    const chosen = sheet && workbook.sheets.includes(sheet) ? sheet : workbook.sheets[0]!;
    return { file: meta, bytes, sha256, encoding: "xlsx", sheets: workbook.sheets, sheet: chosen, workbook, csvText: sheetToCsv(workbook, chosen), possibleMojibake: false };
  }
  const decoded = decodeBytes(bytes);
  return { file: meta, bytes, sha256, encoding: decoded.encoding, csvText: decoded.text, declaredDelimiter: decoded.declaredDelimiter, possibleMojibake: decoded.possibleMojibake };
}

/** Perfil + normalização no navegador. Pode ser chamado de novo com correções da revisão. */
export async function analyzeFile(prepared: PreparedFile, datasetName: string, locale: "pt-BR" | "en", overrides?: Record<string, Partial<ColumnDecision>>): Promise<IngestResult> {
  const runner = await getBrowserRunner();
  try {
    return await ingestCsvText(runner, {
      text: prepared.csvText,
      datasetName,
      hints: { locale, delimiter: prepared.file.format === "xlsx" ? "," : undefined },
      declaredDelimiter: prepared.file.format === "xlsx" ? "," : prepared.declaredDelimiter,
      overrides,
    });
  } catch (error) {
    const code = (error as { code?: string }).code;
    console.error("analyzeFile", error);
    if (code === "too_many_columns" || code === "no_rows" || code === "empty_file") throw new UploadError(code);
    throw new UploadError("unreadable");
  }
}

/**
 * Grava a versão: reserva (cota no banco) → envia original e Parquet → conclui.
 * Qualquer falha depois da reserva marca a versão como falha (os arquivos vão para a fila de exclusão).
 */
export async function commitVersion(params: {
  datasetId?: string;
  datasetName: string;
  prepared: PreparedFile;
  result: IngestResult;
  sampleKey?: string;
}): Promise<{ datasetId: string; versionId: string; versionNumber: number }> {
  const { prepared, result } = params;
  const datasetId =
    params.datasetId ??
    (await rpc("create_dataset", params.sampleKey ? { p_name: params.datasetName, p_source: "sample", p_sample_key: params.sampleKey } : { p_name: params.datasetName }));
  const normalizedSha = await sha256Hex(result.parquet);
  const reservation = (await rpc("reserve_version", {
    p_dataset_id: datasetId,
    p_filename: prepared.file.name.slice(0, 255),
    p_format: prepared.file.format,
    p_original_size: prepared.file.size,
    p_original_sha256: prepared.sha256,
    p_normalized_size: result.parquet.byteLength,
    p_normalized_sha256: normalizedSha,
  })) as { version_id: string; version_number: number; original_path: string; normalized_path: string };

  try {
    const storage = getBrowserSupabase().storage.from("datasets");
    const up1 = await storage.upload(reservation.original_path, new Blob([prepared.bytes as BlobPart], { type: prepared.file.type }), { upsert: false, contentType: prepared.file.type });
    if (up1.error) throw new UploadError("upload_failed");
    const up2 = await storage.upload(reservation.normalized_path, new Blob([result.parquet as BlobPart], { type: "application/vnd.apache.parquet" }), { upsert: false, contentType: "application/vnd.apache.parquet" });
    if (up2.error) throw new UploadError("upload_failed");
    await rpc("finalize_version", {
      p_version_id: reservation.version_id,
      p_row_count: result.rowCount,
      p_column_count: result.columnCount,
      p_parse_settings: { ...result.parseSettings, encoding: prepared.encoding, sheet: prepared.sheet ?? null },
      p_schema: result.schema,
      p_quality: result.quality,
      p_preview: result.preview,
      p_parser_version: PARSER_VERSION,
      p_engine_version: `duckdb-wasm ${DUCKDB_WASM_PACKAGE} / ${DUCKDB_CORE}`,
    } as never);
  } catch (error) {
    // Se marcar a falha também falhar, a reserva expira sozinha (cron); o erro original é o que a pessoa vê.
    await rpc("fail_version", { p_version_id: reservation.version_id, p_reason: error instanceof RpcError ? error.code : "upload_failed" }).catch((markError: unknown) =>
      console.error("fail_version", markError),
    );
    throw error;
  }
  await putCached(normalizedSha, result.parquet);
  return { datasetId, versionId: reservation.version_id, versionNumber: reservation.version_number };
}
