import type { DateRange } from "@/core/spec/analysis-spec";
import type { Lang, Token } from "./text";

/** Período reconhecido na pergunta, com os índices dos tokens que ele consumiu. */
export interface Period {
  range: Required<DateRange>;
  label: string;
  tokens: number[];
  /** Unidade, para achar o período anterior ("caiu em setembro" → agosto). */
  unit: "day" | "week" | "month" | "quarter" | "semester" | "year";
  /** O período ainda não acabou (dados podem estar incompletos). */
  partial?: boolean;
  /** "desde junho" / "since June": só o início vale. */
  openEnd?: boolean;
}

const MONTHS: Record<string, number> = {
  janeiro: 1, jan: 1, january: 1, fevereiro: 2, fev: 2, february: 2, feb: 2, marco: 3, mar: 3, march: 3,
  abril: 4, abr: 4, april: 4, apr: 4, maio: 5, may: 5, junho: 6, jun: 6, june: 6, julho: 7, jul: 7, july: 7,
  agosto: 8, ago: 8, august: 8, aug: 8, setembro: 9, set: 9, september: 9, sep: 9, sept: 9,
  outubro: 10, out: 10, october: 10, oct: 10, novembro: 11, nov: 11, november: 11, dezembro: 12, dez: 12, december: 12, dec: 12,
};
// Abreviações que também são palavras comuns só valem com ano ou "em/de" antes.
const AMBIGUOUS_ABBR = new Set(["mar", "set", "out", "may", "jun", "ago", "dez"]);

const iso = (y: number, m: number, d = 1) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
const addMonths = (y: number, m: number, n: number): [number, number] => {
  const total = y * 12 + (m - 1) + n;
  return [Math.floor(total / 12), (total % 12) + 1];
};
const parseIso = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d!));
};
const fmt = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (s: string, n: number) => fmt(new Date(parseIso(s).getTime() + n * 86400000));

function monthRange(y: number, m: number, months = 1): Required<DateRange> {
  const [ey, em] = addMonths(y, m, months);
  return { from: iso(y, m), to: iso(ey, em) };
}

const MONTH_NAMES_PT = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const MONTH_NAMES_EN = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const monthName = (m: number, lang: Lang) => (lang === "pt" ? MONTH_NAMES_PT : MONTH_NAMES_EN)[m - 1]!;

/**
 * Encontra todos os períodos da pergunta. `today` é injetável (testes); `dataMax` é a maior data
 * do arquivo, usada para decidir o ano de "julho" sem ano (o julho mais recente nos dados).
 */
