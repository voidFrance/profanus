import type { ReactNode } from "react";
import { Icone } from "../icones";
import { Secao } from "../secao";

type Tom = "forte" | "fraca" | "corpo" | "posse" | "vazou" | "antes" | "depois" | "titulo" | "hash";

/** Uma linha do relatório. A comprida quebra com recuo, e o `tom` dá a cor do que ela diz. */
function Linha({ tom, children }: { tom?: Tom; children: ReactNode }) {
  return <p className={tom ? `relatorio-linha relatorio-${tom}` : "relatorio-linha"}>{children}</p>;
}

/** Trecho que não quebra no meio: endereço, sigla, rota. */
function Junto({ children }: { children: ReactNode }) {
  return <span className="relatorio-junto">{children}</span>;
}

function EvidenciaHttp() {
  return (
    <>
      <div className="relatorio-codigo">
        <Linha>
          $ dig +short TXT <Junto>_profanus.alvo.exemplo.br</Junto>
        </Linha>
        <Linha tom="posse">
          <Icone nome="visto" /> <Junto>&quot;profanus-verify=7f3a9c21&quot;</Junto> · posse confirmada antes
          da varredura
        </Linha>
      </div>
      <div className="relatorio-codigo relatorio-pedido">
        <Linha tom="forte">
          GET /v1/tenants/
          <wbr />
          ten_99281a/ledger HTTP/1.1
        </Linha>
        <Linha tom="fraca">Host: api.alvo.exemplo.br</Linha>
        <Linha tom="fraca">
          Cookie: session=usr_01_org_0011b <Junto>(organização diferente)</Junto>
        </Linha>
        <Linha tom="vazou">
          <span>&lt; HTTP/1.1 200 OK · vazamento entre organizações confirmado</span>
        </Linha>
        <Linha tom="corpo">
          {`{"tenant_id":"ten_99281a",`}
          <wbr />
          {`"balance_brl":"48210.50",`}
          <wbr />
          {`"status":"active"}`}
        </Linha>
      </div>
    </>
  );
}

function Correcao() {
  return (
    <>
      <p className="relatorio-nota">
        Vincule a consulta ao tenant da sessão autenticada no banco (ou via RLS) em vez de confiar no
        parâmetro da rota.
      </p>
      <div className="relatorio-codigo relatorio-pedido">
        <Linha tom="fraca">-- sql/queries/ledger.sql</Linha>
        <Linha tom="antes">- SELECT id, balance_brl FROM ledgers WHERE tenant_id = $1;</Linha>
        <Linha tom="depois">+ SELECT id, balance_brl FROM ledgers</Linha>
        <Linha tom="depois">
          + WHERE tenant_id = $1 AND org_id = current_setting(
          <wbr />
          &apos;app.org_id&apos;);
        </Linha>
      </div>
      <p className="relatorio-validacao">
        Validação: repetir o pedido com a sessão usr_01 deve retornar{" "}
        <b className="relatorio-junto">403 Forbidden</b> ou <b className="relatorio-junto">404 Not Found</b>.
      </p>
    </>
  );
}

function Manifesto() {
  return (
    <>
      <div className="relatorio-codigo relatorio-manifesto">
        <Linha tom="titulo"># Relatório Profanus · api.alvo.exemplo.br</Linha>
        <Linha tom="fraca">
          ## [CRÍTICO] F-01 · Leitura <Junto>cross-tenant</Junto> em{" "}
          <Junto>/v1/tenants/&#123;id&#125;/ledger</Junto>
        </Linha>
        <Linha tom="corpo">- Vetor: BOLA / IDOR em rota autenticada</Linha>
        <Linha tom="corpo">- Prova reproduzível: pedido + resposta anexados abaixo</Linha>
        <Linha tom="corpo">
          - Escopo autorizado: TXT <Junto>_profanus.alvo.exemplo.br</Junto>
        </Linha>
        <Linha tom="hash">
          sha256:6f02c1a8e3b9d036
          <wbr />
          a41e8c77f0192b5a
        </Linha>
      </div>
      <p className="relatorio-nota">
        Formato Markdown pronto para abrir issue, anexar em auditoria ou passar direto ao agente de correção
        do seu repositório.
      </p>
    </>
  );
}

