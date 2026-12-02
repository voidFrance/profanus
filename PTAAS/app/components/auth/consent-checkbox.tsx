"use client";

export interface ConsentVersions {
  terms: string;
  privacy: string;
}

/** Um aceite cobre os dois textos; cada link abre a versão que está sendo aceita. */
export function ConsentCheckbox({
  versions,
  checked,
  disabled,
  error,
  onChange,
}: {
  versions: ConsentVersions;
  checked: boolean;
  disabled?: boolean | undefined;
  error?: string | undefined;
  onChange: (checked: boolean) => void;
}) {
  const linkClass =
    "text-ember-text underline decoration-ember underline-offset-4 transition-colors duration-140 ease-smooth hover:text-alabaster-100";
  return (
    <div className="flex flex-col gap-2">
      <label className="flex cursor-pointer items-start gap-3 text-body text-alabaster-300">
        <input
          type="checkbox"
          name="consent"
          required
          checked={checked}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "consent-error" : undefined}
          onChange={(event) => onChange(event.target.checked)}
          className="mt-1 size-4 shrink-0 accent-ember focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember-hot disabled:cursor-not-allowed"
        />
        <span>
          Li e aceito os{" "}
          <a href="/termos" target="_blank" rel="noopener" className={linkClass}>
            Termos de Uso
          </a>{" "}
          (versão {versions.terms}) e a{" "}
          <a href="/privacidade" target="_blank" rel="noopener" className={linkClass}>
            Política de Privacidade
          </a>{" "}
          (versão {versions.privacy}).
        </span>
      </label>
      {error ? (
        <p id="consent-error" role="alert" className="fx-print text-micro uppercase text-ember-text">
          ERRO — {error}
        </p>
      ) : null}
    </div>
  );
}
