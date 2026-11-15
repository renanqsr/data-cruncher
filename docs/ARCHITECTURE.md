# Arquitetura

Onde fica cada coisa e por quê. As decisões grandes têm ADR em `docs/adr/`.

## Visão geral

```text
Navegador
 ├─ Next.js 16 (App Router, React 19, TypeScript estrito), servido pela Vercel (Hobby)
 │   ├─ páginas: início, termos, privacidade, login/cadastro, app (dados, perguntas, relatórios, conta),
 │   │           /r/[token] (relatório público), /admin
 │   └─ DuckDB-WASM num worker: normaliza os arquivos e calcula TODAS as análises (ADR 0001)
 ├─ supabase-js (sessão em cookie fixo via @supabase/ssr)
 │   ├─ Auth: e-mail+senha, Google, GitHub, anônimo (demonstração), captcha Turnstile
 │   ├─ Postgres: leitura com RLS; TODA gravação por funções (RPC) security definer
 │   └─ Storage privado: original + Parquet normalizado de cada versão
 └─ rotas de servidor: /auth/verify, /auth/callback, /auth/signout, /api/health,
    /api/account/delete, /api/cron/cleanup
```

## Pastas

| Pasta | O que tem | Regra |
|---|---|---|
| `src/core/` | TypeScript **puro**: `spec/` (AnalysisSpec v1 e esquema), `sql/` (compilador), `ingest/` (decodificação, perfil, decisão de formatos, xlsx), `interpreter/` (regras bilíngues), `format/` (formatação para leitura, JSON canônico), `report/` (snapshot e geometria dos gráficos) | Sem React, sem DOM, sem rede. Testado com Vitest. |
| `src/engine/` | Cliente DuckDB do navegador, leitura (`ingest.ts`), execução (`run-analysis.ts`), cache IndexedDB | A mesma interface `DuckRunner` roda no Node nos testes (`tests/helpers/duckdb-node.ts`). |
| `src/data/` | Clientes Supabase (navegador, servidor e admin), `rpc()` com códigos de erro estáveis, tipos gerados, manutenção | O admin (`SUPABASE_SECRET_KEY`) só existe no servidor (`server-only`). |
| `src/features/` | Telas por assunto: `upload`, `data`, `questions`, `evidence`, `conclusions`, `reports`, `auth`, `account`, `shell`, `site` | Componentes e serviços de cada fluxo. |
| `src/ui/` | Tokens do visual (`tokens.css`), fontes e componentes base | Direção C · Editorial (`docs/DESIGN.md`). |
| `src/app/` | Rotas do Next | Páginas finas: buscam dados e montam componentes de `features/`. |
| `messages/` | Todos os textos (pt-BR e en, mesmas chaves) | Gerados por `scripts/messages-*.mjs`; teste em `tests/unit/i18n.test.ts`. |
| `supabase/` | `config.toml`, migrações, testes pgTAP, templates de e-mail | Banco só muda por migração. |
| `tests/` | `unit/`, `engine/` (golden, propriedades, amostras), `interpreter/` (conjuntos), `e2e/` (Playwright) | `npm run verify` precisa passar. |

## Fluxos principais

### Envio de arquivo

1. `readFile()` decodifica no navegador: BOM → UTF-16/UTF-8 → Windows-1252, com aviso de texto corrompido. O `.xlsx` vira CSV neutro.
2. `ingestCsvText()` faz o perfil do arquivo inteiro em SQL, roda `decide()` (formatos e ambiguidades) e normaliza para uma tabela tipada e depois para Parquet.
3. Revisão na tela, só com o que é ambíguo.
4. `commitVersion()` grava em quatro passos:
   - `reserve_version` (cotas com trava e caminho reservado);
   - upload do original e do Parquet;
   - `finalize_version`;
   - `fail_version` em qualquer falha (os arquivos vão para a fila de exclusão).

### Pergunta

1. `interpret()` gera um `AnalysisSpec`, a confiança, os motivos e as palavras ignoradas.
2. Com confiança ≥ 0,7, calcula direto. Abaixo disso, abre o `Builder` preenchido e registra a pergunta em `unrecognized_questions`.
3. `compute()` executa o cálculo:
   - baixa o Parquet (ou pega do cache por sha256) e confere o hash;
   - registra a view e roda `runAnalysis()`.
4. `save_analysis` grava spec, resultado, proveniência (SQL, parâmetros, motor, versões) e o hash do resultado. A tabela só aceita inserção.
5. Conclusões sugeridas por modelos de frase, só com números do resultado. `publish_report` monta o snapshot **no banco**.

### Relatório

O snapshot (v1) guarda dados, não frases (`src/core/report/snapshot.ts`). O mesmo `ReportView` desenha a tela do app, o link público (SSR) e o HTML exportado. O PDF é gerado no navegador com @react-pdf/renderer e usa a mesma geometria de gráfico. O aviso de "origem apagada" é calculado na hora de exibir.

## Segurança em camadas

- **CSP com nonce** (`src/proxy.ts`, `src/lib/security/csp.ts`):
  - `script-src` com `'strict-dynamic'` e `'wasm-unsafe-eval'`;
  - `connect-src` só para o próprio site, o Supabase e o Turnstile.
- **RLS:**
  - leitura só do próprio workspace;
  - sem `insert/update/delete` direto (pgTAP comprova);
  - chaves estrangeiras compostas `(workspace_id, …)`.
- **RPCs** `security definer` com `search_path = ''`, validação de tamanho e de frequência.
- **Imutabilidade por gatilhos:** versões, análises e snapshots de relatório não mudam depois de gravados.
- **Segredos só no servidor:** `SUPABASE_SECRET_KEY`, `CRON_SECRET`.

Detalhes em `docs/SECURITY.md`.

## Testes

- `npm run verify`: typecheck, lint, Vitest (núcleo, motor golden + propriedades, amostras, i18n), eval do interpretador (dev) e build.
- `npm run db:test`: pgTAP (isolamento, imutabilidade, cotas, RPCs).
- `npm run e2e`: Playwright contra o ambiente local. Cobre:
  - demonstração e dados de exemplo;
  - "Por que caiu?";
  - publicação, compartilhamento, HTML e PDF;
  - conta, conversão da demo e admin;
  - acessibilidade (axe) e teclado.
