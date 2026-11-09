import { getFormatter, getTranslations } from "next-intl/server";
import Link from "next/link";
import { getServerSupabase } from "@/data/supabase/server";
import { SamplesButton } from "@/features/data/samples-button";
import { AskBox, type AskDataset } from "@/features/questions/ask-box";
import { ButtonLink, Headline, Notice } from "@/ui/primitives";

export default async function AppHome({ searchParams }: { searchParams: Promise<{ dataset?: string }> }) {
  const { dataset: initialDataset } = await searchParams;
  const t = await getTranslations();
  const format = await getFormatter();
  const supabase = await getServerSupabase();
  const [datasetsRes, questionsRes] = await Promise.all([
    supabase
      .from("datasets")
      .select("id, name, sample_key, updated_at, dataset_versions(id, version_number, status)")
      .is("deleted_at", null)
      .order("updated_at", { ascending: false }),
    supabase.from("investigations").select("id, question, created_at, datasets(name)").order("created_at", { ascending: false }).limit(12),
  ]);

  const datasets: AskDataset[] = (datasetsRes.data ?? []).flatMap((d) => {
    const ready = [...d.dataset_versions].filter((v) => v.status === "ready").sort((a, b) => b.version_number - a.version_number)[0];
    return ready ? [{ id: d.id, name: d.name, versionId: ready.id, sampleKey: d.sample_key }] : [];
  });
  const questions = questionsRes.data ?? [];

  return (
    <main className="mx-auto flex max-w-4xl flex-col gap-12 px-4 py-12 md:px-6">
      {datasetsRes.error || questionsRes.error ? <Notice tone="danger">{t("errors.load_failed")}</Notice> : null}
      {datasets.length === 0 ? (
        <section className="flex flex-col gap-5">
          <Headline>{t("app.emptyTitle")}</Headline>
          <p className="max-w-[60ch] text-lg text-muted">{t("app.emptyBody")}</p>
          <div className="flex flex-wrap items-start gap-4">
            <SamplesButton />
            <ButtonLink href="/app/data" variant="secondary">
              {t("app.uploadFile")}
            </ButtonLink>
          </div>
        </section>
      ) : (
        <section className="flex flex-col gap-5">
          <Headline>{t("app.homeTitle")}</Headline>
          <p className="max-w-[60ch] text-muted">{t("app.homeHint")}</p>
          <AskBox datasets={datasets} initialDataset={initialDataset} />
        </section>
      )}

      {datasets.length > 0 ? (
        <section aria-labelledby="recent-title" className="flex flex-col gap-3">
          <h2 id="recent-title" className="font-display text-2xl font-semibold">
            {t("app.recent")}
          </h2>
          {questions.length ? (
            <ul className="border-t-[3px] border-double border-rule">
              {questions.map((q) => (
                <li key={q.id} className="flex flex-wrap items-baseline justify-between gap-x-6 border-b border-rule py-3">
                  <Link href={`/app/questions/${q.id}`} className="font-display text-lg underline-offset-4 hover:underline">
                    {q.question}
                  </Link>
                  <span className="font-mono text-xs text-muted">
                    {(q.datasets as { name: string } | null)?.name} · {format.dateTime(new Date(q.created_at), { dateStyle: "short" })}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted">{t("app.noQuestions")}</p>
          )}
        </section>
      ) : null}
    </main>
  );
}
