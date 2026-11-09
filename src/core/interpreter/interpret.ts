import { AnalysisSpecV1, type AnalysisSpec, type AnalysisSpecInput, type Filter, type Metric } from "@/core/spec/analysis-spec";
import type { ColumnSchema, DatasetSchema } from "@/core/spec/dataset-schema";
import { findPeriods, previousPeriod } from "./periods";
import { nameParts, nearlyEqual, norm, stem, tokenize, type Lang, type Token } from "./text";

/**
 * Interpretador por regras, bilíngue. Nunca inventa: se sobrar palavra relevante sem explicação,
 * a confiança cai e o resultado não é "entendi" — a tela abre o construtor preenchido.
 */

export const CONFIDENCE_THRESHOLD = 0.7;

export interface DictionaryTerm {
  term: string;
  kind: "column" | "value" | "metric";
  target: { col?: string; value?: string | boolean; metric?: Metric };
}

export interface Reason {
  fragment: string;
  role: "metric" | "measure" | "filter" | "group" | "period" | "compare" | "explain" | "limit" | "condition" | "term";
  detail?: string;
}

export type Interpretation =
  | { outcome: "answer"; spec: AnalysisSpec; confidence: number; lang: Lang; reasons: Reason[]; ignored: string[]; warnings: string[] }
  | { outcome: "clarify"; missing: "periods" | "column" | "value" | "metric"; partial?: AnalysisSpecInput; confidence: number; lang: Lang; reasons: Reason[]; ignored: string[] }
  | { outcome: "refuse"; reason: "forecast" | "causal" | "out_of_scope" | "no_such_data"; confidence: number; lang: Lang; reasons: Reason[]; ignored: string[] };

export interface InterpretInput {
  question: string;
  schema: DatasetSchema;
  today: string;
  lang?: Lang;
  terms?: DictionaryTerm[];
}

// ---------------------------------------------------------------------------
// Léxico
// ---------------------------------------------------------------------------
const STOP = new Set(
  (
    "o a os as um uma uns umas de do da dos das no na nos nas em por para pra com sem e ou que qual quais quanto quanta " +
    "foi foram e era sao ser esta estao tem teve tiveram ha houve nosso nossa nossos nossas meu minha me mostra mostre " +
    "mostrar ver veja diga dizer quero queria gostaria saber sobre isso esse essa este esta ao aos pelo pela pelos pelas " +
    "como lá la aqui geral todo toda todos todas cada vez " +
    "the a an of in on at for to from with and or is are was were be been do does did have has had what which " +
    "show me tell give i we our my us how it its that this these those by per each all please list there any"
  ).split(/\s+/),
);

const inList = (t: string, words: string[]) => words.includes(t) || (t.length >= 7 && words.some((w) => w.length >= 7 && nearlyEqual(t, w)));
const has = (ts: Token[], words: string[]) => ts.some((t) => words.includes(t.t));
const INTENT_WORDS = () => new Set([...W.count, ...W.sum, ...W.avg, ...W.max, ...W.min, ...W.distinct, ...W.ratio, ...W.share, ...W.duration, ...W.first, ...W.last, ...W.trend, "quanto", "quanta"]);
const idxOf = (ts: Token[], words: string[]) => ts.findIndex((t) => words.includes(t.t));

const W = {
  forecast: ["previsao", "prever", "preve", "projecao", "projetar", "estimativa", "forecast", "predict", "prediction", "projection", "will", "vai", "vamos", "irao", "ira", "proximo", "proxima", "proximos", "next", "futuro", "future"],
  why: ["pq", "porque", "por que", "motivo", "causa", "causou", "explica", "explique", "why", "cause", "caused", "explain", "reason"],
  change: ["caiu", "cairam", "caindo", "queda", "subiu", "subiram", "cresceu", "cresceram", "crescimento", "aumentou", "aumento", "diminuiu", "diminuicao", "piorou", "melhorou", "mudou", "variou", "drop", "dropped", "fell", "fall", "decline", "declined", "rose", "rise", "grew", "growth", "increase", "increased", "decrease", "decreased", "changed", "change", "down", "up", "spike", "spiked", "spikes", "jump", "jumped", "surge", "surged", "plunge", "plunged", "dip", "dipped", "tank", "tanked", "disparou", "dispararam", "despencou", "despencaram", "aumentaram", "diminuiram"],
  count: ["quantos", "quantas", "numero", "contagem", "many", "number", "count"],
  sum: ["total", "soma", "somar", "somatorio", "faturamento", "faturou", "faturaram", "faturamos", "receita", "vendemos", "venderam", "vendeu", "vendido", "vendidos", "vendida", "vendidas", "arrecadou", "revenue", "sum", "sold", "sell", "earned", "made", "make", "makes", "brought", "bring", "much", "gmv"],
  avg: ["media", "medio", "medios", "medias", "average", "mean", "avg", "aov", "tipico", "typical"],
  max: ["maior", "maiores", "maximo", "maxima", "mais", "caro", "highest", "biggest", "largest", "max", "maximum", "top", "most", "best", "melhor", "melhores", "lider"],
  min: ["menor", "menores", "minimo", "minima", "menos", "barato", "lowest", "smallest", "min", "minimum", "least", "worst", "pior", "piores", "bottom", "fewest"],
  distinct: ["diferentes", "distintos", "distintas", "unicos", "unicas", "tipos", "variedade", "unique", "distinct", "different", "kinds"],
  ratio: ["taxa", "percentual", "porcentagem", "proporcao", "indice", "rate", "percentage", "percent", "proportion", "ratio", "%"],
  share: ["participacao", "fatia", "representa", "representou", "representam", "share", "contribution", "contribuicao"],
  duration: ["tempo", "dias", "demora", "demorou", "leva", "levou", "prazo", "duracao", "long", "days", "time", "lead", "takes", "took", "turnaround"],
  first: ["primeiro", "primeira", "mais antigo", "antigo", "antiga", "first", "earliest", "oldest"],
  last: ["ultimo", "ultima", "recente", "recent", "latest", "last", "newest"],
  when: ["quando", "data", "dia", "when", "date"],
  trend: ["mensal", "evolucao", "evoluiu", "evoluiram", "trimestral", "anual", "tendencia", "historico", "monthly", "quarterly", "yearly", "trend", "over"],
  versions: ["versao", "versoes", "arquivo", "version", "file", "upload"],
  compareWords: ["vs", "versus", "x", "contra", "comparado", "comparada", "comparar", "compare", "comparacao", "relacao", "against", "compared", "comparison", "than"],
  negation: ["nao", "sem", "exceto", "nunca", "nem", "not", "without", "except", "excluding", "never", "arent", "isnt", "dont", "didnt", "wasnt", "werent", "doesnt", "havent"],
  rowNouns: ["pedido", "pedidos", "venda", "vendas", "chamado", "chamados", "ticket", "tickets", "registro", "registros", "linha", "linhas", "ordem", "ordens", "order", "orders", "sale", "sales", "row", "rows", "record", "records", "transacao", "transacoes", "transaction", "transactions", "compra", "compras", "purchase", "purchases", "atendimento", "atendimentos"],
  money: ["valor", "valores", "faturamento", "receita", "vendas", "venda", "ticket", "preco", "precos", "dinheiro", "reais", "gasto", "gastos", "amount", "revenue", "sales", "price", "money", "value", "spend", "dollars", "aov", "gmv"],
  quantity: ["quantidade", "unidades", "itens", "pecas", "volume", "quantity", "units", "items", "qty"],
  missingMeasures: ["lucro", "lucros", "margem", "custo", "custos", "meta", "metas", "estoque", "profit", "profits", "margin", "cost", "costs", "target", "targets", "inventory", "stock", "salario", "salary", "idade", "age"],
  gt: ["acima", "mais", "maior", "maiores", "superior", "superiores", "pelo menos", "minimo", "over", "above", "more", "greater", "exceeding", "at least"],
  lt: ["abaixo", "menos", "menor", "menores", "inferior", "inferiores", "maximo", "below", "under", "less", "lower", "fewer"],
};

