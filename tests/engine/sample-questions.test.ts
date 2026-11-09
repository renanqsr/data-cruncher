import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { decodeBytes } from "@/core/ingest/decode";
import { CONFIDENCE_THRESHOLD, interpret } from "@/core/interpreter/interpret";
import { ingestCsvText } from "@/engine/ingest";
import type { DuckRunner } from "@/engine/runner";
import { SAMPLE_QUESTIONS } from "@/features/questions/sample-questions";
import { nodeRunner } from "../helpers/duckdb-node";

// As sugestões aparecem como botões na demo: nenhuma pode cair em "não entendi".
let runner: DuckRunner;
beforeAll(async () => {
  runner = await nodeRunner();
}, 60_000);

const FILES: Record<string, [string, "pt-BR" | "en"]> = {
  vendas: ["vendas-v2.csv", "pt-BR"],
  chamados: ["chamados.csv", "pt-BR"],
  sales: ["sales-v2.csv", "en"],
  "support-tickets": ["support-tickets.csv", "en"],
};

describe("perguntas sugeridas dos exemplos", () => {
  for (const [key, { lang, questions }] of Object.entries(SAMPLE_QUESTIONS)) {
    it(`${key}: todas respondidas com confiança`, async () => {
      const [file, locale] = FILES[key]!;
      const decoded = decodeBytes(new Uint8Array(readFileSync(`public/samples/${file}`)));
      const { schema } = await ingestCsvText(runner, { text: decoded.text, datasetName: key, hints: { locale } });
      for (const question of questions) {
        const r = interpret({ question, schema, today: "2026-11-09", lang });
        expect({ question, outcome: r.outcome, ok: r.confidence >= CONFIDENCE_THRESHOLD }).toEqual({ question, outcome: "answer", ok: true });
      }
    }, 60_000);
  }
});
