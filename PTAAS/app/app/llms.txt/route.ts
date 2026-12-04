import { PLANS, planPriceBrl } from '@/app/precos/plans';
import { absoluteUrl, ORG } from '@/lib/site';

/**
 * /llms.txt (llmstxt.org): o resumo que um assistente de IA lê antes de citar
 * o site. Só fatos que as páginas já mostram; preços vêm de `plans.ts`.
 */
export const dynamic = 'force-static';

export function GET() {
  const plans = PLANS.map((plan) => {
    const price = planPriceBrl(plan);
    const label = price === null ? 'preço em contrato' : `${plan.from ? 'a partir de ' : ''}${price}/mês`;
    return `- ${plan.name}: ${label}. ${plan.pitch}`;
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
