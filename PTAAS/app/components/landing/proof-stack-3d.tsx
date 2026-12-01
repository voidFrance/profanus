"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Edges } from "@react-three/drei";
import { MathUtils, type CanvasTexture, type Group, type Mesh, type MeshBasicMaterial, type MeshStandardMaterial } from "three";
import type { LineSegments2 } from "three-stdlib";
import type { MotionValue } from "motion/react";
import { makeLabelTexture, type LabelLine } from "@/components/webgl/label-atlas";
import { readToken, type SceneHandle } from "@/components/webgl/webgl-gate";

/**
 * O caderno de prova em 3D: quatro placas (posse, pedido, resposta, selo)
 * montam-se com o scroll e um anel sela a última. frameloop="demand": só
 * desenha quando o scroll ou o ponteiro mudam, e até assentar.
 */

const PLATE = { w: 3.2, h: 2, d: 0.04 } as const;
const CAM_FROM = [4.0, 2.9, 6.1] as const;
const CAM_TO = [0, 0.4, 6.8] as const;
const DAMP = 8;
const TILT = MathUtils.degToRad(4);

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const span = (t: number, a: number, b: number) => clamp01((t - a) / (b - a));
/** Aproxima --ease-inout cubic-bezier(0.77,0,0.175,1). */
const inout = (x: number) => (x < 0.5 ? 8 * x ** 4 : 1 - (-2 * x + 2) ** 4 / 2);

interface Pose {
  posseY: number;
  posseO: number;
  pedidoX: number;
  pedidoO: number;
  respostaX: number;
  respostaO: number;
  seloZ: number;
  seloO: number;
  gap: number;
  ringY: number;
  ringO: number;
  cam: number;
}

function poseAt(t: number): Pose {
  const a = inout(span(t, 0, 0.2));
  const b = inout(span(t, 0.2, 0.45));
  const c = inout(span(t, 0.45, 0.7));
  const d = inout(span(t, 0.7, 0.88));
  const e = inout(span(t, 0.88, 1));
  return {
    // A posse é o passo 1 do texto ao lado: já está no ecrã em t=0, só assenta.
    posseY: MathUtils.lerp(-0.25, 0, a),
    posseO: MathUtils.lerp(0.55, 1, a),
    pedidoX: MathUtils.lerp(2.4, 0, b),
    pedidoO: b,
    respostaX: MathUtils.lerp(-2.4, 0, c),
    respostaO: c,
    seloZ: MathUtils.lerp(0.6, 0, d),
    seloO: d,
    gap: MathUtils.lerp(0.5, 0.06, d),
    ringY: MathUtils.lerp(0.8, 0, e),
    ringO: e,
    cam: inout(clamp01(t)),
  };
}

interface Palette {
  plate: string;
  edge: string;
  text: string;
  muted: string;
  accent: string;
}

function labels(p: Palette, sealed: boolean): LabelLine[][] {
  const head = (s: string) => ({ text: s, color: p.muted, size: 34, weight: 500 });
  const main = (s: string) => ({ text: s, color: p.text, size: 50, weight: 600 });
  const sub = (s: string, color = p.muted) => ({ text: s, color, size: 36, weight: 500 });
  return [
    [head("01 · POSSE"), main("_profanus TXT"), sub("loja.exemplo.com.br · verificado")],
    [head("02 · PEDIDO"), main("GET /v1/tenants/{id}"), sub("Bearer do tenant B")],
    [head("03 · RESPOSTA"), main("200 OK · 14 linhas"), sub("dados do tenant A")],
    [
      head("04 · SELO"),
      main("F-1042.md"),
      sub("sha256 6f02…d036", sealed ? p.accent : p.muted),
      { text: "pedido   GET /v1/tenants/ten_99281a/ledger", color: p.muted, size: 26, weight: 400 },
      { text: "resposta 200 OK · balance_brl 48210.50", color: p.muted, size: 26, weight: 400 },
      { text: "correcao escopo por orgId + RLS", color: p.muted, size: 26, weight: 400 },
    ],
  ];
}

