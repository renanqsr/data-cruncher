# Segurança e ameaças

Modelo de ameaças da v1 e onde cada defesa está. Cada falha do projeto antigo (SEG-xx, em `docs/legacy/ANALISE-DO-PROJETO.md`) virou teste.

## Ativos

- **Arquivos enviados:** podem ter dados de clientes.
- **Contas e sessões.**
- **Integridade dos números:** a promessa do produto.
- **Plano grátis:** abuso pode esgotar o Storage ou a cota de e-mail e derrubar o serviço para todo mundo.

## Ameaças e defesas

| Ameaça | Defesa | Onde / teste |
|---|---|---|
| Ler ou alterar dados de outra conta | RLS só de leitura por workspace; gravação só por RPC que deriva o workspace do `auth.uid()`; chaves estrangeiras compostas impedem referenciar algo de outro workspace | `supabase/migrations/*schema*`, pgTAP "Bruno não vê…" (SEG-07) |
| Escrever direto nas tabelas pelo navegador | Sem permissão de INSERT/UPDATE/DELETE para `authenticated`; RPCs `security definer` com `search_path = ''` | pgTAP "INSERT/UPDATE/DELETE direto … negado" |
| Upload gigante ou fora do lugar | `reserve_version` valida tamanho por formato, cota por conta (com trava), envios por dia e teto global. O Storage só aceita o caminho reservado, sem sobrescrever | pgTAP de cotas (SEG-01), políticas do bucket |
| Evidência forjada (o cálculo roda no cliente) | Snapshot montado **no banco** a partir das análises gravadas; análises só de inserção; hash do resultado; relatório público diz com honestidade que o cálculo foi no navegador do autor | `publish_report`, gatilhos `guard_*`, `report.trust` |
| XSS (o cookie de sessão do @supabase/ssr não é httpOnly) | CSP com nonce e `'strict-dynamic'`; React escapa o texto; conclusões são texto puro; HTML exportado sem `<script>` | `src/proxy.ts`, `tests/unit/csp.test.ts`, E2E do HTML |
| Clickjacking | `frame-ancestors 'none'` e `X-Frame-Options: DENY` | `next.config.ts` |
| Redirecionamento aberto depois do login | `safeNext()` aceita só caminhos internos | `auth-forms.tsx`, `auth/callback` |
| Robôs de verificação de link "gastando" o token do e-mail | `/auth/confirm` não confirma no GET: exige clicar num botão (POST); o e-mail também traz um código de 6 dígitos | `src/app/auth/confirm` |
| Troca de senha com a sessão de outra pessoa | Pede a senha atual (reautentica com captcha) antes de gravar a nova | `PasswordForm`, E2E da conta (SEG-05) |
| Robôs criando contas ou demonstrações | Turnstile em cadastro, login, recuperação e demonstração; limites de frequência do Auth | `config.toml [auth.captcha]`, `[auth.rate_limit]` |
| Link público vazando | Token aleatório de 256 bits, revogável; `noindex` e `no-referrer`; métricas sem o token na URL | `set_report_share`, `next.config.ts`, `redactUrl()` |
| Arquivos que sobram depois de apagar (SEG-02) | Fila `storage_deletions` preenchida por gatilho; esvaziada pelo navegador, pela exclusão de conta e pelo cron diário | `flushStorageQueue`, E2E de exclusão |
| Segredos no Git ou no navegador | `.env*` fora do Git; nenhum segredo em `NEXT_PUBLIC_*`; cliente admin com `server-only` | Varredura do histórico (fase 8): nenhum achado |
| Cron chamado por qualquer um | `Authorization: Bearer CRON_SECRET` | `/api/cron/cleanup` |
| Painel do dono exposto | `/admin` dá 404 para quem não está em `ADMIN_EMAILS` (com e-mail confirmado) | `tests/e2e/admin.spec.ts` |
| Erros engolidos escondendo falhas (BUG-10) | Lint proíbe `catch` vazio; todo erro vira mensagem com causa e próxima ação | `eslint.config.mjs`, catálogo `messages.errors` |

## Riscos aceitos na v1

- **Cálculo no cliente:** quem publica poderia, em tese, gravar um resultado falso pela API. O snapshot só aceita análises gravadas e imutáveis, mas não refaz a conta no servidor. Isso está no roadmap; o aviso no relatório público é honesto sobre essa limitação.
- **Gmail como SMTP:** é um ponto único de falha (~500 e-mails/dia). O código de 6 dígitos funciona como alternativa ao link, e um domínio próprio com Resend fica para depois.
- **Proteção contra senhas vazadas:** só existe no plano pago do Supabase. Mitigação: mínimo de 10 caracteres, com letras e números.

## Verificações de rotina

- `npm audit --omit=dev`: 0 vulnerabilidades em produção (15/11/2026). Em desenvolvimento restam 7 alertas moderados do `minimatch` usado pelo `@typescript-eslint` (negação de serviço com padrões glob maliciosos). O risco foi aceito: ele só roda no lint, com padrões do próprio projeto, e some quando o `typescript-eslint` atualizar a dependência.
- Advisors de segurança do Supabase limpos antes da troca (marco 4).
- Varredura de segredos no histórico antes de tornar o repositório público.
