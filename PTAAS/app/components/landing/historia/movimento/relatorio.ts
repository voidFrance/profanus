import type { Monta } from "../tipos";

const nada = () => {};

/** Lê uma curva do CSS (`--sai`, `--vai`), para o JavaScript e o estilo andarem no mesmo passo. */
const curva = (secao: HTMLElement, nome: string) => getComputedStyle(secao).getPropertyValue(nome).trim();

/**
 * Técnico e Simples: duas leituras no mesmo lugar. A escondida sai da leitura e do Tab na hora.
 * `convida` empurra de leve a parte clara dos botões, para mostrar que há outra leitura.
 */
function ligaLeituras(secao: HTMLElement) {
  const escolha = secao.querySelector<HTMLElement>(".relatorio-escolha");
  const recado = secao.querySelector<HTMLElement>(".relatorio-recado");
  const tecnica = secao.querySelector<HTMLElement>(".relatorio-tecnica");
  const simples = secao.querySelector<HTMLElement>(".relatorio-simples");
  if (!escolha || !recado || !tecnica || !simples) return { convida: nada, desliga: nada };

  const botoes = [...escolha.querySelectorAll<HTMLButtonElement>("button")];
  const aviso = document.createTextNode("");
  const ouvintes = new AbortController();
  const { signal } = ouvintes;
  const convites: Animation[] = [];
  let tocou = false;

  const mostra = (leitura: string) => {
    secao.dataset.leitura = leitura;
    for (const botao of botoes) botao.setAttribute("aria-pressed", String(botao.value === leitura));
    tecnica.inert = leitura !== "tecnica";
    simples.inert = leitura !== "simples";
  };

  for (const botao of botoes) {
    botao.addEventListener(
      "click",
      () => {
        if (botao.value === secao.dataset.leitura) return;
        mostra(botao.value);
        aviso.data = botao.value === "simples" ? "Leitura simples na tela." : "Leitura técnica na tela.";
      },
      { signal },
    );
  }

  const paraConvite = () => {
    tocou = true;
    for (const convite of convites) convite.cancel();
  };
  escolha.addEventListener("pointerdown", paraConvite, { signal });
  escolha.addEventListener("focusin", paraConvite, { signal });

  const convida = () => {
    if (tocou || secao.dataset.leitura !== "simples") return;
    const vai = curva(secao, "--vai");
    const recortes: Record<string, [string, string]> = {
      simples: ["inset(0 0% 0 0%)", "inset(0 12% 0 0%)"],
      tecnica: ["inset(0 100% 0 0%)", "inset(0 88% 0 0%)"],
    };
    for (const botao of botoes) {
      const [parado, empurrado] = recortes[botao.value] ?? [];
      if (!parado || !empurrado) continue;
      convites.push(
        botao.animate(
          [
            { clipPath: parado, easing: vai },
            { clipPath: empurrado, easing: vai, offset: 0.38 },
            { clipPath: parado, offset: 0.7 },
            { clipPath: parado },
          ],
          { duration: 1100, iterations: 2, pseudoElement: "::after" },
        ),
      );
    }
  };

  recado.append(aviso);
  mostra("simples");

  const desliga = () => {
    ouvintes.abort();
    paraConvite();
    mostra("simples");
    tecnica.inert = false;
    simples.inert = false;
    delete secao.dataset.leitura;
    aviso.remove();
  };
  return { convida, desliga };
}

