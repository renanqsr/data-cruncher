/**
 * Geometria dos gráficos, sem React e sem DOM: a mesma função alimenta a tela, o HTML exportado
 * e o PDF, para que os três desenhem exatamente o mesmo gráfico.
 *
 * Especificação (docs/DESIGN.md + guia de visualização): barras com no máximo 24px de espessura,
 * ponta arredondada de 4px e base reta; linha de 2px; marcadores com raio ≥ 4; grade de 1px.
 */

export const BAR_MAX = 24;
export const RADIUS = 4;

/** Marcas "redondas" para o eixo: 0, 250, 500… (1, 2, 2,5 ou 5 × 10ⁿ). */
export function niceTicks(min: number, max: number, count = 4): number[] {
  const lo = Math.min(0, min);
  const hi = Math.max(0, max);
  if (hi === lo) return [0];
  const raw = (hi - lo) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = ([1, 2, 2.5, 5, 10].find((m) => m * mag >= raw) ?? 10) * mag;
  const start = Math.floor(lo / step) * step;
  const ticks: number[] = [];
  for (let v = start; v <= hi + step * 1e-9; v += step) ticks.push(Number(v.toPrecision(12)));
  if (ticks[ticks.length - 1]! < hi) ticks.push(Number((ticks[ticks.length - 1]! + step).toPrecision(12)));
  return ticks;
}

/** Caminho SVG de uma barra com a ponta arredondada e a base reta (no lado do zero). */
export function barPath(x: number, y: number, w: number, h: number, end: "right" | "left" | "top" | "bottom"): string {
  const r = Math.max(0, Math.min(RADIUS, (end === "right" || end === "left" ? w : h) / 2, (end === "right" || end === "left" ? h : w) / 2));
  if (w <= 0 || h <= 0) return "";
  const f = (n: number) => Number(n.toFixed(2));
  switch (end) {
    case "right":
      return `M${f(x)},${f(y)}H${f(x + w - r)}Q${f(x + w)},${f(y)} ${f(x + w)},${f(y + r)}V${f(y + h - r)}Q${f(x + w)},${f(y + h)} ${f(x + w - r)},${f(y + h)}H${f(x)}Z`;
    case "left":
      return `M${f(x + w)},${f(y)}H${f(x + r)}Q${f(x)},${f(y)} ${f(x)},${f(y + r)}V${f(y + h - r)}Q${f(x)},${f(y + h)} ${f(x + r)},${f(y + h)}H${f(x + w)}Z`;
    case "top":
      return `M${f(x)},${f(y + h)}V${f(y + r)}Q${f(x)},${f(y)} ${f(x + r)},${f(y)}H${f(x + w - r)}Q${f(x + w)},${f(y)} ${f(x + w)},${f(y + r)}V${f(y + h)}Z`;
    case "bottom":
      return `M${f(x)},${f(y)}V${f(y + h - r)}Q${f(x)},${f(y + h)} ${f(x + r)},${f(y + h)}H${f(x + w - r)}Q${f(x + w)},${f(y + h)} ${f(x + w)},${f(y + h - r)}V${f(y)}Z`;
  }
}

/** Corta um rótulo pelo número de caracteres que cabem (estimativa de largura média). */
export function fitLabel(text: string, maxWidth: number, charWidth = 7.4): string {
  const max = Math.max(3, Math.floor(maxWidth / charWidth));
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}

export interface BarItem {
  label: string;
  value: number;
}

export interface HBar {
  index: number;
  label: string;
  value: number;
  path: string;
  /** Faixa inteira da linha (alvo de passar o mouse/foco, maior que a barra). */
  hit: { x: number; y: number; w: number; h: number };
  labelX: number;
  labelY: number;
  valueX: number;
  valueAnchor: "start" | "end";
  sign: -1 | 0 | 1;
}

