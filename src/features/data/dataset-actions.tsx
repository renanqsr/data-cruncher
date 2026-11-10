"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { RpcError } from "@/data/rpc";
import { getBrowserSupabase } from "@/data/supabase/browser";
import { Button, Notice } from "@/ui/primitives";
import { deleteDataset, deleteTerm, deleteVersion, saveColumnTerm } from "./data-service";

function useAction() {
  const t = useTranslations();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      console.error("action", e);
      setError(e instanceof RpcError ? e.code : "unknown");
    } finally {
      setBusy(false);
    }
  }
  const message = error ? <Notice tone="danger">{t.has(`errors.${error}`) ? t(`errors.${error}` as "errors.unknown") : t("errors.unknown")}</Notice> : null;
  return { run, busy, message };
}

/** Exclusão em dois passos (sem diálogo do navegador): o botão vira a confirmação. */
function ConfirmDelete({ label, onConfirm }: { label: string; onConfirm: () => Promise<void> }) {
  const t = useTranslations();
  const [asking, setAsking] = useState(false);
  const { run, busy, message } = useAction();
  if (!asking) {
    return (
      <Button variant="quiet" className="self-start text-danger" onClick={() => setAsking(true)}>
        {label}
      </Button>
    );
  }
  return (
    <div className="flex flex-col gap-3 border-l-2 border-danger bg-danger-soft px-4 py-3">
      <p className="text-[15px]">{t("data.confirmDelete")}</p>
      <div className="flex flex-wrap gap-3">
        <Button variant="danger" disabled={busy} onClick={() => void run(onConfirm)}>
          {label}
        </Button>
        <Button variant="secondary" disabled={busy} onClick={() => setAsking(false)}>
          {t("upload.cancel")}
        </Button>
      </div>
      {message}
    </div>
  );
}

export function DeleteDatasetButton({ datasetId }: { datasetId: string }) {
  const t = useTranslations();
  const router = useRouter();
  return (
    <ConfirmDelete
      label={t("data.deleteDataset")}
      onConfirm={async () => {
        await deleteDataset(datasetId);
        router.push("/app/data");
        router.refresh();
      }}
    />
  );
}

export function DeleteVersionButton({ versionId, datasetId }: { versionId: string; datasetId: string }) {
  const t = useTranslations();
  const router = useRouter();
  return (
    <ConfirmDelete
      label={t("data.deleteVersion")}
      onConfirm={async () => {
        await deleteVersion(versionId);
        router.replace(`/app/data/${datasetId}`);
        router.refresh();
      }}
    />
  );
}

export function DownloadOriginal({ path, filename }: { path: string; filename: string }) {
  const t = useTranslations();
  const { run, busy, message } = useAction();
  return (
    <div className="flex flex-col gap-2">
      <Button
        variant="quiet"
        disabled={busy}
        onClick={() =>
          void run(async () => {
            const { data, error } = await getBrowserSupabase().storage.from("datasets").createSignedUrl(path, 60, { download: filename });
            if (error || !data) throw new RpcError("unknown", error?.message);
            window.location.assign(data.signedUrl);
          })
        }
      >
        {t("data.download")}
      </Button>
      {message}
    </div>
  );
}

export function TermsEditor({ datasetId, columns, terms }: { datasetId: string; columns: string[]; terms: Array<{ id: string; term: string; column: string | null }> }) {
  const t = useTranslations();
  const router = useRouter();
  const { run, busy, message } = useAction();
  const [word, setWord] = useState("");
  const [column, setColumn] = useState(columns[0] ?? "");

  function add(event: FormEvent) {
    event.preventDefault();
    if (!word.trim() || !column) return;
    void run(async () => {
      await saveColumnTerm(datasetId, word, column);
      setWord("");
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="max-w-[62ch] text-[15px] text-muted">{t("data.termsIntro")}</p>
      {terms.length ? (
        <ul className="flex flex-col">
          {terms.map((term) => (
            <li key={term.id} className="flex flex-wrap items-baseline justify-between gap-3 border-b border-rule py-2">
              <span>
                <strong>{term.term}</strong> → <span className="font-mono text-sm">{term.column ?? "—"}</span>
              </span>
              <Button variant="quiet" disabled={busy} onClick={() => void run(async () => { await deleteTerm(term.id); router.refresh(); })}>
                {t("data.termRemove")}
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[15px] text-muted">{t("data.termEmpty")}</p>
      )}
      <form onSubmit={add} className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1.5">
          <span className="font-semibold">{t("data.termWord")}</span>
          <input value={word} onChange={(e) => setWord(e.target.value)} maxLength={80} required className="min-h-11 rounded-sm border border-rule bg-surface px-3" />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="font-semibold">{t("data.termColumn")}</span>
          <select value={column} onChange={(e) => setColumn(e.target.value)} className="min-h-11 rounded-sm border border-rule bg-surface px-3">
            {columns.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <Button type="submit" variant="secondary" disabled={busy}>
          {t("data.termAdd")}
        </Button>
      </form>
      {message}
    </div>
  );
}
