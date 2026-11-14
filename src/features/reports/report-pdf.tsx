import { Document, Font, Line, Page, Path, pdf, StyleSheet, Svg, Text, View } from "@react-pdf/renderer";
import { createTranslator, type AbstractIntlMessages } from "next-intl";
import { formatKey, formatSigned, formatValue, resultContext, type Locale, type ValueKind } from "@/core/format/display";
import { horizontalBars, type BarItem } from "@/core/report/chart-geometry";
import { orderedEvidence, schemaForAnalysis, type SnapshotV1 } from "@/core/report/snapshot";
import type { DatasetSchema } from "@/core/spec/dataset-schema";
import type { AnalysisResult } from "@/engine/run-analysis";
import { makeSpecText } from "@/features/questions/spec-text";

/**
 * PDF gerado no navegador (sem servidor), com a mesma geometria de gráfico da tela.
 * Carregado sob demanda: a biblioteca só baixa quando a pessoa pede o PDF.
 */
let fontsReady = false;
function registerFonts() {
  if (fontsReady) return;
  Font.register({
    family: "Noto Sans",
    fonts: [
      { src: `${window.location.origin}/fonts/NotoSans-Regular.ttf` },
      { src: `${window.location.origin}/fonts/NotoSans-SemiBold.ttf`, fontWeight: 600 },
    ],
  });
  Font.registerHyphenationCallback((word) => [word]);
  fontsReady = true;
}

// Paleta clara validada (a mesma de tokens.css).
const C = { ink: "#1c1917", muted: "#5e564e", rule: "#ddd4c7", up: "#2a6cb3", down: "#c2541c", one: "#2a6cb3", warnBg: "#fdf1dc", evidence: "#1e4e79" };

const s = StyleSheet.create({
  page: { paddingVertical: 44, paddingHorizontal: 48, fontFamily: "Noto Sans", fontSize: 10.5, color: C.ink, lineHeight: 1.45 },
  kicker: { fontSize: 8.5, color: C.muted, marginBottom: 6 },
  h1: { fontSize: 22, fontWeight: 600, lineHeight: 1.15, marginBottom: 6 },
  h2: { fontSize: 14, fontWeight: 600, marginTop: 18, marginBottom: 8 },
  muted: { color: C.muted },
  small: { fontSize: 8.5, color: C.muted },
  notice: { backgroundColor: C.warnBg, padding: 8, marginVertical: 10, fontSize: 9.5 },
  conclusion: { fontSize: 11.5, marginBottom: 6 },
  evidence: { borderTopWidth: 2, borderTopColor: C.rule, paddingTop: 10, marginTop: 14 },
  chip: { borderWidth: 0.75, borderColor: C.rule, paddingHorizontal: 4, paddingVertical: 1, marginRight: 4, marginBottom: 4, fontSize: 9 },
  big: { fontSize: 26, fontWeight: 600, marginVertical: 4 },
  row: { flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: C.rule, paddingVertical: 2 },
  prov: { borderLeftWidth: 1.5, borderLeftColor: C.evidence, paddingLeft: 8, marginTop: 8 },
  code: { fontFamily: "Courier", fontSize: 7, color: C.ink, marginTop: 4 },
});

const WIDTH = 499; // largura útil de uma página A4 com as margens acima

function Bars({ items, displays, diverging }: { items: BarItem[]; displays: string[]; diverging?: boolean }) {
  const geo = horizontalBars(items, { width: WIDTH, labelWidth: 150, valueWidth: 90, row: 20 });
  return (
    <Svg width={WIDTH} height={geo.height} style={{ marginVertical: 6 }}>
      {geo.hasNegative ? <Line x1={geo.zeroX} x2={geo.zeroX} y1={0} y2={geo.height} stroke={C.rule} strokeWidth={1} /> : null}
      {geo.bars.map((b) => (
        <Path key={b.index} d={b.path} fill={diverging ? (b.sign < 0 ? C.down : C.up) : C.one} />
      ))}
      {geo.bars.map((b) => (
        // Rótulos e valores em texto de PDF (fonte embutida), alinhados à linha da barra.
        <Text key={`l${b.index}`} x={b.labelX} y={b.labelY + 3} textAnchor="end" style={{ fontSize: 8.5 }} fill={C.ink}>
          {b.label}
        </Text>
      ))}
      {geo.bars.map((b) => (
        <Text key={`v${b.index}`} x={b.valueX} y={b.labelY + 3} textAnchor={b.valueAnchor} style={{ fontSize: 8.5 }} fill={C.muted}>
          {displays[b.index]}
        </Text>
      ))}
    </Svg>
  );
}

