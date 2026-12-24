// O palco: junta parede, chave, câmera e luz, e desenha só quando alguma coisa muda.
import * as THREE from "three";
import { posicionaCamera } from "./camera";
import { criaChave } from "./chave";
import { criaIluminacao } from "./iluminacao";
import { CAMPO, FIM_DA_NEVOA } from "./medidas";
import { PORTA, criaParede, type OpcoesDoPalco } from "./parede";
import { criaPasseio } from "./passeio";
import { aquece, criaFila, criaReflexo } from "./preparo";
import { criaRitmo } from "./ritmo";

// O fundo e o branco da marca
const FUNDO = 0x050506;
const BRANCO = 0xf5f2f2;

/** As resoluções para onde descer, em pontos da placa por ponto da página, quando o aparelho não dá conta. */
const DEGRAUS = [1.25, 1, 0.75];

/** O que a cena mostra. Tudo vai de 0 a 1, menos a luz e o foco. */
export interface Estado {
  /** O caminho da câmera: 0 no topo da página, 1 na fechadura. */
  avanco: number;
  /** 0 com a porta fechada, 1 com ela aberta. */
  abre: number;
  /** 1 com o texto do topo na tela, 0 depois que ele sai. */
  topo: number;
  /** A força da luz. */
  luz: number;
  /** O caminho da faixa que testa as portas: em 1 ela está parada na 403. */
  varre: number;
  /** 0 com a chave fora do quadro, 1 com ela na fechadura. */
  chave: number;
  /** O quarto de volta da chave. */
  giro: number;
  /** O ponto da tela em que a luz cai, de -1 a 1, com o y para cima. */
  foco: [x: number, y: number];
}

const NUMEROS = ["avanco", "abre", "topo", "luz", "varre", "chave", "giro"] as const;

export interface Palco {
  readonly estado: Readonly<Estado>;
  readonly camera: THREE.PerspectiveCamera;
  /** Chamada no começo de cada quadro, com os segundos desde o anterior. É a hora de chamar `poe`. */
  aoQuadro: ((dt: number) => void) | null;
  /**
   * O aparelho não dá conta, ou o navegador tomou a placa de vídeo: a página volta para o filme ou, sem ele, para as
   * imagens paradas.
   */
  aoDesistir: (() => void) | null;
  /** Muda o estado. Só há desenho novo se algum valor mudou. */
  poe: (novo: Partial<Estado>) => void;
  /** Desenha já, sem esperar o próximo quadro. */
  desenha: () => void;
  /** O número da porta que a faixa de luz está testando. */
  portaSobLuz: () => number;
  liga: () => void;
  /** Para o laço: desligado, o palco não faz conta nenhuma. */
  desliga: () => void;
  mede: () => {
    chamadas: number;
    triangulos: number;
    desenhos: number;
    escala: number;
    sombra: boolean;
    geometrias: number;
    texturas: number;
  };
  /**
   * Para tudo, devolve a memória e o contexto da placa de vídeo e tira o canvas da página.
   * Com `devagar`, a última imagem ainda fica na tela enquanto some.
   */
  libera: (devagar?: boolean) => void;
}

interface Montagem extends OpcoesDoPalco {
  /** Interrompe a montagem e devolve o que ela já pediu. Com o palco pronto, quem desliga é `libera`. */
  sinal?: AbortSignal;
}

/** O que o palco pediu ao navegador, para devolver no fim. */
interface Posses {
  /** Abortado, nenhum ouvinte, observador ou espera continua. */
  fim: AbortController;
  /** Anota como devolver uma coisa. */
  guarda: (devolve: () => void) => void;
  /** Devolve tudo, da última para a primeira. */
  devolve: () => void;
}

function criaPosses(): Posses {
  const devolucoes: (() => void)[] = [];
  return {
    fim: new AbortController(),
    guarda(devolve) {
      devolucoes.push(devolve);
    },
    devolve() {
      for (let faz = devolucoes.pop(); faz; faz = devolucoes.pop()) faz();
    },
  };
}

/** Monta o 3D dentro do cenário, num canvas próprio. Se não der, devolve tudo e falha com o motivo. */
export async function criaPalco(cenario: HTMLElement, { sinal, ...opcoes }: Montagem): Promise<Palco> {
  sinal?.throwIfAborted();
  const posses = criaPosses();
  const interrompe = () => {
    posses.fim.abort();
    posses.devolve();
  };
  sinal?.addEventListener("abort", interrompe);
  try {
    return await monta(cenario, opcoes, posses);
  } catch (erro) {
    interrompe();
    throw erro;
  } finally {
    sinal?.removeEventListener("abort", interrompe);
  }
}

