import { NextResponse, type NextRequest } from "next/server";
import { flushStorageQueue } from "@/data/maintenance";
import { getAdminSupabase } from "@/data/supabase/admin";

/**
 * Limpeza diária (Vercel Cron, 1×/dia no plano Hobby): apaga demos com mais de 7 dias e
 * reservas vencidas, esvazia a fila do Storage e mantém o projeto grátis do Supabase ativo.
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const admin = getAdminSupabase();
  const { data, error } = await admin.rpc("purge_expired");
  if (error) {
    console.error("purge_expired", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  const storage = await flushStorageQueue();
  return NextResponse.json({ ok: true, purge: data, storage });
}
