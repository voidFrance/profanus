"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { Route } from "next";
import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { Box3, Color, MathUtils, Vector3, type Group, type MeshLambertMaterial, type OrthographicCamera } from "three";
import { readToken, type SceneHandle } from "@/components/webgl/webgl-gate";
import type { Severity } from "../data";
import { SEVERITY_LABEL } from "./sev";

export type SurfaceCell = { id: string; value: string; severity: Severity | null; verified: boolean };

/**
 * Armário de aço: uma gaveta por alvo, quatro gavetas por móvel. A ficha na
 * frente da gaveta tem a cor da severidade máxima. Ao montar, as gavetas fecham
 * em sequência; ao passar o ponteiro a gaveta sai um pouco; ao clicar abre e
 * leva ao alvo. Arrastar gira ±20°.
 */

export const MAX_DRAWERS = 32;
const PER_CABINET = 4;
const W = 1;
const H = 0.42;
const D = 1.2;
const GAP = 0.14;
const PLINTH = 0.08;
const CAP = 0.04;
const FRONT_T = 0.04;
const TRAVEL = D * 0.75;

const OPEN_HOVER = 0.22;
const OPEN_ENTRY = 0.45;
const ENTRY_DELAY = 0.12;
const ENTRY_STAGGER = 0.04;
const DAMP = 14;
const NAV_DELAY_MS = 220;

const AZ_BASE = MathUtils.degToRad(32);
const AZ_RANGE = MathUtils.degToRad(20);
const ELEV = MathUtils.degToRad(24);
const DRAG_DEG_PER_PX = 0.25;
const CLICK_SLOP = 4;

type Key = Severity | "none" | "pending";
const keyOf = (c: SurfaceCell): Key => (!c.verified ? "pending" : (c.severity ?? "none"));

interface Hover {
  index: number;
  x: number;
  y: number;
}

interface Palette {
  front: Color;
  shell: Color;
  metal: Color;
  inner: Color;
  card: Record<Key, Color>;
}

function usePalette(): Palette {
  return useMemo(
    () => ({
      front: new Color(readToken("--color-steel-100", "#d5d8da")),
      shell: new Color(readToken("--color-steel-300", "#b8bcbf")),
      metal: new Color(readToken("--color-steel-500", "#858b8f")),
      inner: new Color(readToken("--color-steel-700", "#5b6165")),
      card: {
        crit: new Color(readToken("--color-sev-critical", "#bd1f18")),
        high: new Color(readToken("--color-sev-high", "#ad4a15")),
        med: new Color(readToken("--color-sev-medium", "#85610a")),
        low: new Color(readToken("--color-sev-low", "#12716b")),
        none: new Color(readToken("--color-ok", "#127548")),
        pending: new Color(readToken("--color-void-600", "#b8afa8")),
      },
    }),
    [],
  );
}

const slotY = (slot: number) => PLINTH + PER_CABINET * H - (slot + 0.5) * H;
const cabinetX = (k: number, count: number) => (k - (count - 1) / 2) * (W + GAP);