const MONEY_COLS = ["valor", "value", "amount", "preco", "price", "receita", "revenue", "faturamento", "total", "venda", "sales", "gmv"];
const START_HINTS = ["pedido", "abertura", "aberto", "aberta", "criado", "criacao", "inicio", "order", "opened", "open", "created", "start", "compra"];
const END_HINTS = ["entrega", "fechado", "fechamento", "fechada", "resolvido", "resolucao", "fim", "termino", "closed", "close", "delivery", "delivered", "resolved", "end", "finish", "shipped", "envio"];

function detectLang(tokens: Token[], fallback: Lang): Lang {
  const pt = tokens.filter((t) => ["de", "do", "da", "qual", "quais", "quantos", "quantas", "por", "que", "nos", "em", "o", "a", "os", "media", "mes", "taxa", "nao"].includes(t.t)).length;
  const en = tokens.filter((t) => ["the", "of", "what", "which", "how", "many", "by", "per", "in", "is", "was", "average", "month", "rate", "did", "do"].includes(t.t)).length;
  if (pt === en) return fallback;
  return pt > en ? "pt" : "en";
}

/** Prefixo comum de 5+ letras liga formas da mesma palavra ("cancelamento" ~ "cancelado"). */
const related = (a: string, b: string) => {
  if (a === b || stem(a) === stem(b)) return true;
  if (nearlyEqual(a, b)) return true;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return i >= 5 && i >= Math.min(a.length, b.length) - 4;
};

