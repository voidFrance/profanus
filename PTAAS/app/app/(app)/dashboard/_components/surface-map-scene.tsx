"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { Route } from "next";
import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { Color, MathUtils, Object3D, type InstancedMesh, type OrthographicCamera } from "three";
import { readToken, type SceneHandle } from "@/components/webgl/webgl-gate";
import type { Severity } from "../data";
import { SEVERITY_LABEL } from "./sev";

export type SurfaceCell = { id: string; value: string; severity: Severity | null; verified: boolean };

/**
 * Uma coluna por alvo numa grelha √n (máx. 64 colunas), altura pela severidade
 * máxima. Câmara ortográfica isométrica; arrastar gira ±25°. Sem autorotação,
 * sem entrada animada: o mapa é um instrumento, não decoração.
 */

const HEIGHT: Record<Severity | "none" | "pending", number> = {
  crit: 2.4,
  high: 1.6,
  med: 1.0,
  low: 0.6,
  none: 0.12,
  pending: 0.06,
};
const PITCH = 1;
const FOOT = 0.78;
const MAX_COLS = 64;
const AZ_BASE = MathUtils.degToRad(45);
const AZ_RANGE = MathUtils.degToRad(25);
const ELEV = Math.atan(1 / Math.SQRT2);
const DRAG_DEG_PER_PX = 0.25;
const CLICK_SLOP = 4;

type Key = keyof typeof HEIGHT;
const keyOf = (c: SurfaceCell): Key => (!c.verified ? "pending" : (c.severity ?? "none"));

function layout(n: number) {
  const cols = Math.min(MAX_COLS, Math.max(1, Math.ceil(Math.sqrt(n))));
  const rows = Math.ceil(n / cols);
  return { cols, rows };
}

interface Hover {
  index: number;
  x: number;
  y: number;
}

function Columns({
  cells,
  az,
  hovered,
  setHovered,
  dragged,
  invalidateRef,
  onReady,
}: {
  cells: SurfaceCell[];
  az: React.MutableRefObject<{ cur: number; target: number }>;
  hovered: number | null;
  setHovered: (h: Hover | null) => void;
  dragged: React.MutableRefObject<boolean>;
  invalidateRef: React.MutableRefObject<() => void>;
  onReady: () => void;
}) {
  const router = useRouter();
  const invalidate = useThree((s) => s.invalidate);
  const camera = useThree((s) => s.camera) as OrthographicCamera;
  const size = useThree((s) => s.size);
  invalidateRef.current = invalidate;

  const reduced = useMemo(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches, []);
  const palette = useMemo(
    () => ({
      crit: new Color(readToken("--color-sev-critical", "#ef4444")),
      high: new Color(readToken("--color-sev-high", "#ff7a45")),
      med: new Color(readToken("--color-sev-medium", "#f5b83d")),
      low: new Color(readToken("--color-sev-low", "#5cdbd3")),
      none: new Color(readToken("--color-border-strong", "#353542")),
      pending: new Color(readToken("--color-border-hairline", "#23232b")),
      lift: new Color(readToken("--color-alabaster-100", "#f4f3ee")),
    }),
    [],
  );

  const { cols, rows } = layout(cells.length);
  const mesh = useRef<InstancedMesh>(null);

  useLayoutEffect(() => {
    const m = mesh.current;
    if (!m) return;
    const o = new Object3D();
    const c = new Color();
    cells.forEach((cell, i) => {
      const k = keyOf(cell);
      const h = HEIGHT[k];
      const col = i % cols;
      const row = Math.floor(i / cols);
      o.position.set((col - (cols - 1) / 2) * PITCH, h / 2, (row - (rows - 1) / 2) * PITCH);
      o.scale.set(FOOT, h, FOOT);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
      c.copy(palette[k]);
      if (i === hovered) c.lerp(palette.lift, 0.3);
      m.setColorAt(i, c);
    });
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.computeBoundingSphere();
    invalidate();
  }, [cells, cols, rows, palette, hovered, invalidate]);

  // Enquadra a grelha inteira no rectângulo, a qualquer azimute dentro de ±25°.
  useEffect(() => {
    const span = (cols + rows) * PITCH * Math.SQRT1_2;
    const tall = Math.max(...cells.map((c) => HEIGHT[keyOf(c)]));
    const vert = span * Math.sin(ELEV) + tall * Math.cos(ELEV);
    camera.zoom = Math.min(size.width / (span * 1.15), size.height / (vert * 1.25));
    camera.updateProjectionMatrix();
    invalidate();
  }, [camera, size.width, size.height, cols, rows, cells, invalidate]);

  const reported = useRef(false);
  useFrame((_, dt) => {
    const a = az.current;
    a.cur = reduced ? a.target : MathUtils.damp(a.cur, a.target, 10, Math.min(dt, 0.1));
    if (Math.abs(a.cur - a.target) > 1e-4) invalidate();
    else a.cur = a.target;
    const theta = AZ_BASE + a.cur;
    const r = 40;
    camera.position.set(
      r * Math.cos(ELEV) * Math.sin(theta),
      r * Math.sin(ELEV) + 0.4,
      r * Math.cos(ELEV) * Math.cos(theta),
    );
    camera.lookAt(0, 0.4, 0);
    if (!reported.current) {
      reported.current = true;
      onReady();
    }
  });

  const pick = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    if (e.instanceId === undefined) return;
    setHovered({ index: e.instanceId, x: e.nativeEvent.offsetX, y: e.nativeEvent.offsetY });
  };

  return (
    <>
      <ambientLight intensity={0.55} />
      <directionalLight position={[-6, 12, 8]} intensity={1.1} />
      <instancedMesh
        ref={mesh}
        args={[undefined, undefined, cells.length]}
        onPointerMove={pick}
        onPointerOut={() => setHovered(null)}
        onClick={(e) => {
          e.stopPropagation();
          if (dragged.current || e.instanceId === undefined) return;
          const cell = cells[e.instanceId];
          if (cell) router.push(`/assets/${cell.id}` as Route);
        }}
      >
        <boxGeometry args={[1, 1, 1]} />
        <meshLambertMaterial />
      </instancedMesh>
    </>
  );
}