/** As abas da leitura técnica. Setas, Home e End trocam na hora. */
function ligaAbas(secao: HTMLElement) {
  const lista = secao.querySelector<HTMLElement>("[role=tablist]");
  if (!lista) return nada;

  const abas = [...lista.querySelectorAll<HTMLElement>("[role=tab]")];
  const paineis = [...secao.querySelectorAll<HTMLElement>("[role=tabpanel]")];
  const ouvintes = new AbortController();
  const { signal } = ouvintes;

  const abre = (aberta: number) => {
    abas.forEach((aba, i) => {
      aba.setAttribute("aria-selected", String(i === aberta));
      aba.tabIndex = i === aberta ? 0 : -1;
    });
    paineis.forEach((painel, i) => painel.classList.toggle("relatorio-aberto", i === aberta));
  };

  abas.forEach((aba, i) => {
    aba.addEventListener("click", () => abre(i), { signal });
    aba.addEventListener(
      "keydown",
      (evento) => {
        if (evento.altKey || evento.ctrlKey || evento.metaKey || evento.shiftKey) return;
        const ultima = abas.length - 1;
        let destino: number;
        if (evento.key === "ArrowRight") destino = i === ultima ? 0 : i + 1;
        else if (evento.key === "ArrowLeft") destino = i === 0 ? ultima : i - 1;
        else if (evento.key === "Home") destino = 0;
        else if (evento.key === "End") destino = ultima;
        else return;
        evento.preventDefault();
        abre(destino);
        abas[destino]?.focus();
      },
      { signal },
    );
  });

  return () => {
    ouvintes.abort();
    abre(0);
  };
}

/**
 * A chegada: a luz vermelha da porta corre a borda de cima da seção, desce até o alto da caixa,
 * e o relatório se imprime embaixo dela, uma linha de cada vez. O "200 OK" bate por último.
 */
