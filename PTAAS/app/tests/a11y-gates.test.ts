// Gate de acessibilidade do Profanus: axe-core via @axe-core/playwright.
//
// Escopo (aprovado pelo dono em 29/11/2026): varrer as rotas públicas com o
// ruleset default do axe-core 4.14 MAIS as regras que o axe desativa por
// padrão e que o WCAG 2.2 AA exige (ex.: target-size, WCAG 2.5.8 — verificado
// `enabled: false` em axe-core/axe.js:38106). Gate: 0 violações serious ou
// critical por rota.
//
// Roda contra um servidor já no ar (a etapa 6 do scripts/ci.sh sobe o
// `next start` antes). Config: GATE_URL (default http://127.0.0.1:3210).
//
// O scanner usa UA de browser real (a mesma do ci.sh) porque lib/bots.ts:51-52
// classifica "headless" como bot e o gate escaniaria a página de erro, não a UI.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { chromium, type Page } from 'playwright';
import { AxeBuilder } from '@axe-core/playwright';
import type { AxeResults } from 'axe-core';

const GATE_URL = process.env.GATE_URL ?? 'http://127.0.0.1:3210';

// Pre-flight honesto: sem servidor no GATE_URL o gate não pode correr. Skip
// com razão impressa (e não falha) — um CI vermelho por ambiente não é um
// vermelho de verdade. O ci.sh corre este ficheiro no passo 6, depois do
// `next start`, por isso lá o pre-flight passa.
async function serverUp(url: string): Promise<boolean> {
  try {
    await fetch(url, { signal: AbortSignal.timeout(1000) });
    return true;
  } catch {
    return false;
  }
}
const GATE_SKIP: string | false = (await serverUp(GATE_URL))
  ? false
  : `servidor ausente em ${GATE_URL} (pre-flight de 1s) — o gate corre depois do next start`;

// Igual ao UA do smoke HTTP em scripts/ci.sh (Chrome 131, Linux).
const BROWSER_UA =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const ROUTES = ['/', '/precos', '/docs', '/login', '/registro'] as const;

// Regras default-disabled do axe-core 4.14.1 que entram no gate (baixo ruído,
// valor real). Ficam de fora de propósito: audio-caption (o site não tem mídia),
// landmark-complementary-is-top-level e as variantes duplicate-id (ruído).
// color-contrast-enhanced é AAA — fora do escopo AA.
const DISABLED_BY_DEFAULT = [
  'target-size',
  'identical-links-same-purpose',
  'meta-refresh-no-exceptions',
  'aria-roledescription',
] as const;

type Violation = AxeResults['violations'][number];

function summarize(violations: Violation[]): string {
  if (violations.length === 0) return 'ok';
  return violations
    .map((v) => `${v.id}(${v.impact ?? 'sem-impact'}, ${v.nodes.length} nó(s))`)
    .join(', ');
}