function Plate({
  index,
  tex,
  palette,
  plateRef,
  matRef,
  labelRef,
  edgeRef,
}: {
  index: number;
  tex: CanvasTexture | null;
  palette: Palette;
  plateRef: (m: Group | null) => void;
  matRef: (m: MeshStandardMaterial | null) => void;
  labelRef: (m: MeshBasicMaterial | null) => void;
  edgeRef: (m: LineSegments2 | null) => void;
}) {
  return (
    <group ref={plateRef} name={`plate-${index}`}>
      <mesh>
        <boxGeometry args={[PLATE.w, PLATE.h, PLATE.d]} />
        <meshStandardMaterial ref={matRef} color={palette.plate} roughness={0.85} metalness={0} transparent />
        <Edges ref={edgeRef} threshold={15} color={palette.edge} transparent />
      </mesh>
      {tex ? (
        <mesh position={[0, 0, PLATE.d / 2 + 0.002]}>
          <planeGeometry args={[PLATE.w, PLATE.h]} />
          <meshBasicMaterial ref={labelRef} map={tex} transparent toneMapped={false} depthWrite={false} />
        </mesh>
      ) : null}
    </group>
  );
}

function Scene({ progress, reduced, onReady }: { progress: MotionValue<number>; reduced: boolean; onReady: () => void }) {
  const invalidate = useThree((s) => s.invalidate);
  const camera = useThree((s) => s.camera);

  const palette = useMemo<Palette>(
    () => ({
      plate: readToken("--color-void-850", "#171414"),
      edge: readToken("--color-void-600", "#463d3c"),
      text: readToken("--color-alabaster-100", "#f4f3ee"),
      muted: readToken("--color-alabaster-400", "#8e8e98"),
      accent: readToken("--color-ember", "#e0241f"),
    }),
    [],
  );

  const [tex, setTex] = useState<{ open: CanvasTexture[]; sealed: CanvasTexture } | null>(null);
  useEffect(() => {
    let alive = true;
    let made: CanvasTexture[] = [];
    void document.fonts.ready.then(() => {
      if (!alive) return;
      const open = labels(palette, false).map((l) => makeLabelTexture(l, PLATE.w / PLATE.h));
      const sealed = makeLabelTexture(labels(palette, true)[3] as LabelLine[], PLATE.w / PLATE.h);
      made = [...open, sealed];
      setTex({ open, sealed });
      invalidate();
    });
    return () => {
      alive = false;
      for (const t of made) t.dispose();
    };
  }, [palette, invalidate]);

  useEffect(() => progress.on("change", () => invalidate()), [progress, invalidate]);

  const tilt = useRef({ x: 0, y: 0 });
  useEffect(() => {
    if (reduced || !window.matchMedia("(pointer: fine)").matches) return;
    const move = (e: PointerEvent) => {
      tilt.current.x = (e.clientY / window.innerHeight - 0.5) * 2 * TILT;
      tilt.current.y = (e.clientX / window.innerWidth - 0.5) * 2 * TILT;
      invalidate();
    };
    window.addEventListener("pointermove", move, { passive: true });
    return () => window.removeEventListener("pointermove", move);
  }, [reduced, invalidate]);

  const root = useRef<Group>(null);
  const plates = useRef<(Group | null)[]>([]);
  const mats = useRef<(MeshStandardMaterial | null)[]>([]);
  const labelMats = useRef<(MeshBasicMaterial | null)[]>([]);
  const edges = useRef<(LineSegments2 | null)[]>([]);
  const ring = useRef<Group>(null);
  const pose = useRef<Pose | null>(null);
  const reported = useRef(false);
  const sealedShown = useRef(false);

  useFrame((_, dt) => {
    const target = poseAt(reduced ? 1 : progress.get());
    const cur = pose.current ?? target;
    let moving = false;
    const next = { ...cur };
    for (const k of Object.keys(target) as (keyof Pose)[]) {
      const v = reduced || !pose.current ? target[k] : MathUtils.damp(cur[k], target[k], DAMP, Math.min(dt, 0.1));
      if (Math.abs(v - target[k]) > 1e-3) moving = true;
      next[k] = v;
    }
    pose.current = next;
    const p = next;

    // pilha: posse atrás, selo à frente; as de trás espreitam por cima
    const zs = [-1.5, -0.5, 0.5, 1.5].map((i) => i * p.gap);
    const poses: [number, number, number, number][] = [
      [0, p.posseY + 0.66, zs[0] as number, p.posseO],
      [p.pedidoX, 0.44, zs[1] as number, p.pedidoO],
      [p.respostaX, 0.22, zs[2] as number, p.respostaO],
      [0, 0, (zs[3] as number) + p.seloZ, p.seloO],
    ];
    poses.forEach(([x, y, z, o], i) => {
      const g = plates.current[i];
      if (g) {
        g.position.set(x, y, z);
        g.visible = o > 0.005;
      }
      // Placa a meio do fade não escreve profundidade: senão oculta as que estão atrás dela.
      const m = mats.current[i];
      if (m) {
        m.opacity = o;
        m.depthWrite = o > 0.99;
      }
      const l = labelMats.current[i];
      if (l) l.opacity = o;
      const e = edges.current[i];
      if (e) e.material.opacity = o;
    });

    const frontZ = (zs[3] as number) + p.seloZ;
    if (ring.current) {
      ring.current.position.set(1.04, -0.24 + p.ringY, frontZ + 0.06);
      ring.current.visible = p.ringO > 0.005;
    }
    ring.current?.children.forEach((c) => {
      const m = (c as Mesh).material as MeshStandardMaterial | undefined;
      if (m) m.opacity = p.ringO;
    });

    const sealed = p.ringO > 0.95;
    if (tex && sealed !== sealedShown.current) {
      sealedShown.current = sealed;
      const l = labelMats.current[3];
      if (l) {
        l.map = sealed ? tex.sealed : (tex.open[3] as CanvasTexture);
        l.needsUpdate = true;
      }
    }

    camera.position.set(
      MathUtils.lerp(CAM_FROM[0], CAM_TO[0], p.cam),
      MathUtils.lerp(CAM_FROM[1], CAM_TO[1], p.cam),
      MathUtils.lerp(CAM_FROM[2], CAM_TO[2], p.cam),
    );
    camera.lookAt(0, 0.1, 0);

    if (root.current) {
      const r = root.current.rotation;
      const tx = reduced ? 0 : tilt.current.x;
      const ty = reduced ? 0 : tilt.current.y;
      r.x = MathUtils.damp(r.x, tx, 6, Math.min(dt, 0.1));
      r.y = MathUtils.damp(r.y, ty, 6, Math.min(dt, 0.1));
      if (Math.abs(r.x - tx) > 1e-4 || Math.abs(r.y - ty) > 1e-4) moving = true;
    }

    if (moving) invalidate();
    if (tex && !reported.current) {
      reported.current = true;
      onReady();
    }
  });

  return (
    <>
      <ambientLight color={palette.text} intensity={0.35} />
      <directionalLight position={[-3, 5, 4]} intensity={0.9} />
      <group ref={root}>
        {[0, 1, 2, 3].map((i) => (
          <Plate
            key={i}
            index={i}
            tex={tex ? (tex.open[i] as CanvasTexture) : null}
            palette={palette}
            plateRef={(m) => {
              plates.current[i] = m;
            }}
            matRef={(m) => {
              mats.current[i] = m;
            }}
            labelRef={(m) => {
              labelMats.current[i] = m;
            }}
            edgeRef={(m) => {
              edges.current[i] = m;
            }}
          />
        ))}
        <group ref={ring}>
          <mesh>
            <torusGeometry args={[0.34, 0.016, 16, 96]} />
            <meshStandardMaterial color={palette.accent} roughness={0.85} metalness={0} transparent />
          </mesh>
          <mesh position={[-0.09, -0.032, 0]} rotation={[0, 0, MathUtils.degToRad(-41)]}>
            <boxGeometry args={[0.17, 0.03, 0.014]} />
            <meshStandardMaterial color={palette.accent} roughness={0.85} metalness={0} transparent />
          </mesh>
          <mesh position={[0.07, 0, 0]} rotation={[0, 0, MathUtils.degToRad(41)]}>
            <boxGeometry args={[0.28, 0.03, 0.014]} />
            <meshStandardMaterial color={palette.accent} roughness={0.85} metalness={0} transparent />
          </mesh>
        </group>
      </group>
    </>
  );
}

export function ProofStack3D({
  progress,
  reduced,
  onReady,
  onLost,
}: { progress: MotionValue<number>; reduced: boolean } & SceneHandle) {
  return (
    <Canvas
      frameloop="demand"
      dpr={[1, 1.5]}
      camera={{ fov: 28, position: [...CAM_FROM], near: 0.1, far: 50 }}
      gl={{ antialias: true, alpha: true, powerPreference: "low-power" }}
      onCreated={({ gl }) => {
        gl.domElement.addEventListener("webglcontextlost", (e) => {
          e.preventDefault();
          onLost();
        });
      }}
    >
      <Scene progress={progress} reduced={reduced} onReady={onReady} />
    </Canvas>
  );
}