type T = (key: string, values?: Record<string, string | number>) => string;

function Result({ result, spec, schema, locale, t }: { result: AnalysisResult; spec: SnapshotV1["analyses"][number]["spec"]; schema: DatasetSchema; locale: Locale; t: T }) {
  const { kind, groupColumn, bucket } = resultContext(spec, schema);
  const fv = (v: string | null, k: ValueKind = kind) => formatValue(v, k, locale);
  const key = (k: string | null) => formatKey(k, groupColumn, bucket, locale);
  const num = (v: string | null) => (v === null ? 0 : Number(v));
  const trio = (base: string | null, current: string | null, change: string) => (
    <View style={{ flexDirection: "row", gap: 24, marginVertical: 4 }}>
      <View>
        <Text style={s.small}>{t("evidence.base")}</Text>
        <Text style={{ fontSize: 16, fontWeight: 600 }}>{fv(base)}</Text>
      </View>
      <View>
        <Text style={s.small}>{t("evidence.current")}</Text>
        <Text style={{ fontSize: 16, fontWeight: 600 }}>{fv(current)}</Text>
      </View>
      <View>
        <Text style={s.small}>{t("evidence.change")}</Text>
        <Text style={{ fontSize: 16, fontWeight: 600 }}>{change}</Text>
      </View>
    </View>
  );

  switch (result.kind) {
    case "scalar":
      return (
        <View>
          <Text style={s.big}>{fv(result.value)}</Text>
          <Text style={s.small}>{t("evidence.rowsUsed", { used: result.used, rows: result.rows })}</Text>
        </View>
      );
    case "table": {
      const rows = result.rows.slice(0, 25);
      return (
        <View>
          <Bars items={rows.map((r) => ({ label: key(r.key), value: num(r.value) }))} displays={rows.map((r) => fv(r.value))} />
          {result.rows.length > rows.length || result.truncated ? <Text style={s.small}>{t("evidence.truncated", { shown: rows.length, total: result.totalGroups })}</Text> : null}
        </View>
      );
    }
    case "compare":
      return trio(result.base, result.current, result.pct !== null ? formatSigned(result.pct, "percent", locale) : formatSigned(result.abs, kind, locale));
    case "compare_table": {
      const ranked = [...result.rows].sort((a, b) => Math.abs(num(b.abs)) - Math.abs(num(a.abs))).slice(0, 15);
      return (
        <View>
          <Bars diverging items={ranked.map((r) => ({ label: key(r.key), value: num(r.abs) }))} displays={ranked.map((r) => formatSigned(r.abs, kind, locale))} />
          <Text style={s.small}>{t("evidence.rankedByChange")}</Text>
        </View>
      );
    }
    case "decomposition": {
      const total = result.total;
      const pct = total.base && Number(total.base) !== 0 ? formatSigned(String(num(total.abs) / Math.abs(num(total.base))), "percent", locale) : formatSigned(total.abs, kind, locale);
      return (
        <View>
          {trio(total.base, total.current, pct)}
          {result.method === "mix_rate" ? <Text style={s.small}>{t("evidence.mixRateNote")}</Text> : null}
          {result.dims.map((dim) => {
            const column = schema.columns.find((c) => c.name === dim.col);
            const items = dim.items.slice(0, 8);
            return (
              <View key={dim.col} wrap={false} style={{ marginTop: 8 }}>
                <Text style={{ fontWeight: 600 }}>{t("evidence.byDimension", { col: dim.col })}</Text>
                <Bars diverging items={items.map((it) => ({ label: formatKey(it.key, column, undefined, locale), value: num(it.abs) }))} displays={items.map((it) => formatSigned(it.abs, kind, locale))} />
              </View>
            );
          })}
        </View>
      );
    }
    case "failure":
      return <Text>{t(`evidence.failure_${result.code}`, { detail: result.detail ?? "" })}</Text>;
  }
}

