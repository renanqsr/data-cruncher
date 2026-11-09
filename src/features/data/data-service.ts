import { norm } from "@/core/interpreter/text";
import { rpc } from "@/data/rpc";
import { getBrowserSupabase } from "@/data/supabase/browser";
import { analyzeFile, commitVersion, readFile } from "@/features/upload/upload-service";

/**
 * Esvazia a fila de exclusão do Storage do próprio workspace. Se algo falhar aqui, o cron diário
 * termina o trabalho: o erro é registrado, mas não desfaz a exclusão que a pessoa pediu.
 */
export async function flushStorageDeletions(): Promise<void> {
  const supabase = getBrowserSupabase();
  const { data, error } = await supabase.from("storage_deletions").select("object_path").is("done_at", null).limit(100);
  if (error) {
    console.error("storage_deletions", error);
    return;
  }
  const paths = (data ?? []).map((r) => r.object_path);
  if (!paths.length) return;
  const removed = await supabase.storage.from("datasets").remove(paths);
  if (removed.error) {
    console.error("storage.remove", removed.error);
    return;
  }
  await rpc("complete_storage_deletions", { p_paths: paths });
}

export async function deleteVersion(versionId: string) {
  await rpc("delete_version", { p_version_id: versionId });
  await flushStorageDeletions();
}

export async function deleteDataset(datasetId: string) {
  await rpc("delete_dataset", { p_dataset_id: datasetId });
  await flushStorageDeletions();
}

/** "Faturamento" = coluna X. O interpretador casa o termo pela forma normalizada. */
export async function saveColumnTerm(datasetId: string, term: string, column: string) {
  return rpc("upsert_term", { p_dataset_id: datasetId, p_term: term.trim(), p_term_norm: norm(term).slice(0, 80), p_kind: "column", p_target: { col: column } });
}

export async function deleteTerm(termId: string) {
  await rpc("delete_term", { p_term_id: termId });
}

/** Dados de exemplo no formato do idioma da tela; passam pelo mesmo caminho de um envio. */
export const SAMPLES = {
  "pt-BR": [
    { key: "vendas", files: ["vendas-v1.csv", "vendas-v2.csv"] },
    { key: "chamados", files: ["chamados.csv"] },
  ],
  en: [
    { key: "sales", files: ["sales-v1.csv", "sales-v2.csv"] },
    { key: "support-tickets", files: ["support-tickets.csv"] },
  ],
} as const;

export async function loadSamples(locale: "pt-BR" | "en", nameOf: (key: string) => string): Promise<string> {
  let firstDataset: string | undefined;
  for (const sample of SAMPLES[locale]) {
    let datasetId: string | undefined;
    const name = nameOf(sample.key);
    for (const filename of sample.files) {
      const response = await fetch(`/samples/${filename}`);
      if (!response.ok) throw new Error(`sample ${filename}: HTTP ${response.status}`);
      const prepared = await readFile(new File([await response.blob()], filename, { type: "text/csv" }));
      const result = await analyzeFile(prepared, name, locale);
      const saved = await commitVersion({ datasetId, datasetName: name, prepared, result, sampleKey: sample.key });
      datasetId = saved.datasetId;
    }
    firstDataset ??= datasetId;
  }
  if (!firstDataset) throw new Error("no samples");
  return firstDataset;
}
