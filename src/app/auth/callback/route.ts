import { NextResponse, type NextRequest } from "next/server";
import { getServerSupabase } from "@/data/supabase/server";
import { publicOrigin } from "@/lib/http/origin";
import { TERMS_VERSION } from "@/lib/legal";

function safeNext(next: string | null) {
  return next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : "/app";
}

/** Retorno do login com Google/GitHub (PKCE): troca o código pela sessão. */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const origin = publicOrigin(request);
  const code = searchParams.get("code");
  const next = safeNext(searchParams.get("next"));
  if (code) {
    const supabase = await getServerSupabase();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      const accepted = await supabase.rpc("accept_terms", { p_version: TERMS_VERSION });
      if (accepted.error) console.error("accept_terms", accepted.error);
      return NextResponse.redirect(new URL(next, origin));
    }
  }
  return NextResponse.redirect(new URL("/login?erro=oauth", origin));
}
