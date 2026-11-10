import { hashJson } from "@/core/format/canonical";
import { sha256Hex } from "@/core/ingest/decode";
import type { AnalysisSpec } from "@/core/spec/analysis-spec";
import type { DatasetSchema } from "@/core/spec/dataset-schema";
import { rpc, RpcError } from "@/data/rpc";
import { getBrowserSupabase } from "@/data/supabase/browser";
import { getBrowserRunner } from "@/engine/browser-runner";
import { getCached, putCached } from "@/engine/cache";
import { runAnalysis, type AnalysisResult } from "@/engine/run-analysis";
import type { DuckRunner } from "@/engine/runner";

/** O que a tela sabe de cada versão pronta do arquivo. */
export interface VersionInfo {
  id: string;
  number: number;
  filename: string;
  normalizedPath: string;
  normalizedSha256: string;
  rowCount: number;
  parserVersion: string | null;
  engineVersion: string | null;
}

export interface Provenance {
  sql: string;
  params: unknown[];
  engine: string;
  ms: number;
  computedAt: string;
  versions: Array<{ id: string; number: number; filename: string; normalizedSha256: string; rowCount: number; parserVersion: string | null }>;
}

export class RunError extends Error {
  constructor(public code: "download_failed" | "integrity_failed" | "engine") {
    super(code);
  }
}

const registered = new Map<string, Promise<string>>();

/** Deixa a versão disponível no motor como uma view. Usa o cache do navegador antes de baixar. */
export function prepareVersion(runner: DuckRunner, version: VersionInfo): Promise<string> {
  const existing = registered.get(version.id);
  if (existing) return existing;
  const job = (async () => {
    let bytes = await getCached(version.normalizedSha256);
    if (!bytes) {
      const { data, error } = await getBrowserSupabase().storage.from("datasets").download(version.normalizedPath);
      if (error || !data) {
        console.error("download", error);
        throw new RunError("download_failed");
      }
      bytes = new Uint8Array(await data.arrayBuffer());
      // O arquivo baixado precisa ser exatamente o que foi gravado na versão.
      if ((await sha256Hex(bytes)) !== version.normalizedSha256) throw new RunError("integrity_failed");
      await putCached(version.normalizedSha256, bytes);
    }
    const view = `v_${version.id.replace(/-/g, "")}`;
    await runner.registerBuffer(`${view}.parquet`, bytes);
    await runner.query(`CREATE OR REPLACE VIEW "${view}" AS SELECT * FROM read_parquet('${view}.parquet')`);
    return view;
  })();
  registered.set(version.id, job);
  job.catch(() => registered.delete(version.id));
  return job;
}

/** Calcula no navegador (sem gravar). Usado também por "Recalcular e conferir". */
export async function compute(spec: AnalysisSpec, schema: DatasetSchema, current: VersionInfo, base?: VersionInfo) {
  let runner: DuckRunner;
  try {
    runner = await getBrowserRunner();
  } catch (error) {
    console.error("engine", error);
    throw new RunError("engine");
  }
  const [currentView, baseView] = await Promise.all([prepareVersion(runner, current), base ? prepareVersion(runner, base) : undefined]);
  const out = await runAnalysis(runner, spec, schema, { current: currentView, base: baseView });
  const versions = [current, ...(base ? [base] : [])].map((v) => ({
    id: v.id,
    number: v.number,
    filename: v.filename,
    normalizedSha256: v.normalizedSha256,
    rowCount: v.rowCount,
    parserVersion: v.parserVersion,
  }));
  // O SQL guardado usa nomes neutros de view, para ser legível e igual entre navegadores.
  const sql = out.sql.replaceAll(currentView, "versao_atual").replaceAll(baseView ?? "\u0000", "versao_base");
  const provenance: Provenance = { sql, params: out.params, engine: out.engine, ms: Math.round(out.ms), computedAt: new Date().toISOString(), versions };
  return { result: out.result, provenance, resultHash: await hashJson(out.result) };
}

export interface SavedAnalysis {
  id: string;
  position: number;
  spec: AnalysisSpec;
  origin: "interpreter" | "builder" | "suggestion";
  reasons: unknown;
  versionIds: string[];
  status: "done" | "failed";
  result: AnalysisResult | null;
  provenance: Provenance | null;
  resultHash: string | null;
  failureCode: string | null;
  createdAt: string;
}

/** Calcula e grava a análise (inclusive falhas, que viram um cartão explicando o motivo). */
export async function runAndSave(params: {
  investigationId: string;
  spec: AnalysisSpec;
  origin: SavedAnalysis["origin"];
  reasons?: unknown;
  schema: DatasetSchema;
  current: VersionInfo;
  base?: VersionInfo;
}): Promise<SavedAnalysis> {
  const { spec, schema, current, base } = params;
  const { result, provenance, resultHash } = await compute(spec, schema, current, base);
  const failed = result.kind === "failure";
  const versionIds = [current.id, ...(base ? [base.id] : [])];
  const id = await rpc("save_analysis", {
    p_investigation_id: params.investigationId,
    p_spec: spec,
    p_spec_hash: await hashJson(spec),
    p_origin: params.origin,
    p_reasons: (params.reasons ?? null) as never,
    p_version_ids: versionIds,
    p_status: failed ? "failed" : "done",
    p_result: (failed ? null : result) as never,
    p_provenance: provenance as never,
    p_result_hash: failed ? (null as never) : resultHash,
    p_failure_code: failed ? result.code : undefined,
  } as never);
  return {
    id: id as string,
    position: -1,
    spec,
    origin: params.origin,
    reasons: params.reasons ?? null,
    versionIds,
    status: failed ? "failed" : "done",
    result: failed ? null : result,
    provenance,
    resultHash: failed ? null : resultHash,
    failureCode: failed ? result.code : null,
    createdAt: new Date().toISOString(),
  };
}

export function runErrorCode(error: unknown): string {
  if (error instanceof RunError || error instanceof RpcError) return error.code;
  return "unknown";
}
