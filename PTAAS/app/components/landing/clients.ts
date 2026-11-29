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
}

export const CLIENTS: ReadonlyArray<Client> = [
  { name: "D0T1", about: "criação de conteúdo automatizada", url: "https://doti.gg/", logo: "/clientes/doti.png" },
  { name: "OTTO", about: "agente de publicação em redes", url: "https://otto.doti.gg/", logo: "/clientes/otto.png" },
  { name: "Guara Cloud", about: "cloud brasileira para aplicações", url: "https://guaracloud.com/", logo: "/clientes/guara.png" },
  { name: "AbacatePay", about: "gateway de pagamento Pix", url: "https://www.abacatepay.com/", logo: "/clientes/abacatepay.png" },
  { name: "NoctralSpy", about: "receita e downloads de apps", url: "https://noctralspy.com/en", logo: "/clientes/noctralspy.svg" },
];
