import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import type { Locale } from "@/core/format/display";
import type { DictionaryTerm } from "@/core/interpreter/interpret";
import type { DatasetSchema } from "@/core/spec/dataset-schema";
import { getServerSupabase } from "@/data/supabase/server";
import { Investigation } from "@/features/questions/investigation";
import type { SavedAnalysis, VersionInfo } from "@/features/questions/run-service";
import { Headline, Kicker, Notice, TextLink } from "@/ui/primitives";

const toVersion = (v: {
  id: string;
  version_number: number;
  original_filename: string;
  normalized_path: string | null;
  normalized_sha256: string | null;
  row_count: number | null;
  parser_version: string | null;
  engine_version: string | null;
}): VersionInfo => ({
  id: v.id,
  number: v.version_number,
  filename: v.original_filename,
  normalizedPath: v.normalized_path ?? "",
  normalizedSha256: v.normalized_sha256 ?? "",
  rowCount: v.row_count ?? 0,
  parserVersion: v.parser_version,
  engineVersion: v.engine_version,
});

const VERSION_COLS = "id, version_number, status, original_filename, normalized_path, normalized_sha256, row_count, parser_version, engine_version";

export default async function QuestionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const t = await getTranslations();
  const supabase = await getServerSupabase();

  const { data: inv, error } = await supabase
    .from("investigations")
    .select("id, question, locale, dataset_id, version_id, datasets(id, name)")
    .eq("id", id)
    .maybeSingle();
  if (error) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-10 md:px-6">
        <Notice tone="danger">{t("errors.load_failed")}</Notice>
      </main>
    );
  }
  if (!inv) notFound();

  const [versionRes, versionsRes, termsRes, analysesRes, conclusionsRes, claims] = await Promise.all([
    supabase.from("dataset_versions").select(`${VERSION_COLS}, schema`).eq("id", inv.version_id).single(),
    supabase.from("dataset_versions").select(VERSION_COLS).eq("dataset_id", inv.dataset_id).eq("status", "ready"),
    supabase.from("dataset_terms").select("term, kind, target").eq("dataset_id", inv.dataset_id),
    supabase
      .from("analyses")
      .select("id, position, spec, origin, reasons, version_ids, status, result, provenance, result_hash, failure_code, created_at")
      .eq("investigation_id", id)
      .eq("hidden", false)
      .order("position"),
    supabase.from("conclusions").select("body, analysis_ids").eq("investigation_id", id).order("position"),
    supabase.auth.getClaims(),
  ]);

  const dataset = inv.datasets as { id: string; name: string } | null;
  const header = (
    <div className="flex flex-col gap-3">
      <TextLink href="/app" className="text-[15px] text-muted">
        ← {t("app.navQuestions")}
      </TextLink>
      <Headline className="text-3xl md:text-4xl">{inv.question}</Headline>
      {dataset && versionRes.data ? (
        <Kicker>
          {dataset.name} · {t("data.version", { n: versionRes.data.version_number })}
        </Kicker>
      ) : null}
    </div>
  );

  if (versionRes.error || !versionRes.data || versionRes.data.status !== "ready" || !dataset) {
    return (
      <main className="mx-auto flex max-w-4xl flex-col gap-8 px-4 py-10 md:px-6">
        {header}
        <Notice tone="warn">{t("question.versionGone")}</Notice>
      </main>
    );
  }

  const analyses: SavedAnalysis[] = (analysesRes.data ?? []).map((a) => ({
    id: a.id,
    position: a.position,
    spec: a.spec as unknown as SavedAnalysis["spec"],
    origin: a.origin as SavedAnalysis["origin"],
    reasons: a.reasons,
    versionIds: a.version_ids,
    status: a.status as SavedAnalysis["status"],
    result: a.result as unknown as SavedAnalysis["result"],
    provenance: a.provenance as unknown as SavedAnalysis["provenance"],
    resultHash: a.result_hash,
    failureCode: a.failure_code,
    createdAt: a.created_at,
  }));
  const terms: DictionaryTerm[] = (termsRes.data ?? []).map((term) => ({
    term: term.term,
    kind: term.kind as DictionaryTerm["kind"],
    target: term.target as DictionaryTerm["target"],
  }));
  const isDemo = Boolean((claims.data?.claims as { is_anonymous?: boolean } | undefined)?.is_anonymous);

  return (
    <main className="mx-auto flex max-w-4xl flex-col gap-10 px-4 py-10 md:px-6">
      {header}
      <Investigation
        investigation={{ id: inv.id, question: inv.question, locale: inv.locale as Locale }}
        dataset={dataset}
        version={toVersion(versionRes.data)}
        schema={versionRes.data.schema as unknown as DatasetSchema}
        versions={(versionsRes.data ?? []).map(toVersion)}
        terms={terms}
        analyses={analyses}
        conclusions={(conclusionsRes.data ?? []).map((c) => ({ body: c.body, analysisIds: c.analysis_ids }))}
        today={new Date().toISOString().slice(0, 10)}
        isDemo={isDemo}
      />
    </main>
  );
}
