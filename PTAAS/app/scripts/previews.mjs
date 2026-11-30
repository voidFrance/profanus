// Capturas de ecrã da landing para verificação visual (lane QA).
// Uso: node scripts/previews.mjs [url] [outdir] [prefixo]
// Gera <prefixo>-home-fullpage-<largura>.png em 1440x900 e 390x844 (página
// completa). Passa primeiro pelo scroll inteiro para disparar os reveals,
// senão o fullPage sai com secções por revelar.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const [url = 'http://127.0.0.1:3200', outdir = 'docs/preview', prefix = 'previews'] =
  process.argv.slice(2);
// Mesmo UA do smoke/ci.sh: lib/bots.ts classifica headless como bot.
const UA =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

mkdirSync(outdir, { recursive: true });
const browser = await chromium.launch();
try {
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
  ]) {
    const context = await browser.newContext({
      viewport: { width, height },
      userAgent: UA,
      locale: 'pt-BR',
    });
    const page = await context.newPage();
    await page.goto(`${url}/`, { waitUntil: 'networkidle' });
    await page.evaluate(async () => {
      await new Promise((done) => {
        let y = 0;
        const step = () => {
          y += 600;
          window.scrollTo(0, y);
          if (y < document.body.scrollHeight) setTimeout(step, 120);
          else done(null);
        };
        step();
      });
    });
    await page.waitForTimeout(800);
    // Sem volta ao topo: com o scroll no fundo, o ScrollStatement fica aceso
    // (progresso = 1) e o fullPage reflete o estado de leitura.
    await page.waitForTimeout(400);
    const file = resolve(outdir, `${prefix}-home-fullpage-${width}.png`);
    await page.screenshot({ path: file, fullPage: true });
    console.log('ok', file);
    await context.close();
  }
} finally {
  await browser.close();
}
