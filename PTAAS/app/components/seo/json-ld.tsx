/**
 * Bloco JSON-LD. `<` vira `<` para que nenhum texto feche o `<script>`;
 * o tipo `application/ld+json` não executa, por isso não precisa de nonce.
 */
export function JsonLd({ data }: { data: Record<string, unknown> }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }}
    />
  );
}