export function findPeriods(tokens: Token[], lang: Lang, today: string, dataMax?: string): Period[] {
  const out: Period[] = [];
  const used = new Set<number>();
  const t = (i: number) => tokens[i]?.t ?? "";
  const year = (i: number) => (/^(19|20)\d{2}$/.test(t(i)) ? Number(t(i)) : null);
  const [ty] = today.split("-").map(Number) as [number, number];
  const refMax = dataMax && dataMax < today ? dataMax : today;
  const [ry, rm] = refMax.split("-").map(Number) as [number, number];
  const push = (p: Period) => {
    if (p.tokens.some((i) => used.has(i))) return;
    p.tokens.forEach((i) => used.add(i));
    out.push(p);
  };
  const partial = (r: Required<DateRange>) => r.to > today && r.from <= today;

  for (let i = 0; i < tokens.length; i++) {
    const w = t(i);

    // Trimestre: "Q3 2025", "T2", "3º trimestre", "terceiro trimestre de 2025", "second quarter"
    const qNum = /^[qt]([1-4])$/.exec(w)?.[1] ?? (/^([1-4])(o|º|°)?$/.test(w) && /^(trimestre|quarter|tri)$/.test(t(i + 1)) ? w[0] : undefined);
    const ordinal: Record<string, number> = { primeiro: 1, segundo: 2, terceiro: 3, quarto: 4, first: 1, second: 2, third: 3, fourth: 4 };
    const qWord = ordinal[w] && /^(trimestre|quarter|tri)$/.test(t(i + 1)) ? ordinal[w] : undefined;
    if (qNum || qWord) {
      const q = Number(qNum ?? qWord);
      const idx = qNum && /^[qt]/.test(w) ? [i] : [i, i + 1];
      let j = idx[idx.length - 1]! + 1;
      if (t(j) === "de" || t(j) === "of") j++;
      let y = year(j);
      if (y) idx.push(...(t(j - 1) === "de" || t(j - 1) === "of" ? [j - 1, j] : [j]));
      else y = q * 3 - 2 <= rm || ry < ty ? ry : ry - 1;
      const r = monthRange(y, q * 3 - 2, 3);
      push({ range: r, label: lang === "pt" ? `${q}º trimestre de ${y}` : `Q${q} ${y}`, tokens: idx, unit: "quarter", partial: partial(r) });
      continue;
    }

    // Semestre: "1º semestre", "segundo semestre de 2025", "H1", "first half"
    const hNum = /^h([12])$/.exec(w)?.[1] ?? (/^([12])(o|º|°)?$/.test(w) && /semestre/.test(t(i + 1)) ? w[0] : undefined);
    const hWord = (ordinal[w] ?? 0) <= 2 && ordinal[w] && /semestre|half/.test(t(i + 1)) ? ordinal[w] : undefined;
    if (hNum || hWord) {
      const h = Number(hNum ?? hWord);
      const idx = hNum && w.startsWith("h") ? [i] : [i, i + 1];
      let j = idx[idx.length - 1]! + 1;
      if (t(j) === "de" || t(j) === "of") j++;
      let y = year(j);
      if (y) idx.push(j);
      else y = ry;
      const r = monthRange(y, h === 1 ? 1 : 7, 6);
      push({ range: r, label: lang === "pt" ? `${h}º semestre de ${y}` : `H${h} ${y}`, tokens: idx, unit: "semester", partial: partial(r) });
      continue;
    }

    // Mês com ou sem ano: "julho", "julho de 2025", "jul/2025", "em set"
    const m = MONTHS[w];
    if (m) {
      let j = i + 1;
      if (t(j) === "de" || t(j) === "of") j++;
      let y = year(j);
      const prev = t(i - 1);
      if (AMBIGUOUS_ABBR.has(w) && !y && !["em", "de", "in", "of", "since", "desde", "until", "ate"].includes(prev)) continue;
      const idx = y ? (j === i + 2 ? [i, i + 1, j] : [i, j]) : [i];
      // "outubro desse ano", "outubro do ano passado", "October last year"
      if (!y) {
        const rel = relativeYearAt(tokens, i + 1, ty);
        if (rel) {
          y = rel.year;
          idx.push(...rel.idx);
        }
      }
      // Sem ano: o mês mais recente que não passa da última data dos dados.
      const yy = y ?? (m <= rm ? ry : ry - 1);
      const r = monthRange(yy, m);
      push({ range: r, label: `${monthName(m, lang)} ${lang === "pt" ? "de " : ""}${yy}`, tokens: idx, unit: "month", partial: partial(r) });
      continue;
    }

    // Ano isolado: "em 2025", "2026"
    const y = year(i);
    if (y) {
      const r = { from: iso(y, 1), to: iso(y + 1, 1) };
      push({ range: r, label: String(y), tokens: [i], unit: "year", partial: partial(r) });
      continue;
    }

    // Relativos: "mês passado", "ano passado", "este ano", "último mês", "últimos 3 meses", "semana passada"
    const unitOf = (s: string) =>
      /^(mes|meses|month|months)$/.test(s) ? "month" : /^(ano|anos|year|years)$/.test(s) ? "year" : /^(semana|semanas|week|weeks)$/.test(s) ? "week" : /^(dia|dias|day|days)$/.test(s) ? "day" : /^(trimestre|trimestres|quarter|quarters)$/.test(s) ? "quarter" : null;
    const lastWords = ["ultimo", "ultimos", "ultima", "ultimas", "last", "past", "passado", "passada", "anterior", "previous"];
    const thisWords = ["este", "esta", "neste", "nesta", "esse", "essa", "nesse", "nessa", "desse", "dessa", "deste", "desta", "this", "current", "atual"];

    // "últimos N meses" / "last 3 months" / "past 7 days"
    if (lastWords.includes(w) && tokens[i + 1]?.num && unitOf(t(i + 2))) {
      const n = tokens[i + 1]!.num!;
      const unit = unitOf(t(i + 2))!;
      push(relative(unit, -n, [i, i + 1, i + 2], lang, today, n));
      continue;
    }
    // "último mês" / "last month" / "this year" / "este ano"
    if ((lastWords.includes(w) || thisWords.includes(w)) && unitOf(t(i + 1))) {
      push(relative(unitOf(t(i + 1))!, lastWords.includes(w) ? -1 : 0, [i, i + 1], lang, today));
      continue;
    }
    // "mês passado" / "ano anterior"
    if (unitOf(w) && lastWords.includes(t(i + 1))) {
      push(relative(unitOf(w)!, -1, [i, i + 1], lang, today));
      continue;
    }
    if (w === "ontem" || w === "yesterday") push({ range: { from: addDays(today, -1), to: today }, label: lang === "pt" ? "ontem" : "yesterday", tokens: [i], unit: "day" });
    if ((w === "hoje" || w === "today") && t(i - 1) !== "ate" && t(i - 1) !== "until") {
      push({ range: { from: today, to: addDays(today, 1) }, label: lang === "pt" ? "hoje" : "today", tokens: [i], unit: "day", partial: true });
    }
  }
  // "desde junho", "since June", "a partir de março": vale do início do período em diante.
  for (const p of out) {
    const first = p.tokens[0]!;
    const prev = t(first - 1);
    const prev2 = `${t(first - 3)} ${t(first - 2)} ${t(first - 1)}`;
    if (["desde", "since", "after", "apos"].includes(prev) || prev2.endsWith("a partir de") || `${t(first - 2)} ${prev}` === "starting from") {
      p.openEnd = true;
      p.tokens.unshift(first - 1);
      if (prev2.endsWith("a partir de")) p.tokens.unshift(first - 3, first - 2);
    }
  }
  // "YTD", "year to date", "acumulado do ano", "no ano até agora"
  const ytd = tokens.findIndex((tk, i) => tk.t === "ytd" || (tk.t === "year" && t(i + 1) === "to" && t(i + 2) === "date") || (tk.t === "acumulado" && /^(do|no)$/.test(t(i + 1)) && t(i + 2) === "ano"));
  if (ytd >= 0 && !used.has(ytd)) {
    const span = tokens[ytd]!.t === "ytd" ? [ytd] : [ytd, ytd + 1, ytd + 2];
    out.push({ range: { from: iso(ty, 1), to: addDays(today, 1) }, label: lang === "pt" ? "ano até hoje" : "year to date", tokens: span, unit: "year", partial: true });
  }
  return out.sort((a, b) => a.tokens[0]! - b.tokens[0]!);
}

