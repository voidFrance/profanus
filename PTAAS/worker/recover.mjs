/**
 * Recuperação de runs órfãos e helper de transação por org (RLS).
 * Extraído de index.mjs para ser testável sem arrancar o worker (index.mjs corre
 * main() ao importar). Sem dependências: recebe o pool e o logger por parâmetro.
 */
import fs from 'node:fs';
import path from 'node:path';

/** Corre fn dentro de uma transação com app.org_id posto (RLS). */
export async function withOrg(pool, orgId, fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.org_id', $1, true)", [orgId]);
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Runs 'running' órfãos (worker morto a meio): passado o limiar, viram error.
 * Só corre no arranque; o limiar por omissão (30 min) é maior que o timeout do motor.
 *
 * Em cada caminho, o run vira 'error' e os créditos voltam na MESMA transação.
 * @param {object} pool        pg.Pool
 * @param {() => Promise<string[]>} getOrgIds  orgs a varrer quando não há bypass RLS
 * @param {number} staleSec    limiar em segundos (0 desliga)
 * @param {boolean} bypassRls  true = role com BYPASSRLS/superuser: fila global
 * @param {(level: string, event: string, fields?: object) => void} log
 * @returns {Promise<number>} runs recuperados
 */
export async function recoverStale(pool, getOrgIds, staleSec, bypassRls, log = () => {}) {
  if (!staleSec) return 0;

  if (bypassRls) {
    // Uma transação só: run vira error E os créditos voltam juntos — no meio do
    // caminho não fica reserva 'reserved' pendurada num run já error.
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const lock = await client.query("SELECT pg_try_advisory_xact_lock(hashtext('profanus:recover-stale')) AS ok");
      if (!lock.rows[0]?.ok) {
        await client.query('COMMIT');
        return 0;
      }
      const res = await client.query(
        `
        UPDATE runs
           SET state = 'error',
               finished_at = now(),
               counters = counters || '{"worker_lost":1}'::jsonb
         WHERE state = 'running'
           AND started_at < now() - make_interval(secs => $1::int)
        RETURNING id::text AS id, org_id::text AS org_id, mode
        `,
        [staleSec],
      );
      for (const row of res.rows) {
        if (row.mode === 'fixture') continue;
        const closed = await client.query(
          "SELECT credit_close_run($1::uuid, 'error', $2::uuid) AS amount",
          [row.id, row.org_id],
        );
        const amount = Number(closed.rows[0]?.amount ?? 0);
        if (amount > 0) {
          log('info', 'credit.refunded', { runId: row.id, orgId: row.org_id, amount });
        }
      }
      await client.query('COMMIT');
      // Logs e retorno dentro do escopo de `res` (achado: ReferenceError se
      // referenciado fora do try — node --check não apanha).
      for (const row of res.rows) {
        log('warn', 'run.stale_recovered', { runId: row.id, orgId: row.org_id });
      }
      return res.rowCount ?? 0;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  let recovered = 0;
  for (const orgId of await getOrgIds()) {
    try {
      const rows = await withOrg(pool, orgId, async (client) => {
        const res = await client.query(
          `
          UPDATE runs
             SET state = 'error',
                 finished_at = now(),
                 counters = counters || '{"worker_lost":1}'::jsonb
           WHERE org_id = $1::uuid
             AND state = 'running'
             AND started_at < now() - make_interval(secs => $2::int)
          RETURNING id::text AS id, mode
          `,
          [orgId, staleSec],
        );
        // Mesma transação: run não vira error sem os créditos devolvidos (live apenas).
        for (const row of res.rows) {
          if (row.mode === 'fixture') continue;
          await client.query("SELECT credit_close_run($1::uuid, 'error', $2::uuid)", [
            row.id,
            orgId,
          ]);
        }
        return res.rows;
      });
      for (const row of rows) {
        recovered += 1;
        log('warn', 'run.stale_recovered', { runId: row.id, orgId });
      }
    } catch (err) {
      log('error', 'run.stale_recover_failed', { orgId, error: err.message });
    }
  }
  return recovered;
}

/**
 * A3: runs 'done' sem nenhuma linha em evidence (últimos 30 dias). Se existir
 * <evidenceDir>/<run>/evidence.json volta a gravar; senão counters.evidence_lost=1
 * (o estado não muda).
 * @param {object} pool
 * @param {() => Promise<string[]>} getOrgIds
 * @param {string} evidenceDir
 * @param {{persist: Function, readManifest: (file: string) => any, log?: Function}} deps
 * @returns {Promise<{repersisted: number, lost: number}>}
 */
export async function recoverEvidence(pool, getOrgIds, evidenceDir, deps) {
  const { persist, readManifest, log = () => {} } = deps;
  const out = { repersisted: 0, lost: 0 };
  for (const orgId of await getOrgIds()) {
    let rows;
    try {
      rows = await withOrg(pool, orgId, async (client) => {
        const res = await client.query(
          `
          SELECT r.id::text AS id, r.org_id::text AS org_id
            FROM runs r
           WHERE r.state = 'done'
             AND r.org_id = $1::uuid
             AND r.finished_at > now() - interval '30 days'
             AND NOT EXISTS (SELECT 1 FROM evidence e WHERE e.run_id = r.id)
             AND COALESCE((r.counters ->> 'evidence_lost')::int, 0) = 0
          `,
          [orgId],
        );
        return res.rows;
      });
    } catch (err) {
      log('error', 'evidence.recover_query_failed', { orgId, error: err.message });
      continue;
    }
    for (const row of rows) {
      const runDir = path.join(evidenceDir, row.id);
      const manifestFile = path.join(runDir, 'evidence.json');
      try {
        let files = null;
        if (fs.existsSync(manifestFile)) {
          const manifest = readManifest(manifestFile);
          if (Array.isArray(manifest?.files) && manifest.files.length > 0) files = manifest.files;
        }
        const inserted = files ? await persist(row.org_id, row.id, runDir, files) : 0;
        if (inserted > 0) {
          out.repersisted += 1;
          log('info', 'evidence.repersisted', { runId: row.id, orgId, inserted });
          continue;
        }
        await withOrg(pool, orgId, (client) =>
          client.query(
            `UPDATE runs SET counters = counters || '{"evidence_lost":1}'::jsonb WHERE id = $1::uuid`,
            [row.id],
          ),
        );
        out.lost += 1;
        log('warn', 'evidence.lost', { runId: row.id, orgId });
      } catch (err) {
        log('error', 'evidence.recover_failed', { runId: row.id, orgId, error: err.message });
      }
    }
  }
  return out;
}

/** hmac_nonces (global, sem RLS): apaga linhas com mais de 7 dias. */
export async function pruneNonces(pool, log = () => {}) {
  const res = await pool.query("DELETE FROM hmac_nonces WHERE created_at < now() - interval '7 days'");
  const pruned = res.rowCount ?? 0;
  if (pruned > 0) log('info', 'hmac_nonces.pruned', { pruned });
  return pruned;
}
