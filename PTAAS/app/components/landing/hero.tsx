import Link from "next/link";
import { Fingerprint } from "./fingerprint";

export function Hero() {
  return (
    <section className="pf-hero" aria-labelledby="intro">
      <div className="pf-intro">
        <div className="pf-index">Segurança de aplicações</div>
        <h1 id="intro">Pentest com prova de cada falha<span>.</span></h1>
        <p className="pf-lead">Veja as evidências e o impacto de cada falha. Saiba o que corrigir primeiro.</p>
        <div className="pf-actions">
          <Link href="/registro" className="pf-primary">Criar conta
            <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><path d="M2 10h15m-6-6 6 6-6 6"/></svg>
          </Link>
          <a href="#relatorio">Ver relatório
            <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M10 2v15m-6-6 6 6 6-6"/></svg>
          </a>
        </div>
        <ul className="pf-proof" aria-label="O que está incluído">
          <li>Posse verificada</li>
          <li>Evidência SHA-256</li>
          <li>Relatório em Markdown</li>
        </ul>
      </div>
      <div className="pf-art"><Fingerprint /></div>
    </section>
  );
}

export function Process() {
  return (
    <section id="como-funciona" className="pf-process landing-section" aria-label="Como funciona">
      <ol>
        <li><h2>Crie sua conta</h2><p>Escolha o plano que atende à sua equipe.</p></li>
        <li><h2>Confirme o domínio</h2><p>O teste só começa com a sua autorização.</p></li>
        <li><h2>Defina prioridades</h2><p>Use as evidências do relatório para organizar as correções por gravidade.</p></li>
      </ol>
    </section>
  );
}
