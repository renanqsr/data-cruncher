import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { getServerSupabase } from "@/data/supabase/server";
import { publicOrigin } from "@/lib/http/origin";
import { TERMS_VERSION } from "@/lib/legal";

const DESTINATIONS: Record<string, string> = {
  email: "/app?bemvindo=1",
  recovery: "/reset-password",
  email_change: "/app/account?email=confirmado",
};

/** Confirma o token do e-mail (POST vindo do botão de /auth/confirm) e abre a sessão. */
export async function POST(request: NextRequest) {
  const form = await request.formData();
  const tokenHash = String(form.get("token_hash") ?? "");
  const type = String(form.get("type") ?? "");
  const origin = publicOrigin(request);

  if (!tokenHash || !(type in DESTINATIONS)) {
    return NextResponse.redirect(new URL("/auth/confirm", origin), 303);
  }
  const supabase = await getServerSupabase();
  const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: type as EmailOtpType });
  if (error) {
    return NextResponse.redirect(new URL("/auth/confirm?type=invalid", origin), 303);
  }
  if (type === "email") {
    // Criar a conta implica aceitar os termos (texto do cadastro): registra a versão aceita.
    const accepted = await supabase.rpc("accept_terms", { p_version: TERMS_VERSION });
    if (accepted.error) console.error("accept_terms", accepted.error);
  }
  return NextResponse.redirect(new URL(DESTINATIONS[type]!, origin), 303);
}
