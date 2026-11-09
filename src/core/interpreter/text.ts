/** Utilitários de texto do interpretador (pt-BR e inglês). */

export type Lang = "pt" | "en";

export const stripAccents = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "");
export const norm = (s: string) => stripAccents(s.toLowerCase()).replace(/[’']/g, "").trim();

export interface Token {
  /** Forma normalizada (minúsculas, sem acento). */
  t: string;
  /** Radical (plural/gênero removidos). */
  stem: string;
  /** Texto original como a pessoa escreveu. */
  raw: string;
  index: number;
  /** Número reconhecido no token ("5 mil", "R$ 5.000", "10%"), já como valor. */
  num?: number;
  percent?: boolean;
}

const NUMBER_WORDS: Record<string, number> = {
  um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10,
  doze: 12, quinze: 15, vinte: 20, trinta: 30,
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, fifteen: 15, twenty: 20, thirty: 30,
};

/** Radical leve (suficiente para casar "cancelados"→"cancelad", "regiões"→"regi", "orders"→"order"). */
export function stem(word: string): string {
  let w = word;
  if (w.length <= 3) return w;
  let plural = false;
  for (const [suf, rep] of [["oes", "ao"], ["aes", "ao"], ["ais", "al"], ["eis", "el"], ["ies", "y"], ["ns", "m"]] as const) {
    if (w.endsWith(suf) && w.length > suf.length + 2) {
      w = w.slice(0, -suf.length) + rep;
      plural = true;
      break;
    }
  }
  if (!plural && w.endsWith("res") && w.length > 5) w = w.slice(0, -2);
  else if (!plural && w.endsWith("s") && !w.endsWith("ss") && w.length > 3) w = w.slice(0, -1);
  // gênero: cancelado/cancelada → cancelad
  if (/[ao]$/.test(w) && w.length > 4) w = w.slice(0, -1);
  return w;
}

/** Lê números no formato brasileiro ou americano, com "mil", "k", "milhão", "R$", "%". */
export function parseNumberText(raw: string, lang: Lang): { value: number; percent: boolean } | null {
  let s = norm(raw).replace(/r\$|us\$|\$/g, "").replace(/\s+/g, "");
  const percent = s.endsWith("%");
  s = s.replace(/%$/, "");
  let mult = 1;
  const suffix = /(mil|k|milhao|milhoes|mi|million|m|bi|bilhao|billion)$/.exec(s);
  if (suffix) {
    mult = { mil: 1e3, k: 1e3, milhao: 1e6, milhoes: 1e6, mi: 1e6, million: 1e6, m: 1e6, bi: 1e9, bilhao: 1e9, billion: 1e9 }[suffix[1] as "mil"];
    s = s.slice(0, -suffix[1]!.length);
  }
  if (!/^-?[\d.,]+$/.test(s)) return null;
  let n: number;
  const hasComma = s.includes(",");
  const hasDot = s.includes(".");
  if (hasComma && hasDot) n = s.lastIndexOf(",") > s.lastIndexOf(".") ? Number(s.replace(/\./g, "").replace(",", ".")) : Number(s.replace(/,/g, ""));
  else if (hasComma) n = /,\d{3}$/.test(s) && lang === "en" ? Number(s.replace(/,/g, "")) : Number(s.replace(",", "."));
  else if (hasDot) n = /\.\d{3}$/.test(s) && lang === "pt" ? Number(s.replace(/\./g, "")) : Number(s);
  else n = Number(s);
  if (!Number.isFinite(n)) return null;
  return { value: n * mult, percent };
}

/** Quebra a pergunta em tokens, juntando "5 mil", "R$ 5.000" e "10 %" num token numérico. */
export function tokenize(question: string, lang: Lang): Token[] {
  // "aren't" → "arent" (negação vira um token só); "%" solto também é token.
  const pieces = question.replace(/(\w)['’]t\b/gi, "$1t").replace(/\bnon-/gi, "not ").replace(/\bnão-/gi, "não ").replace(/(\d)\s*([mM])\b/g, "$1$2").match(/\d[ºª°]|%|R\$\s*[\d.,]+(\s*(mil|k|milh[oõ]es|milh[aã]o|mi|million|m)\b)?|\$\s*[\d.,]+[kKmM]?|\d[\d.,]*\s*%|\d[\d.,]*(\s*(mil|k|milh[oõ]es|milh[aã]o|million)\b|[kKmM]\b)?|[\p{L}\p{N}]+(?:[-_][\p{L}\p{N}]+)*/gu) ?? [];
  return pieces.map((raw, index) => {
    const t = norm(raw);
    const token: Token = { t, stem: stem(t), raw, index };
    if (/\d/.test(raw)) {
      const parsed = parseNumberText(raw, lang);
      if (parsed) {
        token.num = parsed.value;
        token.percent = parsed.percent;
      }
    } else if (NUMBER_WORDS[t] !== undefined) token.num = NUMBER_WORDS[t];
    return token;
  });
}

/** Partes de um nome de coluna: "data_pedido" → ["data", "pedido"]; "orderDate" → ["order", "date"]. */
export function nameParts(name: string): string[] {
  return norm(name.replace(/([a-z])([A-Z])/g, "$1 $2"))
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

/** Distância de edição pequena para tolerar erros de digitação ("faturameto"). */
export function nearlyEqual(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1 || a.length < 5) return false;
  let edits = 0;
  for (let i = 0, j = 0; i < a.length || j < b.length; ) {
    if (a[i] === b[j]) {
      i++;
      j++;
      continue;
    }
    if (++edits > 1) return false;
    // letras trocadas de lugar ("faturamneto") contam como um erro só
    if (a[i] === b[j + 1] && a[i + 1] === b[j]) {
      i += 2;
      j += 2;
      continue;
    }
    if (a.length > b.length) i++;
    else if (b.length > a.length) j++;
    else {
      i++;
      j++;
    }
  }
  return true;
}
