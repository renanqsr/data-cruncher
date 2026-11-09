// Gera os dados de exemplo em public/samples/ (sempre os mesmos arquivos: semente fixa).
// Uso: node scripts/gen-samples.mjs
// Histórias: sazonalidade (Black Friday, Natal) e uma queda em set/2026 concentrada no Sul e no Monitor.
import { mkdirSync, writeFileSync } from "node:fs";
import * as XLSX from "xlsx";

function rng(seed) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const OUT = "public/samples";
const SUL_DROP = Number(process.env.SUL_DROP ?? 0.3);
const MONITOR_DROP = Number(process.env.MONITOR_DROP ?? 0.18);
mkdirSync(OUT, { recursive: true });

const pick = (r, items) => {
  const total = items.reduce((a, [, w]) => a + w, 0);
  let x = r() * total;
  for (const [v, w] of items) if ((x -= w) < 0) return v;
  return items[items.length - 1][0];
};
const between = (r, a, b) => a + r() * (b - a);
const day = (d) => new Date(Date.UTC(2025, 0, 1) + d * 86400000);

// ---------------------------------------------------------------------------
// Vendas
// ---------------------------------------------------------------------------
const REGIONS = {
  pt: [["Sudeste", 38, ["SP", "RJ", "MG"]], ["Sul", 21, ["RS", "PR", "SC"]], ["Nordeste", 20, ["BA", "PE", "CE"]], ["Centro-Oeste", 12, ["GO", "DF"]], ["Norte", 9, ["PA"]]],
  en: [["West", 32, ["CA", "WA"]], ["South", 29, ["TX", "FL"]], ["Northeast", 23, ["NY", "MA"]], ["Midwest", 16, ["IL", "OH"]]],
};
const PRODUCTS = [
  // [pt, en, categoria pt, categoria en, peso, preço mín, preço máx]
  ["Notebook", "Laptop", "Informática", "Computers", 12, 3200, 6400],
  ["Monitor", "Monitor", "Informática", "Computers", 16, 850, 1900],
  ["Cadeira", "Chair", "Móveis", "Furniture", 10, 600, 1500],
  ["Headset", "Headset", "Periféricos", "Accessories", 17, 150, 650],
  ["Teclado", "Keyboard", "Periféricos", "Accessories", 20, 90, 420],
  ["Mouse", "Mouse", "Periféricos", "Accessories", 25, 40, 260],
];
const REPS = { pt: ["Ana", "Bruno", "Carla", "Diego", "Elisa", "Fábio"], en: ["Alice", "Ben", "Chloe", "David", "Emma", "Frank"] };
const STATUS = { pt: ["entregue", "cancelado", "devolvido"], en: ["delivered", "canceled", "returned"] };

function salesRows(lang, lastDay) {
  const r = rng(lang === "pt" ? 20261108 : 20261109);
  const rows = [];
  let id = 0;
  const END = Math.round((Date.UTC(lastDay.y, lastDay.m - 1, lastDay.d) - Date.UTC(2025, 0, 1)) / 86400000);
  for (let d = 0; d <= END; d++) {
    const date = day(d);
    const month = date.getUTCMonth() + 1;
    const year = date.getUTCFullYear();
    const dom = date.getUTCDate();
    let mult = 1;
    if (month === 11) mult = dom >= 20 ? 2.2 : 1.2; // Black Friday
    if (month === 12) mult = dom <= 23 ? 1.5 : 0.7; // Natal
    if (month === 1) mult = 0.85;
    const dow = date.getUTCDay();
    if (dow === 0) mult *= 0.6;
    const orders = Math.max(0, Math.round(between(r, 3, 6.2) * mult));
    for (let k = 0; k < orders; k++) {
      const [region, , states] = pick(r, REGIONS[lang].map((x) => [x, x[1]]));
      const product = pick(r, PRODUCTS.map((p) => [p, p[4]]));
      const qty = product[6] > 2000 ? 1 + (r() < 0.15 ? 1 : 0) : 1 + Math.floor(r() * (product[6] > 800 ? 2 : 5));
      const price = between(r, product[5], product[6]);
      const discount = r() < 0.36 ? [0.05, 0.1, 0.1, 0.15, 0.2, 0.25, 0.125][Math.floor(r() * 7)] : null;
      const value = Math.round(price * qty * (1 - (discount ?? 0)) * 100) / 100;
      const channel = r() < 0.58 ? "Online" : lang === "pt" ? "Loja" : "Store";
      const statusIdx = r() < (channel === "Online" ? 0.11 : 0.06) ? 1 : r() < 0.045 ? 2 : 0;
      const delivery = statusIdx === 1 ? null : day(d + 2 + Math.floor(r() * (region.startsWith("Nort") ? 12 : 7)));
      rows.push({
        id: `${lang === "pt" ? "P" : "O"}${String(++id).padStart(5, "0")}`,
        date,
        delivery,
        region,
        state: states[Math.floor(r() * states.length)],
        product: lang === "pt" ? product[0] : product[1],
        category: lang === "pt" ? product[2] : product[3],
        rep: REPS[lang][Math.floor(r() * 6)],
        channel,
        qty,
        value,
        discount,
        status: STATUS[lang][statusIdx],
        newCustomer: r() < 0.35,
      });
    }
  }
  // A história: setembro/2026 repete agosto (sem ruído) com o Sul e o Monitor faturando bem menos.
  const isMonth = (d, m) => d.getUTCFullYear() === 2026 && d.getUTCMonth() + 1 === m;
  if (rows.some((x) => isMonth(x.date, 9))) {
    const shift = (d) => (d ? new Date(d.getTime() + 31 * 86400000) : null);
    const sep = rows
      .filter((x) => isMonth(x.date, 8) && x.date.getUTCDate() <= 30)
      .map((x) => {
        let factor = 1;
        if (x.region === (lang === "pt" ? "Sul" : "South")) factor *= 1 - SUL_DROP;
        if (x.product === "Monitor") factor *= 1 - MONITOR_DROP;
        return { ...x, date: shift(x.date), delivery: shift(x.delivery), value: Math.round(x.value * factor * 100) / 100 };
      });
    const kept = rows.filter((x) => !isMonth(x.date, 9));
    rows.length = 0;
    rows.push(...kept, ...sep);
    rows.sort((a, b) => a.date - b.date);
    rows.forEach((x, i) => (x.id = `${lang === "pt" ? "P" : "O"}${String(i + 1).padStart(5, "0")}`));
  }
  return rows;
}

