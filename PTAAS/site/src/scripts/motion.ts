import Lenis from "lenis";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

gsap.registerPlugin(ScrollTrigger);

let activeLenis: Lenis | null = null;
let cleanupFns: Array<() => void> = [];

function destroyAll() {
  cleanupFns.forEach((fn) => fn());
  cleanupFns = [];
  ScrollTrigger.getAll().forEach((st) => st.kill());
  if (activeLenis) {
    activeLenis.destroy();
    activeLenis = null;
  }
}

export function initProfanusMotion() {
  destroyAll();
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;

  // 1. Lenis smooth scroll acoplado ao ticker do GSAP
  if (!reduced) {
    const lenis = new Lenis({
      duration: 1.0,
      easing: (t: number) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true,
      touchMultiplier: 1.2,
    });
    activeLenis = lenis;
    lenis.on("scroll", ScrollTrigger.update);

    const tick = (time: number) => lenis.raf(time * 1000);
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);
    cleanupFns.push(() => gsap.ticker.remove(tick));

    const onAnchor = (e: Event) => {
      const target = (e.target as Element | null)?.closest(
        'a[href^="#"], a[href^="/#"]',
      ) as HTMLAnchorElement | null;
      if (!target?.hash || target.hash === "#") return;
      const el = document.querySelector(target.hash);
      if (!el) return;
      e.preventDefault();
      lenis.scrollTo(el as HTMLElement, { offset: -72, duration: 0.9 });
      history.pushState(null, "", target.hash);
    };
    document.addEventListener("click", onAnchor);
    cleanupFns.push(() => document.removeEventListener("click", onAnchor));
  }

  // 2. Header + Scroll Progress Rail
  const nav = document.querySelector<HTMLElement>(".pf-nav");
  const rail = document.querySelector<HTMLElement>("[data-scroll-progress]");
  const onScroll = () => {
    if (nav) nav.dataset.scrolled = window.scrollY > 20 ? "true" : "false";
    if (rail) {
      const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const p = Math.min(1, Math.max(0, window.scrollY / max));
      rail.style.transform = `scaleX(${p})`;
    }
  };
  onScroll();
  window.addEventListener("scroll", onScroll, { passive: true });
  cleanupFns.push(() => window.removeEventListener("scroll", onScroll));

  // 3. Efeitos ópticos (spotlight + cursor + faísca)
  if (finePointer) initOpticalSpotlights();
  if (finePointer && !reduced) initSmoothCursor();
  if (!reduced) initClickSpark();

  // 4. Word Rotate + Marquee + Billing Toggle
  initWordRotate(reduced);
  initVelocityMarquee(reduced);
  initBillingToggle(reduced);

  if (reduced) return;

  // 5. Coreografia inicial do Hero (uma vez)
  const heroTargets = document.querySelectorAll("[data-hero-enter]");
  if (heroTargets.length) {
    gsap.fromTo(
      heroTargets,
      { opacity: 0, y: 20, clipPath: "inset(0 0 12% 0)" },
      {
        opacity: 1,
        y: 0,
        clipPath: "inset(0 0 0% 0)",
        duration: 0.72,
        ease: "power3.out",
        stagger: 0.06,
        clearProps: "clipPath,transform",
      },
    );
  }

  // 6. Bento + Relatório + Barra de progresso do processo
  const bentoCards = document.querySelectorAll("[data-bento-card]");
  if (bentoCards.length) {
    gsap.fromTo(
      bentoCards,
      { opacity: 0, y: 18 },
      {
        opacity: 1,
        y: 0,
        duration: 0.6,
        ease: "power3.out",
        stagger: 0.07,
        clearProps: "transform",
        scrollTrigger: { trigger: "[data-bento-grid]", start: "top 84%", once: true },
      },
    );
  }

  const sheet = document.querySelector<HTMLElement>("[data-pass-lamina]");
  if (sheet) {
    gsap.fromTo(
      sheet,
      { clipPath: "polygon(0 0, 0 0, 0 100%, 0 100%)", x: -12 },
      {
        clipPath: "polygon(0 0, 100% 0, 100% 100%, 0 100%)",
        x: 0,
        duration: 0.8,
        ease: "power3.out",
        clearProps: "clipPath,transform",
        scrollTrigger: { trigger: sheet, start: "top 84%", once: true },
      },
    );
  }

  const progressLine = document.querySelector<HTMLElement>("[data-process-sweep]");
  if (progressLine) {
    gsap.fromTo(
      progressLine,
      { scaleX: 0, transformOrigin: "left center" },
      {
        scaleX: 1,
        ease: "none",
        scrollTrigger: {
          trigger: "#como-funciona",
          start: "top 75%",
          end: "bottom 65%",
          scrub: 0.4,
        },
      },
    );
  }
}

