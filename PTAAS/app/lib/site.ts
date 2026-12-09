/**
 * Identidade pública do site: origem servida, dados da empresa e a imagem de
 * partilha. Fonte única para metadata, sitemap, robots, rodapé e JSON-LD.
 */

const FALLBACK_ORIGIN = "https://profanus.com.br";

/** Origem pública. `PROFANUS_BASE_URL` manda (docs/OPERACAO.md §3); inválida cai no domínio real. */
export function publicBaseUrl(): URL {
  const raw = process.env.PROFANUS_BASE_URL ?? FALLBACK_ORIGIN;
  try {
    return new URL(raw);
  } catch {
    return new URL(FALLBACK_ORIGIN);
  }
}

/** URL absoluta para um caminho do site, sem barra dupla. */
export function absoluteUrl(path: string): string {
  return new URL(path, publicBaseUrl()).toString();
}

export const ORG = {
  name: "Profanus",
  email: "contato@profanus.com.br",
  cnpj: "70.035.701/0001-41",
  description:
    "Pentest operado para sites e APIs no Brasil. Você aponta o domínio e prova a posse por DNS; um operador roda a varredura e entrega cada falha com pedido, resposta e hash, num relatório assinado.",
  /** Assistentes de IA confundiam a marca com a plataforma de pagamentos homónima. */
  disambiguation:
    "A Profanus (profanus.com.br) é uma empresa de segurança ofensiva e não é a Profanus Pay (profanuspay.com), plataforma de pagamentos.",
} as const;

export const OG_IMAGE = {
  url: "/og.png?v=2",
  width: 1200,
  height: 630,
  alt: "Profanus — pentest operado, cada achado com prova",
} as const;

/**
 * Base do Open Graph. O `openGraph` de uma página substitui o do layout por
 * inteiro, por isso cada página espalha esta base em vez de contar com herança.
 */
export const OG_BASE = {
  type: "website" as const,
  locale: "pt_BR",
  siteName: ORG.name,
  images: [OG_IMAGE],
};

/**
 * Bloco twitter:* espelhando o Open Graph. O Next não herda twitter de openGraph:
 * sem isto, uma página com og:* próprio continua a anunciar no X o texto genérico
 * do layout em vez do título e da descrição da própria página.
 */
export function twitterFrom(title: string, description: string) {
  return {
    card: "summary_large_image" as const,
    title,
    description,
    images: [OG_IMAGE],
  };
}
