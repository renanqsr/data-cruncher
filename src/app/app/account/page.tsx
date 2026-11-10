import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { getServerSupabase } from "@/data/supabase/server";
import { DeleteAccount, LocaleForm, PasswordForm, SetPasswordForm } from "@/features/account/account-forms";
import { formatBytes } from "@/features/data/format";
import { ButtonLink, Headline, Kicker, Notice } from "@/ui/primitives";

type Usage = { used_bytes: number; quota_bytes: number; is_demo: boolean; demo_expires_at: string | null };

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ email?: string }> }) {
  const { email: emailParam } = await searchParams;
  const t = await getTranslations();
  const format = await getFormatter();
  const locale = (await getLocale()) as "pt-BR" | "en";
  const supabase = await getServerSupabase();
  const [{ data: userData }, usageRes, passwordRes] = await Promise.all([supabase.auth.getUser(), supabase.rpc("get_usage"), supabase.rpc("has_password")]);
  const user = userData.user;
  const usage = usageRes.data as Usage | null;
  const isDemo = Boolean(user?.is_anonymous);
  const hasPassword = passwordRes.data === true;
  const providers = (user?.identities ?? []).map((i) => i.provider).filter((p) => p !== "email");

  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-12 px-4 py-10 md:px-6">
      {emailParam === "confirmado" ? <Notice tone="ok">{t("account.emailConfirmed")}</Notice> : null}
      <div className="flex flex-col gap-3">
        <Headline>{t("account.title")}</Headline>
        <Kicker>{isDemo ? t("account.demo") : user?.email}</Kicker>
        {usage ? (
          <p className="text-[15px] text-muted">
            {t("data.usage", { used: formatBytes(usage.used_bytes, locale), quota: formatBytes(usage.quota_bytes, locale) })}
            {usage.demo_expires_at ? ` · ${t("account.demoUntil", { date: format.dateTime(new Date(usage.demo_expires_at), { dateStyle: "long" }) })}` : ""}
          </p>
        ) : null}
        {isDemo ? (
          <ButtonLink href="/signup?converter=1" className="self-start">
            {t("app.demoKeep")}
          </ButtonLink>
        ) : null}
      </div>

      <section aria-labelledby="prefs-title" className="flex flex-col gap-4">
        <h2 id="prefs-title" className="font-display text-2xl font-semibold">
          {t("account.preferences")}
        </h2>
        <LocaleForm current={locale} />
      </section>

      {!isDemo ? (
        <section aria-labelledby="security-title" className="flex flex-col gap-4">
          <h2 id="security-title" className="font-display text-2xl font-semibold">
            {t("account.security")}
          </h2>
          {providers.length ? <p className="text-[15px] text-muted">{t("account.providers", { list: providers.join(", ") })}</p> : null}
          {hasPassword && user?.email ? <PasswordForm email={user.email} /> : user?.email ? <SetPasswordForm /> : <p className="text-[15px] text-muted">{t("account.noPassword")}</p>}
        </section>
      ) : null}

      <section aria-labelledby="danger-title" className="flex flex-col gap-4">
        <h2 id="danger-title" className="font-display text-2xl font-semibold">
          {t("account.deleteTitle")}
        </h2>
        <DeleteAccount isDemo={isDemo} />
      </section>
    </main>
  );
}