function initOpticalSpotlights() {
  const targets = document.querySelectorAll<HTMLElement>("[data-spotlight]");
  targets.forEach((el) => {
    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      el.style.setProperty("--mx", `${e.clientX - r.left}px`);
      el.style.setProperty("--my", `${e.clientY - r.top}px`);
    };
    el.addEventListener("pointermove", onMove, { passive: true });
    cleanupFns.push(() => el.removeEventListener("pointermove", onMove));
  });
}

function initBillingToggle(reduced: boolean) {
  const group = document.querySelector<HTMLElement>("[data-billing-group]");
  if (!group) return;

  const radios = Array.from(group.querySelectorAll<HTMLButtonElement>('[role="radio"]'));
  const pill = group.querySelector<HTMLElement>("[data-billing-pill]");
  const prices = Array.from(document.querySelectorAll<HTMLElement>("[data-price-monthly]"));
  let currentMode: "monthly" | "annual" = "monthly";

  const movePill = (btn: HTMLButtonElement, immediate = false) => {
    if (!pill) return;
    if (reduced || immediate) {
      gsap.set(pill, { x: btn.offsetLeft - 4, width: btn.offsetWidth });
    } else {
      gsap.to(pill, { x: btn.offsetLeft - 4, width: btn.offsetWidth, duration: 0.36, ease: "power3.out" });
    }
  };

  const select = (mode: "monthly" | "annual", immediate = false) => {
    if (!immediate && mode === currentMode) return;
    currentMode = mode;

    radios.forEach((btn) => {
      const checked = btn.dataset.mode === mode;
      btn.setAttribute("aria-checked", String(checked));
      btn.tabIndex = checked ? 0 : -1;
      if (checked) movePill(btn, immediate);
    });

    prices.forEach((el) => {
      const targetVal = Number(mode === "annual" ? el.dataset.priceAnnual : el.dataset.priceMonthly);
      if (Number.isNaN(targetVal)) return;
      const currentVal = Number(el.dataset.currentValue ?? targetVal);
      el.dataset.currentValue = String(targetVal);

      if (reduced || immediate || currentVal === targetVal) {
        el.textContent = `R$ ${targetVal}`;
        return;
      }

      const obj = { v: currentVal };
      gsap.to(obj, {
        v: targetVal,
        duration: 0.45,
        ease: "power3.out",
        onUpdate: () => {
          el.textContent = `R$ ${Math.round(obj.v)}`;
        },
      });
    });

    document.querySelectorAll<HTMLElement>("[data-price-note]").forEach((note) => {
      note.textContent = mode === "annual" ? "/mês no plano anual (−20%)" : "/mês no plano mensal";
    });
  };

  select("monthly", true);

  radios.forEach((btn, i) => {
    const onClick = () => select(btn.dataset.mode === "annual" ? "annual" : "monthly");
    const onKeyDown = (e: KeyboardEvent) => {
      let nextIdx = -1;
      if (e.key === "ArrowLeft" || e.key === "ArrowUp") nextIdx = (i - 1 + radios.length) % radios.length;
      else if (e.key === "ArrowRight" || e.key === "ArrowDown") nextIdx = (i + 1) % radios.length;
      else if (e.key === "Home") nextIdx = 0;
      else if (e.key === "End") nextIdx = radios.length - 1;
      if (nextIdx === -1) return;

      e.preventDefault();
      const next = radios[nextIdx]!;
      next.focus();
      select(next.dataset.mode === "annual" ? "annual" : "monthly");
    };
    btn.addEventListener("click", onClick);
    btn.addEventListener("keydown", onKeyDown);
    cleanupFns.push(() => {
      btn.removeEventListener("click", onClick);
      btn.removeEventListener("keydown", onKeyDown);
    });
  });

  const onResize = () => {
    const active = radios.find((r) => r.getAttribute("aria-checked") === "true");
    if (active) movePill(active, true);
  };
  window.addEventListener("resize", onResize, { passive: true });
  cleanupFns.push(() => window.removeEventListener("resize", onResize));
}

/** Smooth Cursor Ring — dorme automaticamente quando converge para economizar CPU */
function initSmoothCursor() {
  document.querySelector(".pf-smooth-cursor")?.remove();

  const ring = document.createElement("div");
  ring.className = "pf-smooth-cursor";
  ring.setAttribute("aria-hidden", "true");
  document.body.appendChild(ring);

  let tx = -100;
  let ty = -100;
  let cx = -100;
  let cy = -100;
  let raf = 0;

  const loop = () => {
    const dx = tx - cx;
    const dy = ty - cy;
    cx += dx * 0.16;
    cy += dy * 0.16;
    ring.style.transform = `translate3d(${cx}px, ${cy}px, 0) translate(-50%, -50%)`;

    if (Math.abs(dx) > 0.15 || Math.abs(dy) > 0.15) {
      raf = requestAnimationFrame(loop);
    } else {
      cx = tx;
      cy = ty;
      ring.style.transform = `translate3d(${cx}px, ${cy}px, 0) translate(-50%, -50%)`;
      raf = 0;
    }
  };

  const onMove = (e: PointerEvent) => {
    tx = e.clientX;
    ty = e.clientY;
    ring.dataset.visible = "true";
    const overInteractive = Boolean((e.target as Element | null)?.closest("a, button, summary, input"));
    ring.dataset.hover = String(overInteractive);
    if (!raf) raf = requestAnimationFrame(loop);
  };
  const onLeave = () => {
    ring.dataset.visible = "false";
  };

  window.addEventListener("pointermove", onMove, { passive: true });
  document.addEventListener("pointerleave", onLeave);

  cleanupFns.push(() => {
    cancelAnimationFrame(raf);
    window.removeEventListener("pointermove", onMove);
    document.removeEventListener("pointerleave", onLeave);
    ring.remove();
  });
}