export function SurfaceMapScene({ cells, onReady, onLost }: { cells: SurfaceCell[] } & SceneHandle) {
  const az = useRef({ cur: 0, target: 0 });
  const drag = useRef<{ x: number; start: number } | null>(null);
  const dragged = useRef(false);
  const invalidateRef = useRef<() => void>(() => {});
  const [hover, setHover] = useState<Hover | null>(null);
  const cell = hover ? cells[hover.index] : undefined;

  return (
    <div
      className="relative h-full w-full touch-pan-y select-none"
      style={{ cursor: cell ? "pointer" : "grab" }}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        drag.current = { x: e.clientX, start: az.current.target };
        dragged.current = false;
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        const dx = e.clientX - d.x;
        if (Math.abs(dx) > CLICK_SLOP) {
          if (!dragged.current) e.currentTarget.setPointerCapture(e.pointerId);
          dragged.current = true;
        }
        if (!dragged.current) return;
        az.current.target = MathUtils.clamp(d.start - MathUtils.degToRad(dx * DRAG_DEG_PER_PX), -AZ_RANGE, AZ_RANGE);
        invalidateRef.current();
      }}
      onPointerUp={() => {
        drag.current = null;
      }}
      onPointerCancel={() => {
        drag.current = null;
        dragged.current = false;
      }}
    >
      <Canvas
        orthographic
        flat
        frameloop="demand"
        dpr={[1, 1.5]}
        camera={{ position: [20, 20, 20], near: 0.1, far: 200, zoom: 20 }}
        gl={{ antialias: true, alpha: true, powerPreference: "low-power" }}
        onCreated={({ gl }) => {
          gl.domElement.addEventListener("webglcontextlost", (e) => {
            e.preventDefault();
            onLost();
          });
        }}
      >
        <Columns
          cells={cells}
          az={az}
          hovered={hover?.index ?? null}
          setHovered={setHover}
          dragged={dragged}
          invalidateRef={invalidateRef}
          onReady={onReady}
        />
      </Canvas>
      {cell && hover ? (
        <div
          className="pointer-events-none absolute z-10 max-w-[240px] border border-border-strong bg-surface-interactive px-3 py-2"
          style={{ left: hover.x + 12, top: hover.y + 12 }}
        >
          <p className="truncate font-mono text-micro text-alabaster-100">{cell.value}</p>
          <p className="mt-1 font-mono text-micro font-medium uppercase text-alabaster-400">
            {!cell.verified ? "Posse pendente" : cell.severity ? SEVERITY_LABEL[cell.severity] : "Sem achados"}
          </p>
        </div>
      ) : null}
    </div>
  );
}
