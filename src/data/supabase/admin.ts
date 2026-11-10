import "server-only";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../database.types";
import { supabaseServerUrl } from "./config";

/** Cliente com a chave secreta: só no servidor (cron, exclusão de conta, /admin). */
export function getAdminSupabase() {
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!key) throw new Error("SUPABASE_SECRET_KEY não definida (veja .env.example).");
  return createClient<Database>(supabaseServerUrl(), key, { auth: { persistSession: false, autoRefreshToken: false } });
}
