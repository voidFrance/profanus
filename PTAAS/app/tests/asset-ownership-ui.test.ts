import { register } from 'node:module';
import test from 'node:test';
import assert from 'node:assert/strict';

register(new URL('./esm-alias-loader.mjs', import.meta.url));

const { ownershipStatusOf } = (await import(
  '../app/(app)/assets/[id]/data.ts'
)) as typeof import('../app/(app)/assets/[id]/data');

test('ownershipStatusOf: pending when verifiedAt is null', () => {
  assert.equal(
    ownershipStatusOf({ verifiedAt: null, verificationExpiresAt: null }, Date.now()),
    'pending',
  );
});

test('ownershipStatusOf: verified when verifiedAt is set and expiresAt is in the future', () => {
  const now = Date.UTC(2026, 11, 8, 12, 0, 0);
  assert.equal(
    ownershipStatusOf(
      {
        verifiedAt: new Date(now - 2 * 86_400_000),
        verificationExpiresAt: new Date(now + 5 * 86_400_000),
      },
      now,
    ),
    'verified',
  );
});

test('ownershipStatusOf: expired when verifiedAt is in the past and expiresAt <= now', () => {
  const now = Date.UTC(2026, 11, 8, 12, 0, 0);
  assert.equal(
    ownershipStatusOf(
      {
        verifiedAt: new Date(now - 8 * 86_400_000),
        verificationExpiresAt: new Date(now - 1000),
      },
      now,
    ),
    'expired',
  );
  // Exatamente no limite (<= now) também é vencida.
  assert.equal(
    ownershipStatusOf(
      {
        verifiedAt: new Date(now - 7 * 86_400_000),
        verificationExpiresAt: new Date(now),
      },
      now,
    ),
    'expired',
  );
  // Verificado legado sem verificationExpiresAt também exige reverificação.
  assert.equal(
    ownershipStatusOf(
      {
        verifiedAt: new Date(now - 30 * 86_400_000),
        verificationExpiresAt: null,
      },
      now,
    ),
    'expired',
  );
});
