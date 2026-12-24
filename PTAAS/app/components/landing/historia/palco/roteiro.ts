// O roteiro: transforma a rolagem em estado da parede. A mesma posição de rolagem mostra sempre a mesma
// imagem. Só duas coisas dependem do tempo: a luz que volta quando o domínio é confirmado e a porta que fecha
// no fim.
import type { Fala, SecaoPortas } from "../tipos";
import { criaFilme, pontoDoFilme, type Filme } from "./filme";
import type { Estado, Palco } from "./palco";

const trecho = (x: number, de: number, ate: number) => Math.min(1, Math.max(0, (x - de) / (ate - de)));
const suave = (k: number) => k * k * (3 - 2 * k);
const entre = (a: number, b: number, k: number) => a + (b - a) * k;

/** A força da luz e o ponto da tela em que ela cai, de -1 a 1. */
type Luz = readonly [forca: number, x: number, y: number];

interface Luzes {
  topo: Luz;
  /** A força depois do topo, enquanto o domínio não é confirmado. */
  escuro: number;
  varre: Luz;
  chave: Luz;
  final: Luz;
}

const LUZ: { deitada: Luzes; emPe: Luzes } = {
  deitada: {
    topo: [1.38, 0.52, 0.1],
    escuro: 0.2,
    varre: [1.2, 0.15, 0.12],
    chave: [1.1, 0.05, 0.1],
    final: [1.35, 0.04, 0.1],
  },
  emPe: {
    topo: [1.3, 0.1, -0.5],
    escuro: 0.2,
    varre: [1.15, 0, 0.1],
    chave: [1.1, 0.05, 0.1],
    final: [1.35, 0, 0.4],
  },
};

/**
 * Onde cada gesto acontece na cena presa, de 0 (prendeu) a 1 (soltou). Os gestos se emendam: a chave já
 * encostou quando gira, e a maçaneta desce no fim do giro. A porta termina de abrir em 0,75: o resto da cena
 * é da fala 4, senão ela só apareceria com a cena já indo embora.
 */
const CORTES = {
  varreAte: 0.38,
  chave: [0.37, 0.53],
  giro: [0.515, 0.59],
  abre: [0.575, 0.75],
  falaSai: 0.38,
  falaEntra: 0.7,
} as const;

/** Quanto tempo a porta leva para fechar na chamada final, em ms, e até onde a câmera volta. */
const FECHA = 1200;
const RECUO = 0.62;

/** Quanto espera pelo 3D quem abre a página e não mexe em nada, em ms. */
const SEM_GESTO = 3000;
/** Quanto a rolagem fica quieta antes de o 3D começar a se montar, em ms. */
const CALMA = 500;
/** Quanto o filme ainda anda depois que o 3D entra, em ms: o tempo da troca, com folga. */
const TROCA = 900;

/** Alturas em px, a partir do começo da página. */
interface Medidas {
  /** A altura da cena presa: a da tela com a barra do navegador à mostra. Não muda quando a barra some. */
  H: number;
  portas: number;
  /** Quanto se rola com a cena presa. */
  curso: number;
  relatorio: number;
}

declare global {
  interface Window {
    /** A história por dentro, só no desenvolvimento. */
    __historia?: {
      palco: Palco;
      estado: Estado;
      medidas: Medidas;
      cortes: typeof CORTES;
      /** Leva a cena ao ponto da rolagem de uma vez, sem o atraso da câmera. */
      salta: () => void;
    };
  }
}

