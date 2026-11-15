# Runbook: operação do dia a dia

O que fazer quando algo acontece. Comandos em PowerShell, na pasta do projeto.

## Ambiente local

```powershell
npm install
npm run db:start     # Supabase local (Docker Desktop aberto). Studio: http://127.0.0.1:54323
npm run dev          # http://localhost:3000   Mailpit: http://127.0.0.1:54324
npm run verify       # antes de qualquer commit
npm run db:test      # testes do banco (pgTAP)
npm run e2e          # Playwright (o dev precisa estar rodando ou é iniciado sozinho)
```

| Problema local | Solução |
|---|---|
| `dockerDesktopLinuxEngine … not found` | Abra o Docker Desktop. |
| Supabase não sobe (`role postgres does not exist`) | `npx supabase stop --no-backup` e depois `npm run db:start` (apaga os dados locais). |
| Página recarregando sozinha em laço no `npm run dev`, ou textos novos aparecendo como `chave.da.mensagem` | Cache do Turbopack corrompido: pare o dev, apague `.next/dev` e suba de novo. |
| Vitest: "failed to find the current suite" | Rode a partir de `C:\Users\...` (C maiúsculo); a letra de unidade minúscula carrega o Vitest duas vezes. |
| E2E instável | Rode com o servidor dev já aquecido; o Playwright usa 1 worker de propósito. |

## Banco de dados

- **Toda mudança é uma migração nova** em `supabase/migrations/` (`npx supabase migration new nome`). Nunca altere a produção à mão.
- Local: `npx supabase migration up` aplica sem apagar os dados. Depois, `npm run db:types`.
- Produção (depois da troca): `npx supabase db push` com o projeto ligado (`npx supabase link`).

## Produção

### O cron diário falhou

1. Na Vercel, abra Logs e filtre por `/api/cron/cleanup`.
2. Teste à mão:

   ```powershell
   curl.exe -H "Authorization: Bearer <CRON_SECRET>" https://data-cruncher.vercel.app/api/cron/cleanup
   ```

   A resposta mostra demonstrações apagadas, reservas vencidas e arquivos removidos.

O projeto grátis do Supabase pausa após ~7 dias sem uso, e o cron diário é o que o mantém ativo. Se ele pausar, reative no painel do Supabase.

### E-mails não chegam

1. Veja no `/admin` se o cadastro aconteceu.
2. Vá em Supabase → Logs → Auth e procure `smtp`.
3. Causas comuns:
   - a senha de app do Gmail foi revogada (crie outra e atualize no painel SMTP);
   - o limite diário do Gmail (~500) foi atingido.
4. Quem está esperando pode usar o **código de 6 dígitos** do e-mail que já recebeu ou pedir para reenviar depois.

### Armazenamento perto do teto (800 MB)

1. Confira no `/admin`: armazenamento, espaço por conta e exclusões pendentes.
2. Se houver exclusões pendentes, rode o cron à mão (veja acima).
3. Se uma conta estiver abusando, apague a conta pelo painel do Supabase (Authentication → Users). A fila do Storage é limpa no cron seguinte.

### Erros na tela ("Algo deu errado")

A página de erro mostra um código (`digest`). Procure esse código nos Logs da Vercel para achar a pilha do erro no servidor.

### Reverter um deploy ruim

Na Vercel, abra Deployments, escolha o último deploy bom e clique em **Promote to Production**. Leva segundos e não mexe no banco.

## Interpretador

- As perguntas não entendidas aparecem no `/admin`.
- Para melhorar as regras, crie casos novos em `tests/interpreter/dev*.json` (nunca no H1 nem no H2) e rode `npx tsx scripts/eval-interpreter.ts dev3`.