const pad = (n) => String(n).padStart(2, "0");
const brDate = (d) => (d ? `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}` : "");
const usDate = (d) => (d ? `${pad(d.getUTCMonth() + 1)}/${pad(d.getUTCDate())}/${d.getUTCFullYear()}` : "");
const brMoney = (v) => {
  const [i, c] = Math.abs(v).toFixed(2).split(".");
  return `${v < 0 ? "-" : ""}R$ ${i.replace(/\B(?=(\d{3})+(?!\d))/g, ".")},${c}`;
};
const usMoney = (v) => `$${v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const brPct = (p) => (p == null ? "" : `${String(Math.round(p * 1000) / 10).replace(".", ",")}%`);
const usPct = (p) => (p == null ? "" : `${Math.round(p * 1000) / 10}%`);
const csvCell = (v, sep) => (/["\n\r]/.test(v) || v.includes(sep) ? `"${v.replace(/"/g, '""')}"` : v);

function writeSalesCsv(lang, rows, file) {
  const sep = lang === "pt" ? ";" : ",";
  const header = lang === "pt"
    ? ["pedido", "data_pedido", "data_entrega", "regiao", "estado", "produto", "categoria", "vendedor", "canal", "quantidade", "valor", "desconto", "status", "cliente_novo"]
    : ["order_id", "order_date", "delivery_date", "region", "state", "product", "category", "sales_rep", "channel", "quantity", "amount", "discount", "status", "new_customer"];
  const lines = [header.join(sep)];
  for (const r of rows) {
    const cells = lang === "pt"
      ? [r.id, brDate(r.date), brDate(r.delivery), r.region, r.state, r.product, r.category, r.rep, r.channel, String(r.qty), brMoney(r.value), brPct(r.discount), r.status, r.newCustomer ? "sim" : "não"]
      : [r.id, usDate(r.date), usDate(r.delivery), r.region, r.state, r.product, r.category, r.rep, r.channel, String(r.qty), usMoney(r.value), usPct(r.discount), r.status, r.newCustomer ? "yes" : "no"];
    lines.push(cells.map((c) => csvCell(c, sep)).join(sep));
  }
  const text = lines.join("\r\n") + "\r\n";
  // pt-BR: como o Excel brasileiro salva (Windows-1252). en: UTF-8.
  writeFileSync(`${OUT}/${file}`, lang === "pt" ? Buffer.from(text, "latin1") : text);
  return rows.length;
}

// ---------------------------------------------------------------------------
// Chamados de suporte
// ---------------------------------------------------------------------------
function ticketRows(lang) {
  const r = rng(lang === "pt" ? 777 : 778);
  const CATS = lang === "pt" ? [["Entrega", 30], ["Cobrança", 25], ["Produto", 21], ["Acesso", 15], ["Outro", 9]] : [["Shipping", 30], ["Billing", 25], ["Product", 21], ["Account", 15], ["Other", 9]];
  const PRIO = lang === "pt" ? [["média", 49], ["baixa", 32], ["alta", 19]] : [["medium", 49], ["low", 32], ["high", 19]];
  const AGENTS = lang === "pt" ? ["Marina", "Lucas", "Rafaela", "Pedro"] : ["Maya", "Liam", "Rachel", "Paul"];
  const CH = lang === "pt" ? [["Chat", 45], ["E-mail", 36], ["Telefone", 19]] : [["Chat", 45], ["Email", 36], ["Phone", 19]];
  const rows = [];
  let id = 0;
  for (let d = 0; d <= 668; d++) {
    const n = Math.round(between(r, 2, 5.4));
    for (let k = 0; k < n; k++) {
      const opened = new Date(day(d).getTime() + (8 + Math.floor(r() * 11)) * 3600000 + Math.floor(r() * 60) * 60000);
      const prio = pick(r, PRIO);
      const high = prio === "alta" || prio === "high";
      const hours = high ? between(r, 1, 30) : between(r, 4, 96);
      const closed = r() < 0.04 ? null : new Date(opened.getTime() + Math.round(hours * 60) * 60000);
      rows.push({
        id: `${lang === "pt" ? "CH" : "TK"}${String(++id).padStart(5, "0")}`,
        opened,
        closed,
        category: pick(r, CATS),
        priority: prio,
        agent: AGENTS[Math.floor(r() * 4)],
        channel: pick(r, CH),
        score: r() < 0.25 ? null : Math.min(5, Math.max(1, Math.round(between(r, high ? 2 : 3, 5.6)))),
        firstResponse: Math.round(high ? between(r, 1, 90) : between(r, 5, 600)),
        firstContact: r() < 0.6,
      });
    }
  }
  return rows;
}

