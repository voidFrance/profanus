"use client"

import { useEffect, useState } from "react"
import {
  transformerNotationDiff,
  transformerNotationFocus,
  transformerNotationHighlight,
} from "@shikijs/transformers"
import { Icon } from "@/components/ui/icon"

import { cn } from "@/lib/utils"

const SHIKI_THEME = "github-light"

interface CodeComparisonProps {
  beforeCode: string
  afterCode: string
  language: string
  filename: string
}

/**
 * Vulnerável (antes) e corrigido (depois) lado a lado. App é light-only:
 * um tema shiki, superfícies paper-*. Sem fallback com HTML cru: sem highlight,
 * o código entra como texto (React escapa).
 */
export function CodeComparison({ beforeCode, afterCode, language, filename }: CodeComparisonProps) {
  const [highlightedBefore, setHighlightedBefore] = useState("")
  const [highlightedAfter, setHighlightedAfter] = useState("")
  const hasLeftFocus = highlightedBefore.includes('class="line focused"')
  const hasRightFocus = highlightedAfter.includes('class="line focused"')

  useEffect(() => {
    let active = true
    async function highlightCode() {
      try {
        const { codeToHtml } = await import("shiki")
        const options = {
          lang: language,
          theme: SHIKI_THEME,
          transformers: [
            transformerNotationHighlight({ matchAlgorithm: "v3" }),
            transformerNotationDiff({ matchAlgorithm: "v3" }),
            transformerNotationFocus({ matchAlgorithm: "v3" }),
          ],
        }
        const before = await codeToHtml(beforeCode, options)
        const after = await codeToHtml(afterCode, options)
        if (!active) return
        setHighlightedBefore(before)
        setHighlightedAfter(after)
      } catch (error) {
        console.error("Error highlighting code:", error)
        if (!active) return
        setHighlightedBefore("")
        setHighlightedAfter("")
      }
    }
    highlightCode()
    return () => {
      active = false
    }
  }, [beforeCode, afterCode, language])

  const renderCode = (code: string, highlighted: string) => {
    if (highlighted) {
      return (
        <div
          className={cn(
            "h-full w-full overflow-auto bg-paper font-mono text-xs",
            "[&>pre]:h-full [&>pre]:py-2",
            "[&>pre]:bg-transparent!",
            "[&>pre>code]:inline-block [&>pre>code]:w-full",
            "[&>pre>code>span]:inline-block [&>pre>code>span]:w-full [&>pre>code>span]:px-4 [&>pre>code>span]:py-0.5",
            "[&>pre>code>.highlighted]:inline-block [&>pre>code>.highlighted]:w-full [&>pre>code>.highlighted]:bg-[color-mix(in_srgb,var(--color-paper-accent)_12%,transparent)]",
            "[&>pre>code>.add]:bg-[color-mix(in_srgb,var(--color-diff-add)_16%,transparent)]",
            "[&>pre>code>.remove]:bg-[color-mix(in_srgb,var(--color-diff-del)_16%,transparent)]"
          )}
          dangerouslySetInnerHTML={{ __html: highlighted }}
        />
      )
    }
    return (
      <pre className="h-full overflow-auto bg-paper p-4 font-mono text-xs break-all text-paper-ink">
        {code}
      </pre>
    )
  }

  return (
    <div className="mx-auto w-full">
      <div className="group relative w-full overflow-hidden border border-paper-line">
        <div className="relative grid md:grid-cols-2">
          <div
            className={cn(
              "leftside group/left border-paper-line md:border-r",
              hasLeftFocus && "[&>div>pre>code>:not(.focused)]:opacity-50",
              "[&>div>pre>code>:not(.focused)]:transition-opacity [&>div>pre>code>:not(.focused)]:duration-(--motion-dur-3) [&>div>pre>code>:not(.focused)]:ease-(--ease-smooth)"
            )}
          >
            <div className="flex items-center border-b border-paper-line bg-paper-200 p-2 text-sm text-paper-ink-2">
              <Icon name="terminal" className="mr-2 h-4 w-4" />
              {filename}
              <span className="ml-auto hidden md:block">antes</span>
            </div>
            {renderCode(beforeCode, highlightedBefore)}
          </div>
          <div
            className={cn(
              "rightside group/right border-paper-line border-t md:border-t-0",
              hasRightFocus && "[&>div>pre>code>:not(.focused)]:opacity-50",
              "[&>div>pre>code>:not(.focused)]:transition-opacity [&>div>pre>code>:not(.focused)]:duration-(--motion-dur-3) [&>div>pre>code>:not(.focused)]:ease-(--ease-smooth)"
            )}
          >
            <div className="flex items-center border-b border-paper-line bg-paper-200 p-2 text-sm text-paper-ink-2">
              <Icon name="terminal" className="mr-2 h-4 w-4" />
              {filename}
              <span className="ml-auto hidden md:block">depois</span>
            </div>
            {renderCode(afterCode, highlightedAfter)}
          </div>
        </div>
        <div className="absolute top-1/2 left-1/2 hidden h-8 w-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center border border-paper-line bg-paper-200 text-xs text-paper-ink-2 md:flex">
          VS
        </div>
      </div>
    </div>
  )
}