function Drawer({
  index,
  cell,
  palette,
  hovered,
  opening,
  reduced,
  onHover,
  onLeave,
  onOpen,
}: {
  index: number;
  cell: SurfaceCell | undefined;
  palette: Palette;
  hovered: boolean;
  opening: boolean;
  reduced: boolean;
  onHover: (e: ThreeEvent<PointerEvent>, index: number) => void;
  onLeave: () => void;
  onOpen: (index: number) => void;
}) {
  const group = useRef<Group>(null);
  const card = useRef<MeshLambertMaterial>(null);
  const open = useRef(reduced ? 0 : OPEN_ENTRY);
  const invalidate = useThree((s) => s.invalidate);
  const key = cell ? keyOf(cell) : null;

  useFrame(({ clock }, dt) => {
    const g = group.current;
    if (!g) return;
    const t = clock.getElapsedTime();
    const entering = !reduced && t < ENTRY_DELAY + index * ENTRY_STAGGER;
    const target = opening ? 1 : hovered ? OPEN_HOVER : entering ? OPEN_ENTRY : 0;
    const next = reduced ? target : MathUtils.damp(open.current, target, DAMP, Math.min(dt, 0.1));
    open.current = Math.abs(next - target) < 1e-3 ? target : next;
    g.position.z = open.current * TRAVEL;
    if (open.current !== target || entering) invalidate();

    // Ficha crítica pulsa devagar: o único movimento contínuo da cena.
    if (card.current && key === "crit" && !reduced) {
      card.current.emissiveIntensity = 0.35 + 0.25 * Math.sin(t * 2.4);
      invalidate();
    }
  });

  const zFront = D / 2 + FRONT_T / 2;
  const zFace = D / 2 + FRONT_T;
  const interactive = cell !== undefined;

  return (
    <group
      ref={group}
      onPointerMove={(e) => {
        if (interactive) onHover(e, index);
      }}
      onPointerOut={() => {
        if (interactive) onLeave();
      }}
      onClick={(e) => {
        if (!interactive) return;
        e.stopPropagation();
        onOpen(index);
      }}
    >
      <mesh position={[0, 0, D / 2 - (D - 0.12) / 2]}>
        <boxGeometry args={[W - 0.14, H - 0.12, D - 0.12]} />
        <meshLambertMaterial color={palette.inner} />
      </mesh>
      <mesh position={[0, 0, zFront]}>
        <boxGeometry args={[W - 0.06, H - 0.035, FRONT_T]} />
        <meshLambertMaterial color={palette.front} />
      </mesh>
      <mesh position={[0, -0.1, zFace + 0.025]}>
        <boxGeometry args={[0.36, 0.045, 0.05]} />
        <meshLambertMaterial color={palette.metal} />
      </mesh>
      <mesh position={[0, 0.08, zFace + 0.006]}>
        <boxGeometry args={[0.32, 0.12, 0.012]} />
        <meshLambertMaterial color={palette.metal} />
      </mesh>
      {key ? (
        <mesh position={[0, 0.08, zFace + 0.014]}>
          <boxGeometry args={[0.27, 0.085, 0.006]} />
          <meshLambertMaterial
            ref={card}
            color={palette.card[key]}
            emissive={palette.card[key]}
            emissiveIntensity={key === "crit" ? 0.35 : 0}
          />
        </mesh>
      ) : null}
    </group>
  );
}