function writeTicketsCsv(lang, rows, file) {
  const sep = lang === "pt" ? ";" : ",";
  const dt = (d) => (d ? `${lang === "pt" ? brDate(d) : usDate(d)} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}` : "");
  const header = lang === "pt"
    ? ["ticket", "aberto_em", "fechado_em", "categoria", "prioridade", "agente", "canal", "nota_satisfacao", "tempo_primeira_resposta_min", "resolvido_primeiro_contato"]
    : ["ticket_id", "opened_at", "closed_at", "category", "priority", "agent", "channel", "satisfaction_score", "first_response_minutes", "resolved_first_contact"];
  const lines = [header.join(sep)];
  for (const t of rows) {
    lines.push(
      [t.id, dt(t.opened), dt(t.closed), t.category, t.priority, t.agent, t.channel, t.score == null ? "" : String(t.score), String(t.firstResponse), lang === "pt" ? (t.firstContact ? "sim" : "não") : t.firstContact ? "yes" : "no"]
        .map((c) => csvCell(c, sep))
        .join(sep),
    );
  }
  const text = lines.join("\r\n") + "\r\n";
  writeFileSync(`${OUT}/${file}`, lang === "pt" ? Buffer.from(text, "latin1") : text);
  return rows.length;
}

// ---------------------------------------------------------------------------
// Excel com duas abas (escolha de aba na revisão)
// ---------------------------------------------------------------------------
function writeSalesXlsx(rows, file) {
  const aoa = [["pedido", "data_pedido", "regiao", "produto", "vendedor", "quantidade", "valor", "status"]];
  for (const r of rows) aoa.push([r.id, r.date, r.region, r.product, r.rep, r.qty, r.value, r.status]);
  const ws = XLSX.utils.aoa_to_sheet(aoa, { cellDates: true });
  const months = new Map();
  for (const r of rows) {
    const k = `${r.date.getUTCFullYear()}-${pad(r.date.getUTCMonth() + 1)}`;
    months.set(k, (months.get(k) ?? 0) + r.value);
  }
  const metas = [["Metas mensais de faturamento"], [], ["mes", "meta"]];
  for (const [k, v] of months) metas.push([k, Math.round((v * 1.05) / 1000) * 1000]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Pedidos");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(metas), "Metas");
  writeFileSync(`${OUT}/${file}`, XLSX.write(wb, { type: "buffer", bookType: "xlsx", compression: true }));
}

const v1 = salesRows("pt", { y: 2026, m: 9, d: 30 });
const v2 = salesRows("pt", { y: 2026, m: 10, d: 31 });
const s1 = salesRows("en", { y: 2026, m: 9, d: 30 });
const s2 = salesRows("en", { y: 2026, m: 10, d: 31 });
const report = {
  "vendas-v1.csv": writeSalesCsv("pt", v1, "vendas-v1.csv"),
  "vendas-v2.csv": writeSalesCsv("pt", v2, "vendas-v2.csv"),
  "sales-v1.csv": writeSalesCsv("en", s1, "sales-v1.csv"),
  "sales-v2.csv": writeSalesCsv("en", s2, "sales-v2.csv"),
  "chamados.csv": writeTicketsCsv("pt", ticketRows("pt"), "chamados.csv"),
  "support-tickets.csv": writeTicketsCsv("en", ticketRows("en"), "support-tickets.csv"),
};
writeSalesXlsx(v2, "vendas.xlsx");

const monthTotal = (rows, y, m) => rows.filter((r) => r.date.getUTCFullYear() === y && r.date.getUTCMonth() + 1 === m).reduce((a, r) => a + r.value, 0);
const aug = monthTotal(v2, 2026, 8);
const sep = monthTotal(v2, 2026, 9);
console.table(report);
console.log(`História: faturamento ago/2026 ${aug.toFixed(2)} → set/2026 ${sep.toFixed(2)} (${(((sep - aug) / aug) * 100).toFixed(1)}%)`);