/** Liga a rolagem à parede de portas. Devolve como desligar: para tudo e devolve a placa de vídeo. */
export function montaHistoria(raiz: HTMLElement): () => void {
  const partes = achaPartes(raiz);
  if (!partes) {
    solta(raiz);
    return () => {};
  }
  const { cenario, topo, dominio, portas, quadro, relatorio, chamada } = partes;

  const fim = new AbortController();
  const { signal: sinal } = fim;
  const aoDesligar = (faz: () => void) => sinal.addEventListener("abort", faz, { once: true });

  const medidas: Medidas = { H: 1, portas: 0, curso: 1, relatorio: 0 };
  const estado: Estado = { avanco: 0, topo: 1, luz: 1, varre: 0, chave: 0, giro: 0, abre: 0, foco: [0, 0] };
  let palco: Palco | null = null;
  let filme: Filme | null = null; // a mesma cena em quadros, para antes do 3D e para quem não aguenta o 3D
  let luzDoFilme = 1;
  let trocado = false; // o 3D já cobriu o filme
  let largura = window.innerWidth;
  let y = window.scrollY; // a rolagem que a câmera mostra, com um pequeno atraso
  let sujo = true;
  let confirmada = false;
  let posse = 0; // a luz que volta com o domínio confirmado
  let fechaDesde = 0;
  let fecha = 0; // a porta na chamada final

  // ---------- Da rolagem para o estado ----------

  function mede() {
    const alto = (el: HTMLElement) => el.getBoundingClientRect().top + window.scrollY;
    const mudou = window.innerWidth !== largura || (medidas.H > 1 && quadro.offsetHeight !== medidas.H);
    const cena = (window.scrollY - medidas.portas) / medidas.curso;
    largura = window.innerWidth;
    medidas.H = quadro.offsetHeight;
    medidas.portas = alto(portas);
    medidas.curso = Math.max(1, portas.offsetHeight - medidas.H);
    medidas.relatorio = alto(relatorio);
    sujo = true;
    if (!mudou || cena < 0 || cena > 1) return;
    // Virou o aparelho ou mudou a janela no meio da cena: continua no mesmo ponto dela
    window.scrollTo({ top: medidas.portas + cena * medidas.curso, behavior: "instant" });
    y = window.scrollY;
  }

  /** Do topo até a porta aberta. */
  function calculaCena(luzes: Luzes) {
    const { H } = medidas;
    const cena = (y - medidas.portas) / medidas.curso;
    const inicio = medidas.portas - 0.35 * H;
    const chegada = medidas.portas + CORTES.varreAte * medidas.curso;
    estado.topo = 1 - suave(trecho(y, 0.15 * H, 0.75 * H));
    estado.avanco = 0.06 * trecho(y, 0.2 * H, inicio) + 0.94 * trecho(y, inicio, chegada);
    estado.varre = trecho(y, medidas.portas - 0.15 * H, chegada);
    estado.chave = trecho(cena, ...CORTES.chave);
    estado.giro = trecho(cena, ...CORTES.giro);
    estado.abre = trecho(cena, ...CORTES.abre);

    const apaga = suave(trecho(y, 0.12 * H, 0.5 * H));
    const nasPortas = suave(trecho(y, medidas.portas - 0.45 * H, medidas.portas - 0.05 * H));
    const naChave = suave(trecho(cena, 0.3, CORTES.varreAte));
    const acesa = entre(luzes.escuro, luzes.varre[0], Math.max(suave(posse), nasPortas));
    // No topo, sempre a luz do topo, mesmo para quem volta depois do domínio confirmado
    estado.luz = entre(entre(luzes.topo[0], acesa, apaga), luzes.chave[0], naChave);
    // Os quadros foram tirados com o domínio já confirmado. A raiz é a curva da tela
    luzDoFilme = (estado.luz / entre(entre(luzes.topo[0], luzes.varre[0], apaga), luzes.chave[0], naChave)) ** 0.45;
    // A luz do domínio confirmado volta na parte livre da parede, fora do texto
    const desce = suave(trecho(estado.avanco, 0.05, 0.25));
    estado.foco[0] = entre(entre(luzes.topo[1], luzes.varre[1], desce), luzes.chave[1], naChave);
    estado.foco[1] = entre(entre(luzes.topo[2], luzes.varre[2], desce), luzes.chave[2], naChave);
  }

  /** Do relatório para baixo, a parede só volta a aparecer na chamada final, com a porta se fechando. */
  function calculaFim(luzes: Luzes) {
    const k = suave(fecha);
    estado.avanco = entre(1, RECUO, k);
    estado.abre = 1 - k;
    estado.varre = 1; // com a faixa parada, a 403 fica em destaque
    estado.topo = 0;
    estado.chave = 0;
    estado.giro = 0;
    estado.luz = entre(luzes.chave[0], luzes.final[0], k);
    estado.foco[0] = entre(luzes.chave[1], luzes.final[1], k);
    estado.foco[1] = entre(luzes.chave[2], luzes.final[2], k);
  }

  /** Os marcos do filme. Quem mudar os cortes da cena tem de tirar os quadros outra vez. */
  function poeOFilme() {
    const { H, curso, portas: inicio } = medidas;
    const marcos = [0, 0.75 * H, inicio - 0.35 * H, inicio + CORTES.varreAte * curso, inicio + CORTES.abre[1] * curso];
    return filme?.poe(pontoDoFilme(y, marcos), luzDoFilme, y === window.scrollY) ?? 0;
  }

  /** Põe o estado no 3D e troca a fala. */
  function calcula() {
    const luzes = window.innerWidth < window.innerHeight ? LUZ.emPe : LUZ.deitada;
    cenario.classList.toggle("filmado", !!filme?.pronto && y < medidas.relatorio);
    if (y >= medidas.relatorio) {
      calculaFim(luzes);
      palco?.poe(estado);
      portas.mostra?.(0, false);
      return;
    }
    calculaCena(luzes);
    palco?.poe(estado);
    const cena = (y - medidas.portas) / medidas.curso;
    const presente = cena > -0.05 && cena < 1.05;
    const doFilme = trocado ? 0 : poeOFilme(); // durante a troca os dois andam juntos
    const porta = palco && estado.varre > 0 ? palco.portaSobLuz() : doFilme; // depois do poe: muda com a câmera
    const soChave = !anda() && cena < CORTES.abre[0] + 0.045;
    // As falas seguem a rolagem de verdade, sem o atraso da câmera, para dar tempo de ler
    const fala = qualFala((window.scrollY - medidas.portas) / medidas.curso, anda());
    portas.mostra?.(fala, presente, porta, soChave);
  }

  /** A parede acompanha a rolagem, no 3D ou no filme. Sem nenhum dos dois, ficam as imagens paradas. */
  function anda() {
    return palco !== null || filme?.pronto === true;
  }

  /** Em tela mais larga que o filme, o 3D entra do tamanho dele, e só depois recua até o seu. */
  function entraDoTamanhoDoFilme(aumento: number) {
    const tela = cenario.querySelector<HTMLCanvasElement>(":scope > canvas");
    if (!tela || aumento < 1.005) return;
    tela.style.transition = "opacity 700ms linear"; // o tamanho do filme vale na hora; só a volta é devagar
    tela.style.transform = `scale(${aumento.toFixed(4)})`;
    void espera(TROCA, sinal).then(() => {
      tela.style.transition = "";
      tela.style.transform = "scale(1)";
    });
  }

  /** Anda um quadro: a rolagem manda, e só a câmera chega com um pequeno atraso. */
  function passo(dt: number) {
    const alvo = window.scrollY;
    if (y !== alvo) {
      const longe = Math.abs(alvo - y) > 1.6 * medidas.H;
      if (anda() && !longe) y += (alvo - y) * (1 - Math.exp(-6 * dt));
      if (!anda() || longe || Math.abs(alvo - y) < 0.4) y = alvo;
      sujo = true;
    }
    if (confirmada && posse < 1) {
      posse = Math.min(1, posse + dt / 0.7);
      sujo = true;
    }
    if (fechaDesde && fecha < 1) {
      fecha = Math.min(1, (performance.now() - fechaDesde) / FECHA);
      sujo = true;
      if (fecha === 1) document.dispatchEvent(new CustomEvent("historia:fechada", { detail: null }));
    }
    if (!sujo) return;
    sujo = false;
    calcula();
  }

  /** Leva a cena ao ponto da rolagem de uma vez. */
  function salta() {
    y = window.scrollY;
    sujo = true;
    passo(0);
    palco?.desenha();
  }

  // ---------- Antes de o 3D chegar ----------

  let pedido = 0;
  let quadroDeAntes = 0;
  function semPalco() {
    if (palco || pedido) return;
    pedido = requestAnimationFrame((agora) => {
      pedido = 0;
      passo(quadroDeAntes ? Math.min(0.05, (agora - quadroDeAntes) / 1000) : 0.016);
      quadroDeAntes = 0;
      if (!anda() || (y === window.scrollY && !(confirmada && posse < 1))) return;
      quadroDeAntes = agora;
      semPalco();
    });
  }
  function remede() {
    mede();
    semPalco();
  }

  mede();
  passo(0);
  const vigia = new ResizeObserver(remede);
  vigia.observe(document.body);
  aoDesligar(() => vigia.disconnect());
  aoDesligar(() => cancelAnimationFrame(pedido));
  window.addEventListener("scroll", semPalco, { signal: sinal, passive: true });
  window.addEventListener("resize", remede, { signal: sinal, passive: true });

  // ---------- Os recados das seções ----------

  const confirma = () => {
    confirmada = true;
    semPalco();
  };
  const fechaAPorta = () => {
    if (!palco) fecha = 1; // o filme não tem a volta: na chamada final fica a imagem da parede
    else if (!fechaDesde) fechaDesde = performance.now();
  };
  document.addEventListener("historia:posse", confirma, { signal: sinal });
  document.addEventListener("historia:fecha", fechaAPorta, { signal: sinal });

  // ---------- O 3D só roda enquanto alguma cena transparente está na tela ----------

  const naTela = new Set<Element>();
  const olho = new IntersectionObserver((entradas) => {
    const parado = naTela.size === 0;
    for (const { target, isIntersecting } of entradas) {
      if (isIntersecting) naTela.add(target);
      else naTela.delete(target);
    }
    if (!palco) return;
    if (naTela.size === 0) {
      palco.desliga();
      return;
    }
    if (parado) {
      // Só quem volta de longe chega sem atraso; no meio da cena isso daria um pulo na câmera
      y = window.scrollY;
      sujo = true;
    }
    palco.liga();
  });
  for (const secao of [topo, dominio, portas, chamada]) olho.observe(secao);
  aoDesligar(() => olho.disconnect());

  // ---------- O 3D chega ----------

  async function carrega() {
    try {
      performance.mark("historia:pede"); // as três marcas aparecem no painel Performance do navegador
      const { criaPalco } = await import("./palco");
      if (sinal.aborted) return;
      performance.mark("historia:baixou");
      const novo = await criaPalco(cenario, {
        simples: window.matchMedia("(max-width: 800px), (pointer: coarse)").matches,
        fonte: getComputedStyle(raiz).getPropertyValue("--font-chakra").trim(),
        sinal,
      });
      if (sinal.aborted) {
        novo.libera();
        return;
      }
      palco = novo;
      novo.aoQuadro = passo;
      novo.aoDesistir = desiste;
      // Com o filme na tela, o 3D entra no ponto em que ele está, e a troca não se vê
      if (filme?.pronto) {
        sujo = true;
        passo(0);
        novo.desenha();
        entraDoTamanhoDoFilme(filme.aumento);
      } else salta();
      raiz.classList.add("com3d", "anda");
      cenario.classList.add("pronto");
      performance.mark("historia:pronta");
      void espera(TROCA, sinal).then(() => {
        if (palco !== novo) return;
        trocado = true;
        filme?.descansa();
      });
      if (naTela.size > 0) novo.liga();
      if (process.env.NODE_ENV !== "production") {
        window.__historia = { palco: novo, estado, medidas, cortes: CORTES, salta };
      }
    } catch (erro) {
      if (sinal.aborted) return;
      if (process.env.NODE_ENV !== "production") {
        const motivo = erro instanceof Error ? erro.message : erro;
        console.info("A parede em 3D não abriu, e a página segue sem ela:", motivo);
      }
      desiste();
    }
  }

  /**
   * O 3D pesa mais que o resto do código da página, e ligar a placa de vídeo prende o navegador por até 0,7 s na
   * primeira visita. Por isso ele só é pedido quando a chegada do topo termina e alguém mexe na página, ou depois
   * de um tempo de leitura, e sempre com a rolagem parada. Até lá a parede anda no filme (`filme.ts`). No Firefox,
   * a montagem pode passar de 10 s.
   */
  const gesto = primeiroGesto(sinal);
  async function comeca() {
    await Promise.race([chegadaDe(topo), espera(2500, sinal)]);
    await Promise.race([gesto, espera(SEM_GESTO, sinal)]);
    await calmaria();
    if (!sinal.aborted) aoDesligar(quandoSobrarTempo(() => void carrega()));
  }
  /** Espera uma pausa na rolagem. Se o filme não vier, não espera: aí só o 3D faz a parede andar. */
  async function calmaria() {
    let ultima = performance.now();
    const limite = ultima + 1500;
    window.addEventListener("scroll", () => (ultima = performance.now()), { signal: sinal, passive: true });
    const espere = () => performance.now() - ultima < CALMA && (filme?.pronto || performance.now() < limite);
    while (!sinal.aborted && espere()) await espera(100, sinal);
  }
  /** O filme vem primeiro: quem rola logo ao entrar já vê a parede andar. */
  function filma() {
    filme = criaFilme(cenario, sinal, () => {
      if (!raiz.classList.contains("anda")) {
        raiz.classList.add("anda");
        // Quem já rolou não vê um corte: a parede parte de um pouco antes e alcança a rolagem
        y = Math.max(0, window.scrollY - 1.2 * medidas.H);
      }
      sujo = true;
      semPalco();
    });
    void comeca();
  }
  if (document.readyState === "complete") filma();
  else window.addEventListener("load", filma, { once: true, signal: sinal });

  // ---------- O fim ----------

  function apaga() {
    cenario.classList.remove("pronto");
    raiz.classList.remove("com3d");
    if (!filme?.pronto) raiz.classList.remove("anda");
    if (process.env.NODE_ENV !== "production") delete window.__historia;
  }

  /**
   * Fica sem o 3D: a história continua no filme, do mesmo ponto. Se nem ele veio, a cena se solta, com as imagens
   * paradas. O 3D só é tentado de novo na próxima vez que a página for montada.
   */
  function desiste() {
    apaga();
    palco?.libera(true);
    if (filme?.pronto) {
      palco = null;
      trocado = false;
      sujo = true;
      semPalco();
      return;
    }
    fim.abort();
    solta(raiz);
  }

  return () => {
    apaga();
    raiz.classList.remove("anda");
    cenario.classList.remove("filmado");
    fim.abort();
    palco?.libera();
  };
}

