import type { ReactNode } from "react";

/**
 * O subconjunto de Markdown que content/legal usa: títulos # e ##, parágrafos,
 * listas "- ", citação "> " e **negrito**. Gera nós React (nada de HTML cru):
 * o texto jurídico é dado, não marcação.
 */

function inline(text: string, keyBase: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith("**") && part.endsWith("**") && part.length > 4 ? (
      <strong key={`${keyBase}-${i}`} className="font-semibold text-alabaster-100">
        {part.slice(2, -2)}
      </strong>
    ) : (
      part
    ),
  );
}

type Block =
  | { type: "h1" | "h2" | "p" | "quote"; text: string }
  | { type: "ul"; items: string[] };

export function parseLegalMarkdown(source: string): Block[] {
  const blocks: Block[] = [];
  for (const chunk of source.replace(/\r\n/g, "\n").split(/\n{2,}/)) {
    const lines = chunk.split("\n").filter((l) => l.trim() !== "");
    if (lines.length === 0) continue;
    const first = lines[0]!;
    if (first.startsWith("## ")) blocks.push({ type: "h2", text: first.slice(3).trim() });
    else if (first.startsWith("# ")) blocks.push({ type: "h1", text: first.slice(2).trim() });
    else if (lines.every((l) => l.startsWith("- ")))
      blocks.push({ type: "ul", items: lines.map((l) => l.slice(2).trim()) });
    else if (lines.every((l) => l.startsWith(">")))
      blocks.push({ type: "quote", text: lines.map((l) => l.replace(/^>\s?/, "")).join(" ") });
    else blocks.push({ type: "p", text: lines.join(" ") });
  }
  return blocks;
}

export function LegalMarkdown({ source }: { source: string }) {
  return (
    <>
      {parseLegalMarkdown(source).map((block, i) => {
        const key = `b${i}`;
        switch (block.type) {
          case "h1":
            return (
              <h1 key={key} className="text-balance text-[40px] font-semibold leading-[44px] tracking-[-0.03em] text-alabaster-100">
                {inline(block.text, key)}
              </h1>
            );
          case "h2":
            return (
              <h2 key={key} className="mt-8 border-t border-void-700 pt-8 text-2xl font-semibold leading-[30px] tracking-[-0.02em] text-alabaster-100">
                {inline(block.text, key)}
              </h2>
            );
          case "quote":
            return (
              <p
                key={key}
                role="note"
                className="border border-ember/40 bg-void-900 px-5 py-3 font-text text-body text-ember-text"
              >
                {inline(block.text, key)}
              </p>
            );
          case "ul":
            return (
              <ul key={key} className="flex list-disc flex-col gap-3 pl-5 font-text text-base leading-7 text-alabaster-300 marker:text-ember">
                {block.items.map((item, j) => (
                  <li key={`${key}-${j}`}>{inline(item, `${key}-${j}`)}</li>
                ))}
              </ul>
            );
          default:
            return (
              <p key={key} className="text-pretty font-text text-base leading-7 text-alabaster-300">
                {inline(block.text, key)}
              </p>
            );
        }
      })}
    </>
  );
}
