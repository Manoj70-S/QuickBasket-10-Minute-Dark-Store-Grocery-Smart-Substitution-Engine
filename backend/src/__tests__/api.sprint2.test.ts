import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp, type AppInstance } from '../app.js';
import { ManualClock } from '../domain/clock.js';

describe('Sprint 2 API Integration (Coupons, Atomic Checkout, 20-Way Concurrency, IDOR, Cancel Fee)', () => {
  let instance: AppInstance;
  let tempDir: string;
  let clock: ManualClock;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qb-s2-'));
    clock = new ManualClock('2026-12-24T12:00:00.000Z');
    instance = createApp({
      dbPath: path.join(tempDir, 'sprint2.db'),
      clock,
      seed: true
    });
  });

  afterEach(() => {
    instance.db.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  const registerAndGetToken = async (email: string, fullName: string): Promise<string> => {
    const res = await request(instance.app).post('/api/auth/register').send({
      email,
      password: 'Password@123',
      fullName
    });
    expect(res.status).toBe(201);
    return res.body.token as string;
  };

  const getProductBySku = async (token: string, sku: string) => {
    const res = await request(instance.app)
      .get('/api/products')
      .set('Authorization', `Bearer ${token}`);
    const products = res.body.products as Array<{
      id: number;
      sku: string;
      unitPricePaise: number;
      stockQty: number;
    }>;
    return products.find((p) => p.sku === sku)!;
  };

  it('TC-CPN-02: enforces coupon min-spend, expiry, no-stacking, and per-user redemption limit', async () => {
    const token = await registerAndGetToken('coupon@example.com', 'Coupon Tester');
    const coffee = await getProductBySku(token, 'BEV-COF-100'); // ₹199.00
    const oil = await getProductBySku(token, 'STA-OIL-1L'); // ₹145.00

    await request(instance.app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${token}`)
      .send({ productId: coffee.id, quantity: 1 });

    // ₹199.00 is 100p below SAVE30 min spend (₹200.00)
    const belowMin = await request(instance.app)
      .post('/api/cart/coupon')
      .set('Authorization', `Bearer ${token}`)
      .send({ code: 'SAVE30' });
    expect(belowMin.status).toBe(400);
    expect(belowMin.body.error.code).toBe('MIN_SPEND_NOT_MET');

    // Expired coupon rejected
    const expired = await request(instance.app)
      .post('/api/cart/coupon')
      .set('Authorization', `Bearer ${token}`)
      .send({ code: 'EXPIRED10' });
    expect(expired.status).toBe(400);
    expect(expired.body.error.code).toBe('COUPON_EXPIRED');

    // Add oil -> subtotal ₹344.00 -> eligible for FRESH10 (10% = ₹34.40 = 3440p)
    await request(instance.app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${token}`)
      .send({ productId: oil.id, quantity: 1 });

    const applyFresh = await request(instance.app)
      .post('/api/cart/coupon')
      .set('Authorization', `Bearer ${token}`)
      .send({ code: 'fresh10' });
    expect(applyFresh.status).toBe(200);
    expect(applyFresh.body.summary.discountPaise).toBe(3440);
    expect(applyFresh.body.summary.totalPaise).toBe(30960);

    // Stacking a second coupon must be blocked
    const stackAttempt = await request(instance.app)
      .post('/api/cart/coupon')
      .set('Authorization', `Bearer ${token}`)
      .send({ code: 'SAVE30' });
    expect(stackAttempt.status).toBe(409);
    expect(stackAttempt.body.error.code).toBe('COUPON_STACKING_NOT_ALLOWED');

    // Checkout consumes FRESH10 (per_user_limit = 1)
    const orderRes = await request(instance.app)
      .post('/api/orders/checkout')
      .set('Authorization', `Bearer ${token}`)
      .set('Idempotency-Key', 'chk-fresh-1');
    expect(orderRes.status).toBe(201);
    expect(orderRes.body.order.discountPaise).toBe(3440);

    // Verify largest-remainder invariant on persisted order items
    const allocatedSum = (
      orderRes.body.items as Array<{ allocatedDiscountPaise: number }>
    ).reduce((sum, i) => sum + i.allocatedDiscountPaise, 0);
    expect(allocatedSum).toBe(3440);

    // Trying to apply FRESH10 again must fail with per-user limit reached
    await request(instance.app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${token}`)
      .send({ productId: coffee.id, quantity: 2 });

    const reuseRes = await request(instance.app)
      .post('/api/cart/coupon')
      .set('Authorization', `Bearer ${token}`)
      .send({ code: 'FRESH10' });
    expect(reuseRes.status).toBe(400);
    expect(reuseRes.body.error.code).toBe('COUPON_USER_LIMIT_REACHED');
  });

  it('TC-CONC-01: prevents overselling under 20 simultaneous HTTP checkouts for stock = 1', async () => {
    // Prepare 20 shoppers with the single last carton of Full Cream Milk in their carts.
    const tokens: string[] = [];
    const sampleToken = await registerAndGetToken('race-0@example.com', 'Racer 0');
    const lastMilk = await getProductBySku(sampleToken, 'DAI-MLK-1L');
    expect(lastMilk.stockQty).toBe(1);
    tokens.push(sampleToken);

    for (let i = 1; i < 20; i++) {
      tokens.push(await registerAndGetToken(`race-${i}@example.com`, `Racer ${i}`));
    }

    for (const token of tokens) {
      const addRes = await request(instance.app)
        .post('/api/cart/items')
        .set('Authorization', `Bearer ${token}`)
        .send({ productId: lastMilk.id, quantity: 1 });
      expect(addRes.status).toBe(200);
    }

    // Listen on an ephemeral localhost port and fire all 20 TCP checkouts simultaneously.
    const server = instance.app.listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => server.once('listening', resolve));
    const { port } = server.address() as AddressInfo;

    try {
      const responses = await Promise.all(
        tokens.map((token, idx) =>
          fetch(`http://127.0.0.1:${port}/api/orders/checkout`, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${token}`,
              'Idempotency-Key': `race-key-${idx}`
            }
          })
        )
      );

      const statuses = responses.map((r) => r.status);
      const created = statuses.filter((s) => s === 201).length;
      const conflicts = statuses.filter((s) => s === 409).length;

      expect(created).toBe(1);
      expect(conflicts).toBe(19);
    } finally {
      await new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve()))
      );
    }

    // Confirm DB invariants: stock === 0 (never negative) and exactly 1 order exists.
    const prodRow = instance.db.raw
      .prepare('SELECT stock_qty FROM products WHERE id = ?')
      .get(lastMilk.id) as { stock_qty: number };
    expect(prodRow.stock_qty).toBe(0);

    const orderCountRow = instance.db.raw
      .prepare('SELECT COUNT(*) AS cnt FROM orders')
      .get() as { cnt: number };
    expect(orderCountRow.cnt).toBe(1);
  });

  it('enforces Idempotency-Key on checkout (replays original 201 without double decrement)', async () => {
    const token = await registerAndGetToken('idem@example.com', 'Idempotent User');
    const oil = await getProductBySku(token, 'STA-OIL-1L');
    const stockBefore = oil.stockQty;

    // Missing Idempotency-Key -> 400
    await request(instance.app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${token}`)
      .send({ productId: oil.id, quantity: 2 });

    const missingKey = await request(instance.app)
      .post('/api/orders/checkout')
      .set('Authorization', `Bearer ${token}`);
    expect(missingKey.status).toBe(400);
    expect(missingKey.body.error.code).toBe('MISSING_IDEMPOTENCY_KEY');

    const first = await request(instance.app)
      .post('/api/orders/checkout')
      .set('Authorization', `Bearer ${token}`)
      .set('Idempotency-Key', 'same-key-abc');
    expect(first.status).toBe(201);

    const replay = await request(instance.app)
      .post('/api/orders/checkout')
      .set('Authorization', `Bearer ${token}`)
      .set('Idempotency-Key', 'same-key-abc');
    expect(replay.status).toBe(201);
    expect(replay.body.order.id).toBe(first.body.order.id);

    const after = await getProductBySku(token, 'STA-OIL-1L');
    expect(after.stockQty).toBe(stockBefore - 2);
  });

  it('TC-SEC-01: enforces IDOR protection, post-PACKED cancel block, and partial cancel delivery fee rule', async () => {
    const alice = await registerAndGetToken('alice@example.com', 'Alice');
    const bob = await registerAndGetToken('bob@example.com', 'Bob');
    const milk = await getProductBySku(alice, 'DAI-TND-1L'); // ₹56
    const oil = await getProductBySku(alice, 'STA-OIL-1L'); // ₹145

    // Alice orders ₹201 (free delivery unlocked: ₹0)
    await request(instance.app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${alice}`)
      .send({ productId: milk.id, quantity: 1 });
    await request(instance.app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${alice}`)
      .send({ productId: oil.id, quantity: 1 });

    const placed = await request(instance.app)
      .post('/api/orders/checkout')
      .set('Authorization', `Bearer ${alice}`)
      .set('Idempotency-Key', 'alice-order-1');
    expect(placed.status).toBe(201);
    expect(placed.body.order.deliveryFeePaise).toBe(0);
    const orderId = placed.body.order.id as number;
    const milkLine = (placed.body.items as Array<{ id: number; productId: number }>).find(
      (i) => i.productId === milk.id
    )!;

    // Bob cannot view or cancel Alice's order (IDOR blocked)
    expect(
      (
        await request(instance.app)
          .get(`/api/orders/${orderId}`)
          .set('Authorization', `Bearer ${bob}`)
      ).status
    ).toBe(403);
    expect(
      (
        await request(instance.app)
          .post(`/api/orders/${orderId}/cancel`)
          .set('Authorization', `Bearer ${bob}`)
          .send({})
      ).status
    ).toBe(403);

    // Partial cancel dropping subtotal ₹201 -> ₹145 (< ₹199) requires fee confirmation first
    const unconfirmed = await request(instance.app)
      .post(`/api/orders/${orderId}/cancel`)
      .set('Authorization', `Bearer ${alice}`)
      .send({ items: [{ orderItemId: milkLine.id, quantity: 1 }] });
    expect(unconfirmed.status).toBe(409);
    expect(unconfirmed.body.error.code).toBe('DELIVERY_FEE_CONFIRMATION_REQUIRED');
    expect(unconfirmed.body.error.details.deliveryFeeAdjustmentPaise).toBe(2500);
    expect(unconfirmed.body.error.details.netRefundAfterFeePaise).toBe(3100); // 5600 - 2500

    // Confirmed partial cancel deducts ₹25 fee and logs ledger row
    const confirmed = await request(instance.app)
      .post(`/api/orders/${orderId}/cancel`)
      .set('Authorization', `Bearer ${alice}`)
      .send({
        items: [{ orderItemId: milkLine.id, quantity: 1 }],
        confirmDeliveryFeeReapply: true
      });
    expect(confirmed.status).toBe(200);
    expect(confirmed.body.order.deliveryFeePaise).toBe(2500);
    expect(confirmed.body.order.refundedPaise).toBe(3100);
    expect(confirmed.body.order.partiallyRefunded).toBe(true);
    expect(confirmed.body.refunds.length).toBe(1);

    // Cancelling the remaining item refunds oil (14500) + delivery fee (2500) = 17000
    // Total refunded across partial + full = 3100 + 17000 = 20100 === total_paid_paise (zero drift!)
    const fullCancel = await request(instance.app)
      .post(`/api/orders/${orderId}/cancel`)
      .set('Authorization', `Bearer ${alice}`)
      .send({});
    expect(fullCancel.status).toBe(200);
    expect(fullCancel.body.order.status).toBe('CANCELLED');
    expect(fullCancel.body.order.refundedPaise).toBe(20100);
    expect(fullCancel.body.order.netEffectivePaise).toBe(0);

    // Second order forced into PACKED status must reject cancellation with 409
    await request(instance.app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${alice}`)
      .send({ productId: oil.id, quantity: 1 });
    const order2 = await request(instance.app)
      .post('/api/orders/checkout')
      .set('Authorization', `Bearer ${alice}`)
      .set('Idempotency-Key', 'alice-order-2');
    const order2Id = order2.body.order.id as number;
    instance.db.raw.prepare("UPDATE orders SET status = 'PACKED' WHERE id = ?").run(order2Id);

    const cancelPacked = await request(instance.app)
      .post(`/api/orders/${order2Id}/cancel`)
      .set('Authorization', `Bearer ${alice}`)
      .send({});
    expect(cancelPacked.status).toBe(409);
    expect(cancelPacked.body.error.code).toBe('INVALID_STATE_TRANSITION');
  });
});
