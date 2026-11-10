import { NextResponse, type NextRequest } from "next/server";
import { flushStorageQueue } from "@/data/maintenance";
import { getServerSupabase } from "@/data/supabase/server";

/**
 * Exclui a conta de verdade: banco (RPC como a própria pessoa) e depois os arquivos do Storage
 * (fila esvaziada com a chave secreta). Se o Storage falhar, o cron diário termina o serviço.
 */
export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (origin && new URL(origin).host !== request.headers.get("host")) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const supabase = await getServerSupabase();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims) return NextResponse.json({ error: "not_authenticated" }, { status: 401 });

  const { data: members, error: memberError } = await supabase.from("workspace_members").select("workspace_id");
  if (memberError) return NextResponse.json({ error: "unknown" }, { status: 500 });
  const { error } = await supabase.rpc("delete_my_account");
  if (error) {
    console.error("delete_my_account", error);
    return NextResponse.json({ error: "unknown" }, { status: 500 });
  }
  for (const m of members ?? []) {
    try {
      await flushStorageQueue(m.workspace_id);
    } catch (storageError) {
      console.error("delete account storage (o cron termina)", storageError);
    }
  }
  await supabase.auth.signOut();
  return NextResponse.json({ ok: true });
}
