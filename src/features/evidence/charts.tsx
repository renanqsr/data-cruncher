"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { horizontalBars, timeColumns, type BarItem } from "@/core/report/chart-geometry";

function useWidth<T extends HTMLElement>(initial = 640) {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(initial);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setWidth(Math.max(280, Math.round(entry.contentRect.width)));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return { ref, width };
}

/** Dica ao passar o mouse ou focar uma marca (o valor também está na tabela). */
function Tooltip({ x, y, width, children }: { x: number; y: number; width: number; children: ReactNode }) {
  const left = Math.min(Math.max(8, x + 12), width - 228);
  return (
    <div
      role="status"
      className="pointer-events-none absolute z-10 w-[220px] rounded-sm border border-rule bg-surface px-3 py-2 text-sm shadow-sm"
      style={{ left, top: Math.max(0, y - 8) }}
    >
      {children}
    </div>
  );
}

export interface ChartDatum extends BarItem {
  /** Texto do valor já formatado no idioma da tela. */
  display: string;
  /** Linhas extras da dica (participação, linhas consideradas…). */
  details?: string[];
}

/** Ranking em barras horizontais; com negativos vira barras divergentes (variações). */
export function BarChart({ data, label, diverging = false }: { data: ChartDatum[]; label: string; diverging?: boolean }) {
  const { ref, width } = useWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);
  const labelWidth = Math.min(Math.round(width * 0.34), 200);
  const valueWidth = Math.min(120, Math.max(...data.map((d) => d.display.length * 7.6)) + 12);
  const geo = horizontalBars(data, { width, labelWidth, valueWidth, row: 30 });
  const current = active === null ? null : geo.bars[active];
  return (
    <div ref={ref} className="relative">
      <svg width={width} height={geo.height} role="group" aria-label={label} className="block overflow-visible">
        {geo.hasNegative ? <line x1={geo.zeroX} x2={geo.zeroX} y1={0} y2={geo.height} className="stroke-rule" strokeWidth={1} /> : null}
        {geo.bars.map((bar) => {
          const d = data[bar.index]!;
          const fill = diverging ? (bar.sign < 0 ? "var(--chart-down)" : "var(--chart-up)") : "var(--chart-1)";
          return (
            <g key={bar.index}>
              <rect
                x={bar.hit.x}
                y={bar.hit.y}
                width={bar.hit.w}
                height={bar.hit.h}
                fill={active === bar.index ? "var(--rule)" : "transparent"}
                fillOpacity={0.35}
                tabIndex={0}
                role="img"
                aria-label={`${d.label}: ${d.display}`}
                onMouseEnter={() => setActive(bar.index)}
                onMouseLeave={() => setActive(null)}
                onFocus={() => setActive(bar.index)}
                onBlur={() => setActive(null)}
                className="outline-none focus-visible:stroke-[var(--focus)]"
              />
              <text x={bar.labelX} y={bar.labelY} dy="0.35em" textAnchor="end" className="pointer-events-none fill-ink text-[13px]">
                {bar.label}
              </text>
              <path d={bar.path} fill={fill} className="pointer-events-none" />
              <text x={bar.valueX} y={bar.labelY} dy="0.35em" textAnchor={bar.valueAnchor} className="pointer-events-none fill-muted text-[13px] tabular-nums">
                {d.display}
              </text>
            </g>
          );
        })}
      </svg>
      {current && data[current.index]?.details?.length ? (
        <Tooltip x={labelWidth} y={current.hit.y + current.hit.h} width={width}>
          <p className="font-semibold">{data[current.index]!.label}</p>
          <p className="tabular-nums">{data[current.index]!.display}</p>
          {data[current.index]!.details!.map((line) => (
            <p key={line} className="text-muted">
              {line}
            </p>
          ))}
        </Tooltip>
      ) : null}
    </div>
  );
}

/** Colunas no tempo, com eixo de marcas redondas e dica por coluna. */
export function TimeChart({ data, label, tick }: { data: ChartDatum[]; label: string; tick: (v: number) => string }) {
  const { ref, width } = useWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);
  const height = 240;
  const geo = timeColumns(data, { width, height, left: 64 });
  const current = active === null ? null : geo.columns[active];
  return (
    <div ref={ref} className="relative">
      <svg width={width} height={height} role="group" aria-label={label} className="block">
        {geo.ticks.map((t) => (
          <g key={t.value}>
            <line x1={geo.plot.x} x2={geo.plot.x + geo.plot.w} y1={t.y} y2={t.y} className="stroke-rule" strokeWidth={1} />
            <text x={geo.plot.x - 8} y={t.y} dy="0.35em" textAnchor="end" className="fill-muted text-[12px] tabular-nums">
              {tick(t.value)}
            </text>
          </g>
        ))}
        {geo.columns.map((c) => (
          <g key={c.index}>
            <path d={c.path} fill="var(--chart-1)" opacity={active === null || active === c.index ? 1 : 0.55} />
            {c.showLabel ? (
              <text x={c.cx} y={geo.plot.y + geo.plot.h + 18} textAnchor="middle" className="fill-muted text-[12px]">
                {c.label}
              </text>
            ) : null}
            <rect
              x={c.hit.x}
              y={c.hit.y}
              width={c.hit.w}
              height={c.hit.h}
              fill="transparent"
              tabIndex={0}
              role="img"
              aria-label={`${c.label}: ${data[c.index]!.display}`}
              onMouseEnter={() => setActive(c.index)}
              onMouseLeave={() => setActive(null)}
              onFocus={() => setActive(c.index)}
              onBlur={() => setActive(null)}
              className="outline-none focus-visible:stroke-[var(--focus)]"
            />
          </g>
        ))}
      </svg>
      {current ? (
        <Tooltip x={current.cx} y={current.top} width={width}>
          <p className="font-semibold">{data[current.index]!.label}</p>
          <p className="tabular-nums">{data[current.index]!.display}</p>
          {data[current.index]!.details?.map((line) => (
            <p key={line} className="text-muted">
              {line}
            </p>
          ))}
        </Tooltip>
      ) : null}
    </div>
  );
}
