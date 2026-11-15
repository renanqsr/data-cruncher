import type { Metadata } from "next";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { getAdminSupabase } from "@/data/supabase/admin";
import { getServerSupabase } from "@/data/supabase/server";
import { formatBytes } from "@/features/data/format";
import { SiteFooter } from "@/features/site/site-footer";
import { Headline, TextLink } from "@/ui/primitives";

export const metadata: Metadata = { robots: { index: false, follow: false } };

type Stats = {
  accounts: number;
  demos: number;
  investigations: number;
  analyses: number;
  reports: number;
  shared_reports: number;
  unrecognized_questions: number;
  storage_bytes: number;
  storage_cap_bytes: number;
  pending_storage_deletions: number;
};

/** Painel do dono: só para e-mails listados em ADMIN_EMAILS. Para os demais, a página não existe. */
export default async function AdminPage() {
  const supabase = await getServerSupabase();
  const { data } = await supabase.auth.getUser();
  const admins = (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  const email = data.user?.email?.toLowerCase();
  if (!email || !data.user?.email_confirmed_at || !admins.includes(email)) notFound();

  const t = await getTranslations("admin");
  const format = await getFormatter();
  const locale = await getLocale();
  const admin = getAdminSupabase();
  const [statsRes, questionsRes, recentRes, versionsRes] = await Promise.all([
    admin.rpc("admin_stats"),
    admin.from("unrecognized_questions").select("question, column_names, locale, created_at").order("created_at", { ascending: false }).limit(50),
    admin.from("investigations").select("question, locale, created_at").order("created_at", { ascending: false }).limit(20),
    admin.from("dataset_versions").select("workspace_id, original_size, normalized_size").eq("status", "ready").limit(5000),
  ]);
  for (const r of [statsRes, questionsRes, recentRes, versionsRes]) if (r.error) throw new Error(`admin: ${r.error.message}`);
  const stats = statsRes.data as Stats;

  const perWorkspace = new Map<string, number>();
  for (const v of versionsRes.data ?? []) perWorkspace.set(v.workspace_id, (perWorkspace.get(v.workspace_id) ?? 0) + v.original_size + (v.normalized_size ?? 0));
  const topSpace = [...perWorkspace.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);

  const tiles: Array<[string, string]> = [
    [t("accounts"), format.number(stats.accounts)],
    [t("demos"), format.number(stats.demos)],
    [t("questions"), format.number(stats.investigations)],
    [t("analyses"), format.number(stats.analyses)],
    [t("reports"), `${format.number(stats.reports)} (${t("shared", { n: stats.shared_reports })})`],
    [t("storage"), `${formatBytes(stats.storage_bytes, locale)} / ${formatBytes(stats.storage_cap_bytes, locale)}`],
    [t("pendingDeletions"), format.number(stats.pending_storage_deletions)],
  ];

  return (
    <div className="flex min-h-dvh flex-col">
      <main id="conteudo" tabIndex={-1} className="outline-none mx-auto flex w-full max-w-6xl flex-1 flex-col gap-10 px-4 py-10 md:px-6">
        <div className="flex flex-col gap-2">
          <TextLink href="/app" className="text-[15px] text-muted">
            ← {t("back")}
          </TextLink>
          <Headline>{t("title")}</Headline>
        </div>
        <dl className="grid gap-6 border-t-[3px] border-double border-rule pt-6 sm:grid-cols-2 lg:grid-cols-4">
          {tiles.map(([label, value]) => (
            <div key={label}>
              <dt className="text-sm text-muted">{label}</dt>
              <dd className="text-2xl font-semibold">{value}</dd>
            </div>
          ))}
        </dl>

        <section aria-labelledby="unrec" className="flex flex-col gap-3">
          <h2 id="unrec" className="font-display text-2xl font-semibold">
            {t("unrecognized", { n: stats.unrecognized_questions })}
          </h2>
          <ul className="border-t border-rule">
            {(questionsRes.data ?? []).map((q, i) => (
              <li key={i} className="flex flex-col gap-0.5 border-b border-rule py-2">
                <span>{q.question}</span>
                <span className="font-mono text-xs text-muted">
                  {q.locale} · {format.dateTime(new Date(q.created_at), { dateStyle: "short", timeStyle: "short" })} · {q.column_names.slice(0, 12).join(", ")}
                </span>
              </li>
            ))}
          </ul>
        </section>

        <div className="grid gap-10 lg:grid-cols-2">
          <section aria-labelledby="recent" className="flex flex-col gap-3">
            <h2 id="recent" className="font-display text-2xl font-semibold">
              {t("recentQuestions")}
            </h2>
            <ul className="border-t border-rule">
              {(recentRes.data ?? []).map((q, i) => (
                <li key={i} className="border-b border-rule py-2 text-[15px]">
                  {q.question} <span className="font-mono text-xs text-muted">· {q.locale}</span>
                </li>
              ))}
            </ul>
          </section>
          <section aria-labelledby="space" className="flex flex-col gap-3">
            <h2 id="space" className="font-display text-2xl font-semibold">
              {t("spaceByAccount")}
            </h2>
            <ul className="border-t border-rule">
              {topSpace.map(([ws, bytes]) => (
                <li key={ws} className="flex justify-between border-b border-rule py-2 text-[15px]">
                  <span className="font-mono text-xs">{ws.slice(0, 8)}…</span>
                  <span className="tabular-nums">{formatBytes(bytes, locale)}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