// ---------------------------------------------------------------------------
// Interpretação
// ---------------------------------------------------------------------------
export function interpret(input: InterpretInput): Interpretation {
  const fallbackLang: Lang = input.schema.locale === "en" ? "en" : "pt";
  const rough = tokenize(input.question, fallbackLang);
  const lang = input.lang ?? detectLang(rough, fallbackLang);
  const tokens = lang === fallbackLang ? rough : tokenize(input.question, lang);
  const cols = input.schema.columns;
  const consumed = new Set<number>();
  const reasons: Reason[] = [];
  const mark = (idx: number[], role: Reason["role"], detail?: string) => {
    idx.forEach((i) => consumed.add(i));
    reasons.push({ fragment: idx.map((i) => tokens[i]?.raw ?? "").join(" "), role, detail });
  };
  const base = { lang, reasons, ignored: [] as string[] };

  // "por que" vira um token só para os testes de palavra.
  const joined = tokens.map((t) => t.t);
  const whyIdx = joined.findIndex((w, i) => (w === "por" && joined[i + 1] === "que") || W.why.includes(w));
  const changeIdx = idxOf(tokens, W.change);

  // Datas de referência dos dados.
  const dateCols = cols.filter((c) => c.type === "date" || c.type === "datetime");
  const dataMax = dateCols.map((c) => c.max?.slice(0, 10)).filter(Boolean).sort().pop();

  // 1. Recusas
  const futurePeriod = tokens.some((t, i) => ["proximo", "proxima", "next"].includes(t.t) && /^(mes|ano|trimestre|semestre|semana|month|year|quarter|week)$/.test(tokens[i + 1]?.t ?? ""));
  if (futurePeriod || has(tokens, ["previsao", "prever", "projecao", "forecast", "predict", "projection"]) || (has(tokens, ["will", "vai", "vamos", "irao"]) && !has(tokens, W.change))) {
    return { ...base, outcome: "refuse", reason: "forecast", confidence: 1 };
  }
  const missingMeasure = tokens.find((t) => W.missingMeasures.includes(t.t) && !cols.some((c) => nameParts(c.name).some((p) => related(p, t.t))));
  if (missingMeasure) {
    mark([missingMeasure.index], "metric", "no_such_data");
    return { ...base, outcome: "refuse", reason: "no_such_data", confidence: 1 };
  }

  // 2. Períodos
  const periods = findPeriods(tokens, lang, input.today, dataMax);
  periods.forEach((p) => mark(p.tokens, "period", p.label));

  // 3. Dicionário de termos (o que a pessoa ensinou vale primeiro)
  const termFilters: Filter[] = [];
  let termMetric: Metric | undefined;
  let termColumn: ColumnSchema | undefined;
  for (const term of input.terms ?? []) {
    const parts = norm(term.term).split(/\s+/);
    for (let i = 0; i + parts.length <= tokens.length; i++) {
      if (parts.every((p, k) => related(tokens[i + k]!.t, p)) && parts.every((_, k) => !consumed.has(i + k))) {
        const idx = parts.map((_, k) => i + k);
        mark(idx, "term", term.term);
        if (term.kind === "metric" && term.target.metric) termMetric = term.target.metric;
        if (term.kind === "column" && term.target.col) termColumn = cols.find((c) => c.name === term.target.col);
        if (term.kind === "value" && term.target.col && term.target.value !== undefined) termFilters.push({ col: term.target.col, op: "eq", value: term.target.value });
      }
    }
  }

  const strongNumeric = cols.find((c) => (c.type === "integer" || c.type === "decimal") && nameParts(c.name).filter((p) => p.length >= 4 && tokens.some((t) => related(p, t.t))).length >= 2);
  const isDuration =
    !strongNumeric &&
    (has(tokens, ["demora", "demorou", "leva", "levou", "prazo", "duracao", "long", "lead", "takes", "took", "turnaround"]) ||
      (has(tokens, ["tempo", "time"]) && (has(tokens, W.avg) || has(tokens, ["quanto", "how", "entrega", "resolucao", "resolver", "fechar", "delivery", "resolution", "resolve", "close", "ship", "shipping"]))) ||
      (has(tokens, ["dias", "days"]) && has(tokens, W.avg)));

  const filters: Filter[] = [...termFilters];
  // 4a. "sem desconto", "without a discount", "missing a delivery date" → coluna vazia
  const NULL_WORDS = ["sem", "without", "missing", "faltando", "falta", "didnt", "dont", "doesnt", "havent", "no", "nao"];
  const FILLER = ["get", "got", "have", "has", "had", "a", "an", "the", "um", "uma", "tem", "teve", "tiveram", "receberam", "receive", "received", "any", "nenhum", "nenhuma", "de"];
  for (const t of tokens) {
    if (!NULL_WORDS.includes(t.t) || consumed.has(t.index)) continue;
    for (let j = t.index + 1; j <= Math.min(tokens.length - 1, t.index + 4); j++) {
      const w = tokens[j]!.t;
      if (FILLER.includes(w)) continue;
      const col = cols.find((c) => c.nullCount > 0 && nameParts(c.name).some((p) => p === w || stem(p) === stem(w)));
      const next = tokens[j + 1]?.t ?? "";
      const valueToo = cols.some((c) => c.type === "text" && c.topValues?.some((tv) => related(norm(String(tv.value)), w)));
      if (col && (!valueToo || (next && nameParts(col.name).some((p) => p === next || stem(p) === stem(next))))) {
        filters.push({ col: col.name, op: "is_null" });
        const span = [t.index];
        for (let k = t.index + 1; k <= j; k++) span.push(k);
        if (next && nameParts(col.name).some((p) => p === next || stem(p) === stem(next))) span.push(j + 1);
        mark(span, "filter", `${col.name} vazio`);
      }
      break;
    }
  }

  // 4. Valores do arquivo (filtros): "Sul", "cancelados", "novos clientes" (booleanos pelo nome da coluna)
  const valueHits = new Map<string, { values: Array<string | boolean>; negated: boolean; idx: number[] }>();
  const negatedAt = (i: number) => {
    for (let k = i - 1; k >= Math.max(0, i - 3); k--) {
      const w = tokens[k]!.t;
      if (W.negation.includes(w) || (lang === "en" && w === "no")) return true;
      if (["foram", "foi", "sao", "estao", "esta", "were", "was", "are", "is", "been", "o", "a", "os", "as", "ainda", "contar", "incluir", "considerar", "counting", "including", "the", "de", "do", "da", "dos", "das", "of"].includes(w)) continue;
      break;
    }
    return /^(un|nao-)/.test(tokens[i]!.t) && tokens[i]!.t.length > 6;
  };
  for (const c of cols.filter((x) => x.type === "text" && x.topValues?.length)) {
    for (const tv of c.topValues!) {
      const v = String(tv.value);
      const vparts = norm(v).split(/[\s/]+/).filter(Boolean);
      if (!vparts.length) continue;
      for (let i = 0; i + vparts.length <= tokens.length; i++) {
        const span = vparts.map((_, k) => i + k);
        if (span.some((k) => consumed.has(k))) continue;
        const matches = vparts.every((p, k) => {
          const tk = tokens[i + k]!.t;
          if (tk.length < 2) return false;
          if (vparts.length === 1 && (STOP.has(tk) || tk.length < 3) && tk !== p) return false;
          // "média" só é o valor da coluna se vier logo depois do nome dela ("prioridade média").
          if (INTENT_WORDS().has(tk) && !nameParts(c.name).some((pp) => related(pp, tokens[i - 1]?.t ?? ""))) return false;
          const prevTk = tokens[i - 1]?.t ?? "";
          if (k === 0 && prevTk.length >= 4 && !W.rowNouns.includes(prevTk) && cols.some((oc) => oc.name !== c.name && nameParts(oc.name).some((pp) => pp === prevTk || stem(pp) === stem(prevTk))) && !nameParts(c.name).some((pp) => related(pp, prevTk))) return false;
          return tk === p || (p.length >= 4 && related(tk, p));
        });
        if (!matches) continue;
        // Em perguntas de duração, "entrega" é a coluna de data, não o status "entregue".
        if (isDuration && cols.some((cc) => (cc.type === "date" || cc.type === "datetime") && nameParts(cc.name).some((pp) => related(pp, tokens[i]!.t)))) continue;
        const hit = valueHits.get(c.name) ?? { values: [], negated: false, idx: [] };
        if (!hit.values.includes(v)) hit.values.push(v);
        hit.negated = hit.negated || negatedAt(i);
        hit.idx.push(...span);
        valueHits.set(c.name, hit);
        span.forEach((k) => consumed.add(k));
      }
    }
  }
  for (const [col, hit] of valueHits) {
    reasons.push({ fragment: hit.idx.map((i) => tokens[i]!.raw).join(" "), role: "filter", detail: `${col} ${hit.negated ? "≠" : "="} ${hit.values.join(", ")}` });
    if (hit.negated) filters.push(hit.values.length === 1 ? { col, op: "neq", value: hit.values[0]! } : { col, op: "not_in", values: hit.values });
    else filters.push(hit.values.length === 1 ? { col, op: "eq", value: hit.values[0]! } : { col, op: "in", values: hit.values });
    // marca negação como explicada
    hit.idx.forEach((i) => {
      for (let k = i - 1; k >= Math.max(0, i - 3); k--) if (W.negation.includes(tokens[k]!.t)) consumed.add(k);
    });
  }

  // 4b. "ainda abertos", "open tickets" → data de fechamento vazia; "fechados", "closed" → preenchida
  const endDate = cols.find((c) => (c.type === "date" || c.type === "datetime") && c.nullCount > 0 && nameParts(c.name).some((p) => END_HINTS.some((h) => related(p, h))));
  let periodColOverride: ColumnSchema | undefined;
  if (endDate) {
    for (const t of tokens) {
      if (consumed.has(t.index)) continue;
      const open = ["aberto", "abertos", "aberta", "abertas", "pendente", "pendentes", "open", "pending", "unresolved", "outstanding"].includes(t.t);
      const closed = ["fechado", "fechados", "fechada", "fechadas", "encerrado", "encerrados", "closed"].includes(t.t);
      if (!open && !closed) continue;
      // "aberto" seguido de "em" é o nome da coluna de abertura ("aberto em"), não o estado
      if (open && ["em", "at", "on"].includes(tokens[t.index + 1]?.t ?? "")) continue;
      if (closed && periods.length) {
        periodColOverride = endDate;
        mark([t.index], "period", endDate.name);
        continue;
      }
      filters.push({ col: endDate.name, op: open ? "is_null" : "not_null" });
      mark([t.index], "filter", `${endDate.name} ${open ? "vazio" : "preenchido"}`);
      if (tokens[t.index - 1]?.t === "em") consumed.add(t.index - 1);
    }
  }

  // 5. Colunas mencionadas
  const mention = new Map<string, number[]>();
  const colByToken = (i: number): ColumnSchema | undefined => {
    const t = tokens[i]!.t;
    if (t.length < 3 || STOP.has(t) || INTENT_WORDS().has(t)) return undefined;
    if (W.money.includes(t) && !cols.some((c) => c.type !== "text" && nameParts(c.name).includes(t))) {
      const textOnly = cols.filter((c) => nameParts(c.name).some((p) => p === t || stem(p) === stem(t)));
      if (textOnly.every((c) => c.type === "text")) return undefined;
    }
    const exact = cols.filter((c) => nameParts(c.name).some((p) => p === t || stem(p) === stem(t) || (p.length >= 4 && related(p, t))));
    // prefere a coluna cujo nome inteiro é a palavra
    return exact.sort((a, b) => nameParts(a.name).length - nameParts(b.name).length)[0];
  };
  for (const t of tokens) {
    if (consumed.has(t.index)) continue;
    const c = colByToken(t.index);
    if (c) {
      mention.set(c.name, [...(mention.get(c.name) ?? []), t.index]);
    }
  }

  // Booleanos pelo nome da coluna ("clientes novos", "resolvido no primeiro contato")
  for (const c of cols.filter((x) => x.type === "boolean")) {
    const parts = nameParts(c.name).filter((p) => !STOP.has(p));
    const hits = tokens.filter((t) => !consumed.has(t.index) && parts.some((p) => related(p, t.t)));
    if (hits.length && hits.length >= Math.ceil(parts.length * 0.5) && !(isDuration && hits.length < parts.length)) {
      const negated = hits.some((h) => negatedAt(h.index)) || has(tokens, ["nao", "not", "sem", "without", "never"]) && hits.some((h) => tokens.slice(Math.max(0, h.index - 3), h.index).some((t) => W.negation.includes(t.t)));
      const idx = hits.map((h) => h.index);
      tokens.forEach((t) => {
        if (W.negation.includes(t.t) && idx.some((i) => i - t.index > 0 && i - t.index <= 3)) consumed.add(t.index);
      });
      filters.push({ col: c.name, op: "eq", value: !negated });
      mark(idx, "filter", `${c.name} = ${!negated}`);
      mention.delete(c.name);
    }
  }

  // 6. Agrupamento: "por região", "cada vendedor", "by region"; tendência: "por mês", "mês a mês"
  let groupBy: AnalysisSpec["groupBy"];
  const bucketWords: Record<string, "month" | "quarter" | "year"> = { mes: "month", meses: "month", mensal: "month", mensalmente: "month", month: "month", monthly: "month", trimestre: "quarter", trimestral: "quarter", quarter: "quarter", quarterly: "quarter", ano: "year", anual: "year", year: "year", yearly: "year" };
  for (let i = 0; i < tokens.length; i++) {
    const w = tokens[i]!.t;
    const isGroupWord = ["por", "cada", "per", "by", "each", "entre"].includes(w) || (w === "em" && tokens[i + 1]?.t === "cada");
    const j = w === "em" ? i + 2 : i + 1;
    const nextTok = tokens[j];
    if (isGroupWord && nextTok && bucketWords[nextTok.t] && !periods.some((p) => p.tokens.includes(j))) {
      const dc = pickDateColumn(cols, tokens, mention, "start");
      if (dc) {
        groupBy = { col: dc.name, bucket: bucketWords[nextTok.t] };
        mark([i, j], "group", `${dc.name} por ${bucketWords[nextTok.t]}`);
        break;
      }
    }
    if (isGroupWord && nextTok && !consumed.has(j)) {
      const pair = cols.find((cc) => {
        const parts = nameParts(cc.name);
        return parts.length >= 2 && [j, j + 1].every((x) => tokens[x] && parts.some((p) => p === tokens[x]!.t || stem(p) === stem(tokens[x]!.t)));
      });
      if (pair && pair.type !== "decimal" && pair.type !== "integer") {
        groupBy = pair.type === "date" || pair.type === "datetime" ? { col: pair.name, bucket: "month" } : { col: pair.name };
        mark([i, j, j + 1], "group", pair.name);
        mention.delete(pair.name);
        break;
      }
      const c = colByToken(j);
      if (c && c.type !== "decimal" && c.type !== "integer") {
        groupBy = c.type === "date" || c.type === "datetime" ? { col: c.name, bucket: "month" } : { col: c.name };
        mark([i, j], "group", c.name);
        mention.delete(c.name);
        break;
      }
    }
  }
  const trendIdx = tokens.findIndex((t) => ["mensal", "mensalmente", "monthly", "trimestral", "quarterly", "anual", "yearly", "evolucao", "evoluiu", "evoluiram", "trend", "tendencia"].includes(t.t) || (t.t === "mes" && tokens[t.index + 1]?.t === "a" && tokens[t.index + 2]?.t === "mes") || (t.t === "over" && tokens[t.index + 1]?.t === "time"));
  if (!groupBy && trendIdx >= 0) {
    const dc = pickDateColumn(cols, tokens, mention, "start");
    if (dc) {
      const w = tokens[trendIdx]!.t;
      groupBy = { col: dc.name, bucket: w.startsWith("trimest") || w === "quarterly" ? "quarter" : w.startsWith("anual") || w === "yearly" ? "year" : "month" };
      const idx = tokens[trendIdx]!.t === "mes" ? [trendIdx, trendIdx + 1, trendIdx + 2] : tokens[trendIdx]!.t === "over" ? [trendIdx, trendIdx + 1] : [trendIdx];
      mark(idx, "group", `${dc.name} por ${groupBy.bucket}`);
    }
  }

  // 7. Condições numéricas: "acima de 5 mil", "entre 100 e 500", "more than 10"
  let having: AnalysisSpec["having"];
  const filteredCols = new Set<string>();
  let havingMoney = false;
  const numericFilters: Filter[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]!;
    if (t.num === undefined || consumed.has(i)) continue;
    // "entre X e Y" / "between X and Y"
    if (["entre", "between"].includes(tokens[i - 1]?.t ?? "") && ["e", "and", "a"].includes(tokens[i + 1]?.t ?? "") && tokens[i + 2]?.num !== undefined) {
      const col = t.raw.includes("$") ? moneyColumn(cols) ?? measureFor(cols, tokens, mention, t.percent) : measureFor(cols, tokens, mention, t.percent);
      if (col) {
        const scale = col.unit === "percent" && (t.percent || t.num > 1) ? 0.01 : 1;
        numericFilters.push({ col: col.name, op: "between", min: t.num * scale, max: tokens[i + 2]!.num! * scale });
        filteredCols.add(col.name);
        mark([i - 1, i, i + 1, i + 2], "condition", `${col.name} entre ${t.num} e ${tokens[i + 2]!.num}`);
        continue;
      }
    }
    let k = i - 1;
    while (k >= 0 && ["de", "que", "a", "do", "than", "of", "r", "us"].includes(tokens[k]!.t)) k--;
    const word = tokens[k]?.t ?? "";
    const two = `${tokens[k - 1]?.t ?? ""} ${word}`;
    const op = W.gt.includes(word) || W.gt.includes(two) || word === "least" ? (word === "least" || two === "pelo menos" || word === "minimo" ? "gte" : "gt") : W.lt.includes(word) || W.lt.includes(two) ? (word === "maximo" || two === "at most" ? "lte" : "lt") : null;
    const after = `${tokens[i + 1]?.t ?? ""} ${tokens[i + 2]?.t ?? ""}`;
    const trailing = ["ou mais", "or more", "pra cima", "or above", "or higher", "or greater", "ou maior", "ou acima"].includes(after) ? "gte" : ["ou menos", "or less", "or fewer", "or below", "or lower", "ou menor", "ou abaixo"].includes(after) ? "lte" : null;
    if (!op && !trailing) continue;
    const finalOp = trailing ?? op!;
    const idx = trailing ? [i, i + 1, i + 2] : [...Array(i - k + 1).keys()].map((n) => k + n);
    if (two === "pelo menos" || two === "at least" || two === "at most") idx.unshift(k - 1);
    // Agrupado + verbo de resultado ("vendedores que venderam acima de 5000") → condição sobre o resultado.
    const resultVerb = tokens.slice(Math.max(0, k - 3), k).some((x) => /^(vend|fatur|sold|made|earn|tiver|tev|had|soma|arrecad|gerar|gerou|media|medio|average|avg|aov|total)/.test(x.t));
    const countNoun = tokens[i + 1] && W.rowNouns.includes(tokens[i + 1]!.t);
    const moneyAfter = tokens.slice(i + 1, i + 4).some((x) => W.money.includes(x.t)) && [...mention.keys()].some((n) => cols.find((c) => c.name === n)?.type === "text");
    if ((groupBy || resultVerb || countNoun || moneyAfter) && (resultVerb || countNoun || moneyAfter)) {
      if (moneyAfter) havingMoney = true;
      if (moneyAfter) tokens.slice(i + 1, i + 4).forEach((x) => (W.money.includes(x.t) || ["in", "em", "de"].includes(x.t)) && consumed.add(x.index));
      having = { op: finalOp, value: t.num };
      if (countNoun) consumed.add(i + 1);
      mark(idx, "condition", `resultado ${finalOp} ${t.num}`);
      continue;
    }
    const col = t.raw.includes("$") ? moneyColumn(cols) ?? measureFor(cols, tokens, mention, t.percent) : measureFor(cols, tokens, mention, t.percent);
    if (col) {
      let scale = col.unit === "percent" && (t.percent || t.num > 1) ? 0.01 : 1;
      // "2 horas" numa coluna em minutos → 120
      const unit = tokens[i + 1]?.t ?? "";
      const inMinutes = nameParts(col.name).some((p) => ["min", "minutos", "minutes", "mins"].includes(p));
      if (inMinutes && ["hora", "horas", "hour", "hours", "h", "hr", "hrs"].includes(unit)) { scale = 60; consumed.add(i + 1); }
      if (inMinutes && ["dia", "dias", "day", "days"].includes(unit)) { scale = 1440; consumed.add(i + 1); }
      numericFilters.push({ col: col.name, op: finalOp, value: t.num * scale });
      filteredCols.add(col.name);
      mark(idx, "condition", `${col.name} ${finalOp} ${t.num}`);
    }
  }
  filters.push(...numericFilters);

  // 8. Top N / ranking
  let limit: number | undefined;
  let sortAsc = false;
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]!;
    if (t.num !== undefined && !consumed.has(i) && Number.isInteger(t.num) && t.num > 0 && t.num <= 100) {
      const prev = tokens[i - 1]?.t ?? "";
      const next = tokens[i + 1]?.t ?? "";
      if (["bottom", "worst"].includes(prev)) {
        limit = t.num;
        sortAsc = true;
        mark([i - 1, i], "limit", String(t.num));
        continue;
      }
      if (["top", "os", "as", "primeiros", "primeiras", "the"].includes(prev) || [...W.max, ...W.min, "principais", "melhores", "piores"].includes(next) || (prev === "quais" || prev === "which")) {
        limit = t.num;
        mark(prev === "top" ? [i - 1, i] : [i], "limit", String(t.num));
      }
    }
  }

  // 9. Intenção
  const flag = (words: string[]) => tokens.findIndex((t) => !consumed.has(t.index) && inList(t.t, words));
  const iDistinct = flag(W.distinct);
  const iRatio = flag(W.ratio);
  const iShare = flag(W.share);
  const iAvg = flag(W.avg);
  const iCount = flag(W.count);
  const iSum = flag(W.sum);
  const iMax = flag(W.max);
  const iMin = flag(W.min);
  const pctToken = tokens.find((t) => t.t === "%" || (t.raw.trim() === "%"));

  let metric: Metric | undefined = termMetric;
  let shareOfTotal = false;
  const intentIdx: number[] = [];

  const measureCol = termColumn && (termColumn.type === "decimal" || termColumn.type === "integer") ? termColumn : measureFor(cols, tokens, mention);
  const isIdentifier = (c: ColumnSchema) => c.distinctCount >= Math.max(20, input.schema.rowCount * 0.9);
  const dimMention = [...mention.keys()].map((n) => cols.find((c) => c.name === n)!).find((c) => (c.type === "text" || c.type === "boolean") && !isIdentifier(c));

  const timeColumn = cols.find((c) => (c.type === "integer" || c.type === "decimal") && nameParts(c.name).some((p) => ["tempo", "time", "minutes", "minutos", "horas", "hours"].includes(p)));
  const specificEnd = tokens.some((t) => ["entrega", "entregar", "resolucao", "resolver", "resolvido", "fechar", "fechamento", "encerramento", "delivery", "deliver", "resolution", "resolve", "close", "closing", "ship", "shipping"].includes(t.t));
  if (!metric && isDuration && timeColumn && !specificEnd) {
    return { ...base, outcome: "clarify", missing: "metric", confidence: 0.4, partial: { v: 1, metric: { kind: "avg", col: timeColumn.name }, filters } };
  }
  if (!metric && isDuration) {
    const start = pickDateColumn(cols, tokens, mention, "start");
    const end = pickDateColumn(cols, tokens, mention, "end");
    if (start && end && start.name !== end.name) {
      metric = { kind: "avg_days_between", start: start.name, end: end.name };
      tokens.forEach((t) => {
        if ([...W.duration, ...W.avg, "quantos", "quanto", "how", "em", "media"].includes(t.t)) consumed.add(t.index);
      });
      for (const c of [start, end]) (mention.get(c.name) ?? []).forEach((i) => consumed.add(i));
      mention.delete(start.name);
      mention.delete(end.name);
      reasons.push({ fragment: "tempo", role: "metric", detail: `dias entre ${start.name} e ${end.name}` });
    }
  }
  const isFirst = tokens.findIndex((t) => !consumed.has(t.index) && W.first.includes(t.t));
  const isLast = tokens.findIndex((t) => !consumed.has(t.index) && W.last.includes(t.t));
  if (!metric && (isFirst >= 0 || isLast >= 0) && has(tokens, W.when)) {
    const dc = pickDateColumn(cols, tokens, mention, "start");
    if (dc) {
      metric = { kind: isFirst >= 0 ? "date_min" : "date_max", col: dc.name };
      intentIdx.push(isFirst >= 0 ? isFirst : isLast, ...tokens.filter((t) => W.when.includes(t.t)).map((t) => t.index));
      (mention.get(dc.name) ?? []).forEach((i) => consumed.add(i));
      mention.delete(dc.name);
    }
  }
  if (!metric && (iRatio >= 0 || pctToken) && iShare < 0 && !filters.some((f) => isRateCondition(f, cols, false)) && (groupBy || dimMention) && measureCol && tokens.some((t) => inList(t.t, W.money))) {
    metric = { kind: "sum", col: measureCol.name };
    shareOfTotal = true;
    if (!groupBy && dimMention) {
      groupBy = { col: dimMention.name };
      (mention.get(dimMention.name) ?? []).forEach((i) => consumed.add(i));
    }
    intentIdx.push(iRatio >= 0 ? iRatio : pctToken!.index);
  }
  if (!metric && (iRatio >= 0 || pctToken) && iShare < 0) {
    // Taxa: o numerador é a condição citada (status, flag); filtros de recorte ficam no topo.
    const strong = filters.filter((f) => isRateCondition(f, cols, true));
    const numer = strong.length ? strong : filters.filter((f) => isRateCondition(f, cols, false));
    const scope = filters.filter((f) => !numer.includes(f));
    if (numer.length) {
      metric = { kind: "ratio", of: "rows", numerator: numer };
      filters.length = 0;
      filters.push(...scope);
      intentIdx.push(iRatio >= 0 ? iRatio : pctToken!.index);
    }
  }
  if (!metric && iShare >= 0) {
    const measure = measureCol;
    const valueFilter = filters.find((f) => f.op === "eq" && ["text", "boolean"].includes(cols.find((c) => c.name === f.col)?.type ?? ""));
    if (valueFilter && !groupBy) {
      metric = { kind: "ratio", of: measure ? { sum: measure.name } : "rows", numerator: [valueFilter] };
      filters.splice(filters.indexOf(valueFilter), 1);
    } else {
      metric = measure ? { kind: "sum", col: measure.name } : { kind: "count" };
      shareOfTotal = true;
      if (!groupBy && dimMention) {
        groupBy = { col: dimMention.name };
        (mention.get(dimMention.name) ?? []).forEach((i) => consumed.add(i));
      }
    }
    intentIdx.push(iShare);
    if (iRatio >= 0) intentIdx.push(iRatio);
  }
  if (!metric && iCount >= 0 && dimMention && !groupBy) {
    const after = tokens.slice(iCount + 1).find((t) => !STOP.has(t.t));
    if (after && (mention.get(dimMention.name) ?? []).includes(after.index) && !W.rowNouns.includes(after.t)) {
      metric = { kind: "distinct", col: dimMention.name };
      (mention.get(dimMention.name) ?? []).forEach((i) => consumed.add(i));
      intentIdx.push(iCount);
      if (iDistinct >= 0) intentIdx.push(iDistinct);
    }
  }
  if (!metric && iDistinct >= 0) {
    const target = dimMention ?? [...mention.keys()].map((n) => cols.find((c) => c.name === n)!).find(Boolean);
    if (target) {
      metric = { kind: "distinct", col: target.name };
      (mention.get(target.name) ?? []).forEach((i) => consumed.add(i));
      if (groupBy?.col === target.name) groupBy = undefined;
      intentIdx.push(iDistinct);
    }
  }
  if (!metric && iAvg >= 0) {
    if (measureCol) {
      metric = { kind: "avg", col: measureCol.name };
      intentIdx.push(iAvg);
    } else {
      return { ...base, outcome: "clarify", missing: "column", confidence: 0.4, partial: { v: 1, metric: { kind: "count" }, filters } };
    }
  }
  const vague = tokens.some((t) => ["melhor", "melhores", "pior", "piores", "best", "worst"].includes(t.t)) && iCount < 0;
  if (!metric && vague && !tokens.some((t) => inList(t.t, W.money) || W.rowNouns.includes(t.t) || W.quantity.includes(t.t))) {
    return { ...base, outcome: "clarify", missing: "metric", confidence: 0.4, partial: { v: 1, metric: { kind: "count" }, filters } };
  }
  const rankingByDim = (iMax >= 0 || iMin >= 0) && (groupBy || dimMention) && !measureMentionedExplicitly(tokens, mention, measureCol);
  if (!metric && (iMax >= 0 || iMin >= 0) && !rankingByDim && measureCol && !groupBy && !dimMention) {
    // "maior pedido" → máximo de valor
    metric = { kind: iMax >= 0 ? "max" : "min", col: measureCol.name };
    intentIdx.push(iMax >= 0 ? iMax : iMin);
  }
  if (!metric && (iMax >= 0 || iMin >= 0) && (groupBy || dimMention)) {
    // "qual região vendeu mais" → ranking pela soma (ou contagem)
    const dim = groupBy?.col ?? dimMention!.name;
    groupBy = groupBy ?? { col: dim };
    (mention.get(dim) ?? []).forEach((i) => consumed.add(i));
    const quantityCol = tokens.some((t) => W.quantity.includes(t.t)) && measureCol?.type === "integer" ? measureCol : undefined;
    const wantsCount = !quantityCol && (iCount >= 0 || tokens.some((t) => ["busy", "movimentado", "movimentada", "volume", "demanda", "demand"].includes(t.t)) || (iSum < 0 && !tokens.some((t) => inList(t.t, W.money))));
    metric = !wantsCount && measureCol ? { kind: "sum", col: measureCol.name } : { kind: "count" };
    limit = limit ?? 1;
    intentIdx.push(iMax >= 0 ? iMax : iMin);
    if (iCount >= 0) intentIdx.push(iCount);
  }
  const moneyWord = tokens.some((t) => inList(t.t, W.money) && !consumed.has(t.index) && !(t.t === "vendas" || t.t === "sales"));
  if (!metric && iCount < 0 && measureCol && tokens.some((t) => (t.t === "vendas" || t.t === "sales" || t.t === "venda") && !consumed.has(t.index))) {
    metric = { kind: "sum", col: measureCol.name };
  }
  if (!metric && havingMoney) {
    const money = moneyColumn(cols);
    if (money) metric = { kind: "sum", col: money.name };
  }
  if (!metric && iCount >= 0 && !(iSum >= 0 && moneyWord)) {
    metric = { kind: "count" };
    intentIdx.push(iCount);
  }
  if (!metric && (iSum >= 0 || moneyWord) && measureCol) {
    metric = { kind: "sum", col: measureCol.name };
    if (iSum >= 0) intentIdx.push(iSum);
  }
  if (!metric && measureCol && mention.has(measureCol.name) && !filteredCols.has(measureCol.name)) {
    metric = { kind: "sum", col: measureCol.name };
  }
  if (!metric && tokens.some((t) => W.rowNouns.includes(t.t))) {
    metric = { kind: "count" };
  }
  intentIdx.forEach((i) => i >= 0 && consumed.add(i));
  const chosen: Metric | undefined = metric;
  const metricCol = chosen && "col" in chosen ? cols.find((c) => c.name === chosen.col) : undefined;
  if (metricCol) {
    (mention.get(metricCol.name) ?? []).forEach((i) => consumed.add(i));
    // Todas as palavras do nome da coluna escolhida ficam explicadas ("tempo de primeira resposta").
    const parts = nameParts(metricCol.name).filter((p) => p.length >= 4);
    tokens.forEach((t) => {
      if (parts.some((p) => related(p, t.t))) consumed.add(t.index);
    });
  }
  for (const f of filters) {
    const fc = cols.find((c) => c.name === f.col);
    if (!fc) continue;
    const parts = nameParts(fc.name).filter((p) => p.length >= 4);
    tokens.forEach((t) => {
      if (parts.some((p) => related(p, t.t))) consumed.add(t.index);
    });
  }
  // Palavras de dinheiro/linhas explicadas pela métrica escolhida
  tokens.forEach((t) => {
    if ((metric?.kind === "sum" || metric?.kind === "avg" || (metric?.kind === "ratio" && typeof metric.of === "object")) && W.money.includes(t.t)) consumed.add(t.index);
    if (W.rowNouns.includes(t.t) && metric) consumed.add(t.index);
    if ([...W.count, ...W.sum, ...W.max, ...W.min].includes(t.t) && metric) consumed.add(t.index);
    if (W.quantity.includes(t.t) && metricCol?.type === "integer") consumed.add(t.index);
  });
  if (metric) reasons.push({ fragment: "", role: "metric", detail: metric.kind });

  // 10. Comparações e "por que mudou?"
  let compare: AnalysisSpec["compare"];
  let explain: AnalysisSpec["explain"];
  const versionCompare = has(tokens, W.versions) && (has(tokens, ["anterior", "previous", "passada", "ultima", "last", "antiga", "old", "older"]) || has(tokens, W.compareWords));
  const periodCol = periodColOverride ?? pickDateColumn(cols, tokens, mention, "start");
  const asksWhy = whyIdx >= 0 && (changeIdx >= 0 || has(tokens, ["diferenca", "difference", "variacao", "variation"]));
  if (whyIdx >= 0 && !asksWhy) {
    return { ...base, outcome: "refuse", reason: "causal", confidence: 0.9, ignored: [] };
  }
  if (versionCompare) {
    compare = { kind: "versions", base: "previous" };
    tokens.forEach((t) => {
      if ([...W.versions, ...W.compareWords, "anterior", "previous", "passada", "antiga", "old", "older", "com", "with", "ao", "to"].includes(t.t)) consumed.add(t.index);
    });
  } else if (periods.length === 1 && periodCol && tokens.some((t) => ["yoy", "mom", "qoq"].includes(t.t) || (t.t === "over" && ["year", "month", "quarter"].includes(tokens[t.index + 1]?.t ?? "")) || (t.t === "ano" && tokens[t.index + 1]?.t === "a" && tokens[t.index + 2]?.t === "ano"))) {
    const cur = periods[0]!;
    const yoy = tokens.some((t) => t.t === "yoy" || (t.t === "year" && tokens[t.index - 1]?.t === "over") || (t.t === "ano" && tokens[t.index + 1]?.t === "a"));
    const shiftYear = (d: string) => `${Number(d.slice(0, 4)) - 1}${d.slice(4)}`;
    const baseRange = yoy ? { from: shiftYear(cur.range.from), to: shiftYear(cur.range.to) } : previousPeriod(cur, lang).range;
    compare = { kind: "periods", col: periodCol.name, base: baseRange, current: cur.range };
    tokens.forEach((t) => {
      if (["yoy", "mom", "qoq", "over", "year", "month", "quarter", "ano", "a"].includes(t.t) && !periods[0]!.tokens.includes(t.index)) consumed.add(t.index);
    });
  } else if (periods.length === 1 && periodCol && periods[0]!.unit === "year" && has(tokens, W.compareWords) && tokens.some((t) => ["last", "passado", "anterior", "previous"].includes(t.t))) {
    // "laptop sales compared to last year": este ano contra o ano passado
    const last = periods[0]!;
    const y = Number(last.range.from.slice(0, 4)) + 1;
    compare = { kind: "periods", col: periodCol.name, base: last.range, current: { from: `${y}-01-01`, to: `${y + 1}-01-01` } };
    tokens.forEach((t) => {
      if ([...W.compareWords, "to", "com", "ao", "with"].includes(t.t)) consumed.add(t.index);
    });
  } else if (periods.length >= 2 && periodCol) {
    const [a, b] = [periods[0]!, periods[1]!];
    const [baseP, curP] = a.range.from <= b.range.from ? [a, b] : [b, a];
    compare = { kind: "periods", col: periodCol.name, base: baseP.range, current: curP.range };
    tokens.forEach((t) => {
      if ([...W.compareWords, "para", "to", "de", "from", "e", "and", "com", "with"].includes(t.t)) consumed.add(t.index);
    });
  } else if (periods.length === 1 && periodCol && (asksWhy || has(tokens, ["anterior", "previous", "passado"]) && has(tokens, W.compareWords))) {
    const cur = periods[0]!;
    const prev = previousPeriod(cur, lang);
    compare = { kind: "periods", col: periodCol.name, base: prev.range, current: cur.range };
  }
  if (asksWhy) {
    if (!compare) {
      return { ...base, outcome: "clarify", missing: "periods", confidence: 0.5, partial: { v: 1, metric: metric ?? { kind: "count" }, filters }, ignored: [] };
    }
    explain = { dimensions: groupBy && !groupBy.bucket ? [groupBy.col] : [] };
    if (groupBy && !groupBy.bucket) groupBy = undefined;
    consumed.add(whyIdx);
    if (joined[whyIdx] === "por") consumed.add(whyIdx + 1);
    if (changeIdx >= 0) consumed.add(changeIdx);
    const nonAdditive = measureCol && (measureCol.unit === "percent" || nameParts(measureCol.name).some((p) => ["nota", "satisfacao", "score", "satisfaction", "rating", "avaliacao", "tempo", "minutes", "min", "time"].includes(p)));
    if (nonAdditive) metric = { kind: "avg", col: measureCol.name };
    else if (metric && metric.kind !== "sum" && metric.kind !== "count") metric = measureCol ? { kind: "sum", col: measureCol.name } : { kind: "count" };
    if (!metric) metric = measureCol ? { kind: "sum", col: measureCol.name } : { kind: "count" };
  }
  if (changeIdx >= 0 && compare) consumed.add(changeIdx);

  // O período vira filtro, a menos que esteja sendo comparado.
  if (!compare || compare.kind === "versions") {
    for (const p of periods) {
      if (!periodCol) break;
      filters.push({ col: periodCol.name, op: "date_range", range: p.openEnd ? { from: p.range.from } : p.range });
    }
  }
  if (periods.some((p) => p.partial)) reasons.push({ fragment: "", role: "period", detail: "partial" });

  // Dimensão citada no plural ("vendedores que venderam acima de", "top 3 products", "maior taxa por vendedor")
  if (!groupBy && dimMention && metric && !compare && (having || limit || ((iMax >= 0 || iMin >= 0) && ["ratio", "avg", "sum", "count"].includes(metric.kind)))) {
    groupBy = { col: dimMention.name };
    (mention.get(dimMention.name) ?? []).forEach((i) => consumed.add(i));
    if (!limit && !having) limit = 1;
  }
  // Ranking com top N sem métrica explícita
  if (!metric && limit && groupBy) metric = measureCol ? { kind: "sum", col: measureCol.name } : { kind: "count" };

  // 11. Cobertura → confiança
  const ignored = tokens.filter((t) => !consumed.has(t.index) && !STOP.has(t.t) && t.t.length > 1 && t.num === undefined && !/^(de|do|da|em|no|na)$/.test(t.t));
  // Palavras que só reforçam a métrica já entendida não contam como ignoradas.
  const soft = new Set([...W.when, "go", "went", "gone", "goes", "support", "suporte", "csat", "nps", "atender", "atendeu", "atenderam", "atendidos", "handled", "handle", "worked", "served", "rated", "rating", "avaliado", "avaliados", "took", "takes", "take", "levou", "leva", "where", "onde", "comes", "vem", "valor", "value", "ticket", "dias", "days", "media", "average", "mes", "month", "ano", "year", "vez", "mais", "more", "total", "geral", "overall", "registrado", "registrados", "cliente", "clientes", "customer", "customers"]);
  const hard = ignored.filter((t) => !soft.has(t.t) && !mention.has(colByToken(t.index)?.name ?? "__") || (metric === undefined && t));
  let confidence = 1 - 0.3 * hard.length;
  if (!metric) confidence = Math.min(confidence, 0.3);
  confidence = Math.max(0, Math.min(1, confidence));

  const spec: AnalysisSpecInput = {
    v: 1,
    metric: metric ?? { kind: "count" },
    filters: dedupeFilters(filters).slice(0, 5),
    ...(groupBy ? { groupBy } : {}),
    ...(shareOfTotal && groupBy ? { shareOfTotal: true } : {}),
    ...(having && groupBy ? { having } : {}),
    ...(limit && groupBy ? { limit } : {}),
    ...(sortAsc && groupBy ? { sort: { by: "value" as const, dir: "asc" as const } } : {}),
    ...(compare ? { compare } : {}),
    ...(explain && compare ? { explain } : {}),
  };
  if (limit && !groupBy && !metric) {
    return { ...base, outcome: "clarify", missing: "column", confidence: 0.3, partial: spec, ignored: hard.map((t) => t.raw) };
  }
  const usedCols = new Set<string>([...JSON.stringify(spec).matchAll(/"(?:col|start|end|sum|distinct)":"([^"]+)"/g)].map((m) => m[1]!));
  const unusedDim = [...mention.entries()].find(([name, idx]) => {
    const c = cols.find((x) => x.name === name);
    return c && c.type === "text" && !usedCols.has(name) && idx.some((i) => !consumed.has(i));
  });
  if (unusedDim && metric) {
    return { ...base, outcome: "clarify", missing: "value", confidence: 0.4, partial: spec, ignored: hard.map((t) => t.raw) };
  }
  const parsed = AnalysisSpecV1.safeParse(spec);
  const ignoredRaw = hard.map((t) => t.raw);
  if (!metric) return { ...base, outcome: "clarify", missing: "metric", partial: spec, confidence, ignored: ignoredRaw };
  if (!parsed.success) return { ...base, outcome: "clarify", missing: "metric", partial: spec, confidence: Math.min(confidence, 0.4), ignored: ignoredRaw };
  const warnings = periods.some((p) => p.partial) ? ["partial_period"] : [];
  if (confidence < CONFIDENCE_THRESHOLD) {
    return { ...base, outcome: "clarify", missing: "metric", partial: parsed.data, confidence, ignored: ignoredRaw };
  }
  return { ...base, outcome: "answer", spec: parsed.data, confidence, ignored: ignoredRaw, warnings };
}

