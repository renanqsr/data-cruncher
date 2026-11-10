import { getFormatter, getTranslations } from "next-intl/server";
import Link from "next/link";
import { getServerSupabase } from "@/data/supabase/server";
import { Headline, Notice } from "@/ui/primitives";

export default async function ReportsPage() {
  const t = await getTranslations();
  const format = await getFormatter();
  const supabase = await getServerSupabase();
  const { data, error } = await supabase.from("reports").select("id, title, published_at, share_enabled").order("published_at", { ascending: false });
  const reports = data ?? [];
  return (
    <main className="mx-auto flex max-w-4xl flex-col gap-8 px-4 py-10 md:px-6">
      <div className="flex flex-col gap-3">
        <Headline>{t("reports.title")}</Headline>
        <p className="max-w-[62ch] text-muted">{t("reports.intro")}</p>
      </div>
      {error ? <Notice tone="danger">{t("errors.load_failed")}</Notice> : null}
      {reports.length === 0 ? (
        <p className="text-muted">{t("reports.empty")}</p>
      ) : (
        <ul className="border-t-[3px] border-double border-rule">
          {reports.map((r) => (
            <li key={r.id} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 border-b border-rule py-3">
              <Link href={`/app/reports/${r.id}`} className="font-display text-lg underline-offset-4 hover:underline">
                {r.title}
              </Link>
              <span className="font-mono text-xs text-muted">
                {format.dateTime(new Date(r.published_at), { dateStyle: "medium" })}
                {r.share_enabled ? ` · ${t("reports.public")}` : ""}
              </span>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