/**
 * Barras horizontais em ordem (ranking). Com valores negativos, o zero vai para dentro e as
 * barras negativas crescem para a esquerda (barras divergentes).
 */
export function horizontalBars(items: BarItem[], opts: { width: number; labelWidth: number; valueWidth: number; row?: number }) {
  const row = opts.row ?? 30;
  const barH = Math.min(BAR_MAX, row - 12);
  const min = Math.min(0, ...items.map((i) => i.value));
  const max = Math.max(0, ...items.map((i) => i.value));
  // O valor fica na ponta da barra: reserva espaço do lado esquerdo quando há negativos e do
  // direito quando há positivos, para o texto nunca cair em cima do rótulo da categoria.
  const leftPad = min < 0 ? opts.valueWidth : 0;
  const rightPad = max > 0 || min === 0 ? opts.valueWidth : 0;
  const plotX = opts.labelWidth + 8 + leftPad;
  const plotW = Math.max(40, opts.width - plotX - rightPad);
  const span = max - min || 1;
  const zero = plotX + ((0 - min) / span) * plotW;
  const bars: HBar[] = items.map((item, index) => {
    const y = index * row;
    const len = (Math.abs(item.value) / span) * plotW;
    const sign = item.value > 0 ? 1 : item.value < 0 ? -1 : 0;
    const x = sign < 0 ? zero - len : zero;
    const barY = y + (row - barH) / 2;
    return {
      index,
      label: fitLabel(item.label, opts.labelWidth),
      value: item.value,
      path: barPath(x, barY, len, barH, sign < 0 ? "left" : "right"),
      hit: { x: 0, y, w: opts.width, h: row },
      labelX: opts.labelWidth,
      labelY: y + row / 2,
      valueX: sign < 0 ? x - 6 : x + len + 6,
      valueAnchor: sign < 0 ? "end" : "start",
      sign,
    };
  });
  return { bars, height: items.length * row, zeroX: zero, hasNegative: min < 0 };
}

export interface Column {
  index: number;
  label: string;
  value: number;
  path: string;
  hit: { x: number; y: number; w: number; h: number };
  cx: number;
  top: number;
  showLabel: boolean;
}

/** Colunas no tempo (meses, trimestres, anos), com eixo Y de marcas redondas. */
export function timeColumns(items: BarItem[], opts: { width: number; height: number; left?: number; bottom?: number; top?: number }) {
  const left = opts.left ?? 56;
  const bottom = opts.bottom ?? 28;
  const top = opts.top ?? 12;
  const plotW = Math.max(40, opts.width - left - 8);
  const plotH = Math.max(40, opts.height - top - bottom);
  const values = items.map((i) => i.value);
  const ticks = niceTicks(Math.min(0, ...values), Math.max(0, ...values));
  const lo = ticks[0]!;
  const hi = ticks[ticks.length - 1]!;
  const y = (v: number) => top + plotH - ((v - lo) / (hi - lo || 1)) * plotH;
  const band = plotW / Math.max(1, items.length);
  const colW = Math.max(2, Math.min(BAR_MAX, band - 2));
  const every = Math.max(1, Math.ceil(items.length / Math.max(1, Math.floor(plotW / 56))));
  const zeroY = y(0);
  const columns: Column[] = items.map((item, index) => {
    const cx = left + band * index + band / 2;
    const vy = y(item.value);
    const neg = item.value < 0;
    return {
      index,
      label: item.label,
      value: item.value,
      path: barPath(cx - colW / 2, neg ? zeroY : vy, colW, Math.abs(zeroY - vy), neg ? "bottom" : "top"),
      hit: { x: left + band * index, y: top, w: band, h: plotH },
      cx,
      top: Math.min(vy, zeroY),
      showLabel: index % every === 0,
    };
  });
  return { columns, ticks: ticks.map((v) => ({ value: v, y: y(v) })), zeroY, plot: { x: left, y: top, w: plotW, h: plotH } };
}