/** As partes da página que a história usa. Nulo quando a cena não prende a tela ou falta alguma delas. */
function achaPartes(raiz: HTMLElement) {
  if (!raiz.classList.contains("presa")) return null;
  const bloco = (nome: string) => raiz.querySelector<HTMLElement>(`[data-bloco="${nome}"]`);
  const cenario = raiz.querySelector<HTMLElement>(".cenario");
  const portas = raiz.querySelector<SecaoPortas>('[data-bloco="portas"]');
  const quadro = portas?.querySelector<HTMLElement>(".portas-palco");
  const topo = bloco("topo");
  const dominio = bloco("dominio");
  const relatorio = bloco("relatorio");
  const chamada = bloco("chamada");
  if (!cenario || !portas?.mostra || !quadro || !topo || !dominio || !relatorio || !chamada) return null;
  return { cenario, topo, dominio, portas, quadro, relatorio, chamada };
}

/**
 * A fala de cada ponto da cena. A 3 acende antes de entrar na tela e sobe junto com a página.
 * Sem o 3D nem o filme, as imagens fazem o papel deles, e sempre há uma fala com elas.
 */
function qualFala(cena: number, anda: boolean): Fala {
  if (cena < (anda ? -0.3 : -0.12) || cena > 1.4) return 0;
  if (!anda) return cena < CORTES.chave[0] + 0.04 ? 3 : 4;
  if (cena < CORTES.falaSai) return 3;
  return cena > CORTES.falaEntra ? 4 : 0;
}

