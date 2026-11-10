import { getTranslations } from "next-intl/server";
import { getServerSupabase } from "@/data/supabase/server";
import { AuthShell } from "@/features/auth/auth-shell";
import { DemoButton, OAuthButtons, SignUpForm } from "@/features/auth/auth-forms";
import { ConvertForm } from "@/features/auth/convert-form";
import { TextLink } from "@/ui/primitives";

export async function generateMetadata() {
  const t = await getTranslations("auth");
  return { title: t("signUpTitle") };
}

export default async function SignUpPage({ searchParams }: { searchParams: Promise<{ converter?: string }> }) {
  const { converter } = await searchParams;
  const t = await getTranslations("auth");
  const supabase = await getServerSupabase();
  const { data } = await supabase.auth.getClaims();
  const isAnonymous = Boolean((data?.claims as { is_anonymous?: boolean } | undefined)?.is_anonymous);

  // Quem está na demo e quer manter os dados converte a sessão atual em vez de criar outra conta.
  if (converter === "1" && isAnonymous) {
    return (
      <AuthShell title={t("convertTitle")}>
        <ConvertForm />
      </AuthShell>
    );
  }

  return (
    <AuthShell title={t("signUpTitle")} aside={<DemoButton />}>
      <div className="flex flex-col gap-6">
        <SignUpForm />
        <OAuthButtons />
        <p className="text-[15px]">
          {t("haveAccount")} <TextLink href="/login">{t("signInTitle")}</TextLink>
        </p>
      </div>
    </AuthShell>
  );
}