function Cabinets({
  cells,
  az,
  hovered,
  opening,
  setHovered,
  onOpen,
  invalidateRef,
  onReady,
}: {
  cells: SurfaceCell[];
  az: React.MutableRefObject<{ cur: number; target: number }>;
  hovered: number | null;
  opening: number | null;
  setHovered: (h: Hover | null) => void;
  onOpen: (index: number) => void;
  invalidateRef: React.MutableRefObject<() => void>;
  onReady: () => void;
}) {
  const invalidate = useThree((s) => s.invalidate);
  const camera = useThree((s) => s.camera) as OrthographicCamera;
  const size = useThree((s) => s.size);
  invalidateRef.current = invalidate;

  const reduced = useMemo(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches, []);
  const palette = usePalette();
  const count = Math.max(1, Math.ceil(cells.length / PER_CABINET));
  const height = PLINTH + PER_CABINET * H + CAP;
  const center = height / 2;

  const placeCamera = (theta: number) => {
    const r = 40;
    camera.position.set(r * Math.cos(ELEV) * Math.sin(theta), center + r * Math.sin(ELEV), r * Math.cos(ELEV) * Math.cos(theta));
    camera.lookAt(0, center, 0);
    camera.updateMatrixWorld();
  };

  // Enquadra o conjunto (com a gaveta puxada pelo hover) em qualquer azimute dentro de ±20°.
  useEffect(() => {
    const half = (count * (W + GAP) - GAP) / 2;
    const box = new Box3(new Vector3(-half, 0, -D / 2), new Vector3(half, height, D / 2 + FRONT_T + OPEN_HOVER * TRAVEL));
    const corners = [0, 1, 2, 3, 4, 5, 6, 7].map(
      (i) =>
        new Vector3(
          i & 1 ? box.max.x : box.min.x,
          i & 2 ? box.max.y : box.min.y,
          i & 4 ? box.max.z : box.min.z,
        ),
    );
    let maxX = 0;
    let maxY = 0;
    const v = new Vector3();
    for (const a of [-AZ_RANGE, 0, AZ_RANGE]) {
      placeCamera(AZ_BASE + a);
      for (const c of corners) {
        v.copy(c).applyMatrix4(camera.matrixWorldInverse);
        maxX = Math.max(maxX, Math.abs(v.x));
        maxY = Math.max(maxY, Math.abs(v.y));
      }
    }
    camera.zoom = Math.min(size.width / (2 * maxX * 1.12), size.height / (2 * maxY * 1.18));
    camera.updateProjectionMatrix();
    invalidate();
    // placeCamera só depende de camera/center, já listados.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camera, size.width, size.height, count, height, center, invalidate]);

  const reported = useRef(false);
  useFrame((_, dt) => {
    const a = az.current;
    a.cur = reduced ? a.target : MathUtils.damp(a.cur, a.target, 10, Math.min(dt, 0.1));
    if (Math.abs(a.cur - a.target) > 1e-4) invalidate();
    else a.cur = a.target;
    placeCamera(AZ_BASE + a.cur);
    if (!reported.current) {
      reported.current = true;
      onReady();
    }
  });

  const onHover = (e: ThreeEvent<PointerEvent>, index: number) => {
    e.stopPropagation();
    setHovered({ index, x: e.nativeEvent.offsetX, y: e.nativeEvent.offsetY });
  };
  const onLeave = () => setHovered(null);

  return (
    <>
      <ambientLight intensity={0.62} />
      <directionalLight position={[-4, 10, 9]} intensity={1.05} />
      {Array.from({ length: count }, (_, k) => (
        <group key={k} position={[cabinetX(k, count), 0, 0]}>
          <mesh position={[0, PLINTH / 2, -0.04]}>
            <boxGeometry args={[W - 0.08, PLINTH, D - 0.08]} />
            <meshLambertMaterial color={palette.inner} />
          </mesh>
          <mesh position={[0, PLINTH + (PER_CABINET * H + CAP) / 2, 0]}>
            <boxGeometry args={[W, PER_CABINET * H + CAP, D]} />
            <meshLambertMaterial color={palette.shell} />
          </mesh>
          {Array.from({ length: PER_CABINET }, (_, slot) => {
            const index = k * PER_CABINET + slot;
            return (
              <group key={slot} position={[0, slotY(slot), 0]}>
                <Drawer
                  index={index}
                  cell={cells[index]}
                  palette={palette}
                  hovered={hovered === index}
                  opening={opening === index}
                  reduced={reduced}
                  onHover={onHover}
                  onLeave={onLeave}
                  onOpen={onOpen}
                />
              </group>
            );
          })}
        </group>
      ))}
    </>
  );
}

export function SurfaceMapScene({ cells, onReady, onLost }: { cells: SurfaceCell[] } & SceneHandle) {
  const router = useRouter();
  const az = useRef({ cur: 0, target: 0 });
  const drag = useRef<{ x: number; start: number } | null>(null);
  const dragged = useRef(false);
  const invalidateRef = useRef<() => void>(() => {});
  const [hover, setHover] = useState<Hover | null>(null);
  const [opening, setOpening] = useState<number | null>(null);
  const shown = cells.slice(0, MAX_DRAWERS);
  const cell = hover ? shown[hover.index] : undefined;

  useEffect(() => {
    if (cell) router.prefetch(`/assets/${cell.id}` as Route);
  }, [cell, router]);

  const onOpen = (index: number) => {
    const target = shown[index];
    if (dragged.current || !target || opening !== null) return;
    setOpening(index);
    invalidateRef.current();
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.setTimeout(() => router.push(`/assets/${target.id}` as Route), reduced ? 0 : NAV_DELAY_MS);
  };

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
        <Cabinets
          cells={shown}
          az={az}
          hovered={hover?.index ?? null}
          opening={opening}
          setHovered={setHover}
          onOpen={onOpen}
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
          <p className="mt-1 font-mono text-micro text-alabaster-400">Clique para abrir</p>
        </div>
      ) : null}
    </div>
  );
}
