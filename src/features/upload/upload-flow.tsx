"use client";

import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useRef, useState, type DragEvent } from "react";
import type { ColumnDecision } from "@/core/ingest/formats";
import { RpcError } from "@/data/rpc";
import type { IngestResult } from "@/engine/ingest";
import { Button, Field, Notice } from "@/ui/primitives";
import { analyzeFile, commitVersion, readFile, UploadError, type PreparedFile } from "./upload-service";

type State =
  | { step: "idle" }
  | { step: "working"; message: "reading" | "engineLoading" | "saving" }
  | { step: "review"; prepared: PreparedFile; result: IngestResult; overrides: Record<string, Partial<ColumnDecision>> }
  | { step: "error"; code: string };

/** Envio de arquivo novo (sem datasetId) ou de nova versão de um arquivo existente. */
export function UploadFlow({ datasetId, defaultName, limits }: { datasetId?: string; defaultName?: string; limits?: { csv: number; xlsx: number } }) {
  const t = useTranslations();
  const locale = useLocale() as "pt-BR" | "en";
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<State>({ step: "idle" });
  const [name, setName] = useState(defaultName ?? "");
  const [dragging, setDragging] = useState(false);

  const fail = (error: unknown) => {
    const code = error instanceof UploadError || error instanceof RpcError ? error.code : "engine";
    if (code === "engine") console.error("upload", error);
    setState({ step: "error", code });
  };

  async function start(file: File, sheet?: string) {
    try {
      setState({ step: "working", message: "reading" });
      const prepared = await readFile(file, sheet, limits?.csv, limits?.xlsx);
      if (!name) setName(file.name.replace(/\.(csv|xlsx|txt|tsv)$/i, ""));
      setState({ step: "working", message: "engineLoading" });
      const result = await analyzeFile(prepared, name || file.name, locale);
      setState({ step: "review", prepared, result, overrides: {} });
    } catch (error) {
      fail(error);
    }
  }

  async function reanalyze(prepared: PreparedFile, overrides: Record<string, Partial<ColumnDecision>>) {
    try {
      const result = await analyzeFile(prepared, name, locale, overrides);
      setState({ step: "review", prepared, result, overrides });
    } catch (error) {
      fail(error);
    }
  }

  async function confirm() {
    if (state.step !== "review") return;
    try {
      setState({ step: "working", message: "saving" });
      const saved = await commitVersion({ datasetId, datasetName: name.trim() || state.prepared.file.name, prepared: state.prepared, result: state.result });
      router.push(`/app/data/${saved.datasetId}?versao=${saved.versionNumber}`);
      router.refresh();
    } catch (error) {
      fail(error);
    }
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer.files[0];
    if (file) void start(file);
  }

  if (state.step === "working") {
    return (
      <div role="status" aria-live="polite" className="border-l-2 border-evidence px-4 py-6">
        <p className="font-display text-xl">{t(`upload.${state.message}`)}</p>
      </div>
    );
  }

  if (state.step === "review") {
    const { prepared, result, overrides } = state;
    const examples = (col: string) => {
      const i = result.preview.columns.indexOf(col);
      return result.preview.rows.map((r) => r[i]).filter((v): v is string => Boolean(v)).slice(0, 3).join(" · ");
    };
    return (
      <section aria-labelledby="review-title" className="flex flex-col gap-6">
        <div>
          <h2 id="review-title" className="font-display text-2xl font-semibold">
            {t("upload.reviewTitle")}
          </h2>
          <p className="text-muted">
            {t("upload.reviewBody", { rows: t("data.rows", { count: result.rowCount }), cols: t("data.columns", { count: result.columnCount }) })}{" "}
            <span className="font-mono text-xs">{t("upload.encoding", { enc: prepared.encoding })}</span>
          </p>
        </div>
        {prepared.possibleMojibake ? <Notice tone="warn">{t("upload.mojibake")}</Notice> : null}
        {prepared.sheets && prepared.sheets.length > 1 ? (
          <label className="flex flex-col gap-1.5">
            <span className="font-semibold">{t("upload.sheet")}</span>
            <select
              className="min-h-11 rounded-sm border border-rule bg-surface px-3"
              value={prepared.sheet}
              onChange={(e) => {
                const file = new File([prepared.bytes as BlobPart], prepared.file.name, { type: prepared.file.type });
                void start(file, e.target.value);
              }}
            >
              {prepared.sheets.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
        ) : null}
        <Field label={t("upload.name")} name="dataset-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={200} />
        <div className="overflow-x-auto border-t-[3px] border-double border-rule">
          <table className="w-full min-w-[640px] text-left text-[15px]">
            <thead className="text-sm text-muted">
              <tr>
                <th scope="col" className="py-2 pr-4 font-semibold">{t("upload.colName")}</th>
                <th scope="col" className="py-2 pr-4 font-semibold">{t("upload.colType")}</th>
                <th scope="col" className="py-2 pr-4 font-semibold">{t("upload.colFormat")}</th>
                <th scope="col" className="py-2 font-semibold">{t("upload.colExample")}</th>
              </tr>
            </thead>
            <tbody>
              {result.decisions.map((d) => (
                <tr key={d.name} className={d.ambiguous ? "border-t border-rule bg-warn-soft" : "border-t border-rule"}>
                  <td className="py-2 pr-4 font-mono text-sm">{d.name}</td>
                  <td className="py-2 pr-4">{t(`types.${d.type}`)}</td>
                  <td className="py-2 pr-4">
                    {d.ambiguous && (d.type === "date" || d.type === "datetime") ? (
                      <select aria-label={t("upload.ambiguousHint")} className="rounded-sm border border-warn bg-surface px-2 py-1" value={overrides[d.name]?.dateOrder ?? d.dateOrder} onChange={(e) => void reanalyze(prepared, { ...overrides, [d.name]: { dateOrder: e.target.value as "dmy" | "mdy" } })}>
                        <option value="dmy">{t("upload.dmy")}</option>
                        <option value="mdy">{t("upload.mdy")}</option>
                      </select>
                    ) : d.ambiguous && (d.type === "decimal" || d.type === "integer") ? (
                      <select aria-label={t("upload.ambiguousHint")} className="rounded-sm border border-warn bg-surface px-2 py-1" value={overrides[d.name]?.numberLocale ?? d.numberLocale} onChange={(e) => void reanalyze(prepared, { ...overrides, [d.name]: { numberLocale: e.target.value as "br" | "us" } })}>
                        <option value="br">{t("upload.br")}</option>
                        <option value="us">{t("upload.us")}</option>
                      </select>
                    ) : (
                      <span className="font-mono text-sm">{d.sourceFormat ?? "—"}</span>
                    )}
                  </td>
                  <td className="max-w-[260px] truncate py-2 text-muted">{examples(d.name)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <section aria-labelledby="quality-title">
          <h3 id="quality-title" className="font-display text-xl font-semibold">{t("data.quality")}</h3>
          {result.quality.issues.length ? (
            <ul className="mt-2 list-disc pl-5 text-[15px]">
              {result.quality.issues.map((issue, i) => (
                <li key={i}>{t(`qualityIssue.${issue.code}`, { column: issue.column ?? "", count: issue.count, examples: issue.examples?.join("; ") ?? "" })}</li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-muted">{t("data.noIssues")}</p>
          )}
        </section>
        <div className="flex flex-wrap gap-3">
          <Button onClick={() => void confirm()}>{t("upload.confirm")}</Button>
          <Button variant="secondary" onClick={() => setState({ step: "idle" })}>{t("upload.cancel")}</Button>
        </div>
      </section>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {state.step === "error" ? (
        <Notice tone="danger">
          {t.has(`errors.${state.code}`) ? t(`errors.${state.code}`) : t("errors.unknown")}
        </Notice>
      ) : null}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={`flex flex-col items-start gap-3 border-2 border-dashed px-6 py-8 ${dragging ? "border-evidence bg-surface" : "border-rule"}`}
      >
        <p className="font-display text-xl">{t("upload.dropTitle")}</p>
        <p className="text-[15px] text-muted">{t("upload.dropHint")}</p>
        <input
          ref={input}
          type="file"
          accept=".csv,.xlsx,.txt,.tsv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className="sr-only"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void start(file);
            e.target.value = "";
          }}
        />
        <Button variant="secondary" onClick={() => input.current?.click()}>
          {t("upload.choose")}
        </Button>
      </div>
    </div>
  );
}
