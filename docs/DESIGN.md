# Design — Data Cruncher (direção C · Editorial)

Escolhida pelo dono no marco 1 (08/11/2026), entre três protótipos. Este documento manda em toda decisão
visual. Os tokens vivem em `src/ui/tokens.css`.

## Ideia

**O relatório é o protagonista.** Cada tela se parece com um documento bem diagramado: a
pergunta é a manchete, a interpretação é uma frase com partes editáveis, a evidência é uma figura
numerada e a origem de cada número é uma **nota de rodapé** na margem. A confiança vem da
tipografia e da estrutura, não de enfeite.

## Tipografia

| Papel | Fonte | Uso |
|---|---|---|
| Títulos e frases de destaque | **Fraunces** (600; itálico para ênfase) | Manchete da pergunta, título de seção, frase de interpretação, resposta do relatório |
| Texto e interface | **Source Sans 3** (400, 600, 700) | Corpo, botões, rótulos, tabelas |
| Técnico | **JetBrains Mono** (400) | Hash, SQL, versão do motor, metadados pequenos |

Escala (desktop): manchete 44–64 px · título de seção 22–26 px · corpo 17–18 px · nota 14–15 px
· metadado 12 px. Celular: manchete 30–36 px, corpo 16 px. Todas as fontes têm licença aberta
(OFL) e são servidas pelo próprio site (`next/font`), sem Google Fonts em produção.

## Cores

| Token | Claro | Escuro | Uso |
|---|---|---|---|
| `--bg` | `#FBF8F3` | `#15120F` | Papel (fundo) |
| `--surface` | `#FFFFFF` | `#1E1A16` | Campos, caixas de código |
| `--ink` | `#1C1917` | `#F1ECE4` | Texto principal |
| `--muted` | `#5E564E` | `#B3A99C` | Texto secundário, legendas |
| `--rule` | `#DDD4C7` | `#3A322A` | Filetes e divisórias |
| `--accent` | `#9A3412` | `#F0905F` | Ação principal, sublinhado editável |
| `--on-accent` | `#FFFFFF` | `#1A0F08` | Texto sobre o acento |
| `--evidence` | `#1E4E79` | `#8DBBE6` | Barras, números de nota, evidência |
| `--mark` | `#FBE3C8` | `#4A3520` | Marca-texto dos números citados e partes editáveis |
| `--warn` | `#8A4B00` | `#F2B866` | "Ainda não entendi", demo, avisos recuperáveis |
| `--danger` | `#9F1D1D` | `#F28B82` | Erros reais |

Acento (ferrugem) = agir. Evidência (azul-tinta) = prova. Os dois nunca trocam de papel. Contraste
AA conferido para texto normal nos dois temas.

## Estrutura

- **Filetes, não cartões.** Seções separadas por linha fina (`--rule`); evidência abre com
  filete duplo (`3px double`). Cantos de 2 px; sem sombras como hierarquia.
- **Coluna de notas** à direita no desktop (`De onde veio`), que vira bloco abaixo no celular.
- **Números citados** no texto ganham marca-texto e um número de nota sobrescrito em azul.
- **Figuras numeradas** ("Figura 1.") com legenda em `--muted`.
- **Partes editáveis** da interpretação: fundo `--mark` + sublinhado `--accent` de 2 px; parte
  faltando: borda tracejada `--warn`.
- Uma ação principal por tela, em botão sólido `--accent`; ações secundárias como link
  sublinhado.

## Gráficos

Fixos e automáticos, desenhados por uma função geométrica compartilhada (tela, HTML e PDF):
barras horizontais para grupos, linha para séries por mês, barras pareadas para comparação,
barras de contribuição para "Por que mudou?". Cor única `--evidence`; comparação usa `--rule`
para o período base. Sempre com legenda e valores escritos (nunca só cor).

## Regras que continuam do projeto antigo

Estados vazios dizem o que falta, por que importa e a próxima ação. Carregamento com skeleton nas
superfícies principais. Detalhes técnicos sempre sob demanda. Foco visível, navegação por
teclado, `prefers-reduced-motion` respeitado. Sem emoji, sem gradiente, sem ícones de "IA".
