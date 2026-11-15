import { createServerClient } from "@supabase/ssr";
import { publicOrigin } from "@/lib/http/origin";
import { NextResponse, type NextRequest } from "next/server";
import { AUTH_COOKIE_NAME, isSupabaseConfigured, supabasePublicConfig, supabaseServerUrl } from "@/data/supabase/config";
import { isLocale, LOCALE_COOKIE, negotiateLocale, normalizeLocale } from "@/i18n/config";
import { buildContentSecurityPolicy } from "@/lib/security/csp";

/**
 * Roda antes de cada página:
 * 1. gera um nonce e a CSP estrita da requisição;
 * 2. resolve o idioma (?lang= → cookie → Accept-Language);
 * 3. renova a sessão do Supabase guardada em cookie.
 */
export async function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const csp = buildContentSecurityPolicy({
    nonce,
    isDev: process.env.NODE_ENV === "development",
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
  });

  const langParam = normalizeLocale(request.nextUrl.searchParams.get("lang"));
  const cookieLocale = request.cookies.get(LOCALE_COOKIE)?.value;
  const locale = langParam ?? (isLocale(cookieLocale) ? cookieLocale : negotiateLocale(request.headers.get("accept-language")));

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("x-locale", locale);
  requestHeaders.set("Content-Security-Policy", csp);

  let response = NextResponse.next({ request: { headers: requestHeaders } });

  if (isSupabaseConfigured()) {
    const { key } = supabasePublicConfig();
    const supabase = createServerClient(supabaseServerUrl(), key, {
      cookieOptions: { name: AUTH_COOKIE_NAME },
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (cookiesToSet) => {
          for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
          requestHeaders.set("cookie", request.headers.get("cookie") ?? "");
          response = NextResponse.next({ request: { headers: requestHeaders } });
          for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options);
        },
      },
    });
    // Valida o token e, se expirou, renova (grava os cookies novos via setAll).
    const { data } = await supabase.auth.getClaims();
    const path = request.nextUrl.pathname;
    if (!data?.claims && (path === "/app" || path.startsWith("/app/") || path === "/admin")) {
      const login = new URL("/login", publicOrigin(request));
      login.searchParams.set("next", path + request.nextUrl.search);
      const redirect = NextResponse.redirect(login);
      redirect.headers.set("Content-Security-Policy", csp);
      return redirect;
    }
  }

  response.headers.set("Content-Security-Policy", csp);
  if (langParam) {
    response.cookies.set(LOCALE_COOKIE, langParam, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  }
  return response;
}

export const config = {
  matcher: [
    {
      // Tudo menos API, estáticos do Next, motor DuckDB, amostras, fontes e arquivos com extensão.
      source: "/((?!api|_next/static|_next/image|duckdb|samples|fonts|favicon.ico|.*\\.[a-zA-Z0-9]+$).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
