# Data Cruncher

**Pergunte aos seus dados. Veja de onde vem cada número.** · *Ask your data. See where every number comes from.*

[Português](#português) · [English](#english)

---

## Português

O Data Cruncher responde perguntas sobre planilhas (CSV ou Excel) com números **calculados de verdade**. Cada resposta mostra o arquivo, a versão, as linhas consideradas e a consulta usada, e pode ser recalculada e conferida. As respostas viram relatórios com link público, HTML e PDF.

- **Formatos brasileiros funcionam como estão:** `;`, `R$ 1.234,56`, `dd/mm/aaaa`, Windows-1252, títulos acima do cabeçalho, várias abas do Excel.
- **Entende antes de calcular:** a pergunta vira peças editáveis. Quando não tem certeza, o app não chuta: abre um construtor guiado já preenchido.
- **"Por que mudou?":** decompõe a variação entre dois períodos (ou duas versões) e mostra onde ela se concentra.
- **Calculado no seu navegador** com DuckDB-WASM. O servidor só guarda arquivos e resultados.
- **Sem IA gerando números:** só consultas determinísticas.
- **Português e inglês**, tema claro e escuro, acessível (WCAG 2.1 AA, testado com axe).

### Rodar localmente

Requisitos: Node 24 e Docker Desktop (para o Supabase local).

```bash
npm install
cp .env.example .env.local     # preencha com a saída de: npx supabase status -o env
npm run db:start               # Supabase local + Mailpit (http://127.0.0.1:54324)
npm run dev                    # http://localhost:3000
```

Qualidade: `npm run verify` (tipos, lint, testes, avaliação do interpretador e build), `npm run db:test` (pgTAP) e `npm run e2e` (Playwright).

### Documentação

[Produto](docs/PRODUCT.md) · [Arquitetura](docs/ARCHITECTURE.md) · [Segurança](docs/SECURITY.md) · [Operação](docs/RUNBOOK.md) · [Docker](docs/docker/GUIA-DOCKER.md) · [Decisões (ADR)](docs/adr/) · [Avaliação do interpretador](docs/eval-log.md)

---

## English

Data Cruncher answers questions about spreadsheets (CSV or Excel) with numbers that are **actually calculated**. Every answer shows the file, the version, the rows considered and the query used, and it can be recalculated and verified. Answers become reports with a public link, HTML and PDF.

- **Regional formats just work:** `;`, `R$ 1.234,56`, `dd/mm/yyyy`, Windows-1252 encoding, titles above the header, multiple Excel sheets.
- **Understands before calculating:** your question becomes editable pieces. When it isn't sure, the app doesn't guess: it opens a guided builder already filled in.
- **"Why did it change?":** breaks down the change between two periods (or two versions) and shows where it's concentrated.
- **Calculated in your browser** with DuckDB-WASM. The server only stores files and results.
- **No AI making up numbers:** only deterministic queries.
- **English and Portuguese**, light and dark themes, accessible (WCAG 2.1 AA, tested with axe).

### Run locally

Requirements: Node 24 and Docker Desktop (for local Supabase).

```bash
npm install
cp .env.example .env.local     # fill in from: npx supabase status -o env
npm run db:start               # local Supabase + Mailpit (http://127.0.0.1:54324)
npm run dev                    # http://localhost:3000
```

Quality: `npm run verify` (types, lint, tests, interpreter evaluation and build), `npm run db:test` (pgTAP) and `npm run e2e` (Playwright).

Project documentation is written in Portuguese (see the links above).

### Stack

Next.js 16 · React 19 · TypeScript · Tailwind CSS 4 · DuckDB-WASM · Supabase (Postgres, Auth, Storage) · next-intl · @react-pdf/renderer · Vitest · Playwright · pgTAP

---

MIT License · Criado por / Built by **renanqsr**
