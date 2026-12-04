/**
 * Dados estruturados (schema.org). Só fatos que já estão nas páginas: nada de
 * endereço, redes sociais ou avaliações que o site não mostra.
 */
import { PLANS } from "@/app/precos/plans";
import { absoluteUrl, ORG } from "@/lib/site";

const ORG_ID = absoluteUrl("/#organizacao");

export function organizationGraph() {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": ORG_ID,
        name: ORG.name,
        url: absoluteUrl("/"),
        logo: absoluteUrl("/icon.svg"),
        email: ORG.email,
        taxID: ORG.cnpj,
        description: ORG.description,
        disambiguatingDescription: ORG.disambiguation,
        areaServed: "BR",
      },
      {
        "@type": "WebSite",
        "@id": absoluteUrl("/#site"),
        name: ORG.name,
        url: absoluteUrl("/"),
        inLanguage: "pt-BR",
        publisher: { "@id": ORG_ID },
      },
    ],
  };
}

export function faqPage(items: readonly { question: string; answer: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: { "@type": "Answer", text: item.answer },
    })),
  };
}

/** Serviço com uma oferta por plano de preço público; Enterprise (contrato) fica de fora. */
export function pentestService() {
  return {
    "@context": "https://schema.org",
    "@type": "Service",
    name: "Pentest operado contínuo",
    serviceType: "Teste de intrusão (pentest)",
    description: ORG.description,
    url: absoluteUrl("/precos"),
    areaServed: "BR",
    provider: { "@id": ORG_ID },
    offers: PLANS.flatMap((plan) =>
      plan.priceBrl === null
        ? []
        : [
            {
              "@type": "Offer",
              name: plan.name,
              description: plan.pitch,
              url: absoluteUrl("/precos"),
              priceCurrency: "BRL",
              priceSpecification: {
                "@type": "UnitPriceSpecification",
                priceCurrency: "BRL",
                unitCode: "MON",
                ...(plan.from ? { minPrice: plan.priceBrl } : { price: plan.priceBrl }),
              },
            },
          ],
    ),
  };
}
