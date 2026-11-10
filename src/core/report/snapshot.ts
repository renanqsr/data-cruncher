import type { AnalysisSpec } from "@/core/spec/analysis-spec";
import type { ColumnSchema, DatasetSchema } from "@/core/spec/dataset-schema";
import type { AnalysisResult } from "@/engine/run-analysis";

/**
 * Snapshot de relatório v1, montado no banco por publish_report. Guarda DADOS, não frases:
 * rótulos e números são formatados no idioma de quem lê; conclusões ficam como foram escritas.
 * Mudança incompatível = v2 + fixture nova em tests/fixtures/snapshots.
 */
export interface SnapshotV1 {
  v: 1;
  question: string;
  authorLocale: "pt-BR" | "en";
  publishedAt: string;
  conclusions: Array<{ position: number; body: string; analysisIds: string[] }>;
  analyses: Array<{
    id: string;
    position: number;
    spec: AnalysisSpec;
    origin: string;
    versionIds: string[];
    result: AnalysisResult;
    provenance: {
      sql: string;
      params: unknown[];
      engine: string;
      ms: number;
      computedAt: string;
      versions: Array<{ id: string; number: number; filename: string; normalizedSha256: string; rowCount: number }>;
    };
    resultHash: string;
    computedAt: string;
  }>;
  sources: Array<{
    versionId: string;
    datasetName: string;
    versionNumber: number;
    originalFilename: string;
    originalFormat: string;
    originalSha256: string;
    normalizedSha256: string;
    rowCount: number;
    columnCount: number;
    readyAt: string;
    columns: Array<Omit<ColumnSchema, "topValues" | "min" | "max">>;
  }>;
}

export function parseSnapshot(value: unknown): SnapshotV1 | null {
  const s = value as Partial<SnapshotV1> | null;
  if (!s || s.v !== 1 || !Array.isArray(s.analyses) || !Array.isArray(s.conclusions) || !Array.isArray(s.sources)) return null;
  return s as SnapshotV1;
}

/** Esquema mínimo (tipos e unidades das colunas) para formatar o resultado de uma análise. */
export function schemaForAnalysis(snapshot: SnapshotV1, analysis: SnapshotV1["analyses"][number]): DatasetSchema {
  const source = snapshot.sources.find((s) => s.versionId === analysis.versionIds[0]) ?? snapshot.sources[0];
  return {
    datasetName: source?.datasetName ?? "",
    locale: snapshot.authorLocale,
    rowCount: source?.rowCount ?? 0,
    columns: (source?.columns ?? []).map((c) => ({ ...c })),
  };
}

/** Evidências na ordem em que aparecem, numeradas como notas (1, 2, 3…). */
export function orderedEvidence(snapshot: SnapshotV1) {
  return [...snapshot.analyses].sort((a, b) => a.position - b.position).map((a, i) => ({ ...a, number: i + 1 }));
}