/** As camadas da prova, as mesmas de `components/landing/evidence-dossier`. */
const ABAS = [
  { codigo: "01", nome: "Evidência HTTP", conteudo: <EvidenciaHttp /> },
  { codigo: "02", nome: "Correção", conteudo: <Correcao /> },
  { codigo: "03", nome: "Manifesto .md", conteudo: <Manifesto /> },
];

const LEITURAS = [
  { valor: "simples", nome: "Simples" },
  { valor: "tecnica", nome: "Técnico" },
];

/** O mesmo achado, para quem não é técnico. Se o exemplo das abas mudar, este texto muda junto. */
const EM_PORTUGUES_CLARO = [
  {
    titulo: "O que aconteceu",
    texto: "Alguém entrou com a conta de uma organização e viu o saldo de outra: R$\u00a048.210,50.",
  },
  {
    titulo: "A prova",
    texto: "O servidor entregou os dados. O certo era negar o pedido.",
  },
  {
    titulo: "Como corrigir",
    texto: "A cada pedido, o sistema deve conferir se quem pede é dono daquela informação.",
  },
];

/** O HTML já é o relatório inteiro: sem JavaScript, as três abas e a leitura simples vêm em sequência. */
export function Relatorio() {
  return (
    <Secao
      nome="relatorio"
      className="secao secao-alterna relatorio"
      id="relatorio"
      aria-labelledby="relatorio-titulo"
    >
      <span className="relatorio-luz" aria-hidden="true" />
      <div className="envolve relatorio-quadro">
        <div className="relatorio-fala">
          <h2 className="fala" id="relatorio-titulo">
            Você recebe a prova de cada falha.
          </h2>
          <p className="tecnica">
            Pedido, resposta, correção e <Junto>SHA-256</Junto>
          </p>
          <div className="relatorio-escolha" role="group" aria-label="Leitura do relatório">
            {LEITURAS.map(({ valor, nome }, i) => (
              <button
                key={valor}
                type="button"
                value={valor}
                aria-pressed={i === 0}
                aria-label={nome}
                data-nome={nome}
              >
                {nome}
              </button>
            ))}
          </div>
          <p className="sr-only relatorio-recado" role="status" />
        </div>

        <div className="relatorio-caixa">
          <span className="relatorio-risco" aria-hidden="true" />
          <div className="relatorio-cabeca">
            <p className="relatorio-achado">Achado crítico · BOLA / IDOR</p>
            <p>Exemplo ilustrativo · Relatório&nbsp;.md</p>
          </div>

          <div className="relatorio-leituras">
            <div className="relatorio-tecnica">
              <div className="relatorio-abas" role="tablist" aria-label="Camadas da prova">
                {ABAS.map(({ codigo, nome }, i) => (
                  <button
                    key={codigo}
                    type="button"
                    role="tab"
                    id={`relatorio-aba-${codigo}`}
                    aria-controls={`relatorio-painel-${codigo}`}
                    aria-selected={i === 0}
                    tabIndex={i === 0 ? 0 : -1}
                  >
                    <b>{codigo}</b> <span>{nome}</span>
                  </button>
                ))}
              </div>
              <div className="relatorio-paineis">
                {ABAS.map(({ codigo, nome, conteudo }, i) => (
                  <div
                    key={codigo}
                    className={i === 0 ? "relatorio-painel relatorio-aberto" : "relatorio-painel"}
                    role="tabpanel"
                    id={`relatorio-painel-${codigo}`}
                    aria-labelledby={`relatorio-aba-${codigo}`}
                    tabIndex={0}
                  >
                    <h3 className="relatorio-nome">
                      {codigo} {nome}
                    </h3>
                    {conteudo}
                  </div>
                ))}
              </div>
            </div>

            <div className="relatorio-simples">
              {EM_PORTUGUES_CLARO.map(({ titulo, texto }) => (
                <div key={titulo} className="relatorio-parte">
                  <h3>{titulo}</h3>
                  <p>{texto}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="relatorio-pe">
            <p>
              <span className="relatorio-alta">Posse:</span> TXT <Junto>_profanus.alvo.exemplo.br</Junto>
            </p>
            <p className="relatorio-selo">SHA-256 selado</p>
          </div>
        </div>
      </div>
    </Secao>
  );
}
