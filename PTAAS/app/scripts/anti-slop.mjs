#!/usr/bin/env node
/**
 * Checagem anti-slop das páginas públicas.
 *
 *   node scripts/anti-slop.mjs [arquivos ou pastas...]
 *
 * Procura no código os sinais de interface genérica de IA que dá para
 * detectar sem gosto pessoal: travessão no texto, serifa itálica de destaque,
 * etiqueta em maiúsculas acima de título, brilho radial decorativo, texto em
 * gradiente, borda colorida de um lado só, "ao vivo" sem estar ao vivo e
 * fonte padrão. Regras baseadas em Impeccable (craft-floor), samber
 * frontend-design-deslop e no levantamento de Adrian Krebs sobre o Show HN.
 *
 * Sai com código 1 se encontrar algo. Para aceitar um caso de propósito,
 * escreva `anti-slop-ok` num comentário na mesma linha.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname;
const DEFAULT_TARGETS = [
  "app/page.tsx",
  "app/layout.tsx",
  "app/precos",
  "app/docs",
  "app/login",
  "app/registro",
  "components/landing",
  "components/site",
  "components/auth",
];

const RULES = [
  {
    id: "travessao",
    why: "travessão ou meia-risca no texto visível; use ponto, vírgula ou dois-pontos",
    test: (line) => /[—–]/.test(line),
  },
  {
    id: "serifa-italica",
    why: "serifa itálica como destaque de título (marca de IA em 2026)",
    test: (line) => /font-serif/.test(line) || /\bitalic\b/.test(line) && /font-display|text-h[12]/.test(line),
  },
  {
    id: "etiqueta-caixa-alta",
    why: "etiqueta em maiúsculas com espaçamento largo (eyebrow); deixe o título falar",
    test: (line) => /\buppercase\b/.test(line) && /tracking-\[0\.(1[2-9]|[2-9])/.test(line),
  },
  {
    id: "brilho-decorativo",
    why: "brilho radial ou calor de fundo sem função; use borda, superfície ou conteúdo",
    test: (line) => /surface-heat|surface-plume|glow-ember|hero-aura|radial-gradient/.test(line),
  },
  {
    id: "texto-gradiente",
    why: "texto em gradiente; a ênfase vem de peso ou tamanho",
    test: (line) => /bg-clip-text|background-clip:\s*text|surface-chrome/.test(line),
  },
  {
    id: "borda-de-um-lado",
    why: "barra colorida num lado só de um cartão; use borda inteira ou tinta",
    test: (line) => /\bborder-[lt]-(2|4|\[\d+px\])\b/.test(line) && /border-(ember|crit|ok|warn|blood|high|med|low)/.test(line),
  },
  {
    id: "falso-ao-vivo",
    why: "\"ao vivo\" ou ponto pulsando em algo que não muda de verdade",
    test: (line) => /ao vivo/i.test(line) || /animate-ping/.test(line),
  },
  {
    id: "revelacao-com-desfoque",
    why: "entrada com desfoque em seção inteira; o conteúdo deve nascer visível",
    test: (line) => /<Reveal\b[^>]*\bblur\b|rv-blur/.test(line),
  },
  {
    id: "fonte-padrao",
    why: "fonte de reflexo (Inter, Roboto, Geist, Space Grotesk, Instrument Serif)",
    test: (line) =>
      /from\s+["']next\/font\/google["']/.test(line) &&
      /\b(Inter|Roboto|Geist|Space_Grotesk|Instrument_Serif)\b/.test(line),
  },
];

/** Tira comentários de bloco e de linha, preservando quebras de linha. */
function stripComments(source) {
  return source
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, (m) => m.replace(/[^\n]/g, " "))
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "))
    .replace(/(^|[^:"'`])\/\/.*$/gm, (m, lead) => lead + " ".repeat(m.length - lead.length));
}

function collect(target, out) {
  const path = join(ROOT, target);
  let info;
  try {
    info = statSync(path);
  } catch {
    return;
  }
  if (info.isDirectory()) {
    for (const name of readdirSync(path)) collect(join(target, name), out);
  } else if (/\.(tsx|ts|css)$/.test(path) && !/\.test\.|\.d\.ts$/.test(path)) {
    out.push(path);
  }
}

const targets = process.argv.slice(2);
const files = [];
for (const target of targets.length ? targets : DEFAULT_TARGETS) collect(target, files);

const findings = [];
for (const file of files) {
  const raw = readFileSync(file, "utf8");
  const rawLines = raw.split("\n");
  const lines = stripComments(raw).split("\n");
  lines.forEach((line, index) => {
    if (rawLines[index]?.includes("anti-slop-ok")) return;
    for (const rule of RULES) {
      if (rule.test(line)) {
        findings.push(`${relative(ROOT, file)}:${index + 1}  [${rule.id}] ${rule.why}`);
      }
    }
  });
}

if (findings.length) {
  console.log(`== ANTI-SLOP: ${findings.length} problema(s) ==`);
  for (const line of findings) console.log(line);
  process.exit(1);
}
console.log(`== ANTI-SLOP: limpo (${files.length} arquivos) ==`);
