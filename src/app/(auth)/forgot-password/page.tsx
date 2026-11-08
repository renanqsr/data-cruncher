import { getTranslations } from "next-intl/server";
import { AuthShell } from "@/features/auth/auth-shell";
import { ForgotPasswordForm } from "@/features/auth/auth-forms";
import { TextLink } from "@/ui/primitives";

export async function generateMetadata() {
  const t = await getTranslations("auth");
  return { title: t("forgotTitle") };
}

export default async function ForgotPasswordPage() {
  const t = await getTranslations("auth");
  return (
    <AuthShell title={t("forgotTitle")}>
      <div className="flex flex-col gap-6">
        <ForgotPasswordForm />
        <TextLink href="/login" className="self-start text-[15px]">
          {t("signInTitle")}
        </TextLink>
      </div>
    </AuthShell>
  );
}
