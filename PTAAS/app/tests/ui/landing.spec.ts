import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { DEMO_FINDING } from "../../components/landing/finding-demo";

const EXPECTED_HASH = createHash("sha256")
  .update(`${DEMO_FINDING.request}\n\n${DEMO_FINDING.response}`)
  .digest("hex");

// O middleware dá orçamento de bot a UAs "Headless"; o teste se apresenta como Chrome comum.
const BROWSER = {
  userAgent:
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  locale: "pt-BR",
} as const;

function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`console: ${message.text()}`);
  });
  return errors;
}

test("a landing carrega com o título e sem erros no console", async ({ page }) => {
  const errors = trackErrors(page);
  const response = await page.goto("/");
  expect(response?.status()).toBe(200);
  await expect(
    page.getByRole("heading", { level: 1, name: "Pentest que prova cada achado." }),
  ).toBeVisible();
  await expect(page.getByTestId("proof-scene")).toHaveAttribute("data-state", "ready");
  await page.waitForTimeout(1500);
  expect(errors).toEqual([]);
});

test("a rolagem conduz a selagem 3D até a fase final", async ({ page }) => {
  await page.goto("/");
  const scene = page.getByTestId("proof-scene");
  await expect(scene).toHaveAttribute("data-state", "ready");
  await expect(scene).toHaveAttribute("data-phase", "0");
  await page.locator('section[aria-labelledby="selagem-title"]').evaluate((el) => {
    const top = el.getBoundingClientRect().top + window.scrollY;
    window.scrollTo(0, top + (el as HTMLElement).offsetHeight - window.innerHeight);
  });
  await expect(scene).toHaveAttribute("data-phase", "3", { timeout: 20_000 });
  await expect(page.getByText("Prova pronta. Qualquer alteração muda o hash.")).toBeVisible();
});

test("o hash mostrado é o SHA-256 real de pedido e resposta", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("evidence-hash")).toHaveText(EXPECTED_HASH);
});

test("o .md baixado traz o mesmo hash", async ({ page }) => {
  await page.goto("/");
  const button = page.getByRole("button", { name: `Baixar ${DEMO_FINDING.id}.md` });
  await expect(button).toBeEnabled();
  const [download] = await Promise.all([page.waitForEvent("download"), button.click()]);
  expect(download.suggestedFilename()).toBe(`${DEMO_FINDING.id}.md`);
  const path = await download.path();
  const markdown = await readFile(path, "utf8");
  expect(markdown).toContain(`sha256:${EXPECTED_HASH}`);
  expect(markdown).toContain(DEMO_FINDING.title);
});

test("os links levam às seções e as perguntas abrem", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Como funciona" }).first().click();
  await expect(page.locator("#como-funciona")).toBeInViewport();

  const question = page.getByText("Quem vê a evidência?");
  await question.scrollIntoViewIfNeeded();
  await question.click();
  await expect(page.getByText("Só a sua organização.", { exact: false })).toBeVisible();
});

test("o clique solta a animação de bits e some em seguida", async ({ page }) => {
  await page.goto("/");
  await page.mouse.click(400, 300);
  await expect(page.locator(".click-burst")).toHaveCount(1);
  await expect(page.locator(".click-burst")).toHaveCount(0, { timeout: 2000 });
});

test("o botão principal leva ao registro", async ({ page }) => {
  await page.goto("/");
  await page
    .locator('section[aria-labelledby="hero-title"]')
    .getByRole("link", { name: "Pedir varredura" })
    .click();
  await expect(page).toHaveURL(/\/registro$/);
});

test("com menos movimento, a cena mostra o resultado parado", async ({ browser }) => {
  const context = await browser.newContext({ ...BROWSER, reducedMotion: "reduce" });
  const page = await context.newPage();
  await page.goto("/");
  const scene = page.getByTestId("proof-scene");
  await expect(scene).toHaveAttribute("data-state", "ready");
  await expect(scene).toHaveAttribute("data-phase", "3");
  await context.close();
});

test("no celular não há rolagem horizontal", async ({ browser }) => {
  const context = await browser.newContext({
    ...BROWSER,
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  await context.close();
});

test("sem as marcas de interface de IA no que foi renderizado", async ({ page }) => {
  await page.goto("/");
  const report = await page.evaluate(() => {
    const visible = (el: Element) => {
      const box = el.getBoundingClientRect();
      return box.width > 0 && box.height > 0;
    };
    const headings = [...document.querySelectorAll("h1, h2, h3")].filter(visible);
    const italicHeadings = headings.filter((el) =>
      [el, ...el.querySelectorAll("*")].some((node) => getComputedStyle(node).fontStyle === "italic"),
    ).length;
    const capsLabels = [...document.querySelectorAll("main *")]
      .filter(visible)
      .filter((el) => {
        const style = getComputedStyle(el);
        return style.textTransform === "uppercase" && parseFloat(style.letterSpacing) > 1;
      }).length;
    const h1Font = getComputedStyle(document.querySelector("h1") as Element).fontFamily;
    const textWithoutCode = [...document.querySelectorAll("main p, main h1, main h2, main h3, main li, main dd")]
      .map((el) => el.textContent ?? "")
      .join(" ");
    return {
      italicHeadings,
      capsLabels,
      h1Font,
      emDashes: (textWithoutCode.match(/[—–]/g) ?? []).length,
    };
  });
  expect(report.italicHeadings).toBe(0);
  expect(report.capsLabels).toBe(0);
  expect(report.h1Font).not.toMatch(/Inter|Roboto/);
  expect(report.emDashes).toBe(0);
});
