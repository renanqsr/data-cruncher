import { getTranslations } from "next-intl/server";
import { AuthShell } from "@/features/auth/auth-shell";
import { DemoButton, OAuthButtons, SignInForm } from "@/features/auth/auth-forms";
import { TextLink } from "@/ui/primitives";

export async function generateMetadata() {
  const t = await getTranslations("auth");
  return { title: t("signInTitle") };
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; erro?: string }> }) {
  const t = await getTranslations("auth");
  const { next } = await searchParams;
  return (
    <AuthShell title={t("signInTitle")} aside={<DemoButton />}>
      <div className="flex flex-col gap-6">
        <SignInForm next={next} />
        <OAuthButtons next={next} />
        <p className="text-[15px]">
          {t("noAccount")} <TextLink href="/signup">{t("signUpTitle")}</TextLink>
        </p>
      </div>
    </AuthShell>
  );
}
