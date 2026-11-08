# ADR 0001 — Cálculo no navegador com DuckDB-WASM

- **Data:** 08/11/2026
- **Status:** aceito (prova técnica da fase 0 aprovada, inclusive a compressão na Vercel)

## Contexto

No projeto antigo, toda análise relia o CSV inteiro numa função da Vercel: 18 s para inspecionar
e ~10 s por análise num arquivo de 24 MB, consumindo a cota gratuita de CPU. Funções encerradas
no meio deixavam análises "em andamento" para sempre (BUG-07/18). O produto precisa de custo zero
e de números reproduzíveis.

## Decisão

Todo o processamento de dados roda **no navegador**, com DuckDB-WASM num worker:

1. O arquivo é decodificado em JavaScript (BOM → UTF-16 / UTF-8 estrito → Windows-1252).
2. O DuckDB carrega tudo como texto, faz **um perfil do arquivo inteiro** em SQL e uma função
   pura em TypeScript decide o formato de cada coluna.
3. O SQL de normalização gerado cria a tabela tipada, gravada em **Parquet (zstd)**.
4. Original e Parquet vão para o Storage. As análises rodam sobre o Parquet (em cache por sha256).
5. Cada análise guarda SQL, parâmetros, hashes e versões do motor (reprodutível).

Versões fixadas: `@duckdb/duckdb-wasm` **1.32.0** (DuckDB **v1.4.3**). O rótulo `latest` do npm
aponta para uma versão de desenvolvimento, por isso a versão é exata.

Arquivos servidos pelo próprio site (`public/duckdb/<versão>/`, copiados no build por
`scripts/prepare-duckdb.mjs`). A extensão Parquet **não vem embutida** no WASM: ela é baixada em
tempo de execução. Por isso a extensão oficial (assinada, 2,9 MB) fica versionada em
`vendor/duckdb-extensions/` com sha256 conferido no build, e o motor usa
`custom_extension_repository` apontando para o próprio site. Resultado: CSP com `'self'`, sem CDN,
e build/Docker sem depender de internet.

## Medições (fase 0)

Arquivo gerado como o Excel pt-BR salva: Windows-1252, `;`, `R$ 1.234,56`, `dd/mm/aaaa`, sim/não.
**500 mil linhas, 34,8 MB** (acima do limite de 25 MB do produto).

| Etapa | Node (blocking) | Chromium | Firefox | WebKit |
|---|---|---|---|---|
| Decodificar | 142 ms | 51 ms | 456 ms | 82 ms |
| Carregar como texto | 1.617 ms | 1.299 ms | 4.324 ms | 3.615 ms |
| Perfil do arquivo inteiro | 3.235 ms¹ | 356 ms | 1.169 ms | 1.198 ms |
| Normalizar (tipos) | 540 ms | 675 ms | 2.035 ms | 2.512 ms |
| Gravar Parquet | 1.210 ms | 1.810 ms | 2.697 ms | 7.299 ms |
| **Soma agrupada com período** | **63 ms** | **104 ms** | **78 ms** | **171 ms** |
| Iniciar motor sem cache (dev, sem compressão) | — | 2,5 s | 13–25 s | 14–15 s |

¹ No Node o perfil testou 6 padrões em todas as colunas; no navegador, só 4 padrões.

- Parquet resultante: **1,06 MB** (contra 34,8 MB do CSV): menos Storage e menos tráfego.
- Decimais exatos, desde que convertidos para texto no SQL (`CAST(... AS VARCHAR)`): o Arrow
  devolve DECIMAL sem a escala.
- **Nenhuma violação de CSP** nos três navegadores, com `script-src 'nonce' 'strict-dynamic'
  'wasm-unsafe-eval'` e `worker-src 'self' blob:`.
- Tamanho transferido estimado (brotli): motor 5,9 MB + Parquet 0,6 MB + worker 0,2 MB = **6,7 MB**
  (gzip: 8,3 MB), baixados uma vez e guardados em cache imutável.

Como repetir: `node scripts/spikes/ingest-br.mjs 500000` e
`SPIKE=1 npx playwright test tests/e2e/spike-duckdb.spec.ts` (com `npm run dev` rodando).

## Consequências

- **Metas atendidas:** análise ≤ 300 ms em todos os navegadores. Leitura completa ≤ 10 s em
  Chromium e Firefox para o limite real de 25 MB; no WebKit fica perto de 10 s, então a tela de
  upload mostra progresso por etapa.
- **Risco principal: a primeira carga do motor no Safari e no Firefox.** Mitigações:
  - o motor nunca carrega na home;
  - pré-carregamento quando o navegador fica ocioso depois do login;
  - cache imutável por versão;
  - indicador de progresso;
  - limite de tamanho menor em aparelhos com pouca memória.
- **Modelo de confiança:** quem publica é quem calcula. O snapshot é montado no banco a partir
  das análises gravadas e o relatório público declara isso; a conferência no servidor fica no
  roadmap.
- **Alternativa se o Parquet falhar num navegador:** Arrow IPC comprimido com
  `CompressionStream` (sem extensão).

## Provas complementares

- **S3 — .xlsx (SheetJS CE 0.20.3 do tarball oficial; a versão do npm tem falhas conhecidas):**
  o que funcionou:
  - lê várias abas;
  - datas viram `Date`;
  - números chegam nativos;
  - fórmula sem valor em cache vira vazio (vai gerar aviso na revisão).

  Uma planilha de 14,6 MB com 150 mil linhas levou 9,7 s e ~600 MB de memória no Node.
  **Decisão: limite de 10 MB para .xlsx** (CSV continua com 25 MB), com leitura sempre no
  worker. Integridade do pacote no `package-lock.json`.
- **S4 — PDF (@react-pdf/renderer 4.9.0 + Noto Sans embutida):** página com texto acentuado,
  símbolos (Δ, ≥, R$) e gráfico SVG gerada em 417 ms (15 KB). A Noto Sans não tem "✓": não
  usar esse símbolo em PDFs. A conferência do texto do PDF fica no E2E da fase 6.

## Compressão na Vercel (confirmada)

Deploy de teste no projeto novo `data-cruncher` (08/11/2026):
- `duckdb-eh.wasm` servido como `application/wasm` com **brotli: 6,8 MB** (gzip: 7,5 MB), contra
  32,7 MB sem compressão.
- O cache imutável vem do `next.config.ts` (`/duckdb/*`).
