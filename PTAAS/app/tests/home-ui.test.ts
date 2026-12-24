import assert from 'node:assert/strict';
import { test } from 'node:test';

import { chromium, type Page } from 'playwright';

const GATE_URL = process.env.GATE_URL ?? 'http://127.0.0.1:3210';
const BROWSER_UA =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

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
  : `servidor ausente em ${GATE_URL} (pre-flight de 1s)`;

async function openHome(page: Page): Promise<void> {
  const response = await page.goto(`${GATE_URL}/`, { waitUntil: 'domcontentloaded' });
  assert.ok(response?.ok(), `home respondeu ${response?.status() ?? 'sem resposta'}`);
}

test('home pública: reflow, teclado e seletores preservam os invariantes da UI', {
  skip: GATE_SKIP,
}, async (t) => {
  const browser = await chromium.launch();
  t.after(() => void browser.close());

  const context = await browser.newContext({ userAgent: BROWSER_UA, locale: 'pt-BR' });
  const page = await context.newPage();
  await page.setViewportSize({ width: 1440, height: 900 });
  await openHome(page);

  await t.test('não cria overflow horizontal nos breakpoints móveis e desktop', async () => {
    for (const width of [320, 390, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      const dimensions = await page.evaluate(() => ({
        viewport: document.documentElement.clientWidth,
        document: document.documentElement.scrollWidth,
        body: document.body.scrollWidth,
      }));

      assert.ok(
        dimensions.document <= dimensions.viewport && dimensions.body <= dimensions.viewport,
        `${width}px: overflow horizontal (viewport=${dimensions.viewport}, document=${dimensions.document}, body=${dimensions.body})`,
      );
    }
  });

  await t.test('menu móvel abre, fecha e Escape devolve foco ao controle', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    const menu = page.getByRole('button', { name: 'Abrir menu' });
    await menu.click();

    const closeMenu = page.getByRole('button', { name: 'Fechar menu' });
    assert.equal(await closeMenu.getAttribute('aria-expanded'), 'true');
    assert.equal(await page.getByRole('navigation', { name: 'Principal' }).isVisible(), true);

    await closeMenu.press('Escape');
    const reopenedMenu = page.getByRole('button', { name: 'Abrir menu' });
    assert.equal(await reopenedMenu.getAttribute('aria-expanded'), 'false');
    assert.equal(
      await reopenedMenu.evaluate((element) => element === document.activeElement),
      true,
      'o foco retorna ao botão que abriu o menu',
    );
  });

  await t.test('amostra do relatório tem destino nativo alcançável por teclado', async () => {
    await page.setViewportSize({ width: 1024, height: 900 });
    const reportLink = page.locator('a[href="#relatorio"]').first();
    assert.equal(await reportLink.count(), 1, 'há um link nativo para #relatorio');

    await reportLink.focus();
    await page.keyboard.press('Enter');
    assert.equal(new URL(page.url()).hash, '#relatorio');
    assert.equal(await page.locator('#relatorio').count(), 1);
  });

  await t.test('FAQ usa details/summary nativos e responde a Enter e Espaço', async () => {
    const details = page.locator('#perguntas details').first();
    const summary = details.locator('summary');
    assert.equal(await details.evaluate((element) => element.tagName), 'DETAILS');
    assert.equal(await summary.evaluate((element) => element.tagName), 'SUMMARY');

    await summary.focus();
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.querySelector('#perguntas details')?.hasAttribute('open'));
    await page.keyboard.press('Space');
    await page.waitForFunction(() => !document.querySelector('#perguntas details')?.hasAttribute('open'));
  });

  await t.test('período de cobrança alterna por interação e teclado', async () => {
    const billing = page.getByRole('radiogroup', { name: 'Período de cobrança' });
    const monthly = billing.getByRole('radio', { name: 'Mensal' });
    const annual = billing.getByRole('radio', { name: 'Anual' });

    assert.equal(await annual.getAttribute('aria-checked'), 'true');
    assert.equal(await monthly.getAttribute('aria-checked'), 'false');
    assert.equal((await annual.innerText()).trim(), 'Anual');
    assert.equal(await page.getByText('2 meses grátis').count(), 1);
    assert.equal(
      await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior),
      'auto',
    );

    await annual.click();
    assert.equal(await annual.getAttribute('aria-checked'), 'true');
    assert.equal(await monthly.getAttribute('aria-checked'), 'false');

    await annual.press('ArrowLeft');
    assert.equal(await monthly.getAttribute('aria-checked'), 'true');
    assert.equal(await annual.getAttribute('aria-checked'), 'false');
  });

  await t.test('tema claro e escuro persistem após reload', async () => {
    const theme = page.locator('html');
    const light = page.getByRole('button', { name: 'Usar tema claro' });
    await light.click();
    await page.waitForFunction(() => document.documentElement.dataset.theme === 'light');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.documentElement.dataset.theme === 'light');
    assert.equal(await theme.getAttribute('data-theme'), 'light');

    await page.getByRole('button', { name: 'Usar tema escuro' }).click();
    await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
    assert.equal(await theme.getAttribute('data-theme'), 'dark');
  });

  await t.test('entrar volta para a página inicial e mantém o tema', async () => {
    for (const path of ['/login', '/redefinir']) {
      const response = await page.goto(`${GATE_URL}${path}`, { waitUntil: 'domcontentloaded' });
      assert.ok(response?.ok(), `${path} respondeu ${response?.status() ?? 'sem resposta'}`);
      assert.equal(await page.getByRole('link', { name: 'Voltar' }).getAttribute('href'), '/');
      assert.equal(await page.getByRole('link', { name: 'Profanus — início' }).getAttribute('href'), '/');
      assert.equal(await page.getByRole('radiogroup', { name: 'Tema' }).count(), 1);
    }
  });
});
