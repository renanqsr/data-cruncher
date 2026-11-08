// Prova S3: leitura de .xlsx com SheetJS CE 0.20.3 (abas, datas seriais, fórmulas, texto BR).
// Uso: node scripts/spikes/xlsx.mjs [linhas]
import { performance } from "node:perf_hooks";
import * as XLSX from "xlsx";

const ROWS = Number(process.argv[2] ?? 150_000);
let t = performance.now();
const pedidos = [["pedido", "data_pedido", "regiao", "valor", "valor_texto_br", "status", "total_com_frete"]];
for (let i = 1; i <= ROWS; i++) {
  pedidos.push([`P${i}`, new Date(Date.UTC(2025, 0, 1 + (i % 600))), i % 2 ? "São Paulo" : "Goiânia", Math.round(Math.random() * 900000) / 100, `R$ ${(i % 1000) + 1},50`, i % 7 ? "entregue" : "cancelado", null]);
}
const ws = XLSX.utils.aoa_to_sheet(pedidos, { cellDates: true });
for (let r = 2; r <= ROWS + 1; r++) ws[`G${r}`] = { t: "n", f: `D${r}+15` }; // fórmula sem valor em cache
const metas = XLSX.utils.aoa_to_sheet([["mes", "meta"], ["2026-01", 100000], ["2026-02", 120000]]);
// Linhas de título acima do cabeçalho, como exportações de ERP.
XLSX.utils.sheet_add_aoa(metas, [["Relatório de metas"], [""]], { origin: "D1" });
const wb = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(wb, ws, "Pedidos");
XLSX.utils.book_append_sheet(wb, metas, "Metas");
const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx", compression: true });
console.log(`gerado: ${(buf.length / 1048576).toFixed(1)} MB, ${ROWS} linhas (${Math.round(performance.now() - t)} ms)`);

t = performance.now();
const read = XLSX.read(buf, { type: "buffer", cellDates: true, dense: true });
console.log(`leitura: abas ${JSON.stringify(read.SheetNames)} (${Math.round(performance.now() - t)} ms)`);

t = performance.now();
const rows = XLSX.utils.sheet_to_json(read.Sheets.Pedidos, { header: 1, raw: true, defval: null });
console.log(`para linhas: ${rows.length} (${Math.round(performance.now() - t)} ms)`);
const sample = rows[1];
console.log("tipos da linha 1:", sample.map((v) => (v instanceof Date ? `Date(${v.toISOString().slice(0, 10)})` : `${typeof v}(${v})`)).join(" | "));
console.log(`memória rss: ${(process.memoryUsage().rss / 1048576).toFixed(0)} MB`);