export async function buildReportPdf(params: { snapshot: SnapshotV1; title: string; deletedSources: string[]; locale: Locale; messages: AbstractIntlMessages }): Promise<Blob> {
  registerFonts();
  const { snapshot, title, locale } = params;
  const translate = createTranslator({ locale, messages: params.messages });
  const t: T = (key, values) => translate(key as never, values as never);
  const date = (iso: string, opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, opts).format(new Date(iso));
  const evidence = orderedEvidence(snapshot);
  const numberOf = new Map(evidence.map((e) => [e.id, e.number]));
  const deleted = snapshot.sources.filter((src) => params.deletedSources.includes(src.versionId));
  const versionNumber = (id: string) => snapshot.sources.find((src) => src.versionId === id)?.versionNumber;

  const doc = (
    <Document title={title} language={locale} creator="Data Cruncher" producer="Data Cruncher">
      <Page size="A4" style={s.page}>
        <Text style={s.kicker}>{t("report.kicker", { date: date(snapshot.publishedAt, { dateStyle: "long" }) })}</Text>
        <Text style={s.h1}>{title}</Text>
        {title !== snapshot.question ? <Text style={s.muted}>{snapshot.question}</Text> : null}
        {deleted.length ? (
          <Text style={s.notice}>{t("report.sourceDeleted", { files: deleted.map((d) => `${d.originalFilename} (${t("report.versionN", { n: d.versionNumber })})`).join(", ") })}</Text>
        ) : null}

        <Text style={s.h2}>{t("report.conclusions")}</Text>
        {[...snapshot.conclusions]
          .sort((a, b) => a.position - b.position)
          .map((c) => (
            <Text key={c.position} style={s.conclusion}>
              {c.body} <Text style={{ fontSize: 8, color: C.evidence }}>{c.analysisIds.filter((id) => numberOf.has(id)).map((id) => `[${numberOf.get(id)}]`).join(" ")}</Text>
            </Text>
          ))}

        <Text style={s.h2}>{t("report.evidence")}</Text>
        {evidence.map((a) => {
          const schema = schemaForAnalysis(snapshot, a);
          const spec = makeSpecText((k, v) => t(`spec.${k}`, v), locale, schema, {
            current: versionNumber(a.versionIds[0]!) ?? 0,
            base: a.versionIds[1] ? versionNumber(a.versionIds[1]) : undefined,
          });
          return (
            <View key={a.id} style={s.evidence}>
              <Text style={s.kicker}>{t("report.evidenceN", { n: a.number })}</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", marginBottom: 4 }}>
                {spec.chips(a.spec).map((chip, i) => (
                  <Text key={i} style={s.chip}>
                    {chip.text}
                  </Text>
                ))}
              </View>
              <Result result={a.result} spec={a.spec} schema={schema} locale={locale} t={t} />
              <View style={s.prov}>
                <Text style={s.small}>
                  {t("report.provenance")} {a.provenance.versions.map((v) => t("report.provFile", { file: v.filename, n: v.number, rows: v.rowCount })).join(" · ")}.{" "}
                  {t("report.provComputed", { date: date(a.provenance.computedAt, { dateStyle: "short", timeStyle: "short" }), engine: a.provenance.engine })}
                </Text>
                <Text style={s.code}>{a.provenance.sql}</Text>
                <Text style={s.small}>{t("report.fingerprint", { hash: a.resultHash.slice(0, 16) })}</Text>
              </View>
            </View>
          );
        })}

        <View style={{ marginTop: 18, borderTopWidth: 0.5, borderTopColor: C.rule, paddingTop: 8 }}>
          <Text style={s.small}>{t("report.trust")}</Text>
          {snapshot.sources.map((src) => (
            <Text key={src.versionId} style={s.small}>
              • {t("report.source", { name: src.datasetName, file: src.originalFilename, n: src.versionNumber, rows: src.rowCount, cols: src.columnCount })} sha256 {src.originalSha256.slice(0, 16)}…
            </Text>
          ))}
        </View>
        <Text style={{ position: "absolute", bottom: 20, right: 48, fontSize: 8, color: C.muted }} render={({ pageNumber, totalPages }) => `${pageNumber}/${totalPages}`} fixed />
      </Page>
    </Document>
  );
  return pdf(doc).toBlob();
}
