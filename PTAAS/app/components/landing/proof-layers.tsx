"use client";

import { useEffect, useId, useRef } from "react";
import { useReducedSafe } from "@/components/landing/motion-kit";
import "./proof-layers.css";

type Pose = { x: number; y: number; z: number; rx: number; ry: number; rz: number; o?: number; fog?: number };
type BeatDef = { at: number; play: (alive: () => boolean) => Promise<void>; reset: () => void };
type Beat = BeatDef & { on: boolean; gen: number };

const SMOOTH = "cubic-bezier(.22,1,.36,1)";
const MASK = "#····";

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const seg = (p: number, a: number, b: number) => clamp((p - a) / (b - a));
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const out3 = (t: number) => 1 - Math.pow(1 - t, 3);
const rowsLabel = (n: number) => n + (n === 1 ? " linha" : " linhas");

/* Posição contínua da cena, 0..4: entra o 01, o 02, o 03, e tudo vira o arquivo. */
const stagePos = (p: number) =>
  ease(seg(p, -0.3, -0.02)) + ease(seg(p, 0.22, 0.32)) + ease(seg(p, 0.44, 0.54)) + ease(seg(p, 0.66, 0.78));

const ENTRY: Pose = { x: 560, y: 30, z: 160, rx: 6, ry: -80, rz: 5, o: 0 };
const FILE_FROM: Pose = { x: -20, y: -420, z: 260, rx: -60, ry: -16, rz: -12, o: 0 };
const FILE_TO: Pose = { x: 0, y: 6, z: 6, rx: 10, ry: -16, rz: 0, o: 1 };
const collapsePose = (i: number): Pose => {
  const k = 3 - i;
  return { x: -8 * k, y: -27 * k, z: -18 * k, rx: 10, ry: -16, rz: 0, fog: 0.08 * k };
};

function mix(a: Pose, b: Pose, t: number): Pose {
  return {
    x: lerp(a.x, b.x, t),
    y: lerp(a.y, b.y, t),
    z: lerp(a.z, b.z, t),
    rx: lerp(a.rx, b.rx, t),
    ry: lerp(a.ry, b.ry, t),
    rz: lerp(a.rz, b.rz, t),
    o: lerp(a.o ?? 1, b.o ?? 1, t),
    fog: lerp(a.fog ?? 0, b.fog ?? 0, t),
  };
}

function apply(el: HTMLElement, p: Pose) {
  el.style.transform = `translate3d(${p.x}px,${p.y}px,${p.z}px) rotateX(${p.rx}deg) rotateY(${p.ry}deg) rotateZ(${p.rz}deg)`;
  el.style.setProperty("--o", (p.o ?? 1).toFixed(3));
  el.style.setProperty("--fog", (p.fog ?? 0).toFixed(3));
}

/**
 * PROVA_EM_CAMADAS: os quatro registros de uma execução (posse, pedido,
 * resposta, selo) empilhados em 3D CSS e presos ao scroll. A posição segue o
 * scroll com inércia; o conteúdo de cada laje dispara ao cruzar o seu marco e
 * desfaz-se ao voltar. Movimento reduzido: estado final, sem fixação.
 */
export function ProofLayers() {
  const reduced = useReducedSafe();
  return <ProofLayersInner key={String(reduced)} reduced={reduced} />;
}