function ligaChegada(secao: HTMLElement, aoTerminar: () => void) {
  const caixa = secao.querySelector<HTMLElement>(".relatorio-caixa");
  const cabeca = secao.querySelector<HTMLElement>(".relatorio-cabeca");
  const risco = secao.querySelector<HTMLElement>(".relatorio-risco");
  const luz = secao.querySelector<HTMLElement>(".relatorio-luz");
  const vazou = secao.querySelector<HTMLElement>(".relatorio-vazou");
  if (!caixa || !cabeca || !risco || !luz || !vazou) return nada;

  // Quem já está com a caixa na tela, ou já passou dela, fica com o relatório inteiro.
  if (caixa.getBoundingClientRect().top < innerHeight) return nada;

  const sai = curva(secao, "--sai");
  const vai = curva(secao, "--vai");
  const linhas = [...secao.querySelectorAll<HTMLElement>(".relatorio-aberto .relatorio-linha")];
  const fila = [...linhas.filter((linha) => linha !== vazou), vazou];
  const animacoes = new Set<Animation>();
  const relogios = new Set<number>();
  const rolagem = new AbortController();
  const entrada = new AbortController();
  let acesaEm = 0;
  let descendo = false;
  let pousou = false;
  let imprimindo = false;

  const anima = (alvo: Element, quadros: PropertyIndexedKeyframes, opcoes: KeyframeAnimationOptions) => {
    const animacao = alvo.animate(quadros, { fill: "backwards", ...opcoes });
    animacoes.add(animacao);
    animacao.onfinish = () => animacoes.delete(animacao);
    return animacao;
  };
  const paraAnimacoes = () => {
    for (const animacao of animacoes) animacao.cancel();
    animacoes.clear();
  };
  const depois = (espera: number, faz: () => void) => {
    const relogio = window.setTimeout(() => {
      relogios.delete(relogio);
      faz();
    }, espera);
    relogios.add(relogio);
  };
  const clareia = (duration: number) => {
    anima(risco, { opacity: [1, 0] }, { duration, easing: sai, pseudoElement: "::after" });
  };

  const bate = () => {
    rolagem.abort();
    anima(vazou, { clipPath: ["inset(0 100% 0 0)", "inset(0)"] }, { duration: 260, easing: sai });
    anima(vazou, { opacity: [0.9, 0] }, { duration: 1100, easing: sai, pseudoElement: "::after" });
    const texto = vazou.firstElementChild;
    if (texto) {
      const quadros = { opacity: [0, 1], transform: ["scale(1.08)", "none"] };
      anima(texto, quadros, { delay: 50, duration: 260, easing: sai });
    }
    const bloco = vazou.parentElement;
    if (bloco) {
      const quadros = { transform: ["none", "translateX(4px)", "none"] };
      anima(bloco, quadros, { delay: 60, duration: 280, easing: sai });
    }
    clareia(1500);
    depois(1600, aoTerminar);
  };

  // Só imprime a linha que já está na tela: no celular o relatório é alto, e a impressão acompanha a leitura.
  const imprime = () => {
    const linha = fila[0];
    if (imprimindo || !linha || linha.getBoundingClientRect().top > innerHeight * 0.94) return;
    fila.shift();
    linha.classList.remove("relatorio-apagada");
    if (linha === vazou) {
      bate();
      return;
    }
    imprimindo = true;
    anima(linha, { clipPath: ["inset(0 100% 0 0)", "inset(0)"] }, { duration: 170, easing: "steps(12)" });
    depois(fila[0] === vazou ? 245 : 75, () => {
      imprimindo = false;
      imprime();
    });
  };

  const pousa = (comLuz: boolean) => {
    pousou = true;
    paraAnimacoes();
    secao.classList.remove("relatorio-espera", "relatorio-acesa");
    secao.classList.add("relatorio-pousou");
    if (comLuz) {
      // A caixa abre para baixo, já com o risco e o cabeçalho acesos.
      const aberto = `inset(-72px -1px calc(100% - ${cabeca.offsetHeight + 2}px))`;
      anima(caixa, { clipPath: [aberto, "inset(-72px -1px 0px)"] }, { duration: 400, easing: sai });
      clareia(1400);
    }
    depois(comLuz ? 120 : 0, imprime);
  };

  const desce = () => {
    descendo = true;
    const de = luz.getBoundingClientRect();
    const ate = caixa.getBoundingClientRect();
    const fim = `translate(${ate.left - de.left}px, ${ate.top - de.top}px) scaleX(${ate.width / de.width})`;
    // A luz fica um instante na borda antes de descer.
    const delay = Math.max(0, 260 - (performance.now() - acesaEm));
    const quadros = { transform: ["none", fim] };
    const viagem = anima(luz, quadros, { delay, duration: 560, easing: vai, fill: "both" });
    viagem.onfinish = () => pousa(true);
  };

  const acompanha = () => {
    if (pousou) {
      imprime();
      return;
    }
    const altura = caixa.getBoundingClientRect().top / innerHeight;
    // Quem rola depressa não espera a luz descer: com a caixa já alta na tela, ela aparece na hora.
    if (altura < 0.55) pousa(false);
    else if (altura < 0.78 && !descendo) desce();
  };

  const acende = () => {
    acesaEm = performance.now();
    secao.classList.add("relatorio-acesa");
    for (const pseudoElement of ["::before", "::after"]) {
      const quadros = { transform: ["scaleX(0.12)", "none"], opacity: [0, 1, 1] };
      anima(luz, quadros, { duration: 640, easing: sai, pseudoElement });
    }
    addEventListener("scroll", acompanha, { passive: true, signal: rolagem.signal });
    addEventListener("resize", acompanha, { signal: rolagem.signal });
    acompanha();
  };

  // A margem enorme de cima faz valer também para quem já passou da seção num pulo.
  const olheiro = new IntersectionObserver(
    (avisos) => {
      if (!avisos.at(-1)?.isIntersecting) return;
      olheiro.disconnect();
      acende();
    },
    { rootMargin: "100000px 0px -3% 0px" },
  );

  const para = () => {
    olheiro.disconnect();
    rolagem.abort();
    entrada.abort();
    for (const relogio of relogios) clearTimeout(relogio);
    relogios.clear();
    paraAnimacoes();
    for (const linha of linhas) linha.classList.remove("relatorio-apagada");
    secao.classList.remove("relatorio-espera", "relatorio-acesa");
  };
  // Quem entra na caixa pelo teclado ou pelo toque também não espera.
  const conclui = () => {
    para();
    secao.classList.add("relatorio-pousou");
  };
  caixa.addEventListener("focusin", conclui, { signal: entrada.signal });
  caixa.addEventListener("click", conclui, { signal: entrada.signal });

  for (const linha of linhas) linha.classList.add("relatorio-apagada");
  secao.classList.add("relatorio-espera");
  olheiro.observe(secao);

  return () => {
    para();
    secao.classList.remove("relatorio-pousou");
  };
}

export const monta: Monta = (secao, { reduzido }) => {
  const leituras = ligaLeituras(secao);
  const desligaAbas = ligaAbas(secao);
  const desligaChegada = reduzido ? nada : ligaChegada(secao, leituras.convida);
  return () => {
    desligaChegada();
    desligaAbas();
    leituras.desliga();
  };
};
