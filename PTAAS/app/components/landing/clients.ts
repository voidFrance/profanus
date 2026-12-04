/**
 * Empresas exibidas na faixa "Quem acreditou primeiro".
 *
 * ATENÇÃO: exibir o logo e o nome de uma empresa afirma publicamente que ela
 * usou o Profanus. Só manter aqui empresas que autorizaram por escrito o uso
 * da marca. Logos obtidos dos sites oficiais de cada empresa (29/11/2026).
 */
export interface Client {
  name: string;
  /** o que a empresa faz, em poucas palavras (para o tooltip/leitor de ecrã) */
  about: string;
  url: string;
  logo: string;
  /** print da página inicial (960×600, 16:10), topo do cartão no carrossel */
  screen: string;
}

export const CLIENTS: ReadonlyArray<Client> = [
  { name: "D0T1", about: "criação de conteúdo automatizada", url: "https://doti.gg/", logo: "/clientes/doti.png", screen: "/clientes/telas/doti.webp" },
  { name: "OTTO", about: "agente de publicação em redes", url: "https://otto.doti.gg/", logo: "/clientes/otto.png", screen: "/clientes/telas/otto.webp" },
  { name: "Guara Cloud", about: "cloud brasileira para aplicações", url: "https://guaracloud.com/", logo: "/clientes/guara.png", screen: "/clientes/telas/guara.webp" },
  { name: "AbacatePay", about: "gateway de pagamento Pix", url: "https://www.abacatepay.com/", logo: "/clientes/abacatepay.png", screen: "/clientes/telas/abacatepay.webp" },
  { name: "NoctralSpy", about: "receita e downloads de apps", url: "https://noctralspy.com/en", logo: "/clientes/noctralspy.svg", screen: "/clientes/telas/noctralspy.webp" },
  { name: "Refcat", about: "referências de UI para designers e IA", url: "https://refcat.app/pt-br", logo: "/clientes/refcat.png", screen: "/clientes/telas/refcat.webp" },
];
