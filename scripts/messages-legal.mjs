// Textos de Termos de uso e Política de privacidade nos dois idiomas (fonte única).
// Uso: node scripts/messages-legal.mjs  (parágrafos separados por linha em branco)
import { readFileSync, writeFileSync } from "node:fs";

const TERMS = [
  ["O que é o Data Cruncher", "What Data Cruncher is",
   "O Data Cruncher é uma ferramenta gratuita para fazer perguntas a planilhas e ver de onde vem cada número. É um projeto pessoal, de portfólio, mantido por uma pessoa.\n\nNão há garantia de disponibilidade, de prazo de funcionamento nem de suporte. O serviço pode mudar ou ser encerrado; se isso acontecer, avisaremos com antecedência razoável para você baixar o que precisar.",
   "Data Cruncher is a free tool for asking questions of spreadsheets and seeing where every number comes from. It is a personal portfolio project maintained by one person.\n\nThere is no guarantee of availability, uptime or support. The service may change or shut down; if that happens, we'll give reasonable notice so you can download what you need."],
  ["Sua conta", "Your account",
   "Você é responsável por manter sua senha em segredo e pelo que acontece na sua conta. A demonstração sem cadastro é temporária: os dados dela são apagados automaticamente 7 dias depois de criada, a menos que você a transforme em conta.",
   "You are responsible for keeping your password secret and for what happens in your account. The demo without sign-up is temporary: its data is deleted automatically 7 days after it was created, unless you turn it into an account."],
  ["Seus dados continuam seus", "Your data stays yours",
   "Os arquivos que você envia continuam sendo seus. Usamos esses arquivos só para responder às suas perguntas. Os cálculos rodam no seu navegador; o arquivo original e uma cópia normalizada ficam guardados para você recalcular depois.\n\nNão vendemos nem compartilhamos seus arquivos, e não existe inteligência artificial lendo o seu conteúdo.",
   "The files you upload remain yours. We use them only to answer your questions. Calculations run in your browser; the original file and a normalized copy are stored so you can recalculate later.\n\nWe don't sell or share your files, and there is no artificial intelligence reading your content."],
  ["Uso aceitável", "Acceptable use",
   "Não envie conteúdo ilegal nem dados pessoais de outras pessoas sem base legal para isso (por exemplo, sem o consentimento delas ou uma obrigação que justifique). Não tente contornar limites, acessar dados de outras contas ou sobrecarregar o serviço.\n\nPara manter o serviço gratuito, há limites de tamanho de arquivo, de espaço por conta e de envios por dia. Contas que violarem estes termos podem ser suspensas.",
   "Don't upload illegal content or other people's personal data without a legal basis (for example, without their consent or an obligation that justifies it). Don't try to bypass limits, access other accounts' data or overload the service.\n\nTo keep the service free, there are limits on file size, storage per account and uploads per day. Accounts that violate these terms may be suspended."],
  ["Relatórios e links públicos", "Reports and public links",
   "Ao criar um link público, qualquer pessoa com o link pode ver o relatório, sem login. Você é responsável pelo que publica. Você pode desligar o link ou apagar o relatório a qualquer momento; o link deixa de funcionar na hora.",
   "When you create a public link, anyone with the link can see the report without signing in. You are responsible for what you publish. You can turn the link off or delete the report at any time; the link stops working immediately."],
  ["Exclusão", "Deletion",
   "Apagar um arquivo apaga de verdade o original e a cópia normalizada. Relatórios já publicados continuam existindo, com um aviso de que a origem foi apagada, até que você os apague. Excluir a conta apaga tudo: arquivos, perguntas e relatórios.",
   "Deleting a file permanently deletes the original and the normalized copy. Already published reports remain, with a notice that the source was deleted, until you delete them. Deleting your account deletes everything: files, questions and reports."],
  ["Sem garantias sobre os resultados", "No warranty on results",
   "Os números vêm de consultas determinísticas e cada resultado mostra de onde veio, mas eles dependem do arquivo que você enviou e de como as colunas foram entendidas. Confira a origem antes de tomar decisões importantes. O serviço é oferecido \"no estado em que se encontra\".",
   "The numbers come from deterministic queries and each result shows where it came from, but they depend on the file you uploaded and on how its columns were understood. Check the source before making important decisions. The service is provided \"as is\"."],
  ["Mudanças nestes termos", "Changes to these terms",
   "Se estes termos mudarem, a data acima muda e avisaremos na próxima vez que você entrar.",
   "If these terms change, the date above changes and we'll let you know the next time you sign in."],
];