function ProofLayersInner({ reduced }: { reduced: boolean }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const pathId = `pl-seal-path-${uid}`;
  const inkId = `pl-ink-${uid}`;

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    let dead = false;

    const $ = <T extends Element = HTMLElement>(s: string, r: ParentNode = root) => r.querySelector(s) as T;
    const $$ = (s: string, r: ParentNode = root) => [...r.querySelectorAll<HTMLElement>(s)];

    const panel = $(".pl-panel");
    const stage = $("[data-stage]");
    const rig = $("[data-rig]");
    const impactEl = $("[data-impact]");
    const shadow = $("[data-shadow]");
    const slabs = $$("[data-card]");
    const file = $("[data-file]");
    const tabs = $$("[data-tab]");
    const recs = $$(".pl-rec");
    const recList = $("[data-recs]");
    const countEl = $("[data-count]");
    const progress = $("[data-progress]");
    const rootStyle = getComputedStyle(root);
    const red = rootStyle.getPropertyValue("--pl-red").trim();
    const slabRed = rootStyle.getPropertyValue("--pl-slab-red").trim();

    const wait = (ms: number) =>
      reduced ? Promise.resolve() : new Promise<void>((r) => window.setTimeout(r, ms));
    const nextFrame = () => new Promise<number>((r) => requestAnimationFrame(r));

    async function type(el: HTMLElement, text: string, alive: () => boolean, cps = 80) {
      if (reduced) {
        el.textContent = text;
        return alive();
      }
      el.classList.add("typing");
      for (let i = 1; i <= text.length; i++) {
        if (!alive()) {
          el.classList.remove("typing");
          return false;
        }
        el.textContent = text.slice(0, i);
        await wait((1000 / cps) * (text[i - 1] === " " ? 1.8 : 1) * (0.7 + Math.random() * 0.6));
      }
      el.classList.remove("typing");
      return alive();
    }

    async function scramble(el: HTMLElement, final: string, alive: () => boolean, dur = 700, pool = "0123456789abcdef") {
      if (reduced) {
        el.textContent = final;
        return alive();
      }
      const t0 = performance.now();
      for (;;) {
        if (!alive()) return false;
        const t = clamp((performance.now() - t0) / dur);
        const settled = Math.floor(t * final.length);
        el.textContent = [...final]
          .map((c, i) => (i < settled || c === " " || c === "…" ? c : pool[(Math.random() * pool.length) | 0]))
          .join("");
        if (t >= 1) break;
        await nextFrame();
      }
      el.textContent = final;
      return alive();
    }

    const stopAnims = (el: Element) => el.getAnimations({ subtree: true }).forEach((a) => a.cancel());
    const clearTyping = (el: Element) => $$(".typing", el).forEach((e) => e.classList.remove("typing"));

    function setChip(chip: HTMLElement, text: string, state?: string) {
      chip.textContent = text;
      chip.className = "pl-chip" + (state ? " " + state : "");
    }

    /* ---------- trilho de registros ---------- */
    const recState = ["pending", "pending", "pending", "pending"];
    function setRec(i: number, state: "pending" | "active" | "done") {
      recState[i] = state;
      const el = recs[i];
      if (!el) return;
      el.classList.remove("is-pending", "is-active", "is-done");
      el.classList.add("is-" + state);
      const h = $(".pl-rec-hash", el);
      h.textContent = state === "done" ? (h.dataset.h ?? "") : MASK;
      const done = recState.filter((s) => s === "done").length;
      const reached = recState.filter((s) => s !== "pending").length;
      recList.style.setProperty("--fill", String(clamp((done - 1) / 3)));
      countEl.textContent = String(reached).padStart(2, "0");
    }

    /* ---------- poses: em telas estreitas a pilha abre menos para os lados ---------- */
    let FX = 40;
    let SX = 60;
    const front = (): Pose => ({ x: FX, y: 8, z: 0, rx: 9, ry: -24, rz: 0 });
    const stackPose = (d: number): Pose => ({
      x: FX - SX * d,
      y: 8 - 46 * d,
      z: -130 * d,
      rx: 9,
      ry: -24 + 5 * d,
      rz: 0,
      fog: Math.min(0.7, d * 0.3),
    });
    const entryFirst = (): Pose => ({ x: FX, y: 300, z: -60, rx: 80, ry: -24, rz: 0, o: 0 });

    let lastTab = -1;
    function render(p: number) {
      const sp = stagePos(p);
      const c = clamp(sp - 3);

      slabs.forEach((el, i) => {
        let pose = sp < i + 1 ? mix(i === 0 ? entryFirst() : ENTRY, front(), clamp(sp - i)) : stackPose(Math.min(sp - (i + 1), 2 - i));
        if (c > 0) pose = mix(pose, collapsePose(i), ease(clamp(c / 0.65)));
        apply(el, pose);
      });
      // as camadas alinham-se primeiro; o arquivo cai por cima já opaco
      const fc = clamp((c - 0.35) / 0.65);
      const fp = mix(FILE_FROM, FILE_TO, out3(fc));
      fp.o = clamp(fc * 5);
      apply(file, fp);

      shadow.style.setProperty("--sh", clamp(sp).toFixed(3));
      progress.style.transform = `scaleX(${clamp(p).toFixed(4)})`;

      const tab = sp < 1.5 ? 0 : sp < 2.5 ? 1 : sp < 3.5 ? 2 : 3;
      if (tab !== lastTab) {
        tabs.forEach((t, i) => {
          t.classList.toggle("is-on", i === tab);
          t.classList.toggle("is-done", i < tab);
        });
        lastTab = tab;
      }
    }

    /* ---------- marcos (conteúdo) ---------- */
    const [c0, c1, c2] = slabs as [HTMLElement, HTMLElement, HTMLElement];

    function revealHash(card: HTMLElement) {
      const h = $("[data-hash]", card);
      h.textContent = h.dataset.hash ?? "";
      h.classList.add("is-set");
    }
    function hideHash(card: HTMLElement) {
      const h = $("[data-hash]", card);
      h.textContent = MASK;
      h.classList.remove("is-set");
    }

    function stamp() {
      const seal = $<SVGElement>("[data-seal]", file);
      if (reduced) {
        seal.style.opacity = "1";
        seal.style.transform = "rotate(-12deg)";
        return;
      }
      seal.animate(
        [
          { transform: "scale(2.8) rotate(-34deg)", opacity: 0, filter: "blur(8px)" },
          { transform: "scale(.9) rotate(-11deg)", opacity: 1, filter: "blur(0)", offset: 0.5 },
          { transform: "scale(1.05) rotate(-12deg)", opacity: 1, filter: "blur(0)", offset: 0.72 },
          { transform: "scale(1) rotate(-12deg)", opacity: 1, filter: "blur(0)" },
        ],
        { duration: 640, easing: "cubic-bezier(.3,.6,.2,1)", fill: "forwards" },
      );
      $("[data-splash]", file).animate(
        [
          { transform: "scale(.9)", opacity: 0 },
          { transform: "scale(.95)", opacity: 0.55, offset: 0.01 },
          { transform: "scale(1.9)", opacity: 0 },
        ],
        { duration: 700, delay: 320, easing: "cubic-bezier(.1,.7,.2,1)", fill: "backwards" },
      );
      impactEl.animate(
        [
          { transform: "translate3d(0,0,0)" },
          { transform: "translate3d(0,6px,-34px)", offset: 0.3 },
          { transform: "translate3d(-2px,-1px,6px)", offset: 0.55 },
          { transform: "translate3d(1px,0,-2px)", offset: 0.75 },
          { transform: "translate3d(0,0,0)" },
        ],
        { duration: 520, delay: 300, easing: "cubic-bezier(.2,.7,.3,1)" },
      );
    }

    function chainPulse() {
      if (reduced) return;
      const ring = `color-mix(in srgb, ${red} 18%, transparent)`;
      const none = `color-mix(in srgb, ${red} 0%, transparent)`;
      recs.forEach((r, i) => {
        [$(".pl-rec-link", r), $(".pl-node", r)].forEach((el) => {
          const base = getComputedStyle(el).color;
          el.animate(
            [
              { color: base, boxShadow: `0 0 0 0 ${none}` },
              { color: red, boxShadow: `0 0 0 6px ${ring}` },
              { color: base, boxShadow: `0 0 0 0 ${none}` },
            ],
            { duration: 800, delay: 380 + (3 - i) * 110, easing: SMOOTH },
          );
        });
      });
    }

    const beats: Beat[] = ([
      {
        // 01 · POSSE
        at: 0,
        async play(alive) {
          setRec(0, "active");
          setChip($("[data-chip]", c0), "consultando", "is-busy");
          if (!(await type($('[data-l="cmd"]', c0), "$ dig +short TXT _profanus.loja.exemplo.com.br", alive, 90))) return;
          await wait(180);
          if (!alive()) return;
          if (!reduced)
            $("[data-scan]", c0).animate(
              [
                { transform: "translateY(0)", opacity: 1 },
                { transform: "translateY(300px)", opacity: 1 },
              ],
              { duration: 650, easing: "cubic-bezier(.5,0,.3,1)" },
            );
          await wait(260);
          if (!(await type($('[data-l="out"]', c0), '"profanus-verify=7c1e4b90d2" ✓ confere', alive, 110))) return;
          await wait(160);
          if (!alive()) return;
          setChip($("[data-chip]", c0), "domínio verificado", "is-ok");
          revealHash(c0);
          setRec(0, "done");
        },
        reset() {
          stopAnims(c0);
          $('[data-l="cmd"]', c0).textContent = "";
          $('[data-l="out"]', c0).textContent = "";
          clearTyping(c0);
          setChip($("[data-chip]", c0), "aguardando");
          hideHash(c0);
          setRec(0, "pending");
        },
      },
      {
        // 02 · PEDIDO
        at: 0.285,
        async play(alive) {
          setRec(1, "active");
          setChip($("[data-chip]", c1), "enviando", "is-busy");
          const lines = [
            ["a", "Host: loja.exemplo.com.br"],
            ["b", "Cookie: sessão do tenant A (t_a04)"],
            ["c", "X-Profanus-Run: r_8812"],
          ] as const;
          for (const [k, t] of lines) if (!(await type($(`[data-l="${k}"]`, c1), t, alive, 120))) return;
          await wait(140);
          if (!alive()) return;
          const id = $("[data-id]", c1);
          if (!(await scramble(id, "t_b81", alive, 380, "abcdef0123456789_{}"))) return;
          id.classList.add("is-swapped");
          setChip($("[data-chip]", c1), "leitura · 2 req/s", "is-ok");
          revealHash(c1);
          setRec(1, "done");
        },
        reset() {
          ["a", "b", "c"].forEach((k) => ($(`[data-l="${k}"]`, c1).textContent = ""));
          clearTyping(c1);
          const id = $("[data-id]", c1);
          id.textContent = "{id}";
          id.classList.remove("is-swapped");
          setChip($("[data-chip]", c1), "aguardando");
          hideHash(c1);
          setRec(1, "pending");
        },
      },
      {
        // 03 · RESPOSTA
        at: 0.505,
        async play(alive) {
          setRec(2, "active");
          setChip($("[data-chip]", c2), "recebendo", "is-busy");
          $("[data-ms]", c2).textContent = "412 ms";
          const rows = $$("[data-row]", c2);
          const count = $("[data-rows]", c2);
          for (let i = 0; i < rows.length; i++) {
            if (!alive()) return;
            rows[i]!.classList.add("is-in");
            if (i < 3) count.textContent = rowsLabel(i + 1);
            else
              for (let n = 4; n <= 14; n++) {
                if (!alive()) return;
                count.textContent = rowsLabel(n);
                await wait(22);
              }
            await wait(120);
          }
          if (!alive()) return;
          if (!reduced) {
            const hot = (pct: number) => `color-mix(in srgb, ${slabRed} ${pct}%, transparent)`;
            $("[data-face]", c2).animate(
              [
                { boxShadow: `inset 0 0 0 1px ${hot(0)}, 0 0 0 ${hot(0)}` },
                { boxShadow: `inset 0 0 0 2px ${hot(100)}, 0 0 60px ${hot(45)}`, offset: 0.25 },
                { boxShadow: `inset 0 0 0 1px ${hot(60)}, 0 0 0 ${hot(0)}` },
              ],
              { duration: 900, easing: SMOOTH, fill: "forwards" },
            );
          }
          if (!(await type($('[data-l="alert"]', c2), "▲ dados do tenant B com a sessão do A", alive, 110))) return;
          setChip($("[data-chip]", c2), "achado confirmado", "is-bad");
          revealHash(c2);
          setRec(2, "done");
        },
        reset() {
          stopAnims(c2);
          $$("[data-row]", c2).forEach((r) => r.classList.remove("is-in"));
          $("[data-rows]", c2).textContent = rowsLabel(0);
          $("[data-ms]", c2).textContent = "— ms";
          $('[data-l="alert"]', c2).textContent = "";
          clearTyping(c2);
          setChip($("[data-chip]", c2), "aguardando");
          hideHash(c2);
          setRec(2, "pending");
        },
      },
      {
        // 04 · SELO
        at: 0.8,
        async play(alive) {
          setRec(3, "active");
          if (!(await scramble($("[data-sha]", file), "9f2c41e0b7d3…5a8e01a", alive, 900))) return;
          await wait(120);
          if (!alive()) return;
          stamp();
          setRec(3, "done");
          chainPulse();
        },
        reset() {
          stopAnims(file);
          stopAnims(impactEl);
          $("[data-sha]", file).textContent = "calculando…";
          $<SVGElement>("[data-seal]", file).style.opacity = "";
          setRec(3, "pending");
        },
      },
    ] satisfies BeatDef[]).map((b) => ({ ...b, on: false, gen: 0 }));

    function runBeats(p: number) {
      for (const b of beats) {
        if (!b.on && p >= b.at) {
          b.on = true;
          const g = ++b.gen;
          void b.play(() => !dead && b.on && b.gen === g);
        } else if (b.on && p < b.at - 0.02) {
          b.on = false;
          b.gen++;
          b.reset();
        }
      }
    }

    /* ---------- laço ---------- */
    let target = -0.35;
    let cur = -0.35;
    let last = performance.now();
    let raf = 0;
    let mx = 0;
    let my = 0;
    let tmx = 0;
    let tmy = 0;
    let scale = 1;

    function measure() {
      const r = root!.getBoundingClientRect();
      const top = parseFloat(getComputedStyle(panel).top) || 0;
      const len = root!.offsetHeight - panel.offsetHeight;
      target = clamp((top - r.top) / len, -0.35, 1);
    }
    function resize() {
      const w = stage.clientWidth;
      const h = stage.clientHeight;
      const narrow = w < 620;
      FX = narrow ? 12 : 40;
      SX = narrow ? 22 : 60;
      scale = narrow ? clamp(Math.min(w / 430, h / 420), 0.55, 1) : clamp(Math.min(w / 780, h / 470), 0.5, 1.08);
    }

    function frame(now: number) {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      measure();
      cur += (target - cur) * (1 - Math.exp(-dt * 7));
      if (Math.abs(target - cur) < 1e-4) cur = target;
      mx += (tmx - mx) * (1 - Math.exp(-dt * 5));
      my += (tmy - my) * (1 - Math.exp(-dt * 5));
      rig.style.transform = `scale(${scale}) rotateX(${my}deg) rotateY(${mx}deg)`;
      render(cur);
      runBeats(cur);
      raf = requestAnimationFrame(frame);
    }

    /* ---------- sem animação: estado final, sem fixação ---------- */
    if (reduced) {
      const fit = () => {
        resize();
        rig.style.transform = `scale(${scale})`;
        render(1);
      };
      fit();
      runBeats(1);
      window.addEventListener("resize", fit);
      return () => {
        dead = true;
        window.removeEventListener("resize", fit);
      };
    }

    const io = new IntersectionObserver(
      ([e]) => {
        if (!e) return;
        if (e.isIntersecting && !raf) {
          last = performance.now();
          raf = requestAnimationFrame(frame);
        } else if (!e.isIntersecting && raf) {
          cancelAnimationFrame(raf);
          raf = 0;
        }
      },
      { rootMargin: "200px 0px" },
    );
    io.observe(root);

    const onMove = (e: PointerEvent) => {
      const r = stage.getBoundingClientRect();
      tmx = ((e.clientX - r.left) / r.width - 0.5) * 9;
      tmy = -((e.clientY - r.top) / r.height - 0.5) * 6;
    };
    const onLeave = () => {
      tmx = 0;
      tmy = 0;
    };
    const tilt = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    if (tilt) {
      stage.addEventListener("pointermove", onMove);
      stage.addEventListener("pointerleave", onLeave);
    }

    window.addEventListener("resize", resize);
    resize();
    measure();
    cur = target;
    render(cur);

    return () => {
      dead = true;
      io.disconnect();
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      stage.removeEventListener("pointermove", onMove);
      stage.removeEventListener("pointerleave", onLeave);
    };
  }, [reduced]);

  return (
    <div ref={rootRef} className={reduced ? "pl-track is-static" : "pl-track"}>
      <div
        className="pl-panel"
        role="group"
        aria-label="Exemplo de execução: posse do domínio verificada, pedido de leitura, resposta com dados de outro tenant e o arquivo F-1042.md selado com hash."
      >
        <div className="pl-bar">
          <span>&gt; PROVA_EM_CAMADAS</span>
          <span className="pl-tabs">
            //<b data-tab="">POSSE</b> · <b data-tab="">PEDIDO</b> · <b data-tab="">RESPOSTA</b> · <b data-tab="">SELO</b>
          </span>
        </div>

        <div className="pl-body">
          <aside className="pl-log">
            <div className="pl-log-head">
              <span>REGISTRO</span>
              <span>
                <b data-count="">00</b>/04
              </span>
            </div>
            <ol className="pl-recs" data-recs="">
              <li aria-hidden="true" className="pl-fill" />
              {RECS.map((r) => (
                <li key={r.n} className="pl-rec is-pending">
                  <span className="pl-node" />
                  <div className="pl-rec-main">
                    <span className="pl-rec-n">{r.n}</span>
                    <span className="pl-rec-name">{r.name}</span>
                    <span className="pl-rec-hash" data-h={r.hash}>
                      {MASK}
                    </span>
                  </div>
                  <div className="pl-rec-sub">{r.sub}</div>
                  <div className="pl-rec-link">{r.link}</div>
                </li>
              ))}
            </ol>
            <p className="pl-log-foot">
              execução r_8812
              <br />
              somente leitura · 2 req/s
            </p>
          </aside>

          <div className="pl-stage" data-stage="" aria-hidden="true">
            <div className="pl-rig" data-rig="">
              <div className="pl-impact" data-impact="">
                <div className="pl-floor" />
                <div className="pl-shadow" data-shadow="" />

                <article className="pl-card pl-slab" data-card="">
                  <div className="pl-face">
                    <header className="pl-c-top">
                      <span>01 · Posse</span>
                      <span>DNS</span>
                    </header>
                    <h4 className="pl-c-title">_profanus TXT</h4>
                    <div className="pl-c-body">
                      <p className="pl-ln is-cmd" data-l="cmd" />
                      <p className="pl-ln" data-l="out" />
                    </div>
                    <footer className="pl-c-foot">
                      <span className="pl-chip" data-chip="">
                        aguardando
                      </span>
                      <span className="pl-c-hash" data-hash="#7c1e · raiz">
                        {MASK}
                      </span>
                    </footer>
                    <i className="pl-scan" data-scan="" />
                    <i className="pl-fog" />
                  </div>
                  <i className="pl-edge-r" />
                  <i className="pl-edge-b" />
                </article>

                <article className="pl-card pl-slab" data-card="">
                  <div className="pl-face">
                    <header className="pl-c-top">
                      <span>02 · Pedido</span>
                      <span>somente leitura</span>
                    </header>
                    <h4 className="pl-c-title">
                      GET /v1/tenants/
                      <span className="pl-idv" data-id="">
                        {"{id}"}
                      </span>
                    </h4>
                    <div className="pl-c-body">
                      <p className="pl-ln" data-l="a" />
                      <p className="pl-ln" data-l="b" />
                      <p className="pl-ln" data-l="c" />
                    </div>
                    <footer className="pl-c-foot">
                      <span className="pl-chip" data-chip="">
                        aguardando
                      </span>
                      <span className="pl-c-hash" data-hash="#a91f ← 7c1e">
                        {MASK}
                      </span>
                    </footer>
                    <i className="pl-fog" />
                  </div>
                  <i className="pl-edge-r" />
                  <i className="pl-edge-b" />
                </article>

                <article className="pl-card pl-slab" data-card="">
                  <div className="pl-face" data-face="">
                    <header className="pl-c-top">
                      <span>03 · Resposta</span>
                      <span data-ms="">— ms</span>
                    </header>
                    <h4 className="pl-c-title">
                      200 OK · <span data-rows="">0 linhas</span>
                    </h4>
                    <div className="pl-c-body">
                      <div className="pl-tbl">
                        <div className="pl-tr is-th">
                          <span>id</span>
                          <span>tenant</span>
                          <span>valor</span>
                        </div>
                        {ROWS.map(([id, v]) => (
                          <div key={id} className="pl-tr" data-row="">
                            <span>{id}</span>
                            <span className="pl-x">t_b81</span>
                            <span>{v}</span>
                          </div>
                        ))}
                        <div className="pl-tr is-more" data-row="">
                          <span>+ 11 linhas</span>
                        </div>
                      </div>
                      <p className="pl-ln is-alert" data-l="alert" />
                    </div>
                    <footer className="pl-c-foot">
                      <span className="pl-chip" data-chip="">
                        aguardando
                      </span>
                      <span className="pl-c-hash" data-hash="#3d02 ← a91f">
                        {MASK}
                      </span>
                    </footer>
                    <i className="pl-fog" />
                  </div>
                  <i className="pl-edge-r" />
                  <i className="pl-edge-b" />
                </article>

                <article className="pl-card pl-file" data-file="">
                  <div className="pl-face">
                    <header className="pl-c-top">
                      <span>04 · Selo</span>
                      <span>markdown</span>
                    </header>
                    <h4 className="pl-c-title">F-1042.md</h4>
                    <div className="pl-c-body">
                      <p className="pl-md is-h">Acesso entre tenants</p>
                      <p className="pl-md">
                        <b>pedido</b>r_8812/req.http
                      </p>
                      <p className="pl-md">
                        <b>resposta</b>r_8812/res.json
                      </p>
                      <p className="pl-md">
                        <b>correção</b>checar o tenant da sessão
                      </p>
                    </div>
                    <footer className="pl-c-foot">
                      <span>sha256</span>
                      <span className="pl-c-hash" data-sha="">
                        calculando…
                      </span>
                    </footer>
                    <i className="pl-splash" data-splash="" />
                    <svg className="pl-seal" data-seal="" viewBox="0 0 120 120">
                      <defs>
                        <path id={pathId} d="M60,60 m-45,0 a45,45 0 1,1 90,0 a45,45 0 1,1 -90,0" />
                        <filter id={inkId} x="-10%" y="-10%" width="120%" height="120%">
                          <feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves={2} seed={4} />
                          <feDisplacementMap in="SourceGraphic" scale={2.4} />
                        </filter>
                      </defs>
                      <g filter={`url(#${inkId})`}>
                        <circle cx="60" cy="60" r="56" fill="none" stroke="currentColor" strokeWidth="2.6" />
                        <circle cx="60" cy="60" r="35" fill="none" stroke="currentColor" strokeWidth="1.2" />
                        <path
                          d="M45 61 l10 10 l21 -23"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="5"
                          strokeLinecap="square"
                        />
                        <text fontSize="8.4" fill="currentColor">
                          <textPath href={`#${pathId}`} textLength="279" lengthAdjust="spacing">
                            PROVA SELADA · F-1042 · PROFANUS ·{" "}
                          </textPath>
                        </text>
                      </g>
                    </svg>
                  </div>
                  <i className="pl-edge-r" />
                  <i className="pl-edge-b" />
                </article>
              </div>
            </div>
          </div>
        </div>
        <div className="pl-progress">
          <i data-progress="" />
        </div>
      </div>
    </div>
  );
}

const RECS = [
  { n: "01", name: "Posse", hash: "#7c1e", sub: "TXT _profanus verificado", link: "raiz do domínio" },
  { n: "02", name: "Pedido", hash: "#a91f", sub: "GET /v1/tenants/{id}", link: "← #7c1e" },
  { n: "03", name: "Resposta", hash: "#3d02", sub: "200 OK · 14 linhas de outro tenant", link: "← #a91f" },
  { n: "04", name: "Selo", hash: "#9f2c", sub: "F-1042.md", link: "← #3d02" },
] as const;

const ROWS = [
  ["f_0921", "R$ 1.240,00"],
  ["f_0922", "R$ 389,90"],
  ["f_0923", "R$ 77,10"],
] as const;
