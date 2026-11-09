import type { Database } from "./database.types";
import { getBrowserSupabase } from "./supabase/browser";

type Functions = Database["public"]["Functions"];
export type RpcName = keyof Functions;

/** Códigos de erro estáveis vindos das RPCs (mensagem da exceção) → chave em messages.errors. */
export const RPC_ERROR_CODES = [
  "not_authenticated", "no_workspace", "invalid_name", "dataset_limit", "dataset_not_found", "invalid_format",
  "invalid_filename", "invalid_hash", "file_too_large", "too_many_uploads", "quota_exceeded", "storage_full",
  "version_not_found", "version_not_uploading", "upload_expired", "upload_incomplete", "invalid_metadata",
  "version_not_ready", "invalid_question", "investigation_not_found", "invalid_spec", "invalid_analysis",
  "invalid_versions", "too_many_analyses", "analysis_limit", "analysis_not_found", "invalid_conclusions",
  "conclusion_needs_evidence", "report_needs_conclusion", "too_many_reports", "demo_cannot_share",
  "report_not_found", "invalid_term", "term_limit", "term_not_found", "too_many_investigations",
] as const;
export type RpcErrorCode = (typeof RPC_ERROR_CODES)[number] | "network" | "unknown";

export class RpcError extends Error {
  constructor(public code: RpcErrorCode, detail?: string) {
    super(detail ?? code);
  }
}

export function rpcErrorCode(error: { message?: string; code?: string } | null | undefined): RpcErrorCode {
  const msg = error?.message ?? "";
  const known = RPC_ERROR_CODES.find((c) => msg === c || msg.startsWith(`${c}:`));
  if (known) return known;
  if (/fetch|network|Failed to fetch/i.test(msg)) return "network";
  if (error?.code === "PGRST301" || /JWT/i.test(msg)) return "not_authenticated";
  return "unknown";
}

/** Chama uma RPC no navegador; lança RpcError com código estável (nunca engole erro). */
export async function rpc<N extends RpcName>(name: N, args: Functions[N]["Args"]): Promise<Functions[N]["Returns"]> {
  const { data, error } = await getBrowserSupabase().rpc(name, args as never);
  if (error) throw new RpcError(rpcErrorCode(error), error.message);
  return data as Functions[N]["Returns"];
}
