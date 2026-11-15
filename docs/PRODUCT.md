# Produto: Data Cruncher

Fonte de verdade de produto e UX. Quando uma decisão de tela ou de comportamento divergir deste documento, ou o documento muda primeiro, ou a decisão está errada.

## O que é

Uma ferramenta gratuita para fazer perguntas a planilhas (CSV ou Excel) e receber respostas **calculadas de verdade**, com a origem de cada número, mais um relatório para compartilhar. Funciona em português e inglês.

## Para quem

Quem trabalha com planilhas e precisa de respostas confiáveis sem saber SQL: pequenos negócios, analistas iniciantes, pessoas de operação e financeiro. Muitas vezes o arquivo vem do Excel em português, com `;`, `R$ 1.234,56`, datas `dd/mm/aaaa` e acentos em Windows-1252.

## Princípios

1. **Todo número vem do motor.** Cada resultado sai de uma análise tipada (`AnalysisSpec`) compilada para SQL e executada no DuckDB. Textos e conclusões sugeridas usam só números que estão no resultado. Não existe IA no produto.
2. **Mostrar como entendemos antes de confiar.** A pergunta vira peças editáveis ("chips"). Abaixo do limiar de confiança, o interpretador não diz "Entendi": abre o construtor preenchido e destaca as palavras que não usou.
3. **Evidência antes da conclusão.** Cada evidência mostra arquivo, versão, linhas consideradas, consulta usada e "Recalcular e conferir". Cada conclusão aponta para pelo menos uma evidência.
4. **Formatos reais funcionam como estão.** A leitura analisa o arquivo inteiro e pede confirmação só quando algo é ambíguo (`01/02/2026`, `1.234`).
5. **Nada é sobrescrito.** Cada envio vira uma versão imutável; análises e relatórios apontam para a versão que usaram.
6. **Os botões nunca somem.** As ações de um arquivo usam a última versão **pronta**; todo estado de erro oferece a próxima ação.
7. **Apagar é apagar.** Arquivos apagados saem do armazenamento. Relatórios publicados ficam, com um aviso de que a origem foi apagada.
8. **Uma ação principal por tela**, com detalhes técnicos sob demanda.

## Escopo da v1

- **Contas:** e-mail e senha (com confirmação por link e código de 6 dígitos), Google, GitHub, e **demonstração sem cadastro**. A demonstração dura 7 dias, pode ser convertida em conta mantendo os dados e não cria link público.
- **Dados:**
  - envio de CSV (até 25 MB) e Excel (até 10 MB, com escolha de aba);
  - revisão de colunas ambíguas e relatório de qualidade;
  - versões, dicionário de termos e dados de exemplo nos dois idiomas.
- **Perguntas:**
  - interpretador por regras, bilíngue;
  - construtor guiado;
  - métricas: contagem, soma, média, mínimo, máximo, distintos, datas, média de dias entre datas, proporção;
  - filtros, agrupamento (inclusive por mês, trimestre e ano), participação, top N e condição sobre o resultado;
  - comparação de períodos ou de versões;
  - **"Por que mudou?"**: decomposição aditiva para soma e contagem; mix × taxa para média.
- **Evidências:** gráfico automático (barras, colunas no tempo, barras divergentes), tabela, proveniência e recálculo.
- **Relatórios:** conclusões, publicação congelada, link público revogável (abre no idioma de quem lê), HTML autocontido e PDF.
- **Cotas:**
  - 25 MB por arquivo e 100 MB por conta;
  - na demonstração, 5 MB por arquivo e 10 MB no total;
  - teto global de 800 MB;
  - limpeza diária automática.
- **Painel `/admin`** para o dono; Vercel Web Analytics sem cookies.

## Fora da v1 (roadmap)

IA opcional, colaboração e papéis, cruzar dois arquivos, conectar bancos ou Google Sheets, conferência dos resultados no servidor ao publicar, exportar todos os dados, MFA, domínio próprio com Resend, "Por que mudou?" para proporções.

## Qualidade do interpretador (honestidade)

Os números medidos estão em `docs/eval-log.md`. Nos conjuntos cegos o interpretador fica bem abaixo dos conjuntos de desenvolvimento. Por isso a interpretação é sempre exibida e editável, e as perguntas não entendidas são guardadas (só texto e nomes de colunas) para melhorar as regras.