// ---------------------------------------------------------------------------
// Auxiliares
// ---------------------------------------------------------------------------
function isRateCondition(f: Filter, cols: ColumnSchema[], strongOnly: boolean): boolean {
  const c = cols.find((x) => x.name === f.col);
  if (!c || f.op === "date_range") return false;
  if (c.type === "boolean" || f.op === "is_null" || f.op === "not_null") return true;
  const parts = nameParts(c.name);
  if (["status", "situacao", "resultado", "outcome", "prioridade", "priority"].some((p) => parts.includes(p))) return true;
  if (["gt", "gte", "lt", "lte", "between"].includes(f.op)) return true;
  return !strongOnly && (c.distinctCount ?? 99) <= 4;
}

function measureMentionedExplicitly(tokens: Token[], mention: Map<string, number[]>, measure?: ColumnSchema) {
  return Boolean(measure && mention.has(measure.name) && tokens.some((t) => ["maior", "highest", "max", "maximo", "biggest", "menor", "lowest", "min"].includes(t.t) && tokens[t.index + 1] && nameParts(measure.name).includes(tokens[t.index + 1]!.t)));
}

/** Coluna numérica da pergunta: citada pelo nome, palavra de dinheiro/quantidade, ou a única medida. */
function moneyColumn(cols: ColumnSchema[]): ColumnSchema | undefined {
  const numeric = cols.filter((c) => c.type === "decimal" || c.type === "integer");
  return numeric.find((c) => c.unit === "BRL" || c.unit === "USD") ?? numeric.find((c) => nameParts(c.name).some((p) => MONEY_COLS.includes(p)));
}

