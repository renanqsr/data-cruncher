"use client";

import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { RpcError } from "@/data/rpc";
import { UploadError } from "@/features/upload/upload-service";
import { Button, Notice } from "@/ui/primitives";
import { loadSamples } from "./data-service";

export function SamplesButton({ variant = "primary" }: { variant?: "primary" | "secondary" }) {
  const t = useTranslations();
  const locale = useLocale() as "pt-BR" | "en";
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    setBusy(true);
    setError(null);
    try {
      const datasetId = await loadSamples(locale, (key) => t(`samples.${key}` as "samples.vendas"));
      router.push(`/app?dataset=${datasetId}`);
      router.refresh();
    } catch (e) {
      console.error("samples", e);
      setError(e instanceof RpcError || e instanceof UploadError ? e.code : "samples_failed");
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <Button variant={variant} disabled={busy} aria-busy={busy} onClick={() => void run()}>
        {busy ? t("app.loadingSamples") : t("app.useSamples")}
      </Button>
      {error ? <Notice tone="danger">{t.has(`errors.${error}`) ? t(`errors.${error}` as "errors.unknown") : t("errors.unknown")}</Notice> : null}
    </div>
  );
}
