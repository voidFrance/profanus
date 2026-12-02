import fs from 'node:fs';
import path from 'node:path';
import { NextResponse } from 'next/server';

/**
 * Liveness puro: prova que o processo Next responde. Não toca na base de dados
 * nem em nenhum recurso externo, por isso não serve como prontidão.
 *
 * Além disso, diz QUE CÓDIGO está no ar. O deploy em `/srv/profanus/app` é uma
 * cópia da árvore, não um checkout git, então não existe `git rev-parse` lá:
 * quem copia grava `BUILD_SHA` e `BUILD_AT` (`deploy/build-info.sh`). Sem isso,
 * ninguém sabe o que está no ar — e um bug de código já foi confundido com
 * "deploy atrasado" por horas.
 */

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const NO_STORE = { 'Cache-Control': 'no-store' } as const;

type Build = { sha: string; at: string };
let cache: Build | null = null;

function ler(nome: string): string {
  try {
    return fs.readFileSync(path.join(process.cwd(), nome), 'utf8').trim();
  } catch {
    return '';
  }
}

function build(): Build {
  if (cache) return cache;
  const envSha = (process.env.BUILD_SHA ?? '').trim();
  if (envSha) {
    cache = { sha: envSha, at: (process.env.BUILD_AT ?? '').trim() };
    return cache;
  }
  const sha = ler('BUILD_SHA');
  cache = sha ? { sha, at: ler('BUILD_AT') } : { sha: 'desconhecido', at: '' };
  return cache;
}

export function GET(): NextResponse {
  return NextResponse.json({ status: 'ok', build: build() }, { status: 200, headers: NO_STORE });
}
