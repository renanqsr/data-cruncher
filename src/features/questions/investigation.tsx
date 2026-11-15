"use client";

import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Locale } from "@/core/format/display";
import { CONFIDENCE_THRESHOLD, interpret, type DictionaryTerm, type Interpretation } from "@/core/interpreter/interpret";
import { AnalysisSpecV1, type AnalysisSpec } from "@/core/spec/analysis-spec";
import type { DatasetSchema } from "@/core/spec/dataset-schema";
import { rpc, RpcError } from "@/data/rpc";
import { ConclusionsEditor } from "@/features/conclusions/conclusions-editor";
import { suggestConclusion, type ConclusionDraft } from "@/features/conclusions/suggest";
import { EvidenceCard } from "@/features/evidence/evidence-card";
import { Button, Notice } from "@/ui/primitives";
import { Builder } from "./builder";
import { compute, runAndSave, runErrorCode, type SavedAnalysis, type VersionInfo } from "./run-service";
import { useSpecText } from "./spec-text";

export interface InvestigationProps {
  investigation: { id: string; question: string; locale: Locale };
  dataset: { id: string; name: string };
  version: VersionInfo;
  schema: DatasetSchema;
  versions: VersionInfo[];
  terms: DictionaryTerm[];
  analyses: SavedAnalysis[];
  conclusions: ConclusionDraft[];
  today: string;
  isDemo: boolean;
}

type Mode = { kind: "idle" } | { kind: "confirm" } | { kind: "builder"; initial?: AnalysisSpec; replaces?: string } | { kind: "running" };

