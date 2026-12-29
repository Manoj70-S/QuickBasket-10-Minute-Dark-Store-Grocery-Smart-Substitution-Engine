import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp, type AppInstance } from '../app.js';
import { ManualClock } from '../domain/clock.js';

describe('Sprint 4 API Integration (Admin CRUD, Metrics, Refund Ledger IDOR & Picker Hardening)', () => {
  let instance: AppInstance;
  let tempDir: string;
  let clock: ManualClock;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qb-s4-'));
    clock = new ManualClock('2026-12-24T12:00:00.000Z');
    instance = createApp({
      dbPath: path.join(tempDir, 'sprint4.db'),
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

  const registerShopper = async (email: string, name: string): Promise<string> => {
    const res = await request(instance.app).post('/api/auth/register').send({
      email,
      password: 'Password@123',
      fullName: name
    });
    expect(res.status).toBe(201);
    return res.body.token as string;
  };

  const productBySku = async (token: string, sku: string) => {
    const res = await request(instance.app)
      .get('/api/products')
      .set('Authorization', `Bearer ${token}`);
    return (
      res.body.products as Array<{ id: number; sku: string; stockQty: number; unitPricePaise: number }>
    ).find((p) => p.sku === sku)!;
  };

  it('TC-ADM-01: enforces Admin RBAC, manages inventory & coupons, and aggregates exact integer-paise metrics', async () => {
    const alice = await registerShopper('alice-s4@example.com', 'Alice');
    const bob = await registerShopper('bob-s4@example.com', 'Bob');
    const picker = await login('picker@quickbasket.local', 'Picker@123');
    const admin = await login('admin@quickbasket.local', 'Admin@123');

    // Shopper & Picker blocked from all /api/admin endpoints
    for (const token of [alice, picker]) {
      expect(
        (await request(instance.app).get('/api/admin/metrics').set('Authorization', `Bearer ${token}`))
          .status
      ).toBe(403);
      expect(
        (await request(instance.app).get('/api/admin/products').set('Authorization', `Bearer ${token}`))
          .status
      ).toBe(403);
      expect(
        (await request(instance.app).get('/api/admin/coupons').set('Authorization', `Bearer ${token}`))
          .status
      ).toBe(403);
    }

    // Admin lists products including out-of-stock SKUs and restocks juice
    const listRes = await request(instance.app)
      .get('/api/admin/products')
      .set('Authorization', `Bearer ${admin}`);
    expect(listRes.status).toBe(200);
    const juice = (listRes.body.products as Array<{ id: number; sku: string }>).find(
      (p) => p.sku === 'BEV-OJU-1L'
    )!;

    // Invalid updates rejected
    expect(
      (
        await request(instance.app)
          .patch(`/api/admin/products/${juice.id}`)
          .set('Authorization', `Bearer ${admin}`)
          .send({ stockQty: -1 })
      ).status
    ).toBe(400);
    expect(
      (
        await request(instance.app)
          .patch('/api/admin/products/bad')
          .set('Authorization', `Bearer ${admin}`)
          .send({ stockQty: 5 })
      ).status
    ).toBe(400);
    expect(
      (
        await request(instance.app)
          .patch('/api/admin/products/99999')
          .set('Authorization', `Bearer ${admin}`)
          .send({ stockQty: 5 })
      ).status
    ).toBe(404);

    const restock = await request(instance.app)
      .patch(`/api/admin/products/${juice.id}`)
      .set('Authorization', `Bearer ${admin}`)
      .send({ stockQty: 8, unitPricePaise: 14000, isActive: true });
    expect(restock.status).toBe(200);
    expect(restock.body.product.stockQty).toBe(8);
    expect(restock.body.product.unitPricePaise).toBe(14000);

    // Admin creates coupon, blocks duplicate & >100% percent coupon, toggles active
    const badPct = await request(instance.app)
      .post('/api/admin/coupons')
      .set('Authorization', `Bearer ${admin}`)
      .send({
        code: 'OVER100',
        description: 'Invalid percent',
        discountType: 'PERCENT',
        discountValue: 10001,
        minSpendPaise: 0,
        perUserLimit: 1,
        expiresAt: '2027-06-01T00:00:00.000Z'
      });
    expect(badPct.status).toBe(400);

    const createdCoupon = await request(instance.app)
      .post('/api/admin/coupons')
      .set('Authorization', `Bearer ${admin}`)
      .send({
        code: 'WEEKEND40',
        description: '₹40 off orders ₹200+',
        discountType: 'FLAT',
        discountValue: 4000,
        minSpendPaise: 20000,
        perUserLimit: 1,
        expiresAt: '2027-06-01T00:00:00.000Z'
      });
    expect(createdCoupon.status).toBe(201);
    const couponId = createdCoupon.body.coupon.id as number;

    const dupCoupon = await request(instance.app)
      .post('/api/admin/coupons')
      .set('Authorization', `Bearer ${admin}`)
      .send({
        code: 'weekend40',
        description: 'Dup',
        discountType: 'FLAT',
        discountValue: 4000,
        minSpendPaise: 20000,
        perUserLimit: 1,
        expiresAt: '2027-06-01T00:00:00.000Z'
      });
    expect(dupCoupon.status).toBe(409);

    const toggled = await request(instance.app)
      .patch(`/api/admin/coupons/${couponId}`)
      .set('Authorization', `Bearer ${admin}`)
      .send({ isActive: false });
    expect(toggled.status).toBe(200);
    expect(toggled.body.isActive).toBe(false);

    // Place an order with milk + oil (₹211, ₹0 delivery), reject milk via substitution, verify /refunds & /metrics
    const milk = await productBySku(alice, 'DAI-MLK-1L');
    const toned = await productBySku(alice, 'DAI-TND-1L');
    const oil = await productBySku(alice, 'STA-OIL-1L');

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
      .set('Idempotency-Key', 's4-order-1');
    const orderId = placed.body.order.id as number;
    const milkItem = (placed.body.items as Array<{ id: number; productId: number }>).find(
      (i) => i.productId === milk.id
    )!;

    await request(instance.app)
      .post(`/api/picker/orders/${orderId}/claim`)
      .set('Authorization', `Bearer ${picker}`);
    const prop = await request(instance.app)
      .post(`/api/picker/orders/${orderId}/items/${milkItem.id}/out-of-stock`)
      .set('Authorization', `Bearer ${picker}`)
      .send({ substituteProductId: toned.id });
    const subId = prop.body.substitutions[0].id as number;
    await request(instance.app)
      .post(`/api/orders/${orderId}/substitutions/${subId}/respond`)
      .set('Authorization', `Bearer ${alice}`)
      .set('Idempotency-Key', 's4-sub-reject')
      .send({ action: 'REJECT' });

    // /orders/:id/refunds allows owner & admin, blocks Bob & Picker
    expect(
      (
        await request(instance.app)
          .get(`/api/orders/${orderId}/refunds`)
          .set('Authorization', `Bearer ${bob}`)
      ).status
    ).toBe(403);
    expect(
      (
        await request(instance.app)
          .get(`/api/orders/${orderId}/refunds`)
          .set('Authorization', `Bearer ${picker}`)
      ).status
    ).toBe(403);
    const aliceRefunds = await request(instance.app)
      .get(`/api/orders/${orderId}/refunds`)
      .set('Authorization', `Bearer ${alice}`);
    expect(aliceRefunds.status).toBe(200);
    expect(aliceRefunds.body.refundedPaise).toBe(6600);
    expect(aliceRefunds.body.deliveryFeePreserved).toBe(true);

    // Admin metrics match exact integer-paise totals
    const metrics = await request(instance.app)
      .get('/api/admin/metrics')
      .set('Authorization', `Bearer ${admin}`);
    expect(metrics.status).toBe(200);
    expect(metrics.body.orders.total).toBe(1);
    expect(metrics.body.orders.grossPaidPaise).toBe(21100);
    expect(metrics.body.orders.totalRefundedPaise).toBe(6600);
    expect(metrics.body.orders.netRevenuePaise).toBe(14500);
    expect(metrics.body.orders.preservedFreeDeliveryCount).toBe(1);
    expect(metrics.body.substitutions.REJECTED).toBe(1);
  });

  it('closes picker error-branch hardening checks (queue, invalid IDs, duplicate pending sub, wrong state)', async () => {
    const alice = await registerShopper('hard-alice@example.com', 'Alice');
    const picker = await login('picker@quickbasket.local', 'Picker@123');
    const milk = await productBySku(alice, 'DAI-MLK-1L');
    const toned = await productBySku(alice, 'DAI-TND-1L');
    const juice = await productBySku(alice, 'BEV-OJU-1L'); // stock = 0

    await request(instance.app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${alice}`)
      .send({ productId: milk.id, quantity: 1 });
    const placed = await request(instance.app)
      .post('/api/orders/checkout')
      .set('Authorization', `Bearer ${alice}`)
      .set('Idempotency-Key', 's4-hard-1');
    const orderId = placed.body.order.id as number;
    const itemId = placed.body.items[0].id as number;

    // Queue shows active order
    const queue = await request(instance.app)
      .get('/api/picker/queue')
      .set('Authorization', `Bearer ${picker}`);
    expect(queue.status).toBe(200);
    expect(queue.body.orders.length).toBe(1);

    // Invalid IDs & wrong-state actions
    expect(
      (
        await request(instance.app)
          .post('/api/picker/orders/abc/claim')
          .set('Authorization', `Bearer ${picker}`)
      ).status
    ).toBe(400);
    expect(
      (
        await request(instance.app)
          .post(`/api/picker/orders/${orderId}/items/${itemId}/pick`)
          .set('Authorization', `Bearer ${picker}`)
      ).status
    ).toBe(409); // Still PLACED
    expect(
      (
        await request(instance.app)
          .post(`/api/picker/orders/${orderId}/dispatch`)
          .set('Authorization', `Bearer ${picker}`)
      ).status
    ).toBe(409); // Not PACKED
    expect(
      (
        await request(instance.app)
          .post(`/api/picker/orders/${orderId}/deliver`)
          .set('Authorization', `Bearer ${picker}`)
      ).status
    ).toBe(409); // Not OUT_FOR_DELIVERY
    expect(
      (
        await request(instance.app)
          .post('/api/picker/orders/99999/claim')
          .set('Authorization', `Bearer ${picker}`)
      ).status
    ).toBe(404);

    // Claim and test out-of-stock guards
    await request(instance.app)
      .post(`/api/picker/orders/${orderId}/claim`)
      .set('Authorization', `Bearer ${picker}`);

    expect(
      (
        await request(instance.app)
          .post(`/api/picker/orders/${orderId}/items/${itemId}/out-of-stock`)
          .set('Authorization', `Bearer ${picker}`)
          .send({ substituteProductId: milk.id })
      ).status
    ).toBe(400); // Same product

    expect(
      (
        await request(instance.app)
          .post(`/api/picker/orders/${orderId}/items/${itemId}/out-of-stock`)
          .set('Authorization', `Bearer ${picker}`)
          .send({ substituteProductId: juice.id })
      ).status
    ).toBe(409); // Out of stock substitute

    expect(
      (
        await request(instance.app)
          .post(`/api/picker/orders/${orderId}/items/${itemId}/out-of-stock`)
          .set('Authorization', `Bearer ${picker}`)
          .send({ substituteProductId: toned.id })
      ).status
    ).toBe(201);

    // Duplicate pending substitution rejected
    expect(
      (
        await request(instance.app)
          .post(`/api/picker/orders/${orderId}/items/${itemId}/out-of-stock`)
          .set('Authorization', `Bearer ${picker}`)
          .send({ substituteProductId: toned.id })
      ).status
    ).toBe(409);
  });
});
