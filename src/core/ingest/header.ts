/**
 * Exportações de ERP e planilhas costumam trazer linhas de título antes do cabeçalho
 * ("Relatório de vendas - Outubro;;"). O cabeçalho é a primeira linha cujas células preenchidas
 * batem com o padrão das linhas seguintes. Devolve quantas linhas pular.
 */
export function detectHeaderRow(text: string, delimiter: string, maxScan = 30): number {
  const lines = text.split(/\r?\n/).slice(0, maxScan + 15);
  const filled = (line: string) => splitRough(line, delimiter).filter((c) => c.trim() !== "").length;
  const counts = lines.map(filled);

  for (let i = 0; i < Math.min(maxScan, lines.length); i++) {
    if (counts[i] === 0) continue;
    const following = counts.slice(i + 1, i + 11).filter((n) => n > 0);
    if (following.length === 0) return i;
    const modal = mode(following);
    if (counts[i]! >= Math.max(2, Math.ceil(modal * 0.8)) || (modal === 1 && counts[i] === 1)) return i;
  }
  return 0;
}

/** Divisão aproximada que respeita aspas (suficiente para contar células). */
function splitRough(line: string, delimiter: string): string[] {
  const cells: string[] = [];
  let cur = "";
  let quoted = false;
  for (const ch of line) {
    if (ch === '"') quoted = !quoted;
    else if (ch === delimiter && !quoted) {
      cells.push(cur);
      cur = "";
    } else cur += ch;
  }
  cells.push(cur);
  return cells;
}

function mode(values: number[]): number {
  const freq = new Map<number, number>();
  for (const v of values) freq.set(v, (freq.get(v) ?? 0) + 1);
  let best = values[0] ?? 0;
  let bestCount = 0;
  for (const [v, c] of freq) if (c > bestCount || (c === bestCount && v > best)) [best, bestCount] = [v, c];
  return best;
}