export function Investigation(props: InvestigationProps) {
  const { investigation, schema, version, versions } = props;
  const t = useTranslations("question");
  const tErr = useTranslations("errors");
  const tSuggest = useTranslations("suggest");
  const locale = useLocale() as Locale;
  const router = useRouter();
  const [analyses, setAnalyses] = useState<SavedAnalysis[]>(props.analyses);
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);

  const previous = useMemo(
    () => versions.filter((v) => v.number < version.number).sort((a, b) => b.number - a.number)[0],
    [versions, version.number],
  );
  const newest = useMemo(() => [...versions].sort((a, b) => b.number - a.number)[0], [versions]);
  const versionNumbers = { current: version.number, base: previous?.number };
  const { chips, noun } = useSpecText(schema, versionNumbers);

  const interpretation: Interpretation = useMemo(
    () => interpret({ question: investigation.question, schema, today: props.today, terms: props.terms }),
    [investigation.question, schema, props.today, props.terms],
  );
  const confident = interpretation.outcome === "answer" && interpretation.confidence >= CONFIDENCE_THRESHOLD;
  const partial = useMemo(() => {
    if (interpretation.outcome === "answer") return interpretation.spec;
    if (interpretation.outcome === "clarify" && interpretation.partial) {
      const parsed = AnalysisSpecV1.safeParse(interpretation.partial);
      return parsed.success ? parsed.data : undefined;
    }
    return undefined;
  }, [interpretation]);

  // Primeira visita: com confiança, já nasce calculando; sem confiança, abre o construtor preenchido.
  const firstVisit = props.analyses.length === 0;
  const [mode, setMode] = useState<Mode>(() =>
    !firstVisit ? { kind: "idle" } : confident ? { kind: "confirm" } : { kind: "builder", initial: partial },
  );

  function run(spec: AnalysisSpec, origin: SavedAnalysis["origin"]) {
    setMode({ kind: "running" });
    setError(null);
    void execute(spec, origin);
  }

  /** Calcula e grava; todo setState acontece depois do primeiro await. */
  async function execute(spec: AnalysisSpec, origin: SavedAnalysis["origin"]) {
    await Promise.resolve();
    try {
      const base = spec.compare?.kind === "versions" ? (spec.compare.base === "previous" ? previous : versions.find((v) => v.id === (spec.compare as { base: string }).base)) : undefined;
      if (spec.compare?.kind === "versions" && !base) throw new RpcError("invalid_versions");
      const saved = await runAndSave({
        investigationId: investigation.id,
        spec,
        origin,
        reasons: origin === "interpreter" && interpretation.outcome === "answer" ? { reasons: interpretation.reasons, confidence: interpretation.confidence, ignored: interpretation.ignored } : undefined,
        schema,
        current: version,
        base,
      });
      setAnalyses((prev) => [...prev, saved]);
      setMode({ kind: "idle" });
    } catch (e) {
      console.error("run", e);
      const code = runErrorCode(e);
      setError(tErr.has(code) ? tErr(code as "unknown") : tErr("unknown"));
      setMode({ kind: "idle" });
    }
  }

  // Na primeira visita sem confiança, guarda a pergunta (só texto e nomes de colunas) para
  // melhorar o interpretador. Com confiança, nada é calculado antes de a pessoa conferir os chips.
  useEffect(() => {
    if (started.current || !firstVisit) return;
    started.current = true;
    if (!confident) {
      rpc("record_unrecognized_question", {
        p_question: investigation.question,
        p_columns: schema.columns.map((c) => c.name),
        p_locale: investigation.locale,
      }).catch((e: unknown) => console.warn("record_unrecognized_question", e));
    }
    // Só na montagem: a interpretação depende apenas dos dados iniciais.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function recheck(a: SavedAnalysis): Promise<"same" | "different"> {
    const base = a.versionIds[1] ? versions.find((v) => v.id === a.versionIds[1]) : undefined;
    const out = await compute(a.spec, schema, version, base);
    return out.resultHash === a.resultHash ? "same" : "different";
  }

  async function hide(a: SavedAnalysis) {
    try {
      await rpc("hide_analysis", { p_analysis_id: a.id, p_hidden: true });
      setAnalyses((prev) => prev.filter((x) => x.id !== a.id));
    } catch (e) {
      console.error("hide", e);
      setError(tErr("unknown"));
    }
  }

  async function askAgainOnNewest() {
    if (!newest) return;
    try {
      const id = await rpc("create_investigation", { p_version_id: newest.id, p_question: investigation.question, p_locale: locale });
      router.push(`/app/questions/${id}`);
    } catch (e) {
      console.error("create_investigation", e);
      setError(tErr("unknown"));
    }
  }

  const done = analyses.filter((a) => a.status === "done");
  const label = (a: SavedAnalysis) => t("evidenceN", { n: analyses.indexOf(a) + 1 });
  const what = (a: SavedAnalysis) => noun(a.spec);
  const suggestAll = () =>
    done
      .map((a) => suggestConclusion(a, schema, what(a), locale, (k, v) => tSuggest(k as "scalar", v as never)))
      .filter((c): c is ConclusionDraft => c !== null);

  return (
    <div className="flex flex-col gap-10">
      {newest && newest.number > version.number ? (
        <Notice tone="info">
          {t("newerVersion", { newest: newest.number, current: version.number })}{" "}
          <Button variant="quiet" className="text-[15px]" onClick={() => void askAgainOnNewest()}>
            {t("askOnNewest", { n: newest.number })}
          </Button>
        </Notice>
      ) : null}

      {/* Como a pergunta foi entendida */}
      <section aria-labelledby="understood-title" className="flex flex-col gap-3">
        <h2 id="understood-title" className="font-mono text-xs text-muted">
          {confident ? t("understood") : t("notSure")}
        </h2>
        {confident && interpretation.outcome === "answer" ? (
          <>
            <ul className="flex flex-wrap gap-1.5">
              {chips(interpretation.spec).map((chip, i) => (
                <li key={i} className="rounded-sm border border-evidence px-2.5 py-1 text-[15px]">
                  {chip.text}
                </li>
              ))}
            </ul>
            {interpretation.warnings.includes("partial_period") ? <p className="text-sm text-warn">{t("partialPeriod")}</p> : null}
            {mode.kind === "confirm" ? (
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Button onClick={() => run(interpretation.spec, "interpreter")}>{t("calculate")}</Button>
                <Button variant="secondary" onClick={() => setMode({ kind: "builder", initial: interpretation.spec })}>
                  {t("adjustFirst")}
                </Button>
                <span className="text-sm text-muted">{t("confirmHint")}</span>
              </div>
            ) : null}
          </>
        ) : (
          <p className="max-w-[62ch]">
            {interpretation.outcome === "refuse" ? t(`refuse_${interpretation.reason}`) : interpretation.outcome === "clarify" ? t(`clarify_${interpretation.missing}`) : t("lowConfidence")}
          </p>
        )}
        {interpretation.ignored.length ? (
          <p className="text-sm text-muted">
            {t("ignored")}{" "}
            {interpretation.ignored.map((w, i) => (
              <mark key={i} className="mx-0.5 rounded-sm bg-mark px-1 text-ink">
                {w}
              </mark>
            ))}
          </p>
        ) : null}
      </section>

      {error ? <Notice tone="danger">{error}</Notice> : null}

      {mode.kind === "running" ? (
        <div role="status" aria-live="polite" className="border-l-2 border-evidence px-4 py-4">
          <p className="font-display text-xl">{t("running")}</p>
          <p className="text-sm text-muted">{t("runningHint")}</p>
        </div>
      ) : null}

      {mode.kind === "builder" ? (
        <Builder
          schema={schema}
          initial={mode.initial}
          hasPreviousVersion={Boolean(previous)}
          onRun={(spec) => void run(spec, "builder")}
          onCancel={analyses.length ? () => setMode({ kind: "idle" }) : undefined}
        />
      ) : null}

      {analyses.length ? (
        <section aria-label={t("evidence")} className="flex flex-col gap-10">
          {analyses.map((a, i) => (
            <EvidenceCard
              key={a.id}
              analysis={a}
              number={i + 1}
              schema={schema}
              versionNumbers={{ current: version.number, base: a.versionIds[1] ? versions.find((v) => v.id === a.versionIds[1])?.number : previous?.number }}
              onRecheck={() => recheck(a)}
              onAdjust={() => setMode({ kind: "builder", initial: a.spec })}
              onHide={() => void hide(a)}
            />
          ))}
        </section>
      ) : null}

      {mode.kind === "idle" ? (
        <div>
          <Button variant="secondary" onClick={() => setMode({ kind: "builder", initial: done[done.length - 1]?.spec ?? partial })}>
            {t("newAnalysis")}
          </Button>
        </div>
      ) : null}

      {done.length ? (
        <ConclusionsEditor
          investigationId={investigation.id}
          initial={props.conclusions.length ? props.conclusions : suggestAll()}
          evidence={done.map((a) => ({ id: a.id, label: label(a) }))}
          suggest={suggestAll}
          isDemo={props.isDemo}
        />
      ) : null}
    </div>
  );
}
