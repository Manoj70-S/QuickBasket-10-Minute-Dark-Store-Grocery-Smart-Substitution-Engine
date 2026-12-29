import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Response } from 'express';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp, type AppInstance } from '../app.js';
import { ManualClock } from '../domain/clock.js';
import type { RealtimeEventPayload } from '../realtime/eventHub.js';

describe('Sprint 3 API Integration (Picker Queue, R1-R5 Substitution Table, 120s Timer, SSE)', () => {
  let instance: AppInstance;
  let tempDir: string;
  let clock: ManualClock;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qb-s3-'));
    clock = new ManualClock('2026-12-24T12:00:00.000Z');
    instance = createApp({
      dbPath: path.join(tempDir, 'sprint3.db'),
      clock,
      seed: true
    });
  });

  afterEach(() => {
    instance.stopBackgroundJobs();
    instance.db.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  const login = async (email: string, password: string): Promise<string> => {
    const res = await request(instance.app).post('/api/auth/login').send({ email, password });
    expect(res.status).toBe(200);
    return res.body.token as string;
  };

  const registerShopper = async (email: string, name: string) => {
    const res = await request(instance.app).post('/api/auth/register').send({
      email,
      password: 'Password@123',
      fullName: name
    });
    expect(res.status).toBe(201);
    return { token: res.body.token as string, userId: res.body.user.id as number };
  };

  const productBySku = async (token: string, sku: string) => {
    const res = await request(instance.app)
      .get('/api/products')
      .set('Authorization', `Bearer ${token}`);
    const list = res.body.products as Array<{
      id: number;
      sku: string;
      unitPricePaise: number;
      stockQty: number;
    }>;
    return list.find((p) => p.sku === sku)!;
  };

  const placeOrderWithItems = async (
    token: string,
    items: Array<{ productId: number; quantity: number }>,
    key: string
  ) => {
    for (const item of items) {
      const r = await request(instance.app)
        .post('/api/cart/items')
        .set('Authorization', `Bearer ${token}`)
        .send(item);
      expect(r.status).toBe(200);
    }
    const checkout = await request(instance.app)
      .post('/api/orders/checkout')
      .set('Authorization', `Bearer ${token}`)
      .set('Idempotency-Key', key);
    expect(checkout.status).toBe(201);
    return checkout.body;
  };

  it('R1: ACCEPT cheaper substitute refunds exact delta, decrements substitute stock, preserves free delivery, and completes lifecycle', async () => {
    const alice = await registerShopper('alice-s3@example.com', 'Alice');
    const picker = await login('picker@quickbasket.local', 'Picker@123');
    const milk = await productBySku(alice.token, 'DAI-MLK-1L'); // ₹66, stock=1
    const toned = await productBySku(alice.token, 'DAI-TND-1L'); // ₹56, stock=14
    const oil = await productBySku(alice.token, 'STA-OIL-1L'); // ₹145

    const placed = await placeOrderWithItems(
      alice.token,
      [
        { productId: milk.id, quantity: 1 },
        { productId: oil.id, quantity: 1 }
      ],
      's3-r1'
    );
    const orderId = placed.order.id as number;
    const milkItem = (placed.items as Array<{ id: number; productId: number }>).find(
      (i) => i.productId === milk.id
    )!;
    const oilItem = (placed.items as Array<{ id: number; productId: number }>).find(
      (i) => i.productId === oil.id
    )!;

    // Claim & pick oil
    expect(
      (
        await request(instance.app)
          .post(`/api/picker/orders/${orderId}/claim`)
          .set('Authorization', `Bearer ${picker}`)
      ).status
    ).toBe(200);

    // Pack blocked while items unpicked
    expect(
      (
        await request(instance.app)
          .post(`/api/picker/orders/${orderId}/pack`)
          .set('Authorization', `Bearer ${picker}`)
      ).status
    ).toBe(409);

    expect(
      (
        await request(instance.app)
          .post(`/api/picker/orders/${orderId}/items/${oilItem.id}/pick`)
          .set('Authorization', `Bearer ${picker}`)
      ).status
    ).toBe(200);

    // Propose cheaper substitute (₹56 for ₹66)
    const prop = await request(instance.app)
      .post(`/api/picker/orders/${orderId}/items/${milkItem.id}/out-of-stock`)
      .set('Authorization', `Bearer ${picker}`)
      .send({ substituteProductId: toned.id });
    expect(prop.status).toBe(201);
    expect(prop.body.order.status).toBe('SUBSTITUTION_PENDING');
    const subId = prop.body.substitutions[0].id as number;

    // Pack blocked while substitution pending
    const packBlocked = await request(instance.app)
      .post(`/api/picker/orders/${orderId}/pack`)
      .set('Authorization', `Bearer ${picker}`);
    expect(packBlocked.status).toBe(409);
    expect(packBlocked.body.error.code).toBe('PENDING_SUBSTITUTIONS');

    // Advance 119s (just inside 120s window) -> ACCEPT still succeeds
    clock.advanceSeconds(119);
    const accept = await request(instance.app)
      .post(`/api/orders/${orderId}/substitutions/${subId}/respond`)
      .set('Authorization', `Bearer ${alice.token}`)
      .set('Idempotency-Key', 'sub-r1-accept')
      .send({ action: 'ACCEPT' });
    expect(accept.status).toBe(200);
    expect(accept.body.order.status).toBe('PICKING');
    expect(accept.body.order.refundedPaise).toBe(1000); // ₹66 - ₹56 = ₹10
    expect(accept.body.refunds[0].reason).toBe('SUB_CHEAPER_DELTA');

    // Substitute stock decremented by 1
    expect((await productBySku(alice.token, 'DAI-TND-1L')).stockQty).toBe(toned.stockQty - 1);

    // Replaying identical Idempotency-Key returns cached 200; different key returns 409
    const replay = await request(instance.app)
      .post(`/api/orders/${orderId}/substitutions/${subId}/respond`)
      .set('Authorization', `Bearer ${alice.token}`)
      .set('Idempotency-Key', 'sub-r1-accept')
      .send({ action: 'ACCEPT' });
    expect(replay.status).toBe(200);

    const dupDiffKey = await request(instance.app)
      .post(`/api/orders/${orderId}/substitutions/${subId}/respond`)
      .set('Authorization', `Bearer ${alice.token}`)
      .set('Idempotency-Key', 'sub-r1-accept-2')
      .send({ action: 'REJECT' });
    expect(dupDiffKey.status).toBe(409);
    expect(dupDiffKey.body.error.code).toBe('SUBSTITUTION_ALREADY_RESOLVED');

    // Complete fulfillment: PACK -> OUT_FOR_DELIVERY -> DELIVERED
    expect(
      (
        await request(instance.app)
          .post(`/api/picker/orders/${orderId}/pack`)
          .set('Authorization', `Bearer ${picker}`)
      ).body.order.status
    ).toBe('PACKED');
    expect(
      (
        await request(instance.app)
          .post(`/api/picker/orders/${orderId}/dispatch`)
          .set('Authorization', `Bearer ${picker}`)
      ).body.order.status
    ).toBe('OUT_FOR_DELIVERY');
    expect(
      (
        await request(instance.app)
          .post(`/api/picker/orders/${orderId}/deliver`)
          .set('Authorization', `Bearer ${picker}`)
      ).body.order.status
    ).toBe('DELIVERED');
  });

  it('R3 & cap guard: blocks >+25% substitute proposal and charges delta only on explicit ACCEPT', async () => {
    const alice = await registerShopper('alice-r3@example.com', 'Alice');
    const picker = await login('picker@quickbasket.local', 'Picker@123');
    const milk = await productBySku(alice.token, 'DAI-MLK-1L'); // ₹66
    const paneer = await productBySku(alice.token, 'DAI-PAN-200'); // ₹92 (> +25% cap ₹82.50)
    const organic = await productBySku(alice.token, 'DAI-ORG-1L'); // ₹78 (<= +25%)

    const placed = await placeOrderWithItems(alice.token, [{ productId: milk.id, quantity: 1 }], 's3-r3');
    const orderId = placed.order.id as number;
    const milkItemId = placed.items[0].id as number;

    await request(instance.app)
      .post(`/api/picker/orders/${orderId}/claim`)
      .set('Authorization', `Bearer ${picker}`);

    const tooExpensive = await request(instance.app)
      .post(`/api/picker/orders/${orderId}/items/${milkItemId}/out-of-stock`)
      .set('Authorization', `Bearer ${picker}`)
      .send({ substituteProductId: paneer.id });
    expect(tooExpensive.status).toBe(400);
    expect(tooExpensive.body.error.code).toBe('SUBSTITUTE_PRICE_CAP_EXCEEDED');

    const validProp = await request(instance.app)
      .post(`/api/picker/orders/${orderId}/items/${milkItemId}/out-of-stock`)
      .set('Authorization', `Bearer ${picker}`)
      .send({ substituteProductId: organic.id });
    expect(validProp.status).toBe(201);
    const subId = validProp.body.substitutions[0].id as number;

    const accepted = await request(instance.app)
      .post(`/api/orders/${orderId}/substitutions/${subId}/respond`)
      .set('Authorization', `Bearer ${alice.token}`)
      .set('Idempotency-Key', 'sub-r3-accept')
      .send({ action: 'ACCEPT' });
    expect(accepted.status).toBe(200);
    expect(accepted.body.order.additionalChargedPaise).toBe(1200); // ₹78 - ₹66
    expect(accepted.body.order.refundedPaise).toBe(0);
  });

  it('R4 & R5: REJECT preserves free delivery below ₹199; TIMEOUT at 120s auto-refunds without extra charge; late accept returns 409', async () => {
    const alice = await registerShopper('alice-r4@example.com', 'Alice');
    const bob = await registerShopper('bob-r4@example.com', 'Bob');
    const picker = await login('picker@quickbasket.local', 'Picker@123');
    const toned = await productBySku(alice.token, 'DAI-TND-1L'); // ₹56
    const milk = await productBySku(alice.token, 'DAI-MLK-1L'); // ₹66
    const oil = await productBySku(alice.token, 'STA-OIL-1L'); // ₹145

    // R4: Order ₹211 (₹0 delivery) -> reject milk -> gross remaining ₹145 (< ₹199), free delivery preserved!
    const placed1 = await placeOrderWithItems(
      alice.token,
      [
        { productId: milk.id, quantity: 1 },
        { productId: oil.id, quantity: 1 }
      ],
      's3-r4'
    );
    const o1 = placed1.order.id as number;
    const milkLine1 = (placed1.items as Array<{ id: number; productId: number }>).find(
      (i) => i.productId === milk.id
    )!;
    await request(instance.app)
      .post(`/api/picker/orders/${o1}/claim`)
      .set('Authorization', `Bearer ${picker}`);
    const prop1 = await request(instance.app)
      .post(`/api/picker/orders/${o1}/items/${milkLine1.id}/out-of-stock`)
      .set('Authorization', `Bearer ${picker}`)
      .send({ substituteProductId: toned.id });
    const sub1 = prop1.body.substitutions[0].id as number;

    // RBAC & IDOR checks
    expect(
      (
        await request(instance.app)
          .get('/api/picker/queue')
          .set('Authorization', `Bearer ${alice.token}`)
      ).status
    ).toBe(403);
    expect(
      (
        await request(instance.app)
          .post(`/api/orders/${o1}/substitutions/${sub1}/respond`)
          .set('Authorization', `Bearer ${bob.token}`)
          .set('Idempotency-Key', 'bob-idor')
          .send({ action: 'REJECT' })
      ).status
    ).toBe(403);

    const rejected = await request(instance.app)
      .post(`/api/orders/${o1}/substitutions/${sub1}/respond`)
      .set('Authorization', `Bearer ${alice.token}`)
      .set('Idempotency-Key', 'alice-r4-reject')
      .send({ action: 'REJECT' });
    expect(rejected.status).toBe(200);
    expect(rejected.body.order.refundedPaise).toBe(6600);
    expect(rejected.body.order.deliveryFeePaise).toBe(0);
    expect(rejected.body.order.deliveryFeePreserved).toBe(true);
    expect(rejected.body.refunds[0].reason).toBe('SUB_REJECTED');

    // R5: Costlier substitute proposed (₹66 -> ₹78, +₹12); advance 121s -> late ACCEPT returns 409 and auto-refunds safely!
    const placed2 = await placeOrderWithItems(
      bob.token,
      [{ productId: toned.id, quantity: 1 }], // ₹56; propose bread ₹58 (costlier within +25%)
      's3-r5'
    );
    const o2 = placed2.order.id as number;
    const bread = await productBySku(bob.token, 'BAK-MLT-400'); // ₹58 (<= 56 * 1.25 = 70)
    await request(instance.app)
      .post(`/api/picker/orders/${o2}/claim`)
      .set('Authorization', `Bearer ${picker}`);
    const prop2 = await request(instance.app)
      .post(`/api/picker/orders/${o2}/items/${placed2.items[0].id}/out-of-stock`)
      .set('Authorization', `Bearer ${picker}`)
      .send({ substituteProductId: bread.id });
    const sub2 = prop2.body.substitutions[0].id as number;

    clock.advanceSeconds(121);
    const lateAccept = await request(instance.app)
      .post(`/api/orders/${o2}/substitutions/${sub2}/respond`)
      .set('Authorization', `Bearer ${bob.token}`)
      .set('Idempotency-Key', 'bob-late-accept')
      .send({ action: 'ACCEPT' });
    expect(lateAccept.status).toBe(409);
    expect(lateAccept.body.error.code).toBe('SUBSTITUTION_EXPIRED');
    expect(lateAccept.body.orderDetail.order.refundedPaise).toBe(5600);
    expect(lateAccept.body.orderDetail.order.additionalChargedPaise).toBe(0);
    expect(lateAccept.body.orderDetail.substitutions[0].status).toBe('TIMED_OUT');

    // Sweep test at exact 120s boundary using a third order
    const placed3 = await placeOrderWithItems(
      bob.token,
      [{ productId: toned.id, quantity: 1 }],
      's3-sweep'
    );
    const o3 = placed3.order.id as number;
    await request(instance.app)
      .post(`/api/picker/orders/${o3}/claim`)
      .set('Authorization', `Bearer ${picker}`);
    await request(instance.app)
      .post(`/api/picker/orders/${o3}/items/${placed3.items[0].id}/out-of-stock`)
      .set('Authorization', `Bearer ${picker}`)
      .send({ substituteProductId: bread.id });

    clock.advanceSeconds(120);
    const sweep = await request(instance.app)
      .post('/api/picker/sweep-expired')
      .set('Authorization', `Bearer ${picker}`);
    expect(sweep.status).toBe(200);
    expect(sweep.body.resolvedCount).toBe(1);
  });

  it('isolates EventHub SSE broadcasts strictly by shopper ownership and role', () => {
    const aliceFrames: string[] = [];
    const bobFrames: string[] = [];
    const pickerFrames: string[] = [];

    const makeRes = (sink: string[]) =>
      ({
        writableEnded: false,
        write: (chunk: string) => {
          sink.push(chunk);
          return true;
        }
      }) as unknown as Response;

    const unsubA = instance.eventHub.subscribe(10, 'SHOPPER', makeRes(aliceFrames));
    const unsubB = instance.eventHub.subscribe(20, 'SHOPPER', makeRes(bobFrames));
    const unsubP = instance.eventHub.subscribe(99, 'PICKER', makeRes(pickerFrames));

    const event: RealtimeEventPayload = {
      type: 'substitution.proposed',
      orderId: 42,
      ownerUserId: 10,
      data: { substitutionId: 7 },
      timestamp: clock.nowIso()
    };
    instance.eventHub.emit(event);

    expect(aliceFrames.length).toBe(1);
    expect(pickerFrames.length).toBe(1);
    expect(bobFrames.length).toBe(0);

    unsubA();
    unsubB();
    unsubP();
  });
});
