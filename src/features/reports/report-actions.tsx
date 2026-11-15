"use client";

import { NextIntlClientProvider, useLocale, useMessages, useNow, useTimeZone, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import type { SnapshotV1 } from "@/core/report/snapshot";
import { rpc, RpcError } from "@/data/rpc";
import { Button, Notice } from "@/ui/primitives";
import { ReportView } from "./report-view";

/** CSS da página atual (mesma origem), embutido no HTML exportado para ele abrir sozinho. */
function collectCss(): string {
  const parts: string[] = [];
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      parts.push(Array.from(sheet.cssRules, (r) => r.cssText).join("\n"));
    } catch (error) {
      // Folha de outra origem (não acontece com o CSS do app): fica de fora do arquivo.
      console.warn("css", error);
    }
  }
  return parts.join("\n");
}

const escapeHtml = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

function download(name: string, content: BlobPart, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const fileSlug = (title: string) =>
  title
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60) || "relatorio";

export function ReportActions({
  reportId,
  title,
  snapshot,
  deletedSources,
  shareUrl,
  isDemo,
}: {
  reportId: string;
  title: string;
  snapshot: SnapshotV1;
  deletedSources: string[];
  /** Link público completo (montado no servidor) ou null quando não compartilhado. */
  shareUrl: string | null;
  isDemo: boolean;
}) {
  const t = useTranslations("reports");
  const tErr = useTranslations("errors");
  const locale = useLocale();
  const messages = useMessages();
  const timeZone = useTimeZone();
  const now = useNow();
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  // Estado local: a tela muda assim que a RPC responde, sem esperar o servidor redesenhar.
  const [link, setLink] = useState<string | null>(shareUrl);

  async function act(name: string, fn: () => Promise<void>) {
    setBusy(name);
    setError(null);
    try {
      await fn();
    } catch (e) {
      console.error(name, e);
      const code = e instanceof RpcError ? e.code : "unknown";
      setError(tErr.has(code) ? tErr(code as "unknown") : tErr("unknown"));
    } finally {
      setBusy(null);
    }
  }

  function exportHtml() {
    const host = document.createElement("div");
    const root = createRoot(host);
    flushSync(() =>
      root.render(
        <NextIntlClientProvider locale={locale} messages={messages} timeZone={timeZone} now={now}>
          <ReportView snapshot={snapshot} title={title} deletedSources={deletedSources} printable />
        </NextIntlClientProvider>,
      ),
    );
    const body = host.innerHTML;
    root.unmount();
    const html = `<!doctype html>
<html lang="${locale}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="generator" content="Data Cruncher">
<title>${escapeHtml(title)}</title>
<style>${collectCss()}</style>
<style>body{font-family:"Source Sans 3",system-ui,sans-serif;background:var(--bg);color:var(--ink)}main{max-width:56rem;margin:0 auto;padding:2.5rem 1rem}</style>
</head>
<body><main>${body}</main></body>
</html>`;
    download(`${fileSlug(title)}.html`, html, "text/html;charset=utf-8");
  }

  return (
    <div className="flex flex-col gap-4 rounded-sm border border-rule bg-surface p-4">
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="secondary" disabled={busy !== null} onClick={exportHtml}>
          {t("downloadHtml")}
        </Button>
        <Button
          variant="secondary"
          disabled={busy !== null}
          onClick={() =>
            void act("pdf", async () => {
              const { buildReportPdf } = await import("./report-pdf");
              const blob = await buildReportPdf({ snapshot, title, deletedSources, locale: locale as "pt-BR" | "en", messages });
              download(`${fileSlug(title)}.pdf`, blob, "application/pdf");
            })
          }
        >
          {busy === "pdf" ? t("preparingPdf") : t("downloadPdf")}
        </Button>
      </div>

      <div className="flex flex-col gap-2">
        <p className="font-semibold">{t("shareTitle")}</p>
        {isDemo ? (
          <p className="text-[15px] text-muted">{t("shareDemo")}</p>
        ) : link ? (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <input readOnly value={link} aria-label={t("shareLink")} className="min-h-10 w-full max-w-xl rounded-sm border border-rule bg-bg px-3 font-mono text-sm" onFocus={(e) => e.currentTarget.select()} />
              <Button
                variant="secondary"
                onClick={() =>
                  void act("copy", async () => {
                    await navigator.clipboard.writeText(link);
                    setCopied(true);
                  })
                }
              >
                {copied ? t("copied") : t("copy")}
              </Button>
            </div>
            <Button variant="quiet" className="self-start text-sm" disabled={busy !== null} onClick={() => void act("unshare", async () => { await rpc("set_report_share", { p_report_id: reportId, p_enabled: false }); setLink(null); setCopied(false); router.refresh(); })}>
              {t("unshare")}
            </Button>
          </>
        ) : (
          <>
            <p className="text-[15px] text-muted">{t("shareHint")}</p>
            <Button variant="secondary" className="self-start" disabled={busy !== null} onClick={() => void act("share", async () => { const token = await rpc("set_report_share", { p_report_id: reportId, p_enabled: true }); setLink(`${window.location.origin}/r/${token}`); router.refresh(); })}>
              {t("share")}
            </Button>
          </>
        )}
      </div>

      <div>
        {confirmDelete ? (
          <div className="flex flex-col gap-3 border-l-2 border-danger bg-danger-soft px-4 py-3">
            <p className="text-[15px]">{t("confirmDelete")}</p>
            <div className="flex flex-wrap gap-3">
              <Button variant="danger" disabled={busy !== null} onClick={() => void act("delete", async () => { await rpc("delete_report", { p_report_id: reportId }); router.push("/app/reports"); router.refresh(); })}>
                {t("delete")}
              </Button>
              <Button variant="secondary" onClick={() => setConfirmDelete(false)}>
                {t("cancel")}
              </Button>
            </div>
          </div>
        ) : (
          <Button variant="quiet" className="text-sm text-danger" onClick={() => setConfirmDelete(true)}>
            {t("delete")}
          </Button>
        )}
      </div>
      {error ? <Notice tone="danger">{error}</Notice> : null}
    </div>
  );
}
