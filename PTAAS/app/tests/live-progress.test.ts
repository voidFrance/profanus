// Progresso ao vivo: o app le os .live.json que o motor escreve enquanto varre.
import { register } from 'node:module';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

register(new URL('./esm-alias-loader.mjs', import.meta.url));

const { readLivePhases } = (await import('../lib/live-progress.ts')) as typeof import('../lib/live-progress');

const RUN = '11111111-2222-3333-4444-555555555555';

async function comPasta(fn: (base: string) => Promise<void>): Promise<void> {
  const base = await mkdtemp(join(tmpdir(), 'profanus-live-'));
  const antes = process.env.PROFANUS_EVIDENCE_DIR;
  process.env.PROFANUS_EVIDENCE_DIR = base;
  try {
    await fn(base);
  } finally {
    if (antes === undefined) delete process.env.PROFANUS_EVIDENCE_DIR;
    else process.env.PROFANUS_EVIDENCE_DIR = antes;
    await rm(base, { recursive: true, force: true });
  }
}

async function escrever(base: string, etapa: string, corpo: string): Promise<void> {
  const dir = join(base, RUN, 'progress');
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, `${etapa}.live.json`), corpo, 'utf8');
}

test('sem pasta de evidencia devolve lista vazia e nao rebenta a pagina', async () => {
  assert.deepEqual(await readLivePhases('nao-existe'), []);
});

test('le a etapa a correr, o passo atual e a ordem e0..e5', async () => {
  await comPasta(async (base) => {
    await escrever(base, 'e1', JSON.stringify({
      stage: 'e1',
      state: 'running',
      started_at: '2026-12-08T18:00:00Z',
      seconds: 12.5,
      steps: [{ step: 'katana', at: '2026-12-08T18:00:05Z' }, { step: 'ffuf', at: '2026-12-08T18:00:11Z' }],
    }));
    await escrever(base, 'e0', JSON.stringify({ stage: 'e0', state: 'done', seconds: 3, steps: [] }));

    const fases = await readLivePhases(RUN);
    assert.deepEqual(fases.map((f) => f.name), ['e0', 'e1']);
    const e1 = fases[1];
    assert.equal(e1?.state, 'running');
    assert.equal(e1?.step, 'ffuf');
    assert.equal(e1?.seconds, 12.5);
    assert.equal(e1?.startedAt?.toISOString(), '2026-12-08T18:00:00.000Z');
  });
});

test('ignora ficheiro a meio da escrita, a chave da cache e o .pkl', async () => {
  await comPasta(async (base) => {
    const dir = join(base, RUN, 'progress');
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, 'e2.live.json'), '{"stage": "e2", "sta', 'utf8');
    await writeFile(join(dir, 'e2.json'), '{"asset": "domain=x"}', 'utf8');
    await writeFile(join(dir, 'e2.pkl'), 'binario', 'utf8');
    assert.deepEqual(await readLivePhases(RUN), []);
  });
});
