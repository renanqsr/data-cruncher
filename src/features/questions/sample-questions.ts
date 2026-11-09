/**
 * Perguntas sugeridas para os dados de exemplo. São conteúdo do arquivo (no idioma das colunas),
 * não texto de interface: por isso ficam aqui e não em messages/. Um teste garante que o
 * interpretador responde todas com confiança.
 */
export const SAMPLE_QUESTIONS: Record<string, { lang: "pt" | "en"; questions: string[] }> = {
  vendas: {
    lang: "pt",
    questions: [
      "Por que as vendas caíram em setembro de 2026?",
      "Qual região vendeu mais em setembro de 2026?",
      "Faturamento por mês em 2026",
      "Valor médio por canal",
    ],
  },
  chamados: {
    lang: "pt",
    questions: [
      "Quantos chamados por prioridade?",
      "Nota média por agente",
      "Quantos chamados foram resolvidos no primeiro contato?",
      "Tempo médio de resolução por categoria",
    ],
  },
  sales: {
    lang: "en",
    questions: [
      "Why did sales drop in September 2026?",
      "Which region sold the most in September 2026?",
      "Total amount by month in 2026",
      "Average amount by channel",
    ],
  },
  "support-tickets": {
    lang: "en",
    questions: [
      "How many tickets by priority?",
      "Average satisfaction score by agent",
      "How many tickets were resolved on first contact?",
      "Average resolution time by category",
    ],
  },
};