/** Click Spark — faíscas ember rápidas no ponto clicado */
function initClickSpark() {
  document.querySelector(".pf-spark-canvas")?.remove();

  const canvas = document.createElement("canvas");
  canvas.className = "pf-spark-canvas";
  canvas.setAttribute("aria-hidden", "true");
  document.body.appendChild(canvas);
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const resize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = window.innerWidth * dpr;
    canvas.height = window.innerHeight * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  resize();

  interface Spark {
    x: number;
    y: number;
    angle: number;
    start: number;
  }
  const sparks: Spark[] = [];
  let raf = 0;

  const render = (now: number) => {
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i]!;
      const t = (now - s.start) / 420;
      if (t >= 1) {
        sparks.splice(i, 1);
        continue;
      }
      const ease = 1 - Math.pow(1 - t, 3);
      const dist = ease * 34;
      const len = (1 - t) * 10;
      const x1 = s.x + Math.cos(s.angle) * dist;
      const y1 = s.y + Math.sin(s.angle) * dist;
      const x2 = x1 + Math.cos(s.angle) * len;
      const y2 = y1 + Math.sin(s.angle) * len;

      ctx.strokeStyle = `rgba(255, 106, 74, ${1 - t})`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }
    if (sparks.length) raf = requestAnimationFrame(render);
    else raf = 0;
  };

  const onClick = (e: PointerEvent) => {
    const count = 8;
    const now = performance.now();
    for (let i = 0; i < count; i++) {
      sparks.push({
        x: e.clientX,
        y: e.clientY,
        angle: (Math.PI * 2 * i) / count + Math.random() * 0.25,
        start: now,
      });
    }
    if (!raf) raf = requestAnimationFrame(render);
  };

  window.addEventListener("resize", resize, { passive: true });
  window.addEventListener("pointerdown", onClick, { passive: true });
  cleanupFns.push(() => {
    cancelAnimationFrame(raf);
    window.removeEventListener("resize", resize);
    window.removeEventListener("pointerdown", onClick);
    canvas.remove();
  });
}

/** Word Rotate — alterna superfícies protegidas em linguagem leiga */
function initWordRotate(reduced: boolean) {
  const el = document.querySelector<HTMLElement>("[data-word-rotate]");
  if (!el || reduced) return;
  const words = ["seu site", "sua loja online", "seu sistema", "seus clientes"];
  let idx = 0;

  const timer = window.setInterval(() => {
    idx = (idx + 1) % words.length;
    gsap.to(el, {
      y: -8,
      opacity: 0,
      duration: 0.2,
      ease: "power2.in",
      onComplete: () => {
        el.textContent = words[idx]!;
        gsap.fromTo(
          el,
          { y: 8, opacity: 0 },
          { y: 0, opacity: 1, duration: 0.26, ease: "power3.out" },
        );
      },
    });
  }, 2200);

  cleanupFns.push(() => window.clearInterval(timer));
}

/** Marquee de clientes em loop contínuo (pausa no foco de teclado) */
function initVelocityMarquee(reduced: boolean) {
  const track = document.querySelector<HTMLElement>("[data-marquee-track]");
  if (!track || reduced) return;

  const tween = gsap.to(track, {
    xPercent: -50,
    duration: 28,
    ease: "none",
    repeat: -1,
  });

  const onEnter = () => tween.timeScale(0.28);
  const onLeave = () => tween.timeScale(1);
  const onFocusIn = () => tween.pause();
  const onFocusOut = () => tween.play();
  track.addEventListener("pointerenter", onEnter);
  track.addEventListener("pointerleave", onLeave);
  track.addEventListener("focusin", onFocusIn);
  track.addEventListener("focusout", onFocusOut);

  let resetTimer = 0;
  const onScroll = () => {
    if (tween.paused()) return;
    tween.timeScale(2.1);
    window.clearTimeout(resetTimer);
    resetTimer = window.setTimeout(() => tween.timeScale(1), 180);
  };
  window.addEventListener("scroll", onScroll, { passive: true });

  cleanupFns.push(() => {
    tween.kill();
    window.clearTimeout(resetTimer);
    track.removeEventListener("pointerenter", onEnter);
    track.removeEventListener("pointerleave", onLeave);
    track.removeEventListener("focusin", onFocusIn);
    track.removeEventListener("focusout", onFocusOut);
    window.removeEventListener("scroll", onScroll);
  });
}
