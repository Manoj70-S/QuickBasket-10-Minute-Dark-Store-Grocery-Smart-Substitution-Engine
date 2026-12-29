import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp, type AppInstance } from '../app.js';
import { ManualClock } from '../domain/clock.js';

describe('Sprint 1 API Integration (Auth, RBAC, Catalog, Cart)', () => {
  let instance: AppInstance;
  let tempDir: string;
  let clock: ManualClock;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qb-s1-'));
    clock = new ManualClock('2026-12-24T12:00:00.000Z');
    instance = createApp({
      dbPath: path.join(tempDir, 'test.db'),
      clock,
      seed: true
    });
  });

  afterEach(() => {
    instance.db.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  const loginAs = async (email: string, password: string): Promise<string> => {
    const res = await request(instance.app).post('/api/auth/login').send({ email, password });
    expect(res.status).toBe(200);
    return res.body.token as string;
  };

  it('registers shopper without allowing role escalation, rejects duplicates, and revokes on logout', async () => {
    // Weak password boundary (7 chars)
    const weak = await request(instance.app).post('/api/auth/register').send({
      email: 'weak@example.com',
      password: 'Password'.slice(0, 7),
      fullName: 'Short Pass'
    });
    expect(weak.status).toBe(400);

    // Valid 8-char password + attempted role escalation to ADMIN
    const reg = await request(instance.app).post('/api/auth/register').send({
      email: 'maya@example.com',
      password: 'Password'.slice(0, 8),
      fullName: 'Maya Singh',
      role: 'ADMIN'
    });
    expect(reg.status).toBe(201);
    expect(reg.body.user.role).toBe('SHOPPER');
    const token = reg.body.token as string;

    // Duplicate email rejected
    const dup = await request(instance.app).post('/api/auth/register').send({
      email: 'maya@example.com',
      password: 'Password123',
      fullName: 'Maya Duplicate'
    });
    expect(dup.status).toBe(409);

    // Active session works
    const me = await request(instance.app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${token}`);
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe('maya@example.com');

    // Logout revokes token immediately
    const logout = await request(instance.app)
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${token}`);
    expect(logout.status).toBe(200);

    const afterLogout = await request(instance.app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${token}`);
    expect(afterLogout.status).toBe(401);
  });

  it('enforces authentication (401) and RBAC isolation (403)', async () => {
    expect((await request(instance.app).get('/api/products')).status).toBe(401);
    expect((await request(instance.app).get('/api/cart')).status).toBe(401);

    const pickerToken = await loginAs('picker@quickbasket.local', 'Picker@123');
    const adminToken = await loginAs('admin@quickbasket.local', 'Admin@123');

    const pickerCart = await request(instance.app)
      .get('/api/cart')
      .set('Authorization', `Bearer ${pickerToken}`);
    expect(pickerCart.status).toBe(403);

    const adminCart = await request(instance.app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ productId: 1, quantity: 1 });
    expect(adminCart.status).toBe(403);
  });

  it('lists and filters dark-store catalog with stock and earliest expiry', async () => {
    const token = await loginAs('shopper@quickbasket.local', 'Shopper@123');

    const allRes = await request(instance.app)
      .get('/api/products')
      .set('Authorization', `Bearer ${token}`);
    expect(allRes.status).toBe(200);
    expect(allRes.body.products.length).toBe(16);
    expect(allRes.body.darkStore.freeDeliveryThresholdPaise).toBe(19900);

    const filtered = await request(instance.app)
      .get('/api/products?category=Dairy&search=milk&inStockOnly=true')
      .set('Authorization', `Bearer ${token}`);
    expect(filtered.status).toBe(200);
    expect(filtered.body.products.length).toBe(3);
    for (const p of filtered.body.products) {
      expect(p.category).toBe('Dairy');
      expect(p.stockQty).toBeGreaterThan(0);
      expect(p.earliestExpiryAt).toBeTruthy();
    }
  });

  it('ignores client-tampered prices, enforces stock/quantity limits, and computes delivery/bag metrics', async () => {
    const token = await loginAs('shopper@quickbasket.local', 'Shopper@123');
    const catalogRes = await request(instance.app)
      .get('/api/products')
      .set('Authorization', `Bearer ${token}`);
    const products = catalogRes.body.products as Array<{
      id: number;
      sku: string;
      unitPricePaise: number;
      stockQty: number;
    }>;

    const fullCream = products.find((p) => p.sku === 'DAI-MLK-1L')!; // stock=1, ₹66
    const rice = products.find((p) => p.sku === 'STA-RIC-5KG')!; // 5kg, ₹499
    const atta = products.find((p) => p.sku === 'STA-ATA-5KG')!; // 5kg, ₹245
    const juice = products.find((p) => p.sku === 'BEV-OJU-1L')!; // stock=0

    // Reject negative and zero quantity
    expect(
      (
        await request(instance.app)
          .post('/api/cart/items')
          .set('Authorization', `Bearer ${token}`)
          .send({ productId: rice.id, quantity: -1 })
      ).status
    ).toBe(400);

    expect(
      (
        await request(instance.app)
          .post('/api/cart/items')
          .set('Authorization', `Bearer ${token}`)
          .send({ productId: rice.id, quantity: 0 })
      ).status
    ).toBe(400);

    // Reject out-of-stock item
    expect(
      (
        await request(instance.app)
          .post('/api/cart/items')
          .set('Authorization', `Bearer ${token}`)
          .send({ productId: juice.id, quantity: 1 })
      ).status
    ).toBe(409);

    // Tampered unitPricePaise=1 must be ignored
    const addMilk = await request(instance.app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${token}`)
      .send({ productId: fullCream.id, quantity: 1, unitPricePaise: 1, discountPaise: 9999 });
    expect(addMilk.status).toBe(200);
    expect(addMilk.body.summary.subtotalPaise).toBe(6600);
    expect(addMilk.body.summary.deliveryFeePaise).toBe(2500);
    expect(addMilk.body.summary.freeDeliveryGapPaise).toBe(13300);

    // Exceeding stock=1 blocked with 409
    const overStock = await request(instance.app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${token}`)
      .send({ productId: fullCream.id, quantity: 1 });
    expect(overStock.status).toBe(409);

    // Unlock free delivery & trigger 2-bag split + 20kg warning check
    const addRice = await request(instance.app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${token}`)
      .send({ productId: rice.id, quantity: 1 });
    expect(addRice.status).toBe(200);
    expect(addRice.body.summary.deliveryFeePaise).toBe(0);
    expect(addRice.body.summary.freeDeliveryUnlocked).toBe(true);
    expect(addRice.body.summary.bagCount).toBe(2); // 1030g + 5000g = 6030g

    const addAtta = await request(instance.app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${token}`)
      .send({ productId: atta.id, quantity: 3 });
    expect(addAtta.status).toBe(200);
    expect(addAtta.body.summary.totalWeightGrams).toBe(21030);
    expect(addAtta.body.summary.maxOrderWeightExceeded).toBe(true);

    // PATCH quantity=0 removes line; DELETE /cart clears
    const removeMilk = await request(instance.app)
      .patch(`/api/cart/items/${fullCream.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ quantity: 0 });
    expect(removeMilk.status).toBe(200);
    expect(removeMilk.body.items.some((i: { productId: number }) => i.productId === fullCream.id)).toBe(false);

    const cleared = await request(instance.app)
      .delete('/api/cart')
      .set('Authorization', `Bearer ${token}`);
    expect(cleared.status).toBe(200);
    expect(cleared.body.items).toEqual([]);
    expect(cleared.body.summary.totalPaise).toBe(0);

    // Product detail endpoint + batches + invalid ID guard
    const detail = await request(instance.app)
      .get(`/api/products/${fullCream.id}`)
      .set('Authorization', `Bearer ${token}`);
    expect(detail.status).toBe(200);
    expect(detail.body.product.batches.length).toBe(1);

    expect(
      (
        await request(instance.app)
          .get('/api/products/not-a-number')
          .set('Authorization', `Bearer ${token}`)
      ).status
    ).toBe(400);

    expect(
      (
        await request(instance.app)
          .get('/api/products/99999')
          .set('Authorization', `Bearer ${token}`)
      ).status
    ).toBe(404);

    // Health endpoint check
    const health = await request(instance.app).get('/api/health');
    expect(health.status).toBe(200);
    expect(health.body.status).toBe('ok');
  });
});
