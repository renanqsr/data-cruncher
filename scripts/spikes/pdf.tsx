// Prova S4: PDF com @react-pdf/renderer, fonte Noto Sans embutida e um gráfico SVG simples.
// Uso: npx tsx scripts/spikes/pdf.tsx  -> grava em <tmp>/prova-relatorio.pdf
import { Document, Font, Page, Rect, renderToBuffer, StyleSheet, Svg, Text, View } from "@react-pdf/renderer";
import { writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

Font.register({
  family: "Noto Sans",
  fonts: [
    { src: path.resolve("public/fonts/NotoSans-Regular.ttf") },
    { src: path.resolve("public/fonts/NotoSans-SemiBold.ttf"), fontWeight: 600 },
  ],
});

const s = StyleSheet.create({
  page: { padding: 40, fontFamily: "Noto Sans", fontSize: 11, color: "#111" },
  h1: { fontSize: 20, fontWeight: 600, marginBottom: 8 },
  muted: { color: "#555", marginBottom: 16 },
});

const data = [
  { k: "Sudeste", v: 130119961.27 },
  { k: "Centro-Oeste", v: 126749049.19 },
  { k: "Sul", v: 114226518.64 },
];
const max = Math.max(...data.map((d) => d.v));
const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

const doc = (
  <Document title="Prova de relatório" language="pt-BR">
    <Page size="A4" style={s.page}>
      <Text style={s.h1}>Faturamento por região — 1º semestre</Text>
      <Text style={s.muted}>Acentuação: ação, coração, Goiânia, Δ variação, ≥ 5.000, R$ 1.234,56 · ✓</Text>
      <Svg width={420} height={data.length * 28}>
        {data.map((d, i) => (
          <Rect key={d.k} x={110} y={i * 28 + 4} width={(d.v / max) * 300} height={18} fill="#2F6F84" />
        ))}
      </Svg>
      {data.map((d) => (
        <View key={d.k} style={{ flexDirection: "row", gap: 12 }}>
          <Text style={{ width: 120 }}>{d.k}</Text>
          <Text>{brl.format(d.v)}</Text>
        </View>
      ))}
    </Page>
  </Document>
);

async function main() {
  const t = Date.now();
  const buf = await renderToBuffer(doc);
  const out = path.join(os.tmpdir(), "prova-relatorio.pdf");
  writeFileSync(out, buf);
  console.log(`PDF gerado: ${(buf.length / 1024).toFixed(0)} KB em ${Date.now() - t} ms -> ${out}`);
}

void main();
