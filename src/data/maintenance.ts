import "server-only";
import { getAdminSupabase } from "./supabase/admin";

/**
 * Esvazia a fila de exclusão do Storage (de um workspace ou de todos) com a chave secreta.
 * Marca como concluído só o que de fato saiu do Storage.
 */
export async function flushStorageQueue(workspaceId?: string): Promise<{ removed: number }> {
  const admin = getAdminSupabase();
  let removed = 0;
  for (let round = 0; round < 50; round++) {
    let query = admin.from("storage_deletions").select("id, object_path").is("done_at", null).order("id").limit(100);
    if (workspaceId) query = query.eq("workspace_id", workspaceId);
    const { data, error } = await query;
    if (error) throw new Error(`storage_deletions: ${error.message}`);
    if (!data?.length) break;
    const paths = data.map((r) => r.object_path);
    const result = await admin.storage.from("datasets").remove(paths);
    if (result.error) throw new Error(`storage.remove: ${result.error.message}`);
    const done = await admin.from("storage_deletions").update({ done_at: new Date().toISOString() }).in("id", data.map((r) => r.id));
    if (done.error) throw new Error(`storage_deletions update: ${done.error.message}`);
    removed += paths.length;
    if (data.length < 100) break;
  }
  return { removed };
}
