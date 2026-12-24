# História (página inicial)

A home contada com uma parede de portas em 3D: cada porta é um cliente de um sistema, e a chave de um deles
abre a porta de outro. A rolagem é a do navegador; ela só diz em que ponto da história a parede está.

O HTML sai inteiro do servidor. Sem JavaScript, sem WebGL ou com menos movimento, a página continua completa,
com imagens paradas no lugar do 3D.

## Contrato

```tsx
<Historia>
  <Cenario />
  <main id="conteudo" tabIndex={-1}>
    <Topo />
    <Sinal nonce={nonce} />
    …as outras seções…
  </main>
</Historia>
```

| peça | prop | tipo | notas |
|---|---|---|---|
| `Sinal` | `nonce` | `string \| undefined` | o da CSP (`headers().get(NONCE_HEADER)`). Libera o script de `sinal.ts`. |

O bloco de fora precisa da classe `historia-pagina`: ela mantém a home escura para quem usa o painel no tema
claro.

## Desligar o 3D

Em `sinal.ts`, `HISTORIA_3D = false`. A página segue inteira, com as imagens paradas, e o three não é baixado.

## Quando o 3D carrega

O código do 3D (uns 170 KB) fica fora da abertura. Ele é pedido quando a chegada do topo termina e a pessoa mexe
na página (cursor, dedo, rolagem ou teclado), ou depois de 3 s sem gesto, sempre com a rolagem parada. É isso que
mantém a home dentro dos limites do `lighthouserc.json`: o Lighthouse não mexe na página, então a nota dele é a da
abertura, sem o 3D.

Montar o 3D leva de 1 a 3 s no Chrome e pode passar de 10 s no Firefox. Quem rola nesse tempo vê o **filme**: a
mesma cena em 42 quadros, tirados do 3D e presos à rolagem (`palco/filme.ts`). Ele é pedido logo depois do `load`,
em baixa prioridade, e os quadros espaçados vêm primeiro, então a história anda antes de o arquivo acabar. Quando o
3D fica pronto, entra por cima no mesmo ponto, e o filme devolve a memória.

## Onde fica cada coisa

| pasta ou arquivo | o que é |
|---|---|
| `historia.tsx` | a raiz, que liga a parede à rolagem, e o `Sinal`, o script do HTML |
| `sinal.ts` | como a página vai funcionar, decidido ainda dentro do HTML: classes `viva`, `parada` e `presa` |
| `secao.tsx` | liga o movimento de uma seção e desliga quando ela sai |
| `secoes/` | o conteúdo, em componentes de servidor. Só `planos-periodo.tsx` é de cliente |
| `movimento/` | um arquivo por seção: recebe o elemento e devolve como desligar |
| `estilo/` | um arquivo por seção; `historia.css` junta todos, na ordem |
| `palco/roteiro.ts` | que ponto da rolagem mostra o quê: tempos, luzes e falas |
| `palco/filme.ts` | a história em quadros, para antes do 3D e para quem não aguenta o 3D |
| `palco/camera.ts` | o caminho da câmera, na tela deitada e em pé |
| `palco/palco.ts` | a cena: renderizador, luzes, qualidade e desligamento |
| `palco/parede.ts`, `palco/chave.ts` | as portas e a chave; as peças ficam nos arquivos ao lado |
| `imagens/` | os quadros parados e os dois filmes (`filme.bin`, da tela deitada, e `filme-cel.bin`), tirados do próprio 3D |

## De onde vêm os dados

- Planos, preços e período: `app/precos/plans.ts` e `app/precos/billing.tsx`.
- Perguntas: `QUESTIONS`, em `components/landing/faq.tsx` (é o mesmo texto do JSON-LD).
- Clientes: `components/landing/clients.ts`. O script `add-client.mjs` continua valendo.
- Três fatos do topo: o preço de entrada sai de `plans.ts`.
- Relatório e passos: os textos são os de `evidence-dossier.tsx` e `hero.tsx`, copiados para `secoes/`.

## Ao mexer

- **Durante a rolagem, não crie nem remova elementos.** `reactbits-button-runtime.tsx` observa o `body` inteiro
  e relê todos os botões a cada mudança. Para trocar um texto, mude `no.data`, e não `textContent`.
- **Movimento que liga tem de desligar.** O React monta duas vezes em desenvolvimento, e quem vai a `/precos` e
  volta monta de novo. Desligar deixa o HTML como o servidor mandou.
- **CSS só dentro de `:where(.historia)`.** O `:where()` não pesa na conta de qual regra ganha.
- **`sinal()` vai como texto dentro do HTML.** Ela não pode usar nada de fora da função.
- **`<Sinal>` fica logo depois de `<Topo>`.** Antes dele, o navegador às vezes pinta só o menu, e o título fica para
  a segunda pintura. Mais abaixo, a seção que ele pulou apareceria sem as classes. Por isso a chegada do topo e a
  luz da parede não usam `viva`: dependem só de `prefers-reduced-motion`.
- **Ninguém escreve em `THREE.ShaderChunk`.** As mudanças de luz entram material por material (`palco/luz.ts`).
  Ao trocar a versão do three, confira a página: em desenvolvimento, o console avisa se um trecho mudou.
- **Mudou a altura do `Footer`?** Meça de novo o `--rodape`, em `estilo/chamada.css`.
- **Mudou a parede, a câmera, a luz ou os `CORTES` do roteiro?** As imagens e os filmes de `imagens/` precisam ser
  tirados outra vez. Senão a troca do filme para o 3D aparece.

## Quando a página fica com as imagens paradas

Menos movimento, economia de dados, navegador sem WebGL 2 e janela com menos de 260px de altura: a cena nem
prende a tela.

Aparelho lento demais, arquivo do 3D bloqueado e placa de vídeo que recusa um desenho ou cai no meio: a história
continua no filme, do mesmo ponto. Antes de desistir de um aparelho lento, o 3D baixa a resolução e tira a sombra.

Código que demora mais de 8 s, ou 3D que falha sem o filme ter chegado: a cena se solta, com as imagens paradas, e o
que está na tela não pula.

Se o código não chega nunca (um arquivo bloqueado, por exemplo), a página fica igual à de quem não tem
JavaScript, com tudo à vista.

## Como conferir

- `npx tsc --noEmit`, `tests/public-ux.test.ts` e `tests/a11y-gates.test.ts`.
- 360, 390, 768 e 1440 de largura; celular deitado; menos movimento; JavaScript desligado.
- Ir a `/precos` pelo menu e voltar: o 3D volta, com um `<canvas>` só (fora os dois do filme).
- Em desenvolvimento, `window.__historia` mostra o estado da cena, as medidas e os tempos.
