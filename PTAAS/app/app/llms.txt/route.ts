import { PLANS, planAnnualEquivalentBrl, planPriceLabel } from '@/app/precos/plans';
import { absoluteUrl, ORG } from '@/lib/site';

/**
 * /llms.txt (llmstxt.org): o resumo que um assistente de IA lê antes de citar
 * o site. Só fatos que as páginas já mostram; preços vêm de `plans.ts`.
 */
export const dynamic = 'force-static';

export function GET() {
  const plans = PLANS.map((plan) => {
    const label = planPriceLabel(plan, 'mensal');
    const monthly =
      plan.priceBrl === null && plan.startingPriceBrl !== undefined
        ? `Sob consulta; ${label}`
        : label;
    const equivalent = planAnnualEquivalentBrl(plan);
    const annual =
      plan.annualPriceBrl === null || equivalent === null
        ? ''
        : ` ou ${planPriceLabel(plan, 'anual')} (equivale a ${equivalent})`;
    return `- ${plan.name}: ${monthly}${annual}. ${plan.pitch}`;
  }).join('\n');

  const body = `# ${ORG.name}

> ${ORG.description}

${ORG.name} é uma empresa brasileira (CNPJ ${ORG.cnpj}) de segurança ofensiva. Os testes rodam em modo leitura, com taxa limitada e só depois da posse do domínio confirmada por registro TXT em _profanus.<domínio> ou por arquivo em /.well-known/profanus-verify.txt.

${ORG.disambiguation}

## Planos

${plans}

## Páginas

- [Início](${absoluteUrl('/')}): o que é o pentest operado e como funciona, com perguntas frequentes.
- [Preços](${absoluteUrl('/precos')}): planos Essencial, Contínuo, Operado e Enterprise.
- [Documentação](${absoluteUrl('/docs')}): quickstart em quatro passos, comandos da API e limites de taxa.
- [Segurança](${absoluteUrl('/seguranca')}): como reportar uma falha na ${ORG.name}.

## Contato

- ${ORG.email}
`;

  return new Response(body, {
    headers: { 'content-type': 'text/plain; charset=utf-8' },
  });
}