async function monta(
  cenario: HTMLElement,
  { simples = false, fonte }: OpcoesDoPalco,
  { fim, guarda, devolve }: Posses,
): Promise<Palco> {
  const canvas = document.createElement("canvas");
  cenario.append(canvas);
  guarda(() => canvas.remove());

  const gl = canvas.getContext("webgl2", {
    powerPreference: "high-performance",
    failIfMajorPerformanceCaveat: true,
  });
  if (!gl) throw new Error("o navegador não liberou a placa de vídeo");
  const renderer = new THREE.WebGLRenderer({ canvas, context: gl, antialias: true });
  guarda(() => {
    renderer.dispose();
    // Sem isto, o navegador só devolve o contexto quando quiser, e ele aceita poucos ao mesmo tempo
    if (!gl.isContextLost()) renderer.forceContextLoss();
  });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = !simples;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  let recusado = ""; // com um shader recusado, a parede viraria um fundo preto
  renderer.debug.onShaderError = (_gl, programa) => {
    recusado = gl.getProgramInfoLog(programa)?.trim() || "sem detalhe";
  };

  const cena = new THREE.Scene();
  cena.background = new THREE.Color(FUNDO);
  cena.fog = new THREE.Fog(FUNDO, 13, FIM_DA_NEVOA); // esconde o fim da parede em telas largas
  const camera = new THREE.PerspectiveCamera(CAMPO, 1, 0.1, 60);

  const estado: Estado = {
    avanco: 0,
    abre: 0,
    topo: 1,
    luz: 1.38,
    varre: 0,
    chave: 0,
    giro: 0,
    foco: [0.42, 0.08],
  };
  const tela = { largura: 0, altura: 0 };
  let teto = 1.75;
  let sujo = true;
  let pronto = false;

  function ajusta() {
    const largura = canvas.clientWidth || window.innerWidth;
    const altura = canvas.clientHeight || window.innerHeight;
    const escala = Math.min(window.devicePixelRatio || 1, teto);
    const mudouEscala = escala !== renderer.getPixelRatio();
    if (largura === tela.largura && altura === tela.altura && !mudouEscala) return;
    tela.largura = largura;
    tela.altura = altura;
    if (mudouEscala) renderer.setPixelRatio(escala);
    renderer.setSize(largura, altura, false);
    camera.aspect = largura / altura;
    camera.updateProjectionMatrix();
    sujo = true;
    if (pronto) desenha(); // mudar o tamanho limpa a tela: desenha já, para não piscar
  }
  ajusta(); // antes de pedir os shaders: mudar o tamanho espera a placa de vídeo terminar o que está fazendo

  const fila = criaFila(renderer, gl, fim.signal);
  const reflexo = criaReflexo(renderer, cena, camera, fila, BRANCO);
  guarda(reflexo.libera);
  await fila.respira();

  const [parede, chave] = await Promise.all([criaParede({ simples, fonte }), criaChave({ simples, fonte })]);
  guarda(parede.libera);
  guarda(chave.libera);
  await fila.respira();
  parede.folha.add(chave.grupo);
  cena.add(parede.grupo);

  const iluminacao = criaIluminacao(cena, camera, BRANCO, !simples);
  const { principal } = iluminacao.luzes;
  guarda(() => {
    for (const luz of Object.values(iluminacao.luzes)) luz.dispose();
  });
  const passeio = criaPasseio(tela, simples, fim.signal);
  const ritmo = criaRitmo(gl, desce);

  // ---------- O desenho ----------

  const lente = { avanco: 0, abre: 0, topo: 0, largura: 1, altura: 1 };
  const pose = { entra: 0, giro: 0, abre: 0 };
  let porta = PORTA + 100;
  let desenhos = 0;

  /** A câmera, e a faixa com ela: até onde a faixa anda depende do que a tela mostra. */
  function enquadra() {
    lente.avanco = estado.avanco;
    lente.abre = THREE.MathUtils.smoothstep(estado.abre, 0, 1);
    lente.topo = estado.topo;
    lente.largura = tela.largura;
    lente.altura = tela.altura;
    posicionaCamera(camera, lente);
    camera.updateMatrixWorld(true);
    porta = iluminacao.varre(estado.varre);
  }

  function arruma() {
    enquadra();
    iluminacao.acende(estado, passeio.desvio);
    parede.abre(estado.abre);
    pose.entra = estado.chave;
    pose.giro = estado.giro;
    pose.abre = estado.abre;
    chave.poe(pose);
  }

  function desenha() {
    if (fim.signal.aborted) return;
    arruma();
    const comeco = performance.now();
    renderer.render(cena, camera);
    ritmo.desenhou(performance.now() - comeco);
    desenhos++;
    sujo = false;
  }

  // ---------- O laço ----------

  let ligado = false;
  let pedido = 0;
  let antes = 0;
  let trocando = false; // os shaders sem mapa de sombra ainda não ficaram prontos

  function quadro(agora: number) {
    pedido = 0;
    const passou = antes ? agora - antes : 0;
    const dt = Math.min(0.05, passou / 1000);
    antes = agora;
    ritmo.conta(passou);
    if (!ligado) return;
    palco.aoQuadro?.(dt);
    if (passeio.anda(dt, estado)) sujo = true;
    if (sujo && !trocando) desenha();
    roda();
  }

  function roda() {
    if (ligado && !pedido && !document.hidden) pedido = requestAnimationFrame(quadro);
  }

  function para() {
    cancelAnimationFrame(pedido);
    pedido = 0;
    antes = 0;
    ritmo.para();
  }

  // ---------- Aparelho fraco ----------

  /** Baixa a resolução; no último degrau, tira o mapa de sombra; depois, desiste. Nunca sobe de volta. */
  function desce(media: number) {
    const agora = renderer.getPixelRatio();
    const previsto = (degrau: number) => media * (degrau / agora) ** 2;
    const menores = DEGRAUS.filter((degrau) => degrau < agora - 0.01);
    const ultimo = menores.at(-1);
    if (ultimo !== undefined && previsto(ultimo) <= 45) {
      teto = menores.find((degrau) => previsto(degrau) < 30) ?? ultimo;
      ajusta();
    } else if (ultimo === undefined && principal.castShadow) {
      tiraOMapaDeSombra();
    } else {
      desiste(); // nem no último degrau ficaria fluido
    }
  }

  /** A sombra do batente continua, porque sai de conta. */
  function tiraOMapaDeSombra() {
    principal.castShadow = false;
    principal.shadow.dispose();
    principal.shadow.map = null;
    trocando = true;
    void renderer.compileAsync(cena, camera).then(() => {
      trocando = false;
      sujo = true;
    });
  }

  function desiste() {
    if (fim.signal.aborted) return;
    palco.desliga();
    palco.aoDesistir?.();
  }

  // ---------- O que a página usa ----------

  let despedida: ReturnType<typeof setTimeout> | undefined;

  const palco: Palco = {
    estado,
    camera,
    aoQuadro: null,
    aoDesistir: null,
    poe(novo) {
      for (const nome of NUMEROS) {
        const valor = novo[nome];
        if (valor === undefined || valor === estado[nome]) continue;
        estado[nome] = valor;
        sujo = true;
      }
      const { foco } = novo;
      if (!foco || (foco[0] === estado.foco[0] && foco[1] === estado.foco[1])) return;
      estado.foco[0] = foco[0];
      estado.foco[1] = foco[1];
      sujo = true;
    },
    desenha,
    portaSobLuz() {
      enquadra();
      return porta;
    },
    liga() {
      ligado = !fim.signal.aborted;
      roda();
    },
    desliga() {
      ligado = false;
      para();
    },
    mede() {
      const { render, memory } = renderer.info;
      return {
        chamadas: render.calls,
        triangulos: render.triangles,
        desenhos,
        escala: renderer.getPixelRatio(),
        sombra: principal.castShadow,
        geometrias: memory.geometries,
        texturas: memory.textures,
      };
    },
    libera(devagar = false) {
      palco.desliga();
      fim.abort();
      clearTimeout(despedida);
      if (devagar) despedida = setTimeout(devolve, 800); // a imagem do 3D leva 700 ms para sumir da tela
      else devolve();
    },
  };

  const vigia = new ResizeObserver(ajusta);
  vigia.observe(canvas);
  fim.signal.addEventListener("abort", () => vigia.disconnect(), { once: true });
  const olhaAAba = () => {
    if (document.hidden) para();
    else roda();
  };
  const placaTomada = (evento: Event) => {
    evento.preventDefault();
    desiste();
  };
  document.addEventListener("visibilitychange", olhaAAba, { signal: fim.signal });
  canvas.addEventListener("webglcontextlost", placaTomada, { signal: fim.signal });

  // ---------- Antes de aparecer ----------

  /** Um quarto de segundo por quadro, três vezes seguidas. */
  async function lentoDemais() {
    for (let vez = 0; vez < 3; vez++) {
      const vista = !document.hidden;
      const comeco = performance.now();
      desenha();
      await fila.esvazia();
      // Com a aba escondida a medida não vale, porque o navegador segura os relógios
      if (!vista || document.hidden || performance.now() - comeco <= 250) return false;
    }
    return true;
  }

  // O primeiro desenho tem a chave, a faixa e o vão da porta à vista
  const guardado: Estado = { ...estado, foco: [...estado.foco] };
  palco.poe({ avanco: 1, topo: 0, varre: 0.5, chave: 1, giro: 0.5, abre: 0.5 });
  arruma();
  cena.updateMatrixWorld(true);
  await aquece(renderer, cena, camera, fila, reflexo, simples ? null : principal);
  desenha();
  await fila.respira();
  palco.poe(guardado);
  desenha();
  await fila.esvazia();
  const lento = await lentoDemais();
  if (recusado) throw new Error(`a placa de vídeo recusou um desenho (${recusado})`);
  if (gl.isContextLost()) throw new Error("a placa de vídeo foi tomada durante a montagem");
  if (lento) throw new Error("aparelho lento demais para o 3D");
  pronto = true;
  return palco;
}
