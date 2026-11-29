/**
 * Ajuda contextual do Guardião — texto escrito à mão, por página e por secção.
 *
 * Não há serviço de assistente no Profanus: nada aqui é gerado nem enviado a
 * lado nenhum. Cada resposta foi verificada contra o código (rotas da API,
 * worker, motor) ou contra /docs. Se o produto mudar, mude a resposta aqui.
 */
import { PLANS } from "@/app/precos/plans";

export interface GuardianAnswer {
  readonly q: string;
  readonly a: string;
  /** Rota interna real para o próximo passo (opcional). */
  readonly link?: { readonly href: string; readonly label: string } | undefined;
}

export interface GuardianContext {
  readonly id: string;
  /** Nome curto do sítio onde a pessoa está ("Planos", "Alvos"…). */
  readonly label: string;
  readonly intro: string;
  readonly answers: readonly GuardianAnswer[];
}

const planSummary = PLANS.map((plan) => {
  const [targets = "", cadence = "", retention = ""] = plan.bullets;
  return `${plan.name}: ${targets}, ${cadence}, ${retention}`;
}).join("; ");

const OWNERSHIP: GuardianAnswer = {
  q: "Como provo a posse de um domínio?",
  a: "Publique o token do alvo num registro TXT em _profanus.<domínio> (ou no próprio domínio), com o valor profanus-verify=<token>. Sem acesso ao DNS, sirva o token em /.well-known/profanus-verify.txt: resposta 2xx, sem redirecionamento, em até 4 s e com no máximo 4 KiB.",
};

const PENDING: GuardianAnswer = {
  q: "Por que a verificação ficou pendente?",
  a: "Pendente não é erro: o registro ainda não foi encontrado, normalmente porque o DNS está propagando. Espere alguns minutos e verifique de novo. O limite é de 30 verificações por hora por usuário.",
};

const RUN_STATES: GuardianAnswer = {
  q: "O que significam os estados da varredura?",
  a: "Na fila: o pedido foi aceito e espera o worker. Em curso: as fases estão rodando, em ordem. Concluída: o relatório .md já pode ser baixado. Falhou: a varredura parou com erro e não publicou achados.",
};

const ACCOUNTS: GuardianAnswer = {
  q: "Por que alguns testes aparecem como não executados?",
  a: "Testes de autorização entre contas (um usuário lendo dados de outro), áreas administrativas, redefinição de senha e condições de corrida precisam de contas de teste do alvo. O motor suporta esses testes, mas o console ainda não tem onde cadastrar contas; sem elas, a cobertura os marca como não testados.",
};

const NOT_AI =
  "Respostas escritas pela equipe para esta página. Não é um chat com IA e nada do que você clica é enviado.";

export const GUARDIAN_DISCLOSURE = NOT_AI;

