// Adiciona uma empresa ao carrossel "Nossos primeiros clientes" e faz commit.
// Uso: npm run cliente -- <url> [--name "Nome"] [--about "o que faz"] [--no-commit]
// Gera public/clientes/<slug>.(png|svg) a partir do ícone oficial do site,
// public/clientes/telas/<slug>.webp (print 1440×900 → 960×600), acrescenta a
// entrada em components/landing/clients.ts, roda tsc e faz commit só disso.
// Sem --name/--about, o `claude -p` (haiku) escolhe a partir do site; se falhar,
// usa og:site_name / <title> e a meta description.
// Só listar empresas que autorizaram por escrito o uso da marca.
import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const args = process.argv.slice(2);
const flag = (k) => {
  const i = args.indexOf(`--${k}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const url = args.find((a) => /^https?:\/\//.test(a));
if (!url) {
  console.error('uso: npm run cliente -- <url> [--name "Nome"] [--about "o que faz"] [--no-commit]');
  process.exit(1);
}

const ROOT = resolve(import.meta.dirname, "..");
const LIST = resolve(ROOT, "components/landing/clients.ts");
const source = readFileSync(LIST, "utf8");
const host = new URL(url).hostname.replace(/^www\./, "");
if (source.includes(host)) {
  console.error(`${host} já está em components/landing/clients.ts`);
  process.exit(1);
}

const UA =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const magick = (...a) => execFileSync("magick", a, { stdio: "inherit" });
const git = (...a) => execFileSync("git", a, { cwd: ROOT, stdio: "inherit" });

/** Nome da marca e "about" curto em português, no tom das entradas existentes. */
function describe(meta) {
  const examples = [...source.matchAll(/name: "([^"]+)", about: "([^"]+)"/g)].map((m) => `${m[1]} → ${m[2]}`).join("\n");
  const prompt = `Site: ${url}
Título: ${meta.title}
og:site_name: ${meta.site}
Descrição: ${meta.description}
H1: ${meta.h1}

Devolva só um JSON {"name": "...", "about": "..."}: name = nome oficial da marca, como ela escreve;
about = o que a empresa faz, em português do Brasil, minúsculas, 3 a 6 palavras, sem ponto final, no tom destes:
${examples}`;
  try {
    const out = execFileSync("claude", ["-p", "--model", "haiku", prompt], { encoding: "utf8", timeout: 90_000 });
    const json = JSON.parse(out.slice(out.indexOf("{"), out.lastIndexOf("}") + 1));
    if (json.name && json.about) return json;
  } catch (e) {
    console.warn(`claude -p falhou (${e.message.split("\n")[0]}); usando as meta tags`);
  }
  return {};
}

const browser = await chromium.launch();
try {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    userAgent: UA,
    locale: "pt-BR",
  });
  const page = await context.newPage();
  await page.goto(url, { waitUntil: "networkidle", timeout: 45_000 }).catch(() => {});
  await page.waitForTimeout(1500);

  // Banner de cookies: recusa quando dá, senão aceita; o que sobrar é escondido.
  for (const re of [/^(recusar|rejeitar|reject|decline|deny)/i, /^(aceitar|accept|ok|entendi|got it|allow)/i]) {
    const btn = page.getByRole("button", { name: re }).first();
    if (await btn.isVisible().catch(() => false)) {
      await btn.click({ timeout: 2000 }).catch(() => {});
      await page.waitForTimeout(500);
      break;
    }
  }
  await page.addStyleTag({
    content: `html{scrollbar-width:none}::-webkit-scrollbar{display:none}
      #intercom-container,.intercom-lightweight-app,#crisp-chatbox,.crisp-client,#hubspot-messages-iframe-container,
      iframe[title*="chat" i],iframe[src*="tawk"],[id*="cookie" i],[class*="cookie" i],[id*="consent" i],[class*="consent" i]
      {display:none!important}`,
  });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(600);

  const meta = await page.evaluate(() => {
    const m = (s) => document.querySelector(s)?.getAttribute("content")?.trim() || "";
    const icons = [...document.querySelectorAll('link[rel~="icon"],link[rel="apple-touch-icon"]')].map((l) => ({
      href: l.href,
      size: parseInt(l.getAttribute("sizes") || "0", 10) || (l.rel === "apple-touch-icon" ? 180 : 0),
      svg: /\.svg(\?|$)/i.test(l.href) || l.type === "image/svg+xml",
    }));
    return {
      site: m('meta[property="og:site_name"]'),
      title: document.title.trim(),
      description: m('meta[name="description"]') || m('meta[property="og:description"]'),
      h1: document.querySelector("h1")?.textContent?.replace(/\s+/g, " ").trim() || "",
      icons,
    };
  });

  const auto = flag("name") && flag("about") ? {} : describe(meta);
  const name = flag("name") || auto.name || meta.site || meta.title.split(/\s+[|·—–-]\s+/)[0] || host;
  const about = (flag("about") || auto.about || meta.description || host).replace(/\.$/, "");
  const slug = name.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "");
  if (!slug) throw new Error(`nome sem caracteres utilizáveis: ${name}`);
  if (existsSync(resolve(ROOT, `public/clientes/telas/${slug}.webp`)))
    throw new Error(`public/clientes/telas/${slug}.webp já existe; passe --name diferente`);

  const shot = resolve(ROOT, `public/clientes/telas/${slug}.png`);
  await page.screenshot({ path: shot });
  magick(shot, "-resize", "960x600", "-quality", "82", resolve(ROOT, `public/clientes/telas/${slug}.webp`));
  rmSync(shot);

  // Ícone: o maior raster declarado; SVG só se não houver raster ≥128.
  const raster = meta.icons.filter((i) => !i.svg).sort((a, b) => b.size - a.size);
  const svg = meta.icons.find((i) => i.svg);
  const pick =
    raster[0]?.size >= 128 ? raster[0] : svg ?? raster[0] ?? { href: new URL("/favicon.ico", url).href, svg: false };
  const res = await context.request.get(pick.href);
  if (!res.ok()) throw new Error(`ícone ${pick.href}: HTTP ${res.status()}`);
  const body = await res.body();
  let logo;
  if (pick.svg) {
    // Rejeita SVG com scripts/handlers/foreignObject/javascript: para evitar XSS same-origin.
    const svgText = body.toString("utf8");
    if (
      /<script\b|<foreignObject\b|\bon[a-z]+\s*=|javascript:/i.test(svgText) ||
      !/<svg\b/i.test(svgText)
    ) {
      throw new Error(`SVG rejeitado por conteúdo potencialmente inseguro: ${pick.href}`);
    }
    logo = `/clientes/${slug}.svg`;
    writeFileSync(resolve(ROOT, `public${logo}`), body);
  } else {
    logo = `/clientes/${slug}.png`;
    const tmp = resolve(ROOT, `public/clientes/${slug}.src`);
    writeFileSync(tmp, body);
    magick(`${tmp}[0]`, "-resize", "128x128", "-background", "none", "-gravity", "center", "-extent", "128x128", resolve(ROOT, `public${logo}`));
    rmSync(tmp);
  }

  const entry = `  { name: ${JSON.stringify(name)}, about: ${JSON.stringify(about)}, url: ${JSON.stringify(url)}, logo: "${logo}", screen: "/clientes/telas/${slug}.webp" },\n`;
  const at = source.lastIndexOf("];");
  writeFileSync(LIST, source.slice(0, at) + entry + source.slice(at));

  const files = [LIST, resolve(ROOT, `public${logo}`), resolve(ROOT, `public/clientes/telas/${slug}.webp`)];
  console.log(`\n${name} — ${about}\n  ${files.slice(1).join("\n  ")}\n`);

  try {
    execFileSync("npx", ["tsc", "--noEmit"], { cwd: ROOT, stdio: "inherit" });
  } catch {
    writeFileSync(LIST, source);
    files.slice(1).forEach((f) => rmSync(f, { force: true }));
    throw new Error("tsc falhou; nada foi alterado");
  }
  if (!args.includes("--no-commit")) {
    git("add", ...files);
    git("commit", "-q", "-m", `feat(landing): ${name} no carrossel de clientes`, "--", ...files);
    git("log", "--oneline", "-1");
  }
} finally {
  await browser.close();
}
