import type {
  AdminCoupon,
  AdminMetrics,
  AdminProduct,
  CartResponse,
  DarkStoreConfig,
  OrderDetailResponse,
  OrderSummary,
  Product,
  User
} from './types.ts';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function requestJson<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(path, { ...options, headers });
  const payload = (await res.json().catch(() => null)) as
    | { error?: { code?: string; message?: string; details?: unknown } }
    | T
    | null;

  if (!res.ok) {
    const errPayload = payload as {
      error?: { code?: string; message?: string; details?: unknown };
    } | null;
    throw new ApiError(
      res.status,
      errPayload?.error?.code ?? 'REQUEST_FAILED',
      errPayload?.error?.message ?? `Request failed (${res.status})`,
      errPayload?.error?.details
    );
  }

  return payload as T;
}

export const api = {
  register(email: string, password: string, fullName: string) {
    return requestJson<{ token: string; expiresAt: string; user: User }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ email, password, fullName })
    });
  },
  login(email: string, password: string) {
    return requestJson<{ token: string; expiresAt: string; user: User }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password })
    });
  },
  logout(token: string) {
    return requestJson<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }, token);
  },
  me(token: string) {
    return requestJson<{ user: User }>('/api/auth/me', {}, token);
  },
  getProducts(token: string, params: { search?: string; category?: string; inStockOnly?: boolean }) {
    const query = new URLSearchParams();
    if (params.search) query.set('search', params.search);
    if (params.category && params.category !== 'All') query.set('category', params.category);
    if (params.inStockOnly) query.set('inStockOnly', 'true');
    const suffix = query.toString() ? `?${query.toString()}` : '';
    return requestJson<{ darkStore: DarkStoreConfig; categories: string[]; products: Product[] }>(
      `/api/products${suffix}`,
      {},
      token
    );
  },
  getCart(token: string) {
    return requestJson<CartResponse>('/api/cart', {}, token);
  },
  addCartItem(token: string, productId: number, quantity: number) {
    return requestJson<CartResponse>(
      '/api/cart/items',
      { method: 'POST', body: JSON.stringify({ productId, quantity }) },
      token
    );
  },
  updateCartItem(token: string, productId: number, quantity: number) {
    return requestJson<CartResponse>(
      `/api/cart/items/${productId}`,
      { method: 'PATCH', body: JSON.stringify({ quantity }) },
      token
    );
  },
  applyCoupon(token: string, code: string) {
    return requestJson<CartResponse>(
      '/api/cart/coupon',
      { method: 'POST', body: JSON.stringify({ code }) },
      token
    );
  },
  removeCoupon(token: string) {
    return requestJson<CartResponse>('/api/cart/coupon', { method: 'DELETE' }, token);
  },
  clearCart(token: string) {
    return requestJson<CartResponse>('/api/cart', { method: 'DELETE' }, token);
  },
  checkout(token: string, idempotencyKey: string) {
    return requestJson<OrderDetailResponse>(
      '/api/orders/checkout',
      {
        method: 'POST',
        headers: { 'Idempotency-Key': idempotencyKey }
      },
      token
    );
  },
  getOrders(token: string) {
    return requestJson<{ orders: OrderSummary[] }>('/api/orders', {}, token);
  },
  getOrderDetail(token: string, orderId: number) {
    return requestJson<OrderDetailResponse>(`/api/orders/${orderId}`, {}, token);
  },
  cancelOrder(
    token: string,
    orderId: number,
    payload: {
      items?: Array<{ orderItemId: number; quantity: number }>;
      confirmDeliveryFeeReapply?: boolean;
    } = {}
  ) {
    return requestJson<OrderDetailResponse>(
      `/api/orders/${orderId}/cancel`,
      { method: 'POST', body: JSON.stringify(payload) },
      token
    );
  },
  respondSubstitution(
    token: string,
    orderId: number,
    substitutionId: number,
    action: 'ACCEPT' | 'REJECT',
    idempotencyKey: string
  ) {
    return requestJson<OrderDetailResponse>(
      `/api/orders/${orderId}/substitutions/${substitutionId}/respond`,
      {
        method: 'POST',
        headers: { 'Idempotency-Key': idempotencyKey },
        body: JSON.stringify({ action })
      },
      token
    );
  },
  getPickerQueue(token: string) {
    return requestJson<{ serverNowIso: string; orders: OrderDetailResponse[] }>(
      '/api/picker/queue',
      {},
      token
    );
  },
  pickerClaimOrder(token: string, orderId: number) {
    return requestJson<OrderDetailResponse>(
      `/api/picker/orders/${orderId}/claim`,
      { method: 'POST' },
      token
    );
  },
  pickerPickItem(token: string, orderId: number, itemId: number) {
    return requestJson<OrderDetailResponse>(
      `/api/picker/orders/${orderId}/items/${itemId}/pick`,
      { method: 'POST' },
      token
    );
  },
  pickerFlagOutOfStock(
    token: string,
    orderId: number,
    itemId: number,
    substituteProductId: number
  ) {
    return requestJson<OrderDetailResponse>(
      `/api/picker/orders/${orderId}/items/${itemId}/out-of-stock`,
      { method: 'POST', body: JSON.stringify({ substituteProductId }) },
      token
    );
  },
  pickerPackOrder(token: string, orderId: number) {
    return requestJson<OrderDetailResponse>(
      `/api/picker/orders/${orderId}/pack`,
      { method: 'POST' },
      token
    );
  },
  pickerDispatchOrder(token: string, orderId: number) {
    return requestJson<OrderDetailResponse>(
      `/api/picker/orders/${orderId}/dispatch`,
      { method: 'POST' },
      token
    );
  },
  pickerDeliverOrder(token: string, orderId: number) {
    return requestJson<OrderDetailResponse>(
      `/api/picker/orders/${orderId}/deliver`,
      { method: 'POST' },
      token
    );
  },
  getAdminMetrics(token: string) {
    return requestJson<AdminMetrics>('/api/admin/metrics', {}, token);
  },
  getAdminProducts(token: string) {
    return requestJson<{ products: AdminProduct[] }>('/api/admin/products', {}, token);
  },
  updateAdminProduct(
    token: string,
    productId: number,
    patch: { stockQty?: number; unitPricePaise?: number; isActive?: boolean }
  ) {
    return requestJson<{ product: AdminProduct }>(
      `/api/admin/products/${productId}`,
      { method: 'PATCH', body: JSON.stringify(patch) },
      token
    );
  },
  getAdminCoupons(token: string) {
    return requestJson<{ coupons: AdminCoupon[] }>('/api/admin/coupons', {}, token);
  },
  createAdminCoupon(
    token: string,
    payload: {
      code: string;
      description: string;
      discountType: 'FLAT' | 'PERCENT';
      discountValue: number;
      maxDiscountPaise: number | null;
      minSpendPaise: number;
      perUserLimit: number;
      expiresAt: string;
    }
  ) {
    return requestJson<{ coupon: AdminCoupon }>(
      '/api/admin/coupons',
      { method: 'POST', body: JSON.stringify(payload) },
      token
    );
  },
  toggleAdminCoupon(token: string, couponId: number, isActive: boolean) {
    return requestJson<{ ok: boolean }>(
      `/api/admin/coupons/${couponId}`,
      { method: 'PATCH', body: JSON.stringify({ isActive }) },
      token
    );
  }
};
