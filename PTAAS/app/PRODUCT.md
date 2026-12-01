# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Primary: developer or CTO at a small or mid-size company with no dedicated AppSec team. Their job is to know what is exposed on their own surface and fix it. Each finding has to arrive ready to paste into a ticket, without their having to learn a security tool. They read in pt-BR.

## Product Purpose

Profanus PTaaS is operated pentesting as a service. The client asks; the operator runs the engine (E0 recon to E5 report) with an agent and delivers a signed report.

- The client opens the report from a magic link. There is no account and no password.
- Each finding carries severity, CWE/CVE, endpoint, request and response evidence, the fixed version and a confidence level.
- Output formats: `.md` (ready for AI), JSON and SARIF.

Success is the client renewing. They renew because the diff between runs shows what closed, what opened and what stayed.

## Positioning

Pentest priced and delivered as PTaaS, not as a scanner: each report leaves the operator's hands, with the agent doing about 95% of the preparation. Each report is evidence, not a PDF:

- `sha256(report.md)`, `run_id` and a timestamp are stored and stamped in the front-matter.
- The client can prove nobody altered it, and the operator can prove what was delivered and when.

Ownership comes first: no target is tested before its ownership is proven.

## Operating Context

The operated flow (`PTAAS/PLANO-OPERACAO.md`) has eight steps:

1. The client receives an intake link (`/i/<token>`), registers the asset and pays.
2. The client proves ownership by DNS TXT, `/.well-known/profanus.txt` or a meta tag, then clicks "verificar".
3. The operator runs `profanus scan`.
4. The operator runs `profanus deliver`, which signs the report and sends it to the portal plus an email with the link.
5. The client opens `/p/<token>`, reads the findings, downloads the `.md` and marks items "corrigido".
6. The client requests a re-test. It enters a queue with an SLA, and the client sees "em fila desde…".
7. The operator scans again; the portal shows the diff.
8. The operator runs `profanus follow-up`; the agent writes the email listing what closed.

The client UI is a read-and-feedback portal. It has no "start test" button and no visible queues or quotas.

## Capabilities and Constraints

- The Python engine (E0–E5) is re-runnable and offline-first. `witness.py` re-runs each stage and proves its result.
- The app runs on Postgres 16 with RLS per `org_id`. It has its own auth (Argon2id, rotating session). Runs execute in an HMAC-signed worker.
- Billing is in credits via Pix, as the landing pricing shows. The exact mapping from credits to plan to run is still undecided.
- Interface language is pt-BR. Vocabulary: alvo, run/varredura, achado, evidência, prova de posse, re-teste.
- Undecided: SLA times per plan and the expiry of the magic link (the plan says 30 days but nothing confirms it).

## Brand Commitments

- Profanus is an umbrella brand. PTaaS is one of its products; `../../PLANO.md` describes another one (an open-source agent CLI plus a model API with Pix billing). Work on this app speaks for PTaaS without contradicting the umbrella brand.
- Voice: technical, direct, evidence-first. A claim comes with its proof ("o pedido, a resposta e o hash").
- The PROFANUS wordmark is a split-flap board (`components/brand/wordmark.tsx`).

## Evidence on Hand

- Clients in the "Quem acreditou primeiro" band: D0T1, OTTO, Guara Cloud, AbacatePay and NoctralSpy (`components/landing/clients.ts`). Rule: only companies with written authorization to use their brand.
- Runs against fixtures on `.invalid` targets: `PTAAS/ev/`, `PTAAS/evidence/`.
- Security reviews R01–R09: `PTAAS/security/`.
- Do not fabricate:
  - testimonials, metrics, benchmarks or numbers of clients served;
  - certifications;
  - claims of zero false positives (the method is in `PTAAS/docs/RESEARCH-ANTI-FP.md`, with no published rate).

## Product Principles

1. Proof before claim: every finding, status and delivery shows its evidence or hash.
2. Ownership first: nothing runs against a target without proven ownership.
3. The client reads; the operator executes. Client UI never pretends the client controls the engine.
4. The diff sells the renewal: always show closed / opened / stayed between runs.
5. No friction to come back: magic link, no account, the same link serves again.