const PRIVACY = [
  ["Quem cuida dos dados", "Who handles the data",
   "O Data Cruncher é mantido por uma pessoa (renanqsr), responsável pelo tratamento dos dados descrito aqui, nos termos da Lei Geral de Proteção de Dados (LGPD).",
   "Data Cruncher is maintained by one person (renanqsr), who is responsible for the data processing described here, under Brazil's General Data Protection Law (LGPD)."],
  ["O que guardamos", "What we store",
   "Conta: e-mail, senha (só como resumo criptográfico, nunca em texto) e idioma preferido. Se você entrar com Google ou GitHub, recebemos o e-mail e o identificador da conta.\n\nConteúdo: os arquivos que você envia, o esquema e a qualidade de cada versão, suas perguntas, análises, conclusões e relatórios.\n\nPerguntas não entendidas: o texto da pergunta e os nomes das colunas do arquivo, nunca as linhas, para melhorar o interpretador.\n\nUso: métricas agregadas de visitas (Vercel Web Analytics, sem cookies e sem identificar você) e registros técnicos de erros.",
   "Account: email, password (only as a cryptographic hash, never as text) and preferred language. If you sign in with Google or GitHub, we receive the account's email and identifier.\n\nContent: the files you upload, each version's schema and quality, your questions, analyses, conclusions and reports.\n\nUnrecognized questions: the question text and the file's column names, never the rows, to improve the interpreter.\n\nUsage: aggregated visit metrics (Vercel Web Analytics, cookie-free and not identifying you) and technical error logs."],
  ["Para quê", "What for",
   "Para prestar o serviço que você pediu (execução de contrato), proteger o serviço contra abuso (legítimo interesse, inclusive o captcha) e melhorar o entendimento das perguntas (legítimo interesse, sem o conteúdo dos arquivos).",
   "To provide the service you asked for (performance of a contract), protect the service from abuse (legitimate interest, including the captcha) and improve how questions are understood (legitimate interest, without file contents)."],
  ["Com quem compartilhamos", "Who we share it with",
   "Só com os fornecedores que fazem o serviço funcionar: Supabase (banco de dados, arquivos e login), Vercel (hospedagem), Cloudflare Turnstile (verificação de que você é uma pessoa), Gmail (envio dos e-mails da conta) e, se você escolher, Google ou GitHub (login). Alguns ficam fora do Brasil. Não vendemos dados.",
   "Only with the providers that make the service work: Supabase (database, files and sign-in), Vercel (hosting), Cloudflare Turnstile (checking that you're a person), Gmail (sending account emails) and, if you choose, Google or GitHub (sign-in). Some are outside Brazil. We don't sell data."],
  ["Por quanto tempo", "How long",
   "Enquanto a conta existir, ou até você apagar o item. A demonstração é apagada 7 dias depois de criada. Ao excluir a conta, os arquivos saem do armazenamento na hora (ou, no máximo, na limpeza diária seguinte) e o restante é apagado junto.",
   "As long as the account exists, or until you delete the item. The demo is deleted 7 days after it's created. When you delete your account, files are removed from storage immediately (or at the latest in the next daily cleanup) and everything else is deleted with it."],
  ["Cookies", "Cookies",
   "Usamos só cookies essenciais: o da sessão de login, o do idioma e a preferência de tema. Não há cookies de publicidade nem de rastreamento.",
   "We only use essential cookies: the sign-in session, the language and the theme preference. There are no advertising or tracking cookies."],
  ["Seus direitos", "Your rights",
   "Você pode acessar e corrigir seus dados na tela de conta, baixar os arquivos originais que enviou, e excluir a conta (o que apaga tudo). Para qualquer outro pedido previsto na LGPD, escreva para o contato abaixo.",
   "You can access and correct your data on the account page, download the original files you uploaded, and delete your account (which deletes everything). For any other request under the LGPD, write to the contact below."],
  ["Segurança", "Security",
   "Os dados trafegam criptografados. No banco, cada conta só enxerga o próprio espaço, e toda gravação passa por funções que validam a entrada. Mesmo assim, nenhum sistema é perfeitamente seguro: evite enviar dados que você não poderia expor.",
   "Data travels encrypted. In the database, each account can only see its own space, and every write goes through functions that validate input. Even so, no system is perfectly secure: avoid uploading data you couldn't afford to expose."],
];

const COMMON = {
  updated: ["Atualizado em {date}", "Updated on {date}"],
  contactTitle: ["Contato", "Contact"],
  contactBody: ["Dúvidas, pedidos sobre seus dados ou avisos de problema: {email}", "Questions, requests about your data or problem reports: {email}"],
  contactPending: ["o e-mail de contato será publicado aqui antes do lançamento", "the contact email will be published here before launch"],
  termsTitle: ["Termos de uso", "Terms of use"],
  privacyTitle: ["Política de privacidade", "Privacy policy"],
  back: ["Voltar ao início", "Back to home"],
};

for (const [file, idx] of [["messages/pt-BR.json", 0], ["messages/en.json", 1]]) {
  const json = JSON.parse(readFileSync(file, "utf8"));
  const legal = {};
  for (const [k, v] of Object.entries(COMMON)) legal[k] = v[idx];
  const sections = (list) =>
    Object.fromEntries(list.map((s, i) => [`s${i + 1}`, { title: s[idx], body: s[2 + idx] }]));
  legal.terms = sections(TERMS);
  legal.privacy = sections(PRIVACY);
  json.legal = legal;
  writeFileSync(file, JSON.stringify(json, null, 2) + "\n");
}
console.log("textos legais atualizados");
