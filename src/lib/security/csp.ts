const TURNSTILE = "https://challenges.cloudflare.com";

export interface CspOptions {
  nonce: string;
  isDev: boolean;
  supabaseUrl?: string;
}

/**
 * CSP estrita: scripts só com nonce ('strict-dynamic'), WebAssembly liberado para o DuckDB
 * ('wasm-unsafe-eval'), workers do próprio site, conexões só com o próprio site, o Supabase e o
 * Turnstile. Estilos inline ficam liberados (atributos style não aceitam nonce); scripts não.
 */
export function buildContentSecurityPolicy({ nonce, isDev, supabaseUrl }: CspOptions): string {
  const supabase = supabaseUrl?.replace(/\/+$/, "");
  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    "script-src": ["'self'", `'nonce-${nonce}'`, "'strict-dynamic'", "'wasm-unsafe-eval'", ...(isDev ? ["'unsafe-eval'"] : [])],
    "style-src": ["'self'", "'unsafe-inline'"],
    "img-src": ["'self'", "blob:", "data:"],
    "font-src": ["'self'"],
    "connect-src": [
      "'self'",
      ...(supabase ? [supabase, supabase.replace(/^http/, "ws")] : []),
      TURNSTILE,
      ...(isDev ? ["ws:"] : []),
    ],
    "worker-src": ["'self'", "blob:"],
    "frame-src": [TURNSTILE],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'"],
    "frame-ancestors": ["'none'"],
  };
  const policy = Object.entries(directives).map(([name, values]) => `${name} ${values.join(" ")}`);
  // Em http://localhost isso transformaria as chamadas ao Supabase local em https.
  if (!isDev) policy.push("upgrade-insecure-requests");
  return policy.join("; ");
}