/** "desse ano" / "do ano passado" / "this year" / "last year" logo depois de um mês. */
function relativeYearAt(tokens: Token[], start: number, todayYear: number): { year: number; idx: number[] } | null {
  const t = (i: number) => tokens[i]?.t ?? "";
  let i = start;
  const idx: number[] = [];
  if (["do", "de", "of"].includes(t(i))) idx.push(i++);
  const thisW = ["este", "esta", "esse", "essa", "desse", "dessa", "deste", "desta", "neste", "nesse", "this"];
  const lastW = ["passado", "anterior", "last", "previous", "past"];
  if (thisW.includes(t(i)) && /^(ano|year)$/.test(t(i + 1))) return { year: todayYear, idx: [...idx, i, i + 1] };
  if (/^(ano|year)$/.test(t(i)) && lastW.includes(t(i + 1))) return { year: todayYear - 1, idx: [...idx, i, i + 1] };
  if (lastW.includes(t(i)) && /^(ano|year)$/.test(t(i + 1))) return { year: todayYear - 1, idx: [...idx, i, i + 1] };
  return null;
}

function relative(unit: Period["unit"], offset: number, tokens: number[], lang: Lang, today: string, count?: number): Period {
  const [y, m, d] = today.split("-").map(Number) as [number, number, number];
  if (unit === "month") {
    if (count) {
      // "Últimos N meses": N meses completos antes do mês atual.
      const [sy, sm] = addMonths(y, m, -count);
      const r = { from: iso(sy, sm), to: iso(y, m) };
      return { range: r, label: lang === "pt" ? `últimos ${count} meses` : `last ${count} months`, tokens, unit };
    }
    const [sy, sm] = addMonths(y, m, offset);
    const r = monthRange(sy, sm);
    return { range: r, label: `${monthName(sm, lang)} ${lang === "pt" ? "de " : ""}${sy}`, tokens, unit, partial: offset === 0 };
  }
  if (unit === "year") {
    if (count) return { range: { from: iso(y - count, 1), to: iso(y, 1) }, label: lang === "pt" ? `últimos ${count} anos` : `last ${count} years`, tokens, unit };
    const yy = y + offset;
    return { range: { from: iso(yy, 1), to: iso(yy + 1, 1) }, label: String(yy), tokens, unit, partial: offset === 0 };
  }
  if (unit === "quarter") {
    const q = Math.floor((m - 1) / 3) + offset;
    const [sy, sm] = addMonths(y, 1, q * 3);
    const r = monthRange(sy, sm, 3);
    return { range: r, label: lang === "pt" ? `${Math.floor((sm - 1) / 3) + 1}º trimestre de ${sy}` : `Q${Math.floor((sm - 1) / 3) + 1} ${sy}`, tokens, unit, partial: offset === 0 };
  }
  if (unit === "week") {
    const date = new Date(Date.UTC(y, m - 1, d));
    const dow = (date.getUTCDay() + 6) % 7; // segunda = 0
    const monday = fmt(new Date(date.getTime() - dow * 86400000));
    if (count) return { range: { from: addDays(monday, -7 * count), to: monday }, label: lang === "pt" ? `últimas ${count} semanas` : `last ${count} weeks`, tokens, unit };
    const from = addDays(monday, 7 * offset);
    return { range: { from, to: addDays(from, 7) }, label: offset === 0 ? (lang === "pt" ? "esta semana" : "this week") : lang === "pt" ? "semana passada" : "last week", tokens, unit, partial: offset === 0 };
  }
  // dias: "últimos 7 dias" = os 7 dias até hoje (inclusive)
  const n = count ?? 1;
  return { range: { from: addDays(today, -n + 1), to: addDays(today, 1) }, label: lang === "pt" ? `últimos ${n} dias` : `last ${n} days`, tokens, unit: "day", partial: true };
}

/** Período anterior de mesma duração ("setembro" → "agosto"; "2026" → "2025"). */
export function previousPeriod(p: Period, lang: Lang): Period {
  const [y, m] = p.range.from.split("-").map(Number) as [number, number];
  const months = { month: 1, quarter: 3, semester: 6, year: 12 } as Record<string, number>;
  const span = months[p.unit];
  if (span) {
    const [py, pm] = addMonths(y, m, -span);
    const r = monthRange(py, pm, span);
    const label = p.unit === "month" ? `${monthName(pm, lang)} ${lang === "pt" ? "de " : ""}${py}` : p.unit === "year" ? String(py) : `${r.from} → ${r.to}`;
    return { range: r, label, tokens: [], unit: p.unit };
  }
  const days = (parseIso(p.range.to).getTime() - parseIso(p.range.from).getTime()) / 86400000;
  return { range: { from: addDays(p.range.from, -days), to: p.range.from }, label: `${addDays(p.range.from, -days)} → ${p.range.from}`, tokens: [], unit: p.unit };
}