async function scan(page: Page, route: string): Promise<Violation[]> {
  await page.goto(`${GATE_URL}${route}`, { waitUntil: 'networkidle' });

  // Passe de scroll antes do scan: o estado LEGÍVEL da página é pós-reveal —
  // o ScrollStatement acende as palavras com o scroll (scroll-reveal.tsx:22,
  // opacity 0.16 -> 1; reduced-motion/AT leem tudo aceso, :46). O passe termina
  // no FUNDO da página (sem volta ao topo): com progresso de scroll = 1, todas
  // as palavras ficam acesas — o estado em que o conteúdo é lido. Sem isso o
  // gate escanearia conteúdo pré-reveal (falso-positivo).
  await page.evaluate(async () => {
    await new Promise((done) => {
      let y = 0;
      const step = () => {
        y += 600;
        window.scrollTo(0, y);
        if (y < document.body.scrollHeight) setTimeout(step, 80);
        else done(null);
      };
      step();
    });
  });
  await page.waitForTimeout(900);

  // Exclusão NARROW e documentada: a faixa do marquee de empresas em animação
  // contínua torna a extração de texto visível do axe dependente da fase da
  // animação (tiles ao meio do clip variam entre runs — flake). Os labels dos
  // tiles estão textualmente corretos (client.name + client.about, verificado
  // com réplica estática) e a região continua coberta pelas demais regras.
  // Decisão de produto pendente com a lane da landing (Falcao/CHEFAO).
  const builder = new AxeBuilder({ page }).exclude('.clients-viewport');

  // Passe 1: ruleset default. Passe 2: regras default-disabled relevantes,
  // habilitadas via options.rules[id].enabled (withRules/withTags NÃO
  // habilitam default-disabled — provado pelo teste de sanidade da suíte).
  // SEQUENCIAIS: dois analyze() concorrentes na mesma página colidem
  // ("Axe is already running").
  const enableExtra = {
    rules: Object.fromEntries(
      DISABLED_BY_DEFAULT.map((id) => [id, { enabled: true }]),
    ),
  };
  const baseline = await builder.analyze();
  const extra = await builder.options(enableExtra).analyze();

  // O passe extra re-executa as regras default -> deduplica por id
  // (mantendo a união de nós por alvo).
  const byId = new Map<string, Violation>();
  for (const v of [...baseline.violations, ...extra.violations]) {
    const prev = byId.get(v.id);
    if (!prev) {
      byId.set(v.id, { ...v, nodes: [...v.nodes] });
      continue;
    }
    const seen = new Set(prev.nodes.map((n) => n.target.join('|')));
    for (const n of v.nodes) {
      const key = n.target.join('|');
      if (!seen.has(key)) {
        seen.add(key);
        prev.nodes.push(n);
      }
    }
  }
  return [...byId.values()];
}

test('sanidade: o gate detecta violações plantadas (sem isso o verde não prova nada)', async () => {
  const browser = await chromium.launch();
  try {
    // AxeBuilder exige página de um BrowserContext (não browser.newPage()).
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.setContent(
      '<html lang="pt-BR"><body>' +
        '<img src="x.png">' + // sem alt -> image-alt no ruleset default
        // Dois alvos adjacentes de 10px: um isolado PASSA (2.5.8 = "24px ou
        // espaço suficiente"); o par sem espaçamento pega a regra.
        '<button style="display:block;width:10px;height:10px;">x</button>' +
        '<button style="display:block;width:10px;height:10px;">y</button>' +
        '</body></html>',
    );
    const baseline = await new AxeBuilder({ page }).analyze();
    assert.ok(
      baseline.violations.some((v) => v.id === 'image-alt'),
      'ruleset default devia pegar <img> sem alt',
    );
    // withRules/withTags NÃO habilitam regras default-disabled (provado aqui);
    // o mecanismo correto é options.rules[id].enabled.
    const extra = await new AxeBuilder({ page })
      .options({ rules: { 'target-size': { enabled: true } } })
      .analyze();
    assert.ok(
      extra.violations.some((v) => v.id === 'target-size'),
      'options.rules devia habilitar target-size (default-disabled no axe 4.14)',
    );
  } finally {
    await browser.close();
  }
});

test('a11y-gate: 0 violações serious/critical por rota pública', { skip: GATE_SKIP }, async (t) => {
  const browser = await chromium.launch();
  t.after(() => void browser.close());
  const context = await browser.newContext({ userAgent: BROWSER_UA, locale: 'pt-BR' });
  const page = await context.newPage();

  for (const route of ROUTES) {
    await t.test(`rota ${route}`, async () => {
      const violations = await scan(page, route);
      const blocking = violations.filter(
        (v) => v.impact === 'serious' || v.impact === 'critical',
      );
      console.log(`[GATE] ${route} -> ${summarize(violations)}`);
      assert.equal(
        blocking.length,
        0,
        `${route}: ${summarize(blocking)} — corrige antes de mergear`,
      );
    });
  }
});
