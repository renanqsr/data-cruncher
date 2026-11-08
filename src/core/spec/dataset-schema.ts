import { z } from "zod";

/**
 * Esquema de uma versão de arquivo, calculado na leitura (perfil do arquivo INTEIRO).
 * É tudo o que o interpretador e o construtor enxergam: nunca as linhas em si.
 */
export const ColumnType = z.enum(["text", "integer", "decimal", "date", "datetime", "boolean"]);

export const ColumnSchema = z.object({
  name: z.string().min(1).max(200),
  type: ColumnType,
  /** Formato reconhecido no arquivo original, ex.: "1.234,56", "dd/mm/aaaa", "sim/não". */
  sourceFormat: z.string().max(40).optional(),
  unit: z.enum(["BRL", "USD", "percent"]).optional(),
  nullCount: z.number().int().min(0),
  distinctCount: z.number().int().min(0),
  /** Até 50 valores mais frequentes (texto e booleano), do arquivo inteiro. */
  topValues: z.array(z.object({ value: z.union([z.string(), z.boolean()]), count: z.number().int() })).max(50).optional(),
  /** Mínimo e máximo como texto canônico (número decimal ou data ISO). */
  min: z.string().optional(),
  max: z.string().optional(),
});

export const DatasetSchema = z.object({
  datasetName: z.string().min(1).max(200),
  locale: z.enum(["pt-BR", "en"]),
  rowCount: z.number().int().min(0),
  columns: z.array(ColumnSchema).min(1).max(500),
});

export type ColumnType = z.infer<typeof ColumnType>;
export type ColumnSchema = z.infer<typeof ColumnSchema>;
export type DatasetSchema = z.infer<typeof DatasetSchema>;
