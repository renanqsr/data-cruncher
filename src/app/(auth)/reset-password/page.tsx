import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { AuthShell } from "@/features/auth/auth-shell";
import { ResetPasswordForm } from "@/features/auth/auth-forms";
import { getServerSupabase } from "@/data/supabase/server";

export async function generateMetadata() {
  const t = await getTranslations("auth");
  return { title: t("resetTitle") };
}

// Só faz sentido com a sessão de recuperação aberta pelo link ou pelo código do e-mail.
export default async function ResetPasswordPage() {
  const t = await getTranslations("auth");
  const { data } = await (await getServerSupabase()).auth.getClaims();
  if (!data?.claims) redirect("/forgot-password");
  return (
    <AuthShell title={t("resetTitle")}>
      <ResetPasswordForm />
    </AuthShell>
  );
}
