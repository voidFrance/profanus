export const SITE = {
  name: "Profanus",
  title: "Profanus — Descubra se o seu site pode ser invadido",
  description:
    "Testamos seu site, loja online ou sistema sem derrubar nada. Você recebe um resumo simples dizendo o que está em risco e como resolver primeiro.",
  url: "https://profanus.com.br",
  email: "contato@profanus.com.br",
  cnpj: "65.724.789/0001-01",
  whatsapp: "5514997504655",
  whatsappLabel: "+55 14 99750-4655",
} as const;

export const NAV_LINKS = [
  { href: "/#como-funciona", label: "Como funciona" },
  { href: "/#relatorio", label: "Exemplo de relatório" },
  { href: "/#planos", label: "Planos" },
  { href: "/#perguntas", label: "Dúvidas" },
] as const;

export const CLIENTS = [
  {
    name: "D0T1",
    about: "criação de conteúdo automatizada",
    url: "https://doti.gg/",
    logo: "/clientes/doti.png",
  },
  {
    name: "OTTO",
    about: "agente de publicação em redes",
    url: "https://otto.doti.gg/",
    logo: "/clientes/otto.png",
  },
  {
    name: "Guara Cloud",
    about: "cloud brasileira para aplicações",
    url: "https://guaracloud.com/",
    logo: "/clientes/guara.png",
  },
  {
    name: "AbacatePay",
    about: "gateway de pagamento Pix",
    url: "https://www.abacatepay.com/",
    logo: "/clientes/abacatepay.png",
  },
  {
    name: "NoctralSpy",
    about: "receita e downloads de apps",
    url: "https://noctralspy.com/en",
    logo: "/clientes/noctralspy.svg",
  },
  {
    name: "Refcat",
    about: "referências de UI para designers e IA",
    url: "https://refcat.app/pt-br",
    logo: "/clientes/refcat.png",
  },
] as const;

export const BENEFITS = [
  {
    tag: "Sem sustos",
    title: "Seu site continua no ar o tempo todo",
    copy: "Fazemos a checagem com cuidado para não derrubar sua loja, nem atrapalhar quem está comprando ou agendando.",
  },
  {
    tag: "Fácil de ler",
    title: "Explicação em português simples",
    copy: "Em vez de relatórios cheios de código, mostramos o problema real, quem pode ser afetado e o tamanho do risco.",
  },
  {
    tag: "Direto ao ponto",
    title: "Ordem certa do que corrigir primeiro",
    copy: "Você recebe um passo a passo pronto para enviar à sua equipe ou programador e conferir depois se ficou resolvido.",
  },
] as const;

export const STEPS = [
  {
    index: "1",
    tag: "Rápido",
    title: "Crie sua conta",
    copy: "Escolha o plano ideal para o tamanho do seu site ou empresa em menos de 2 minutos.",
  },
  {
    index: "2",
    tag: "Seguro",
    title: "Confirme que o site é seu",
    copy: "Fazemos uma checagem rápida de propriedade. Nenhum teste começa sem a sua autorização.",
  },
  {
    index: "3",
    tag: "Simples",
    title: "Receba o resumo e corrija",
    copy: "Você recebe uma lista clara dizendo o que precisa de atenção primeiro — sem complicação.",
  },
] as const;

export const PLANS = [
  {
    code: "essencial",
    name: "Essencial",
    pitch: "Para quem tem até 5 sites e quer uma checagem toda semana.",
    credits: 340,
    monthly: 99,
    annual: 79,
    featured: false,
    cta: "Começar agora",
    href: "/registro?plano=essencial",
    bullets: [
      "Até 5 sites protegidos",
      "Verificação toda semana",
      "Histórico de 3 meses",
      "Resumo em português claro",
    ],
  },
  {
    code: "continuo",
    name: "Contínuo",
    pitch: "Para empresas e lojas que não podem ficar desprotegidas nenhum dia.",
    credits: 900,
    monthly: 299,
    annual: 239,
    featured: true,
    cta: "Escolher Contínuo",
    href: "/registro?plano=continuo",
    bullets: [
      "Até 20 sites ou sistemas",
      "Verificação todos os dias",
      "Histórico de 6 meses",
      "Avisos e nova conferência rápida",
    ],
  },
  {
    code: "operado",
    name: "Operado",
    pitch: "Um especialista acompanha e revisa tudo junto com a sua equipe.",
    credits: 2600,
    monthly: 899,
    annual: 719,
    featured: false,
    cta: "Escolher Operado",
    href: "/registro?plano=operado",
    bullets: [
      "Até 100 sites ou sistemas",
      "Checagens várias vezes ao dia",
      "Revisão humana dos riscos altos",
      "Acompanhamento até resolver",
    ],
  },
  {
    code: "sob-medida",
    name: "Sob medida",
    pitch: "Para grandes operações com atendimento e contrato dedicado.",
    credits: null,
    monthly: null,
    annual: null,
    featured: false,
    cta: "Falar no WhatsApp",
    href: "https://wa.me/5514997504655",
    bullets: [
      "Quantidade combinada com você",
      "Horário e prazo em contrato",
      "Resumo para diretoria e equipe",
      "Atendimento próximo",
    ],
  },
] as const;

export const QUESTIONS = [
  {
    question: "Vocês vão tirar meu site do ar durante a verificação?",
    answer:
      "Não. Nosso teste é cuidadoso e feito para não derrubar seu site nem atrapalhar seus clientes enquanto navegam ou compram.",
  },
  {
    question: "Preciso entender de tecnologia para usar o Profanus?",
    answer:
      "Não. Tudo é explicado em português simples: o que encontramos, qual é o risco para o seu negócio e o que pedir para a sua equipe corrigir.",
  },
  {
    question: "O teste começa assim que eu crio a conta?",
    answer:
      "Não. Primeiro você confirma que é dono do site. Só depois dessa autorização é que iniciamos a verificação.",
  },
  {
    question: "Como eu recebo o resultado?",
    answer:
      "Você recebe um resumo organizado por prioridade, fácil de ler e de encaminhar para quem cuida do seu site. Mesmo quando está tudo certo, você recebe a confirmação.",
  },
] as const;