const LANDING: Record<string, GuardianContext> = {
  inicio: {
    id: "inicio",
    label: "Início",
    intro:
      "Sou o Guardião do Profanus. Explico o que cada parte do site mostra. Não executo testes e não vejo dados da sua organização.",
    answers: [
      {
        q: "O que o Profanus faz?",
        a: "Testa a superfície HTTP de domínios e IPs públicos cuja posse você comprovou, em modo somente leitura e com taxa limitada. Só publica achados com prova reproduzida: pedido, resposta, impacto, correção e um hash SHA-256 da evidência.",
      },
      {
        q: "O que preciso para começar?",
        a: "Criar a organização, cadastrar um alvo (domínio ou IP público), publicar o token de posse e pedir a varredura depois que a posse for verificada. O cadastro não pede cartão.",
        link: { href: "/registro", label: "Criar organização" },
      },
      {
        q: "Vocês testam qualquer site?",
        a: "Não. Só alvos com posse comprovada. Redes internas, IPs privados e sistemas de terceiros sem autorização ficam fora do âmbito.",
      },
    ],
  },
  "como-funciona": {
    id: "como-funciona",
    label: "Como funciona",
    intro: "Do domínio à prova são quatro passos: posse, varredura, confirmação e relatório.",
    answers: [
      OWNERSHIP,
      PENDING,
      {
        q: "A varredura altera alguma coisa no meu sistema?",
        a: "Os testes são feitos para rodar em modo somente leitura e com taxa limitada. Teste que exigiria efeito colateral não roda.",
      },
    ],
  },
  exemplo: {
    id: "exemplo",
    label: "Achado de exemplo",
    intro: "Esta secção mostra o formato de um achado com dados fictícios.",
    answers: [
      {
        q: "Esse achado é real?",
        a: "Não. É uma demonstração com dados fictícios para mostrar o formato do relatório. Nenhum teste foi executado contra o domínio do exemplo.",
      },
      {
        q: "O que o hash prova?",
        a: "Aqui, o SHA-256 é calculado no seu navegador sobre o pedido e a resposta do exemplo. Se uma linha da evidência mudar, o hash muda. No console, cada arquivo de evidência mostra o próprio SHA-256.",
      },
      {
        q: "Em que formato chega o relatório?",
        a: "Markdown (.md), um por varredura, disponível quando a varredura termina. Antes disso, a API responde 409.",
      },
    ],
  },
  cobertura: {
    id: "cobertura",
    label: "Cobertura",
    intro: "O que entra na varredura, o que depende de contas de teste e o que fica de fora.",
    answers: [
      ACCOUNTS,
      {
        q: "Vocês fazem testes destrutivos?",
        a: "Não. Nada de negação de serviço, força bruta sustentada ou alteração de dados.",
      },
      {
        q: "Nenhum achado significa que estou seguro?",
        a: "Não. Significa que nada foi provado no que foi testado. A cobertura do relatório diz o que ficou de fora: fora do âmbito não significa limpo, significa não testado.",
      },
    ],
  },
  planos: {
    id: "planos",
    label: "Planos",
    intro: "Os planos mudam quanta superfície é vigiada, com que frequência e por quanto tempo a prova fica guardada.",
    answers: [
      { q: "Qual a diferença entre os planos?", a: `${planSummary}.` },
      {
        q: "Posso contratar e pagar pelo site?",
        a: "Não há checkout nem cobrança no site. Os valores são proposta comercial em BRL, por mês, sem impostos; o contrato define alvos, janela de resposta e SLA.",
      },
      {
        q: "Como peço uma proposta?",
        a: "Crie a organização e cadastre o primeiro alvo. A proposta é ativada depois da posse validada.",
        link: { href: "/registro", label: "Criar organização" },
      },
    ],
  },
};
LANDING.perguntas = { ...LANDING.inicio!, id: "perguntas", label: "Perguntas" };
LANDING.pedido = { ...LANDING.inicio!, id: "pedido", label: "Começar" };
LANDING.clientes = { ...LANDING.inicio!, id: "clientes", label: "Início" };

