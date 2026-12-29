import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, ApiError } from './api.ts';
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
import { AuthPanel } from './components/AuthPanel.tsx';
import { CatalogView } from './components/CatalogView.tsx';
import { CartDrawer } from './components/CartDrawer.tsx';
import { OrdersView } from './components/OrdersView.tsx';
import { PickerView } from './components/PickerView.tsx';
import { AdminView } from './components/AdminView.tsx';

const TOKEN_STORAGE_KEY = 'quickbasket_session_token';

interface FeeWarningState {
  orderId: number;
  orderItemId: number;
  message: string;
  itemRefundBeforeFeePaise: number;
  deliveryFeeAdjustmentPaise: number;
  netRefundAfterFeePaise: number;
}

function makeIdempotencyKey(prefix: string): string {
  return typeof crypto.randomUUID === 'function'
    ? `${prefix}-${crypto.randomUUID()}`
    : `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function App() {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem(TOKEN_STORAGE_KEY));
  const [user, setUser] = useState<User | null>(null);
  const [bootstrapping, setBootstrapping] = useState(Boolean(token));
  const [activeTab, setActiveTab] = useState<'shop' | 'orders' | 'picker' | 'admin'>('shop');

  const [darkStore, setDarkStore] = useState<DarkStoreConfig | null>(null);
  const [categories, setCategories] = useState<string[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [search, setSearch] = useState('');
  const [inStockOnly, setInStockOnly] = useState(false);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const catalogReqIdRef = useRef(0);

  const [cart, setCart] = useState<CartResponse | null>(null);
  const [busyProductId, setBusyProductId] = useState<number | null>(null);
  const [couponBusy, setCouponBusy] = useState(false);
  const [couponError, setCouponError] = useState<string | null>(null);
  const [checkoutBusy, setCheckoutBusy] = useState(false);

  const [orders, setOrders] = useState<OrderSummary[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [selectedOrderDetail, setSelectedOrderDetail] = useState<OrderDetailResponse | null>(null);
  const selectedOrderIdRef = useRef<number | null>(null);
  selectedOrderIdRef.current = selectedOrderDetail?.order.id ?? null;
  const [busyOrderId, setBusyOrderId] = useState<number | null>(null);
  const [feeWarning, setFeeWarning] = useState<FeeWarningState | null>(null);

  const [pickerQueue, setPickerQueue] = useState<OrderDetailResponse[]>([]);
  const [pickerLoading, setPickerLoading] = useState(false);

  const [adminMetrics, setAdminMetrics] = useState<AdminMetrics | null>(null);
  const [adminProducts, setAdminProducts] = useState<AdminProduct[]>([]);
  const [adminCoupons, setAdminCoupons] = useState<AdminCoupon[]>([]);
  const [adminLoading, setAdminLoading] = useState(false);

  const [feedback, setFeedback] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const clearSession = useCallback(() => {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    setToken(null);
    setUser(null);
    setCart(null);
    setProducts([]);
    setOrders([]);
    setPickerQueue([]);
    setSelectedOrderDetail(null);
    setActiveTab('shop');
  }, []);

  useEffect(() => {
    if (!token) {
      setBootstrapping(false);
      return;
    }
    let active = true;
    api
      .me(token)
      .then((res) => {
        if (active) {
          setUser(res.user);
          if (res.user.role === 'PICKER') setActiveTab('picker');
          if (res.user.role === 'ADMIN') setActiveTab('admin');
        }
      })
      .catch(() => {
        if (active) clearSession();
      })
      .finally(() => {
        if (active) setBootstrapping(false);
      });
    return () => {
      active = false;
    };
  }, [token, clearSession]);

  const loadCatalog = useCallback(async () => {
    if (!token || !user) return;
    const reqId = ++catalogReqIdRef.current;
    setCatalogLoading(true);
    try {
      const res = await api.getProducts(token, {
        search,
        category: selectedCategory,
        inStockOnly
      });
      if (reqId !== catalogReqIdRef.current) return;
      setDarkStore(res.darkStore);
      setCategories(res.categories);
      setProducts(res.products);
    } catch (err) {
      if (reqId !== catalogReqIdRef.current) return;
      if (err instanceof ApiError && err.status === 401) {
        clearSession();
        return;
      }
      setFeedback(err instanceof ApiError ? err.message : 'Failed to load catalog');
    } finally {
      if (reqId === catalogReqIdRef.current) {
        setCatalogLoading(false);
      }
    }
  }, [token, user, search, selectedCategory, inStockOnly, clearSession]);

  const loadCart = useCallback(async () => {
    if (!token || !user || user.role !== 'SHOPPER') return;
    try {
      const res = await api.getCart(token);
      setCart(res);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        clearSession();
      }
    }
  }, [token, user, clearSession]);

  const loadOrders = useCallback(async () => {
    if (!token || !user) return;
    setOrdersLoading(true);
    try {
      const res = await api.getOrders(token);
      setOrders(res.orders);
    } catch (err) {
      setFeedback(err instanceof ApiError ? err.message : 'Failed to load orders');
    } finally {
      setOrdersLoading(false);
    }
  }, [token, user]);

  const loadPickerQueue = useCallback(async () => {
    if (!token || !user || (user.role !== 'PICKER' && user.role !== 'ADMIN')) return;
    setPickerLoading(true);
    try {
      const res = await api.getPickerQueue(token);
      setPickerQueue(res.orders);
    } catch (err) {
      setFeedback(err instanceof ApiError ? err.message : 'Failed to load picker queue');
    } finally {
      setPickerLoading(false);
    }
  }, [token, user]);

  const loadAdmin = useCallback(async () => {
    if (!token || !user || user.role !== 'ADMIN') return;
    setAdminLoading(true);
    try {
      const [metricsRes, prodRes, coupRes] = await Promise.all([
        api.getAdminMetrics(token),
        api.getAdminProducts(token),
        api.getAdminCoupons(token)
      ]);
      setAdminMetrics(metricsRes);
      setAdminProducts(prodRes.products);
      setAdminCoupons(coupRes.coupons);
    } catch (err) {
      setFeedback(err instanceof ApiError ? err.message : 'Failed to load admin dashboard');
    } finally {
      setAdminLoading(false);
    }
  }, [token, user]);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  useEffect(() => {
    void loadCart();
  }, [loadCart]);

  useEffect(() => {
    if (activeTab === 'orders') {
      void loadOrders();
    } else if (activeTab === 'picker') {
      void loadPickerQueue();
    } else if (activeTab === 'admin') {
      void loadAdmin();
    }
  }, [activeTab, loadOrders, loadPickerQueue, loadAdmin]);

  // Authenticated SSE stream for live order & substitution updates.
  useEffect(() => {
    if (!token || !user) return;
    const controller = new AbortController();

    const connect = async () => {
      try {
        const res = await fetch('/api/events', {
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal
        });
        if (!res.ok || !res.body) return;
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (!controller.signal.aborted) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split('\n\n');
          buffer = frames.pop() ?? '';

          for (const frame of frames) {
            if (frame.includes('event: order.updated') || frame.includes('event: substitution.')) {
              if (user.role === 'SHOPPER') {
                void loadOrders();
                if (selectedOrderIdRef.current !== null) {
                  void api
                    .getOrderDetail(token, selectedOrderIdRef.current)
                    .then(setSelectedOrderDetail)
                    .catch(() => undefined);
                }
              } else {
                void loadPickerQueue();
              }
            }
          }
        }
      } catch {
        // Ignore abort errors on logout/unmount
      }
    };

    void connect();
    return () => controller.abort();
  }, [token, user, loadOrders, loadPickerQueue]);

  const cartQuantities = useMemo(() => {
    const map = new Map<number, number>();
    for (const item of cart?.items ?? []) {
      map.set(item.productId, item.quantity);
    }
    return map;
  }, [cart]);

  const handleAuthenticated = (newToken: string, authedUser: User) => {
    localStorage.setItem(TOKEN_STORAGE_KEY, newToken);
    setToken(newToken);
    setUser(authedUser);
    setActiveTab(
      authedUser.role === 'ADMIN'
        ? 'admin'
        : authedUser.role === 'PICKER'
          ? 'picker'
          : 'shop'
    );
    setFeedback(null);
    setSuccessMsg(null);
    setCouponError(null);
  };

  const handleLogout = async () => {
    if (token) {
      await api.logout(token).catch(() => undefined);
    }
    clearSession();
  };

  const handleAdd = async (productId: number) => {
    if (!token) return;
    setFeedback(null);
    setSuccessMsg(null);
    setBusyProductId(productId);
    try {
      setCart(await api.addCartItem(token, productId, 1));
    } catch (err) {
      setFeedback(err instanceof ApiError ? err.message : 'Could not add item');
    } finally {
      setBusyProductId(null);
    }
  };

  const handleSetQty = async (productId: number, qty: number) => {
    if (!token) return;
    setFeedback(null);
    setBusyProductId(productId);
    try {
      setCart(await api.updateCartItem(token, productId, Math.max(0, qty)));
    } catch (err) {
      setFeedback(err instanceof ApiError ? err.message : 'Could not update quantity');
    } finally {
      setBusyProductId(null);
    }
  };

  const handleApplyCoupon = async (code: string) => {
    if (!token) return;
    setCouponError(null);
    setCouponBusy(true);
    try {
      setCart(await api.applyCoupon(token, code));
    } catch (err) {
      setCouponError(err instanceof ApiError ? err.message : 'Coupon rejected');
    } finally {
      setCouponBusy(false);
    }
  };

  const handleRemoveCoupon = async () => {
    if (!token) return;
    setCouponError(null);
    setCouponBusy(true);
    try {
      setCart(await api.removeCoupon(token));
    } catch (err) {
      setCouponError(err instanceof ApiError ? err.message : 'Could not remove coupon');
    } finally {
      setCouponBusy(false);
    }
  };

  const handleClearCart = async () => {
    if (!token) return;
    setFeedback(null);
    setCouponError(null);
    try {
      setCart(await api.clearCart(token));
    } catch (err) {
      setFeedback(err instanceof ApiError ? err.message : 'Could not clear cart');
    }
  };

  const handleCheckout = async () => {
    if (!token) return;
    setFeedback(null);
    setSuccessMsg(null);
    setCheckoutBusy(true);
    try {
      const detail = await api.checkout(token, makeIdempotencyKey('chk'));
      setSelectedOrderDetail(detail);
      setSuccessMsg(`Order #${detail.order.id} placed atomically!`);
      await Promise.all([loadCart(), loadCatalog(), loadOrders()]);
      setActiveTab('orders');
    } catch (err) {
      setFeedback(err instanceof ApiError ? err.message : 'Checkout failed');
    } finally {
      setCheckoutBusy(false);
    }
  };

  const handleSelectOrder = async (orderId: number) => {
    if (!token) return;
    setFeeWarning(null);
    setFeedback(null);
    try {
      setSelectedOrderDetail(await api.getOrderDetail(token, orderId));
    } catch (err) {
      setFeedback(err instanceof ApiError ? err.message : 'Failed to load order details');
    }
  };

  const handleCancelFullOrder = async (orderId: number) => {
    if (!token) return;
    setBusyOrderId(orderId);
    setFeedback(null);
    setFeeWarning(null);
    try {
      const updated = await api.cancelOrder(token, orderId);
      setSelectedOrderDetail(updated);
      await Promise.all([loadOrders(), loadCatalog()]);
      setSuccessMsg(`Order #${orderId} cancelled and inventory restored.`);
    } catch (err) {
      setFeedback(err instanceof ApiError ? err.message : 'Could not cancel order');
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleCancelItem = async (orderId: number, orderItemId: number, confirmFee = false) => {
    if (!token) return;
    setBusyOrderId(orderId);
    setFeedback(null);
    try {
      const updated = await api.cancelOrder(token, orderId, {
        items: [{ orderItemId, quantity: 1 }],
        confirmDeliveryFeeReapply: confirmFee
      });
      setFeeWarning(null);
      setSelectedOrderDetail(updated);
      await Promise.all([loadOrders(), loadCatalog()]);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'DELIVERY_FEE_CONFIRMATION_REQUIRED') {
        const details = err.details as {
          itemRefundBeforeFeePaise: number;
          deliveryFeeAdjustmentPaise: number;
          netRefundAfterFeePaise: number;
        };
        setFeeWarning({
          orderId,
          orderItemId,
          message: err.message,
          itemRefundBeforeFeePaise: details.itemRefundBeforeFeePaise,
          deliveryFeeAdjustmentPaise: details.deliveryFeeAdjustmentPaise,
          netRefundAfterFeePaise: details.netRefundAfterFeePaise
        });
      } else {
        setFeedback(err instanceof ApiError ? err.message : 'Could not cancel item');
      }
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleRespondSubstitution = async (
    orderId: number,
    subId: number,
    action: 'ACCEPT' | 'REJECT'
  ) => {
    if (!token) return;
    setBusyOrderId(orderId);
    setFeedback(null);
    setSuccessMsg(null);
    try {
      const updated = await api.respondSubstitution(
        token,
        orderId,
        subId,
        action,
        makeIdempotencyKey(`sub-${subId}-${action}`)
      );
      setSelectedOrderDetail(updated);
      await Promise.all([loadOrders(), loadCatalog()]);
      setSuccessMsg(
        action === 'ACCEPT'
          ? 'Substitute accepted and order resumed!'
          : 'Substitute rejected; item auto-refunded with free delivery preserved.'
      );
    } catch (err) {
      setFeedback(err instanceof ApiError ? err.message : 'Could not respond to substitution');
      await handleSelectOrder(orderId);
    } finally {
      setBusyOrderId(null);
    }
  };

  const runPickerAction = async (orderId: number, fn: () => Promise<OrderDetailResponse>) => {
    setBusyOrderId(orderId);
    setFeedback(null);
    setSuccessMsg(null);
    try {
      await fn();
      await Promise.all([loadPickerQueue(), loadCatalog()]);
    } catch (err) {
      setFeedback(err instanceof ApiError ? err.message : 'Picker action failed');
    } finally {
      setBusyOrderId(null);
    }
  };

  if (bootstrapping) {
    return <div className="empty-state">Restoring QuickBasket session...</div>;
  }

  if (!token || !user) {
    return <AuthPanel onAuthenticated={handleAuthenticated} />;
  }

  return (
    <div>
      <header className="topbar">
        <div className="brand">
          <span className="brand-badge">10 MIN</span>
          <div>
            <h1>QuickBasket</h1>
            <div className="brand-sub">
              {darkStore ? `${darkStore.name} (${darkStore.code})` : 'Loading dark store...'}
            </div>
          </div>
        </div>
        <div className="topbar-actions">
          {user.role === 'SHOPPER' && (
            <>
              <button
                type="button"
                className={`btn btn-sm ${activeTab === 'shop' ? 'btn-primary' : ''}`}
                onClick={() => setActiveTab('shop')}
              >
                Catalog
              </button>
              <button
                type="button"
                className={`btn btn-sm ${activeTab === 'orders' ? 'btn-primary' : ''}`}
                onClick={() => setActiveTab('orders')}
              >
                My Orders
              </button>
            </>
          )}
          {(user.role === 'PICKER' || user.role === 'ADMIN') && (
            <>
              {user.role === 'ADMIN' && (
                <button
                  type="button"
                  className={`btn btn-sm ${activeTab === 'admin' ? 'btn-primary' : ''}`}
                  onClick={() => setActiveTab('admin')}
                >
                  Admin Dashboard
                </button>
              )}
              <button
                type="button"
                className={`btn btn-sm ${activeTab === 'picker' ? 'btn-primary' : ''}`}
                onClick={() => setActiveTab('picker')}
              >
                Picker Queue
              </button>
              <button
                type="button"
                className={`btn btn-sm ${activeTab === 'shop' ? 'btn-primary' : ''}`}
                onClick={() => setActiveTab('shop')}
              >
                Catalog
              </button>
            </>
          )}
          <span className="role-pill">{user.role}</span>
          <span className="brand-sub">{user.fullName}</span>
          <button type="button" className="btn btn-sm" onClick={handleLogout}>
            Sign Out
          </button>
        </div>
      </header>

      {user.role === 'SHOPPER' ? (
        activeTab === 'shop' ? (
          <main className="workspace">
            <div>
              {feedback && <div className="alert alert-error">{feedback}</div>}
              {successMsg && <div className="alert alert-info">{successMsg}</div>}
              <CatalogView
                products={products}
                categories={categories}
                selectedCategory={selectedCategory}
                search={search}
                inStockOnly={inStockOnly}
                cartQuantities={cartQuantities}
                canShop
                loading={catalogLoading}
                busyProductId={busyProductId}
                onCategoryChange={setSelectedCategory}
                onSearchChange={setSearch}
                onInStockToggle={setInStockOnly}
                onAdd={handleAdd}
                onSetQty={handleSetQty}
              />
            </div>
            <CartDrawer
              cart={cart}
              busyProductId={busyProductId}
              checkoutBusy={checkoutBusy}
              couponBusy={couponBusy}
              couponError={couponError}
              onSetQty={handleSetQty}
              onClear={handleClearCart}
              onApplyCoupon={handleApplyCoupon}
              onRemoveCoupon={handleRemoveCoupon}
              onCheckout={handleCheckout}
            />
          </main>
        ) : (
          <main className="workspace-single" style={{ maxWidth: 1320 }}>
            {feedback && <div className="alert alert-error">{feedback}</div>}
            {successMsg && <div className="alert alert-info">{successMsg}</div>}
            <OrdersView
              orders={orders}
              selectedDetail={selectedOrderDetail}
              loading={ordersLoading}
              busyOrderId={busyOrderId}
              pendingFeeWarning={feeWarning}
              onSelectOrder={handleSelectOrder}
              onCancelFullOrder={handleCancelFullOrder}
              onCancelItem={handleCancelItem}
              onRespondSubstitution={handleRespondSubstitution}
              onDismissWarning={() => setFeeWarning(null)}
            />
          </main>
        )
      ) : (
        <main className="workspace-single" style={{ maxWidth: 1200 }}>
          {feedback && <div className="alert alert-error">{feedback}</div>}
          {successMsg && <div className="alert alert-info">{successMsg}</div>}
          {activeTab === 'admin' && user.role === 'ADMIN' ? (
            <AdminView
              metrics={adminMetrics}
              products={adminProducts}
              coupons={adminCoupons}
              loading={adminLoading}
              onRefresh={() => void loadAdmin()}
              onUpdateProduct={(productId, patch) => {
                setFeedback(null);
                setSuccessMsg(null);
                void api
                  .updateAdminProduct(token, productId, patch)
                  .then(() => {
                    setSuccessMsg('Product updated.');
                    return Promise.all([loadAdmin(), loadCatalog()]);
                  })
                  .catch((err) =>
                    setFeedback(err instanceof ApiError ? err.message : 'Update failed')
                  );
              }}
              onCreateCoupon={(payload) => {
                setFeedback(null);
                setSuccessMsg(null);
                void api
                  .createAdminCoupon(token, payload)
                  .then(() => {
                    setSuccessMsg(`Coupon ${payload.code} created.`);
                    return loadAdmin();
                  })
                  .catch((err) =>
                    setFeedback(err instanceof ApiError ? err.message : 'Coupon creation failed')
                  );
              }}
              onToggleCoupon={(couponId, isActive) => {
                setFeedback(null);
                void api
                  .toggleAdminCoupon(token, couponId, isActive)
                  .then(() => loadAdmin())
                  .catch((err) =>
                    setFeedback(err instanceof ApiError ? err.message : 'Toggle failed')
                  );
              }}
            />
          ) : activeTab === 'picker' ? (
            <PickerView
              queue={pickerQueue}
              products={products}
              loading={pickerLoading}
              busyOrderId={busyOrderId}
              onRefresh={() => void loadPickerQueue()}
              onClaim={(id) => void runPickerAction(id, () => api.pickerClaimOrder(token, id))}
              onPickItem={(id, itemId) =>
                void runPickerAction(id, () => api.pickerPickItem(token, id, itemId))
              }
              onFlagOutOfStock={(id, itemId, subId) =>
                void runPickerAction(id, () => api.pickerFlagOutOfStock(token, id, itemId, subId))
              }
              onPack={(id) => void runPickerAction(id, () => api.pickerPackOrder(token, id))}
              onDispatch={(id) =>
                void runPickerAction(id, () => api.pickerDispatchOrder(token, id))
              }
              onDeliver={(id) => void runPickerAction(id, () => api.pickerDeliverOrder(token, id))}
            />
          ) : (
            <CatalogView
              products={products}
              categories={categories}
              selectedCategory={selectedCategory}
              search={search}
              inStockOnly={inStockOnly}
              cartQuantities={cartQuantities}
              canShop={false}
              loading={catalogLoading}
              busyProductId={busyProductId}
              onCategoryChange={setSelectedCategory}
              onSearchChange={setSearch}
              onInStockToggle={setInStockOnly}
              onAdd={handleAdd}
              onSetQty={handleSetQty}
            />
          )}
        </main>
      )}
    </div>
  );
}
