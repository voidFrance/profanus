import { db } from '@/db/client';
import { claimDeliveryNonce, markDeliveryNonceStatus } from '@/lib/hmac';
import { createResendMailer } from '@/lib/mailer';
import { handleDeliver } from '@/lib/operator/deliver';
import { dbDeliverStore } from '@/lib/operator/store';

const mailer = createResendMailer();

const nonce = {
  claim: (value: string, route: string, rawBody: string) =>
    db.transaction((tx) => claimDeliveryNonce(tx, value, route, rawBody)),
  markStatus: (value: string, status: number) =>
    db.transaction((tx) => markDeliveryNonceStatus(tx, value, status)),
};

/** Entrega de um run ao cliente (HMAC com nonce). Lógica em lib/operator/deliver.ts. */
export async function POST(request: Request) {
  return handleDeliver(request, {
    store: dbDeliverStore,
    mailer,
    nonce,
    baseUrl: process.env.PROFANUS_BASE_URL,
  });
}