const PAGES: Record<string, GuardianContext> = {
  "/precos": { ...LANDING.planos!, id: "precos" },
  "/docs": {
    id: "docs",
    label: "Documentação",
    intro: "A documentação usa os mesmos comandos da API que o console usa.",
    answers: [
      {
        q: "Posso automatizar com uma chave de API?",
        a: "Sim. Crie a chave em POST /api/keys com a sessão aberta; o token completo aparece uma única vez. Use Authorization: Bearer <token>. Cada chave tem o próprio limite de taxa.",
      },
      {
        q: "O que acontece quando passo do limite?",
        a: "A API responde 429 com Retry-After e X-RateLimit-Reset. Os limites valem por rota e por identidade.",
      },
      RUN_STATES,
    ],
  },
  "/login": {
    id: "login",
    label: "Entrar",
    intro: "Entre com o email e a senha da sua conta.",
    answers: [
      {
        q: "Por que meu acesso foi bloqueado?",
        a: "Depois de muitas tentativas, o login é limitado: 20 por IP e 10 por email a cada 15 minutos. Espere e tente de novo.",
      },
      {
        q: "Esqueci a senha. E agora?",
        a: "Esta versão ainda não tem recuperação de senha pelo site. Quem administra a sua organização precisa ajudar.",
      },
      {
        q: "A sessão fica salva?",
        a: "Sim, num cookie neste dispositivo. O botão Sair revoga a sessão no servidor.",
      },
    ],
  },
  "/registro": {
    id: "registro",
    label: "Criar organização",
    intro: "Uma conta por organização. Quem cria fica como proprietário.",
    answers: [
      { q: "Que senha é aceita?", a: "De 12 a 128 caracteres, com letra minúscula, maiúscula e dígito." },
      { q: "Preciso de cartão?", a: "Não. O cadastro não pede pagamento; os planos são contratados por proposta." },
      {
        q: "O que faço depois de criar a conta?",
        a: "Cadastre o primeiro alvo e publique o registro TXT de posse. Sem posse comprovada, nenhum teste é feito.",
      },
    ],
  },
  "/dashboard": {
    id: "dashboard",
    label: "Painel",
    intro: "O painel resume os seus alvos, os achados registrados e a última varredura.",
    answers: [
      {
        q: "O que conta como achado aberto?",
        a: "Nesta versão, todo achado registrado conta como aberto: ainda não existe estado de corrigido.",
      },
      {
        q: "O que são as vistas Dev e CEO?",
        a: "A mesma informação em dois níveis: Dev mostra detalhe técnico; CEO resume severidade e impacto. A tecla v alterna entre elas.",
      },
      {
        q: "Como cadastro um alvo?",
        a: "Em Alvos, use Novo alvo, indique o domínio ou IP e publique o token de posse.",
        link: { href: "/assets?novo=1", label: "Novo alvo" },
      },
    ],
  },
  "/assets": {
    id: "assets",
    label: "Alvos",
    intro: "Alvos são os domínios e IPs públicos da sua organização. A posse vem antes de qualquer teste.",
    answers: [
      OWNERSHIP,
      {
        q: "Posso cadastrar um IP?",
        a: "Sim, IPv4 ou IPv6 público. A verificação busca /.well-known/profanus-verify.txt por HTTPS e, em último caso, por HTTP.",
      },
      {
        q: "E depois de verificar a posse?",
        a: "Abra o alvo e peça uma varredura. O resultado aparece em Varreduras e os achados confirmados em Achados.",
      },
    ],
  },
  "/assets/detail": {
    id: "asset",
    label: "Alvo",
    intro: "Aqui você prova a posse deste alvo e pede varreduras.",
    answers: [OWNERSHIP, PENDING, RUN_STATES],
  },
  "/runs": {
    id: "runs",
    label: "Varreduras",
    intro: "Cada varredura roda as fases em ordem e termina concluída ou com falha.",
    answers: [
      RUN_STATES,
      {
        q: "Quando o relatório fica disponível?",
        a: "Quando a varredura termina. O relatório é um arquivo .md com os achados provados e a cobertura.",
      },
      ACCOUNTS,
    ],
  },
  "/findings": {
    id: "findings",
    label: "Achados",
    intro: "Só aparecem aqui achados com prova reproduzida.",
    answers: [
      {
        q: "Como reproduzo um achado?",
        a: "Abra o achado: a evidência traz o pedido e a resposta capturados. Quando existe, a cadeia de verificação mostra os controles que o confirmaram.",
      },
      {
        q: "Como levo o achado para um ticket?",
        a: "No detalhe do achado, use Baixar .md: o arquivo tem alvo, endpoint, evidência, impacto e correção.",
      },
      {
        q: "O que é o hash ao lado dos arquivos?",
        a: "O SHA-256 de cada arquivo de evidência. Se o arquivo mudar, o hash deixa de bater.",
      },
    ],
  },
};

/** Contexto para a rota actual e, na landing, para a secção visível. */
export function guardianContextFor(pathname: string, section: string | null): GuardianContext {
  if (pathname === "/") return LANDING[section ?? "inicio"] ?? LANDING.inicio!;
  if (PAGES[pathname]) return PAGES[pathname]!;
  if (/^\/assets\/[^/]+$/.test(pathname)) return PAGES["/assets/detail"]!;
  const base = `/${pathname.split("/")[1] ?? ""}`;
  return PAGES[base] ?? LANDING.inicio!;
}
