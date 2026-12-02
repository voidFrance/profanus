"use client"

import { Fragment, useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react"

import { useDeviceTier } from "@/lib/device"
import { cn } from "@/lib/utils"

/**
 * React Bits `GlassSurface` (https://reactbits.dev/components/glass-surface),
 * só o caminho SVG + fallback fosco: no Chromium o fundo é refratado por um
 * mapa de deslocamento com aberração cromática; Safari/Firefox caem num
 * vidro fosco (blur + saturate). Saíram o renderer WebGL e as formas por
 * imagem. Tema escuro fixo, tinta e brilhos vêm dos tokens void/alabaster.
 * Fora do tier full (vídeo integrado, sem GPU, frames lentos) não há
 * backdrop-filter nenhum: re-filtrar o fundo a cada frame de um canvas
 * animado é o que trava o compositor nessas máquinas.
 */
interface GlassSurfaceProps {
  children?: ReactNode
  className?: string
  /** Raio em px; tem de bater com o rounded-* aplicado (mapa de deslocamento). */
  borderRadius?: number
  /** Espessura da borda refratora, fração do lado menor. */
  borderWidth?: number
  /** Desfoque do fundo atrás do vidro, px. */
  blur?: number
  distortionScale?: number
  saturation?: number
}

const CHANNELS = [
  { offset: 0, matrix: "1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0" },
  { offset: 10, matrix: "0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0" },
  { offset: 20, matrix: "0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0" },
] as const

const TINT = "color-mix(in srgb, var(--color-void-900) 48%, transparent)"
/** Sem backdrop-filter (tiers reduced/static): o vidro vira painel quase opaco, mesma tinta. */
const TINT_SOLID = "color-mix(in srgb, var(--color-void-900) 90%, transparent)"
const RIM_SHADOW = [
  "inset 0 1px 0 0 color-mix(in srgb, var(--color-alabaster-100) 22%, transparent)",
  "inset 0 -1px 0 0 color-mix(in srgb, var(--color-alabaster-100) 6%, transparent)",
  "inset 0 0 0 1px color-mix(in srgb, var(--color-alabaster-100) 9%, transparent)",
].join(", ")
const SHEEN =
  "linear-gradient(135deg, color-mix(in srgb, var(--color-alabaster-100) 9%, transparent) 0%, transparent 38%, transparent 70%, color-mix(in srgb, var(--color-alabaster-100) 4%, transparent) 100%)"

function displacementMap(w: number, h: number, radius: number, edgeFraction: number, id: string) {
  const edge = Math.min(w, h) * edgeFraction * 0.5
  const svg = `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg">
<defs>
<linearGradient id="r-${id}" x1="100%" y1="0%" x2="0%" y2="0%"><stop offset="0%" stop-color="#0000"/><stop offset="100%" stop-color="red"/></linearGradient>
<linearGradient id="b-${id}" x1="0%" y1="0%" x2="0%" y2="100%"><stop offset="0%" stop-color="#0000"/><stop offset="100%" stop-color="blue"/></linearGradient>
<filter id="s-${id}" filterUnits="userSpaceOnUse" x="0" y="0" width="${w}" height="${h}"><feGaussianBlur stdDeviation="11"/></filter>
</defs>
<rect width="${w}" height="${h}" fill="black"/>
<rect width="${w}" height="${h}" rx="${radius}" fill="url(#r-${id})"/>
<rect width="${w}" height="${h}" rx="${radius}" fill="url(#b-${id})" style="mix-blend-mode:difference"/>
<rect x="${edge}" y="${edge}" width="${Math.max(0, w - edge * 2)}" height="${Math.max(0, h - edge * 2)}" rx="${radius}" fill="hsl(0 0% 50% / .93)" filter="url(#s-${id})"/>
</svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}

/** backdrop-filter: url(#svg) só funciona em Chromium; Safari/Firefox aceitam a sintaxe mas não pintam. */
function supportsSvgBackdrop(filterId: string) {
  const ua = navigator.userAgent
  if ((/Safari/.test(ua) && !/Chrome/.test(ua)) || /Firefox/.test(ua)) return false
  const probe = document.createElement("div")
  probe.style.backdropFilter = `url(#${filterId})`
  return probe.style.backdropFilter !== ""
}

export function GlassSurface({
  children,
  className,
  borderRadius = 12,
  borderWidth = 0.07,
  blur = 14,
  distortionScale = -180,
  saturation = 1.4,
}: GlassSurfaceProps) {
  const id = useId().replace(/:/g, "")
  const filterId = `glass-${id}`
  const rootRef = useRef<HTMLDivElement>(null)
  const imageRef = useRef<SVGFEImageElement>(null)
  const [refractive, setRefractive] = useState(false)
  const glass = useDeviceTier() === "full"

  const paintMap = useCallback(() => {
    const el = rootRef.current
    if (!el || !imageRef.current) return
    imageRef.current.setAttribute(
      "href",
      displacementMap(el.offsetWidth || 400, el.offsetHeight || 200, borderRadius, borderWidth, id)
    )
  }, [borderRadius, borderWidth, id])

  useEffect(() => {
    setRefractive(glass && supportsSvgBackdrop(filterId))
  }, [filterId, glass])

  useEffect(() => {
    const el = rootRef.current
    if (!refractive || !el) return
    paintMap()
    const observer = new ResizeObserver(paintMap)
    observer.observe(el)
    return () => observer.disconnect()
  }, [refractive, paintMap])

  const backdrop = !glass
    ? "none"
    : refractive
      ? `url(#${filterId}) blur(${blur}px) saturate(${saturation})`
      : `blur(${blur}px) saturate(${saturation})`

  return (
    <div
      ref={rootRef}
      className={cn("relative isolate min-w-0 overflow-hidden rounded-card", className)}
      style={{ background: glass ? TINT : TINT_SOLID, backdropFilter: backdrop, WebkitBackdropFilter: backdrop, boxShadow: RIM_SHADOW }}
    >
      <svg aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 size-full opacity-0">
        <defs>
          <filter id={filterId} colorInterpolationFilters="sRGB" x="0%" y="0%" width="100%" height="100%">
            <feImage ref={imageRef} x="0" y="0" width="100%" height="100%" preserveAspectRatio="none" result="map" />
            {CHANNELS.map((c, i) => (
              <Fragment key={i}>
                <feDisplacementMap
                  in="SourceGraphic"
                  in2="map"
                  scale={distortionScale + c.offset}
                  xChannelSelector="R"
                  yChannelSelector="G"
                  result={`disp${i}`}
                />
                <feColorMatrix in={`disp${i}`} type="matrix" values={c.matrix} result={`ch${i}`} />
              </Fragment>
            ))}
            <feBlend in="ch0" in2="ch1" mode="screen" result="rg" />
            <feBlend in="rg" in2="ch2" mode="screen" result="out" />
            <feGaussianBlur in="out" stdDeviation="0.7" />
          </filter>
        </defs>
      </svg>
      <span aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-[inherit]" style={{ background: SHEEN }} />
      <div className="relative z-10">{children}</div>
    </div>
  )
}
