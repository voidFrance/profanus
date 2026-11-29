"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import "./guardian.css";
import {
  GUARDIAN_ATLAS_SRC,
  GUARDIAN_BOX,
  guardianWidth,
  loadGuardianRuntime,
  spriteLayout,
  type GuardianExpression,
  type GuardianFacing,
  type GuardianInstance,
  type GuardianPose,
} from "./guardian-runtime";

export interface GuardianSpriteProps {
  /** Altura da caixa em px (a largura segue a proporção 344:372). */
  size: number;
  pose?: GuardianPose | undefined;
  expression?: GuardianExpression | undefined;
  facing?: GuardianFacing | undefined;
  /** `false` = só a imagem estática (sem canvas, sem módulo). */
  live?: boolean | undefined;
  className?: string | undefined;
}

/**
 * O Guardião numa caixa de `size` px de altura.
 *
 * 1. Renderiza já no servidor um placeholder em CSS (o recorte do atlas da
 *    pose pedida) — aparece no primeiro paint, sem JS e em reduced-motion.
 * 2. Com `live`, carrega o módulo e monta o canvas por cima; quando a imagem
 *    está pronta o placeholder sai. Mudanças de `pose`/`expression` chamam o
 *    módulo (que faz o salto de transição e respeita reduced-motion).
 *
 * Decorativo: o nome acessível pertence ao botão ou figura que o contém.
 */
export function GuardianSprite({
  size,
  pose = "neutro",
  expression = "neutro",
  facing = "left",
  live = true,
  className = "",
}: GuardianSpriteProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const instanceRef = useRef<GuardianInstance | null>(null);
  const [ready, setReady] = useState(false);
  // A pose do placeholder fica a inicial: depois do mount quem desenha é o canvas.
  const [initialPose] = useState(pose);
  const poseRef = useRef(pose);
  const expressionRef = useRef(expression);
  poseRef.current = pose;
  expressionRef.current = expression;

  useEffect(() => {
    if (!live) return;
    const el = mountRef.current;
    if (!el) return;
    let cancelled = false;
    void loadGuardianRuntime().then((api) => {
      if (cancelled || !api || !mountRef.current) return;
      const instance = api.mount(el, {
        size,
        pose: poseRef.current,
        facing,
        src: GUARDIAN_ATLAS_SRC,
      });
      instanceRef.current = instance;
      void instance.ready.then((inst) => {
        if (cancelled) return;
        if (inst.loaded) setReady(true);
        if (expressionRef.current !== "neutro") inst.setExpression(expressionRef.current);
      });
    });
    return () => {
      cancelled = true;
      instanceRef.current?.destroy();
      instanceRef.current = null;
      setReady(false);
    };
  }, [live, size, facing]);

  useEffect(() => {
    instanceRef.current?.setPose(pose);
    if (expression !== "neutro") instanceRef.current?.setExpression(expression);
    // A expressão vai depois da pose: setPose repõe a face por omissão da pose.
  }, [pose]);

  useEffect(() => {
    instanceRef.current?.setExpression(expression);
  }, [expression]);

  const layout = spriteLayout(initialPose, size, facing);
  const box: CSSProperties = { width: guardianWidth(size), height: size };
  const sprite: CSSProperties = {
    left: layout.left,
    top: layout.top,
    width: layout.width,
    height: layout.height,
    backgroundImage: `url(${GUARDIAN_ATLAS_SRC})`,
    backgroundSize: `${layout.bgWidth}px ${layout.bgHeight}px`,
    backgroundPosition: `${layout.bgX}px ${layout.bgY}px`,
    transform: layout.flip ? "scaleX(-1)" : undefined,
  };

  return (
    <span
      aria-hidden="true"
      className={["gd-sprite", className].filter(Boolean).join(" ")}
      style={box}
      data-ready={ready ? "true" : "false"}
      data-box={`${GUARDIAN_BOX.w}x${GUARDIAN_BOX.h}`}
    >
      <span className="gd-sprite-static" style={sprite} />
      {live ? <span ref={mountRef} className="gd-sprite-live" /> : null}
    </span>
  );
}

export interface GuardianHeadProps {
  /** Diâmetro do recorte, em px. */
  diameter: number;
  pose?: GuardianPose | undefined;
  expression?: GuardianExpression | undefined;
  live?: boolean | undefined;
  className?: string | undefined;
}

/**
 * Só a cabeça, num recorte redondo: lançador do assistente e cartões.
 * O corpo é desenhado a ~2.3× e deslocado para os olhos ficarem centrados,
 * pose a pose (o atlas não tem a cabeça no mesmo sítio em todas).
 */
export function GuardianHead({ diameter, pose = "neutro", expression = "neutro", live = true, className = "" }: GuardianHeadProps) {
  const size = Math.round(diameter * 2.3);
  const layout = spriteLayout(pose, size, "left");
  // Olhos um pouco acima do centro do círculo, como num retrato.
  const inner: CSSProperties = {
    position: "absolute",
    left: "50%",
    top: 0,
    transform: `translate(calc(-50% + ${layout.eyeShift.toFixed(1)}px), ${(diameter * 0.47 - layout.eyeTop).toFixed(1)}px)`,
  };
  return (
    <span
      aria-hidden="true"
      className={["gd-head-crop", className].filter(Boolean).join(" ")}
      style={{ width: diameter, height: diameter }}
    >
      <span className="gd-head-inner" style={inner}>
        <GuardianSprite size={size} pose={pose} expression={expression} live={live} />
      </span>
    </span>
  );
}
