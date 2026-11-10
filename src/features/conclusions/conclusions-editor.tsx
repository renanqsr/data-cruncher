"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { rpc, RpcError } from "@/data/rpc";
import { Button, Notice } from "@/ui/primitives";
import type { ConclusionDraft } from "./suggest";

/**
 * Conclusões: cada uma aponta para as evidências que a sustentam (obrigatório no banco).
 * As sugeridas usam só números dos resultados; a pessoa pode reescrever à vontade.
 */
export function ConclusionsEditor({
  investigationId,
  initial,
  evidence,
  suggest,
  isDemo,
}: {
  investigationId: string;
  initial: ConclusionDraft[];
  evidence: Array<{ id: string; label: string }>;
  suggest: () => ConclusionDraft[];
  isDemo: boolean;
}) {
  const t = useTranslations("conclusions");
  const tErr = useTranslations("errors");
  const router = useRouter();
  const [items, setItems] = useState<ConclusionDraft[]>(initial);
  const [busy, setBusy] = useState<"save" | "publish" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const valid = evidence.map((e) => e.id);

  const update = (i: number, patch: Partial<ConclusionDraft>) => {
    setSaved(false);
    setItems((prev) => prev.map((c, j) => (j === i ? { ...c, ...patch } : c)));
  };

  async function save() {
    const clean = items
      .map((c) => ({ body: c.body.trim(), analysis_ids: c.analysisIds.filter((id) => valid.includes(id)) }))
      .filter((c) => c.body);
    await rpc("save_conclusions", { p_investigation_id: investigationId, p_items: clean as never });
  }

  async function act(kind: "save" | "publish") {
    setBusy(kind);
    setError(null);
    try {
      await save();
      if (kind === "publish") {
        const reportId = await rpc("publish_report", { p_investigation_id: investigationId });
        router.push(`/app/reports/${reportId}`);
        return;
      }
      setSaved(true);
      router.refresh();
    } catch (e) {
      console.error("conclusions", e);
      const code = e instanceof RpcError ? e.code : "unknown";
      setError(tErr.has(code) ? tErr(code as "unknown") : tErr("unknown"));
    } finally {
      setBusy(null);
    }
  }

  return (
    <section aria-labelledby="conclusions-title" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 id="conclusions-title" className="font-display text-2xl font-semibold">
          {t("title")}
        </h2>
        <Button
          variant="quiet"
          className="text-sm"
          onClick={() => {
            setSaved(false);
            setItems((prev) => [...prev, ...suggest().filter((s) => !prev.some((p) => p.body === s.body))]);
          }}
        >
          {t("suggest")}
        </Button>
      </div>
      <p className="max-w-[62ch] text-[15px] text-muted">{t("intro")}</p>
      {items.length === 0 ? <p className="text-muted">{t("empty")}</p> : null}
      <ol className="flex flex-col gap-4">
        {items.map((c, i) => (
          <li key={i} className="flex flex-col gap-2 border-l-2 border-accent pl-4">
            <label className="sr-only" htmlFor={`conclusion-${i}`}>
              {t("label", { n: i + 1 })}
            </label>
            <textarea
              id={`conclusion-${i}`}
              value={c.body}
              maxLength={4000}
              rows={3}
              onChange={(e) => update(i, { body: e.target.value })}
              className="w-full resize-y rounded-sm border border-rule bg-surface px-3 py-2 text-[17px] leading-relaxed"
            />
            <fieldset className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
              <legend className="mb-1 text-muted">{t("supportedBy")}</legend>
              {evidence.map((e) => (
                <label key={e.id} className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    className="size-4"
                    checked={c.analysisIds.includes(e.id)}
                    onChange={(ev) => update(i, { analysisIds: ev.target.checked ? [...c.analysisIds, e.id] : c.analysisIds.filter((x) => x !== e.id) })}
                  />
                  {e.label}
                </label>
              ))}
              <Button variant="quiet" className="ml-auto text-sm" onClick={() => setItems((prev) => prev.filter((_, j) => j !== i))}>
                {t("remove")}
              </Button>
            </fieldset>
          </li>
        ))}
      </ol>
      <Button variant="quiet" className="self-start text-sm" onClick={() => setItems((prev) => [...prev, { body: "", analysisIds: valid.slice(-1) }])}>
        {t("add")}
      </Button>
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {saved ? <Notice tone="ok">{t("saved")}</Notice> : null}
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="secondary" disabled={busy !== null} onClick={() => void act("save")}>
          {busy === "save" ? t("saving") : t("save")}
        </Button>
        <Button disabled={busy !== null || items.every((c) => !c.body.trim())} onClick={() => void act("publish")}>
          {busy === "publish" ? t("publishing") : t("publish")}
        </Button>
        <span className="text-sm text-muted">{isDemo ? t("publishHintDemo") : t("publishHint")}</span>
      </div>
    </section>
  );
}
