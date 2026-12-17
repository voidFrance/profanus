import Image from "next/image";
import { CLIENTS } from "./clients";

export function ClientsMarquee() {
  return (
    <section className="pf-clients" aria-labelledby="clients-title">
      <h2 id="clients-title">Empresas que confiam no Profanus</h2>
      <ul>
        {CLIENTS.map(({ name, url, about, logo }) => (
          <li key={name}><a href={url} title={about} target="_blank" rel="noopener noreferrer">
            <Image unoptimized src={logo} alt="" width={32} height={32} />{name}
          </a></li>
        ))}
      </ul>
    </section>
  );
}
