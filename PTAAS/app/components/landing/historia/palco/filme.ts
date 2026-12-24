// A história em quadros, tirados do próprio 3D. Enquanto ele se monta, a parede já anda com a rolagem.

/** Quanto cada quadro mostra além da tela, para o movimento entre dois deles não descobrir a borda. */
const MARGEM = 1.1;
/** Quantos quadros abertos bastam para a história andar do começo ao fim. */
const BASTAM = 7;
/** Quantos ficam abertos de cada lado do ponto da rolagem. */
const VIZINHOS = 6;
/** Que parte do caminho entre dois quadros mostra os dois. Quanto menor, menos se vê número em dobro. */
const DISSOLVE = 0.4;

/** Onde o quadro cai no filme e onde a porta 403 aparece nele: centro, de -1 a 1, e altura. */
type Quadro = readonly [ponto: number, x: number, y: number, tamanho: number, porta: number];

interface Indice {
  largura: number;
  altura: number;
  /** Os quadros na ordem em que vêm no arquivo, com o peso de cada um. */
  ordem: [indice: number, bytes: number][];
  quadros: Quadro[];
}

export interface Filme {
  /** Já dá para mostrar a história. */
  readonly pronto: boolean;
  /** Quanto o quadro cresce além do 3D, para cobrir os lados de uma tela mais larga que ele. */
  readonly aumento: number;
  /**
   * Põe o filme num ponto e devolve o número da porta sob a luz, ou 0 se ela ainda não acendeu.
   * @param ponto de 0 (topo da página) a 4 (porta aberta)
   * @param luz de 0 a 1, quanto da luz do quadro aparece
   * @param parado a rolagem parou: fica só o quadro mais perto
   */
  poe: (ponto: number, luz: number, parado: boolean) => number;
  /** O 3D entrou: devolve a memória dos quadros. O próximo `poe` abre de novo os que faltarem. */
  descansa: () => void;
}

interface Folha {
  elemento: HTMLCanvasElement;
  pincel: CanvasRenderingContext2D | null;
  quadro: number;
}

/** O ponto do filme em cada altura da página, a partir de cinco marcos. */
export function pontoDoFilme(y: number, marcos: readonly number[]): number {
  for (let i = 1; i < marcos.length; i++) {
    const de = marcos[i - 1] ?? 0;
    const ate = marcos[i] ?? 0;
    if (y < ate) return i - 1 + Math.max(0, (y - de) / Math.max(1, ate - de));
  }
  return marcos.length - 1;
}

const enderecoDoFilme = () =>
  window.innerWidth < window.innerHeight
    ? new URL("../imagens/filme-cel.bin", import.meta.url)
    : new URL("../imagens/filme.bin", import.meta.url);

/** Baixa o arquivo e avisa a cada pedaço completo, sem esperar o fim. */
async function* pedacos(sinal: AbortSignal): AsyncGenerator<Uint8Array<ArrayBuffer>, void, number> {
  const resposta = await fetch(enderecoDoFilme(), { signal: sinal, priority: "low" });
  if (!resposta.ok || !resposta.body) throw new Error(`o filme não veio (${resposta.status})`);
  const leitor = resposta.body.getReader();
  let sobra = new Uint8Array(0);
  let quanto = yield sobra;
  while (quanto > 0) {
    const partes = [sobra];
    let tem = sobra.length;
    while (tem < quanto) {
      const { done, value } = await leitor.read();
      if (done) throw new Error("o filme veio cortado");
      partes.push(new Uint8Array(value));
      tem += value.length;
    }
    const tudo = new Uint8Array(tem);
    let onde = 0;
    for (const parte of partes) {
      tudo.set(parte, onde);
      onde += parte.length;
    }
    sobra = tudo.slice(quanto);
    quanto = yield tudo.slice(0, quanto);
  }
}

