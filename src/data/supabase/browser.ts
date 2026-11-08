import { createBrowserClient } from "@supabase/ssr";
import { AUTH_COOKIE_NAME, supabasePublicConfig } from "./config";

let client: ReturnType<typeof createBrowserClient> | undefined;

/** Cliente do navegador (singleton). Lê com RLS; grava só por RPC. */
export function getBrowserSupabase() {
  if (!client) {
    const { url, key } = supabasePublicConfig();
    client = createBrowserClient(url, key, { cookieOptions: { name: AUTH_COOKIE_NAME } });
  }
  return client;
}
