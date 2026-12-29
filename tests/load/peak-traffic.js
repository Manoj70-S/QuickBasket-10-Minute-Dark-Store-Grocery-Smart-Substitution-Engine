/**
 * QuickBasket Peak-Traffic k6 Load Test
 * Usage (with backend running on http://localhost:4000 and k6 installed):
 *   k6 run tests/load/peak-traffic.js
 */
import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  stages: [
    { duration: '15s', target: 25 },
    { duration: '30s', target: 100 },
    { duration: '15s', target: 0 }
  ],
  thresholds: {
    http_req_duration: ['p(95)<400'],
    http_req_failed: ['rate<0.02']
  }
};

const BASE_URL = __ENV.BASE_URL || 'http://localhost:4000';

export function setup() {
  const loginRes = http.post(
    `${BASE_URL}/api/auth/login`,
    JSON.stringify({
      email: 'shopper@quickbasket.local',
      password: 'Shopper@123'
    }),
    { headers: { 'Content-Type': 'application/json' } }
  );
  check(loginRes, { 'setup login 200': (r) => r.status === 200 });
  return { token: loginRes.json('token') };
}

export default function (data) {
  const headers = { Authorization: `Bearer ${data.token}` };

  const health = http.get(`${BASE_URL}/api/health`);
  check(health, { 'health 200': (r) => r.status === 200 });

  const catalog = http.get(`${BASE_URL}/api/products?inStockOnly=true`, { headers });
  check(catalog, {
    'catalog 200': (r) => r.status === 200,
    'catalog has products': (r) => (r.json('products') || []).length > 0
  });

  const cart = http.get(`${BASE_URL}/api/cart`, { headers });
  check(cart, { 'cart 200': (r) => r.status === 200 });

  sleep(0.5);
}
