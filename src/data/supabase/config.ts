// Nome fixo do cookie de sessão. Sem isso, o @supabase/ssr deriva o nome do host da URL do
// Supabase — e no Docker o navegador (localhost) e o servidor (host.docker.internal) usam
// URLs diferentes, o que quebraria a sessão.
export const AUTH_COOKIE_NAME = "sb-data-cruncher-auth";

export function supabasePublicConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    throw new Error("NEXT_PUBLIC_SUPABASE_URL e NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY precisam estar definidas (veja .env.example).");
  }
  return { url, key };
}

/** URL usada pelo servidor. No Docker aponta para o Supabase pela rede interna. */
export function supabaseServerUrl() {
  return process.env.SUPABASE_INTERNAL_URL || supabasePublicConfig().url;
}

export function isSupabaseConfigured() {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
}
