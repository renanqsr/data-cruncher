import { getTranslations } from "next-intl/server";
import { AuthShell } from "@/features/auth/auth-shell";
import { Notice, TextLink } from "@/ui/primitives";

const TYPES = ["email", "recovery", "email_change"] as const;
type ConfirmType = (typeof TYPES)[number];

export const metadata = { robots: { index: false } };

/**
 * Página do link do e-mail. Não confirma no GET: programas que abrem links para verificar
 * segurança gastariam o token. A pessoa clica no botão, que envia um POST para /auth/verify.
 */
export default async function ConfirmPage({ searchParams }: { searchParams: Promise<{ token_hash?: string; type?: string }> }) {
  const t = await getTranslations("auth");
  const { token_hash: tokenHash, type } = await searchParams;
  const valid = Boolean(tokenHash && /^[A-Za-z0-9_-]{10,200}$/.test(tokenHash) && TYPES.includes(type as ConfirmType));
  const kind = (type as ConfirmType) ?? "email";
  const title = kind === "recovery" ? t("confirmRecoveryTitle") : kind === "email_change" ? t("confirmEmailChangeTitle") : t("confirmTitle");
  const submit = kind === "recovery" ? t("confirmRecoverySubmit") : kind === "email_change" ? t("confirmEmailChangeSubmit") : t("confirmSubmit");

  return (
    <AuthShell title={title}>
      {valid ? (
        <form method="post" action="/auth/verify" className="flex flex-col gap-4">
          <p className="text-muted">{kind === "recovery" ? t("confirmRecoveryBody") : t("confirmBody")}</p>
          <input type="hidden" name="token_hash" value={tokenHash} />
          <input type="hidden" name="type" value={kind} />
          <button type="submit" className="inline-flex min-h-11 items-center justify-center rounded-sm bg-accent px-5 py-2.5 font-semibold text-on-accent hover:bg-accent-strong">
            {submit}
          </button>
        </form>
      ) : (
        <div className="flex flex-col gap-4">
          <Notice tone="warn">{t("linkInvalid")}</Notice>
          <TextLink href="/login">{t("signInTitle")}</TextLink>
        </div>
      )}
    </AuthShell>
  );
}
