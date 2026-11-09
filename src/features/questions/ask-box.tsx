"use client";

import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { rpc, RpcError } from "@/data/rpc";
import { Button, Notice } from "@/ui/primitives";
import { SAMPLE_QUESTIONS } from "./sample-questions";

export interface AskDataset {
  id: string;
  name: string;
  versionId: string;
  sampleKey: string | null;
}

export function AskBox({ datasets, initialDataset }: { datasets: AskDataset[]; initialDataset?: string }) {
  const t = useTranslations();
  const locale = useLocale() as "pt-BR" | "en";
  const router = useRouter();
  const [datasetId, setDatasetId] = useState(datasets.find((d) => d.id === initialDataset)?.id ?? datasets[0]?.id ?? "");
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dataset = datasets.find((d) => d.id === datasetId);
  const suggestions = dataset?.sampleKey ? (SAMPLE_QUESTIONS[dataset.sampleKey]?.questions ?? []) : [];

  async function ask(text: string) {
    if (!dataset || !text.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const id = await rpc("create_investigation", { p_version_id: dataset.versionId, p_question: text.trim(), p_locale: locale });
      router.push(`/app/questions/${id}`);
    } catch (e) {
      console.error("create_investigation", e);
      setError(e instanceof RpcError ? e.code : "unknown");
      setBusy(false);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    void ask(question);
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      {datasets.length > 1 ? (
        <label className="flex max-w-md flex-col gap-1.5">
          <span className="font-semibold">{t("app.askDataset")}</span>
          <select value={datasetId} onChange={(e) => setDatasetId(e.target.value)} className="min-h-11 rounded-sm border border-rule bg-surface px-3">
            {datasets.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </label>
      ) : dataset ? (
        <p className="font-mono text-xs text-muted">
          {t("app.askDataset")}: {dataset.name}
        </p>
      ) : null}
      <label className="sr-only" htmlFor="question">
        {t("app.homeTitle")}
      </label>
      <textarea
        id="question"
        value={question}
        onChange={(e) => setQuestion(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            void ask(question);
          }
        }}
        rows={2}
        maxLength={1000}
        placeholder={t("app.askPlaceholder")}
        className="w-full resize-y rounded-sm border border-rule bg-surface px-4 py-3 font-display text-xl outline-none focus-visible:border-evidence md:text-2xl"
      />
      <div className="flex flex-wrap items-center gap-4">
        <Button type="submit" disabled={busy || !question.trim() || !dataset} aria-busy={busy}>
          {t("app.askSubmit")}
        </Button>
        <span className="text-sm text-muted">{t("app.askEnterHint")}</span>
      </div>
      {error ? <Notice tone="danger">{t.has(`errors.${error}`) ? t(`errors.${error}` as "errors.unknown") : t("errors.unknown")}</Notice> : null}
      {suggestions.length ? (
        <div className="flex flex-col gap-2 pt-2">
          <p className="text-sm text-muted">{t("app.suggestions")}</p>
          <ul className="flex flex-wrap gap-2">
            {suggestions.map((s) => (
              <li key={s}>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void ask(s)}
                  className="rounded-sm border border-rule px-3 py-1.5 text-left text-[15px] hover:border-evidence hover:text-evidence"
                >
                  {s}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </form>
  );
}
