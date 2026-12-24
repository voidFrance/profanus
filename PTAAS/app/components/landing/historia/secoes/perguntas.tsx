import Link from "next/link";
import { QUESTIONS } from "@/components/landing/faq";
import { Icone } from "../icones";
import { Secao } from "../secao";

export function Perguntas() {
  return (
    <Secao nome="perguntas" id="perguntas" className="secao perguntas" aria-labelledby="perguntas-titulo">
      <div className="perguntas-fundo" aria-hidden="true" />
      <div className="envolve perguntas-grade">
        <div className="perguntas-lado">
          <h2 id="perguntas-titulo" className="titulo-secao">
            Perguntas frequentes
          </h2>
          <p className="perguntas-intro">
            Dúvidas técnicas sobre escopo, posse de domínio ou contrato? Consulte os endpoints e limites na
            documentação.
          </p>
          <Link href="/docs" className="perguntas-doc">
            <span>Ler documentação</span>
            <Icone nome="seta" />
          </Link>
        </div>
        <div className="perguntas-lista">
          {QUESTIONS.map(({ question, answer }, n) => (
            <details key={question} className="perguntas-item">
              <summary className="perguntas-pergunta">
                <span className="perguntas-numero" aria-hidden="true">
                  {String(n + 1).padStart(2, "0")}
                </span>
                <span className="perguntas-texto">{question}</span>
                <span className="perguntas-mais" aria-hidden="true">
                  <Icone nome="mais" />
                </span>
                <span className="perguntas-fresta" aria-hidden="true">
                  <i />
                </span>
              </summary>
              <div className="perguntas-resposta">
                <p>{answer}</p>
              </div>
            </details>
          ))}
        </div>
      </div>
    </Secao>
  );
}
