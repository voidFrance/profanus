/**
 * Canal de vendas: WhatsApp do dono. NEXT_PUBLIC_SALES_WHATSAPP (só dígitos,
 * com DDI) substitui o número padrão; o padrão existe para que nenhum CTA de
 * venda desapareça num build sem a variável.
 */
const DEFAULT_SALES_WHATSAPP = "5514997504655";

export const SALES_WHATSAPP =
  (process.env.NEXT_PUBLIC_SALES_WHATSAPP ?? "").replace(/\D/g, "") || DEFAULT_SALES_WHATSAPP;

/** Link wa.me com a mensagem já escrita. */
export function salesWhatsappHref(message: string): `https://${string}` {
  return `https://wa.me/${SALES_WHATSAPP}?text=${encodeURIComponent(message)}`;
}