/**
 * Solta a cena presa: as falas ficam uma embaixo da outra.
 * Quem já entrou nela continua à mesma distância do relatório.
 */
function solta(raiz: HTMLElement) {
  if (!raiz.classList.contains("presa")) return;
  const relatorio = raiz.querySelector('[data-bloco="relatorio"]');
  const inicio = raiz.querySelector('[data-bloco="portas"]')?.getBoundingClientRect().top ?? 0;
  const antes = relatorio?.getBoundingClientRect().top ?? 0;
  raiz.classList.remove("presa");
  if (inicio >= 0 || !relatorio) return;
  window.scrollBy({ top: relatorio.getBoundingClientRect().top - antes, behavior: "instant" });
}

/** Espera a animação de chegada. Ficam de fora as que andam com a rolagem e as que correm sem parar. */
function chegadaDe(secao: HTMLElement) {
  const chegada = secao.getAnimations({ subtree: true }).filter(({ timeline, effect }) => {
    const acaba = effect?.getComputedTiming().endTime;
    return timeline === document.timeline && typeof acaba === "number" && acaba < Infinity;
  });
  return Promise.allSettled(chegada.map((animacao) => animacao.finished));
}

/** Espera o cursor, o dedo, a rolagem ou o teclado. Quem já chega no meio da página não espera. */
function primeiroGesto(sinal: AbortSignal) {
  if (window.scrollY > 0) return Promise.resolve();
  return new Promise<void>((ok) => {
    for (const nome of ["pointermove", "pointerdown", "wheel", "scroll", "keydown"]) {
      window.addEventListener(nome, () => ok(), { signal: sinal, passive: true, once: true });
    }
  });
}

function espera(ms: number, sinal: AbortSignal) {
  return new Promise<void>((ok) => {
    const relogio = setTimeout(ok, ms);
    sinal.addEventListener("abort", () => clearTimeout(relogio), { once: true });
  });
}

/** Chama `faz` quando o navegador estiver à toa. Devolve como cancelar. */
function quandoSobrarTempo(faz: () => void): () => void {
  if (typeof window.requestIdleCallback !== "function") {
    const relogio = setTimeout(faz, 200);
    return () => clearTimeout(relogio);
  }
  const pedido = window.requestIdleCallback(faz, { timeout: 1500 });
  return () => window.cancelIdleCallback(pedido);
}
