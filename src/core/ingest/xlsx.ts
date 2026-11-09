import * as XLSX from "xlsx";

/**
 * Planilhas .xlsx viram CSV para seguir o mesmo caminho do CSV. Células de número e data já vêm
 * tipadas pelo Excel: saem em formato neutro (1234.56 e 2026-10-05), sem adivinhar localidade.
 * Fórmulas sem valor calculado saem vazias (e aparecem como vazio na revisão).
 */
export interface Workbook {
  sheets: string[];
  wb: XLSX.WorkBook;
}

export function readWorkbook(bytes: Uint8Array): Workbook {
  const wb = XLSX.read(bytes, { type: "array", cellDates: true, dense: true });
  return { sheets: wb.SheetNames, wb };
}

const pad = (n: number) => String(n).padStart(2, "0");

function cellText(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) {
    const date = `${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}-${pad(v.getUTCDate())}`;
    const hasTime = v.getUTCHours() + v.getUTCMinutes() + v.getUTCSeconds() > 0;
    return hasTime ? `${date}T${pad(v.getUTCHours())}:${pad(v.getUTCMinutes())}:${pad(v.getUTCSeconds())}` : date;
  }
  if (typeof v === "number") return Number.isFinite(v) ? String(v) : "";
  if (typeof v === "boolean") return v ? "true" : "false";
  return String(v);
}

const quote = (s: string) => (/[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

export function sheetToCsv(book: Workbook, sheet: string): string {
  const ws = book.wb.Sheets[sheet];
  if (!ws) return "";
  const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: true, defval: null, blankrows: false });
  return rows.map((row) => row.map((v) => quote(cellText(v))).join(",")).join("\n") + "\n";
}