/** Começa a baixar o filme e chama `aoMudar` quando ele fica pronto e a cada quadro novo perto da rolagem. */
export function criaFilme(cenario: HTMLElement, sinal: AbortSignal, aoMudar: () => void): Filme {
  let indice: Indice | null = null;
  let pronto = false;
  let perto = 0;
  let descansando = false;
  let aumento = 1;
  const arquivos: Blob[] = [];
  const abertos = new Map<number, ImageBitmap>();
  const abrindo = new Set<number>();

  // Duas folhas que se alternam. O quadro é copiado uma vez, e quem move, amplia e mistura é o compositor.
  // Sem `willReadFrequently`: com as folhas na memória comum, o Firefox perde quadros a cada cópia.
  const moldura = document.createElement("div");
  moldura.className = "filme";
  const quadros = document.createElement("div");
  moldura.append(quadros);
  const folhas = [0, 1].map((): Folha => {
    const elemento = document.createElement("canvas");
    quadros.append(elemento);
    const folha = { elemento, pincel: elemento.getContext("2d", { alpha: false }), quadro: -1 };
    // A placa de vídeo caiu e voltou: a folha volta em branco
    elemento.addEventListener("contextrestored", () => {
      folha.quadro = -1;
      aoMudar();
    });
    return folha;
  });
  cenario.append(moldura);
  sinal.addEventListener("abort", () => {
    moldura.remove();
    for (const imagem of abertos.values()) imagem.close();
    abertos.clear();
  });

  async function abre(i: number) {
    const arquivo = arquivos[i];
    if (!arquivo || abertos.has(i) || abrindo.has(i)) return;
    abrindo.add(i);
    try {
      const imagem = await createImageBitmap(arquivo);
      if (sinal.aborted || descansando) {
        imagem.close();
        return;
      }
      abertos.set(i, imagem);
      if (pronto) aoMudar();
    } finally {
      abrindo.delete(i);
    }
  }

  const fica = (i: number) => i % 8 === 0 || Math.abs(i - perto) <= VIZINHOS;

  /** Abre os quadros perto da rolagem e fecha os outros, menos os espaçados. */
  function arruma() {
    arquivos.forEach((_, i) => {
      if (fica(i)) void abre(i).catch(() => {});
    });
    for (const [i, imagem] of abertos) {
      if (fica(i) || folhas.some(({ quadro }) => quadro === i)) continue;
      imagem.close();
      abertos.delete(i);
    }
  }

  async function baixa() {
    const vem = pedacos(sinal);
    await vem.next();
    const le = async (quanto: number) => {
      const { value } = await vem.next(quanto);
      if (!value) throw new Error("o filme acabou antes da hora");
      return value;
    };
    const tamanho = new DataView((await le(4)).buffer).getUint32(0, true);
    const lido = JSON.parse(new TextDecoder().decode(await le(tamanho))) as Indice;
    for (const { elemento } of folhas) {
      elemento.width = lido.largura;
      elemento.height = lido.altura;
    }
    indice = lido;
    let vieram = 0;
    for (const [i, bytes] of lido.ordem) {
      arquivos[i] = new Blob([await le(bytes)], { type: "image/webp" });
      vieram++;
      if (!descansando && (vieram <= BASTAM || fica(i))) await abre(i);
      if (vieram === BASTAM) {
        pronto = true;
        aoMudar();
      }
    }
    await vem.next(0);
  }
  // Sem o filme, a página segue com as três imagens paradas até o 3D chegar
  void baixa().catch(() => {});

  /** Os dois quadros abertos em volta do ponto. */
  function emVolta(ponto: number, todos: Quadro[]): [number, number] {
    let antes = -1;
    let depois = -1;
    for (const i of abertos.keys()) {
      const onde = todos[i]?.[0] ?? 0;
      if (onde <= ponto && i > antes) antes = i;
      if (onde > ponto && (depois < 0 || i < depois)) depois = i;
    }
    if (antes < 0) antes = depois;
    return [antes, depois < 0 ? antes : depois];
  }

  /** Deixa os dois quadros nas folhas, trocando só a que não serve mais. */
  function carrega(a: number, b: number) {
    for (const [quer, outro] of [
      [a, b],
      [b, a],
    ] as const) {
      if (folhas.some(({ quadro }) => quadro === quer)) continue;
      const folha = folhas.find(({ quadro }) => quadro !== outro);
      const imagem = abertos.get(quer);
      if (!folha || !imagem) continue;
      folha.pincel?.drawImage(imagem, 0, 0);
      folha.quadro = quer;
    }
  }

  return {
    get pronto() {
      return pronto;
    },
    get aumento() {
      return aumento;
    },
    descansa() {
      descansando = true;
      for (const imagem of abertos.values()) imagem.close();
      abertos.clear();
    },
    poe(ponto, luz, parado) {
      if (!indice || !pronto) return 0;
      descansando = false;
      const { quadros: todos, largura, altura } = indice;
      const aqui = Math.max(0, todos.filter(([onde]) => onde <= ponto).length - 1);
      if (aqui !== perto || abertos.size < BASTAM) {
        perto = aqui;
        arruma();
      }
      const [a, b] = emVolta(ponto, todos);
      const antes = todos[a];
      const depois = todos[b];
      if (!antes || !depois) return 0;
      carrega(a, b);

      const mistura = a === b ? 0 : (ponto - antes[0]) / (depois[0] - antes[0]);
      const entre = (de: number, ate: number) => de + (ate - de) * mistura;
      const x = entre(antes[1], depois[1]);
      const y = entre(antes[2], depois[2]);
      const tamanho = antes[3] * (depois[3] / antes[3]) ** mistura;

      // Mesma altura do 3D. Só numa tela mais larga que o quadro ele cresce, para cobrir os lados
      const { clientWidth: W, clientHeight: H } = cenario;
      const h = Math.max(H, (W * altura) / largura);
      const w = (h * largura) / altura;
      aumento = h / Math.max(1, H);
      const some = parado ? Math.round(mistura) : Math.min(1, Math.max(0, (mistura - 0.5) / DISSOLVE + 0.5));
      moldura.classList.toggle("parado", parado);
      folhas.forEach(({ elemento, quadro }, k) => {
        const deste = todos[quadro];
        if (!deste) return;
        const escala = tamanho / deste[3];
        const dx = ((x - deste[1] * escala) * w) / 2;
        const dy = ((deste[2] * escala - y) * h) / 2;
        const tela = (h * MARGEM * escala) / altura;
        const anda = `translate(${dx.toFixed(2)}px, ${dy.toFixed(2)}px)`;
        elemento.style.transform = `translate(-50%, -50%) ${anda} scale(${tela.toFixed(5)})`;
        // A folha de baixo fica inteira; a de cima mostra o quanto o quadro dela vale
        const vale = quadro === a ? 1 - some : quadro === b ? some : 0;
        elemento.style.opacity = k === 0 ? "1" : (a === b && quadro === a ? 1 : vale).toFixed(3);
      });
      quadros.style.opacity = luz.toFixed(3);
      return (mistura < 0.5 ? antes : depois)[4];
    },
  };
}
