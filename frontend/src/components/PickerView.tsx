import { useState } from 'react';
import {
  formatRupees,
  formatWeight,
  type OrderDetailResponse,
  type Product
} from '../types.ts';

interface PickerViewProps {
  queue: OrderDetailResponse[];
  products: Product[];
  loading: boolean;
  busyOrderId: number | null;
  onRefresh: () => void;
  onClaim: (orderId: number) => void;
  onPickItem: (orderId: number, itemId: number) => void;
  onFlagOutOfStock: (orderId: number, itemId: number, substituteProductId: number) => void;
  onPack: (orderId: number) => void;
  onDispatch: (orderId: number) => void;
  onDeliver: (orderId: number) => void;
}

export function PickerView({
  queue,
  products,
  loading,
  busyOrderId,
  onRefresh,
  onClaim,
  onPickItem,
  onFlagOutOfStock,
  onPack,
  onDispatch,
  onDeliver
}: PickerViewProps) {
  const [selectedSubs, setSelectedSubs] = useState<Record<number, number>>({});

  return (
    <section className="panel" aria-label="Dark-store picker fulfillment queue">
      <div className="cart-header">
        <h2>Picker Fulfillment Queue ({queue.length})</h2>
        <button type="button" className="btn btn-sm" onClick={onRefresh} disabled={loading}>
          Refresh
        </button>
      </div>

      {loading && queue.length === 0 ? (
        <div className="empty-state">Loading active dark-store orders...</div>
      ) : queue.length === 0 ? (
        <div className="empty-state">
          No active orders waiting to be picked. Sign in as Shopper and place an order first.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {queue.map((detail) => {
            const { order, items, substitutions } = detail;
            const busy = busyOrderId === order.id;

            return (
              <article key={order.id} className="product-card">
                <div className="product-meta">
                  <strong>
                    Order #{order.id} · {order.bagCount} bag(s) ({formatWeight(order.totalWeightGrams)})
                  </strong>
                  <span className="role-pill">{order.status}</span>
                </div>

                {order.status === 'PLACED' && (
                  <div>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={busy}
                      onClick={() => onClaim(order.id)}
                    >
                      Claim &amp; Start Picking
                    </button>
                  </div>
                )}

                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {items.map((item) => {
                    const activeQty = item.orderedQty - item.refundedQty;
                    const candidates = products.filter(
                      (p) => p.id !== item.productId && p.stockQty >= activeQty
                    );
                    const capPaise = Math.floor((item.unitPricePaise * 12500) / 10000);
                    const chosenSubId = selectedSubs[item.id] ?? candidates[0]?.id ?? 0;

                    return (
                      <div key={item.id} className="meter-card" style={{ marginBottom: 0 }}>
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: 8,
                            flexWrap: 'wrap'
                          }}
                        >
                          <div>
                            <strong>{item.productName}</strong> × {item.orderedQty} (
                            {formatRupees(item.unitPricePaise)}/unit)
                          </div>
                          <span className="badge badge-ok">{item.lineStatus}</span>
                        </div>

                        {(order.status === 'PICKING' ||
                          order.status === 'SUBSTITUTION_PENDING') &&
                          activeQty > 0 &&
                          item.lineStatus === 'PENDING' && (
                            <div
                              style={{
                                display: 'flex',
                                flexWrap: 'wrap',
                                gap: 8,
                                marginTop: 8,
                                alignItems: 'center'
                              }}
                            >
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                disabled={busy}
                                onClick={() => onPickItem(order.id, item.id)}
                              >
                                Mark Picked
                              </button>

                              {candidates.length > 0 && (
                                <>
                                  <select
                                    aria-label={`Substitute for ${item.productName}`}
                                    className="search-input"
                                    style={{ minWidth: 200, padding: '5px 8px' }}
                                    value={chosenSubId}
                                    onChange={(e) =>
                                      setSelectedSubs((prev) => ({
                                        ...prev,
                                        [item.id]: Number(e.target.value)
                                      }))
                                    }
                                  >
                                    {candidates.map((cand) => {
                                      const overCap = cand.unitPricePaise > capPaise;
                                      return (
                                        <option key={cand.id} value={cand.id}>
                                          {cand.name} ({formatRupees(cand.unitPricePaise)} ·{' '}
                                          {cand.stockQty} left{overCap ? ' · >+25% cap' : ''})
                                        </option>
                                      );
                                    })}
                                  </select>
                                  <button
                                    type="button"
                                    className="btn btn-sm btn-danger-ghost"
                                    disabled={busy || !chosenSubId}
                                    onClick={() =>
                                      onFlagOutOfStock(order.id, item.id, chosenSubId)
                                    }
                                  >
                                    Out of Stock → Propose
                                  </button>
                                </>
                              )}
                            </div>
                          )}
                      </div>
                    );
                  })}
                </div>

                {substitutions.some((s) => s.status === 'PENDING') && (
                  <div className="alert alert-info" style={{ marginBottom: 0 }}>
                    Waiting for shopper substitution decision (2-minute timer active).
                  </div>
                )}

                <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
                  {order.status === 'PICKING' && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={busy}
                      onClick={() => onPack(order.id)}
                    >
                      Pack Order
                    </button>
                  )}
                  {order.status === 'PACKED' && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={busy}
                      onClick={() => onDispatch(order.id)}
                    >
                      Dispatch
                    </button>
                  )}
                  {order.status === 'OUT_FOR_DELIVERY' && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={busy}
                      onClick={() => onDeliver(order.id)}
                    >
                      Mark Delivered
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