function measureFor(cols: ColumnSchema[], tokens: Token[], mention: Map<string, number[]>, percent?: boolean): ColumnSchema | undefined {
  const numeric = cols.filter((c) => (c.type === "decimal" || c.type === "integer") && !/^(id|cod|codigo|code)$/.test(norm(c.name)));
  if (percent) {
    const p = numeric.find((c) => c.unit === "percent");
    if (p) return p;
  }
  const mentioned = numeric.find((c) => mention.has(c.name));
  if (mentioned) return mentioned;
  if (tokens.some((t) => W.quantity.includes(t.t))) {
    const q = numeric.find((c) => c.type === "integer" && nameParts(c.name).some((p) => W.quantity.includes(p) || p === "qtd"));
    if (q) return q;
  }
  const money = numeric.find((c) => c.unit === "BRL" || c.unit === "USD") ?? numeric.find((c) => nameParts(c.name).some((p) => MONEY_COLS.includes(p)));
  if (tokens.some((t) => W.money.includes(t.t) || W.sum.includes(t.t) || t.raw.includes("$"))) return money ?? (numeric.length === 1 ? numeric[0] : undefined);
  if (tokens.some((t) => ["nota", "notas", "satisfacao", "score", "satisfaction", "csat", "avaliacao", "rating", "rated", "avaliado", "avaliados", "avaliada"].includes(t.t))) {
    return numeric.find((c) => nameParts(c.name).some((p) => ["nota", "satisfacao", "score", "satisfaction", "rating", "avaliacao"].includes(p)));
  }
  if (tokens.some((t) => ["resposta", "response", "atendimento"].includes(t.t))) {
    return numeric.find((c) => nameParts(c.name).some((p) => ["resposta", "response"].includes(p)));
  }
  return money ?? (numeric.filter((c) => c.unit !== "percent").length === 1 ? numeric.find((c) => c.unit !== "percent") : undefined);
}

function pickDateColumn(cols: ColumnSchema[], tokens: Token[], mention: Map<string, number[]>, role: "start" | "end"): ColumnSchema | undefined {
  const dates = cols.filter((c) => c.type === "date" || c.type === "datetime");
  if (!dates.length) return undefined;
  const hints = role === "start" ? START_HINTS : END_HINTS;
  const scored = dates.map((c) => {
    const parts = nameParts(c.name);
    let score = 0;
    if (parts.some((p) => hints.some((h) => related(p, h)))) score += 2;
    if (mention.has(c.name)) score += role === "end" ? 3 : 1;
    if (tokens.some((t) => parts.some((p) => p.length >= 4 && related(p, t.t)))) score += 1;
    if (role === "start" && c.nullCount === 0) score += 0.5;
    return { c, score };
  });
  scored.sort((a, b) => b.score - a.score);
  return scored[0]?.c;
}

function dedupeFilters(filters: Filter[]): Filter[] {
  const seen = new Set<string>();
  return filters.filter((f) => {
    const k = JSON.stringify(f);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}
