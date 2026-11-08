import { getTranslations } from "next-intl/server";
import { AuthShell } from "@/features/auth/auth-shell";
import { DemoButton, OAuthButtons, SignUpForm } from "@/features/auth/auth-forms";
import { TextLink } from "@/ui/primitives";

export async function generateMetadata() {
  const t = await getTranslations("auth");
  return { title: t("signUpTitle") };
}

export default async function SignUpPage() {
  const t = await getTranslations("auth");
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
