import { useEffect, useState } from 'react';
import {
  formatRupees,
  formatWeight,
  type OrderDetailResponse,
  type OrderSummary,
  type SubstitutionProposal
} from '../types.ts';

interface PendingFeeWarning {
  orderId: number;
  orderItemId: number;
  message: string;
  itemRefundBeforeFeePaise: number;
  deliveryFeeAdjustmentPaise: number;
  netRefundAfterFeePaise: number;
}

interface OrdersViewProps {
  orders: OrderSummary[];
  selectedDetail: OrderDetailResponse | null;
  loading: boolean;
  busyOrderId: number | null;
  pendingFeeWarning: PendingFeeWarning | null;
  onSelectOrder: (orderId: number) => void;
  onCancelFullOrder: (orderId: number) => void;
  onCancelItem: (orderId: number, orderItemId: number, confirmFee?: boolean) => void;
  onRespondSubstitution: (
    orderId: number,
    subId: number,
    action: 'ACCEPT' | 'REJECT'
  ) => void;
  onDismissWarning: () => void;
}

const CANCELLABLE = new Set(['PLACED', 'PICKING', 'SUBSTITUTION_PENDING']);

function SubstitutionTimerCard({
  sub,
  busy,
  onRespond
}: {
  sub: SubstitutionProposal;
  busy: boolean;
  onRespond: (action: 'ACCEPT' | 'REJECT') => void;
}) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (sub.status !== 'PENDING') return;
    const id = setInterval(() => setNowMs(Date.now()), 500);
    return () => clearInterval(id);
  }, [sub.status]);

  const remainingSec = Math.max(0, Math.ceil((Date.parse(sub.expiresAt) - nowMs) / 1000));
  const mins = Math.floor(remainingSec / 60);
  const secs = String(remainingSec % 60).padStart(2, '0');
  const deltaText =
    sub.priceDeltaPaise < 0
      ? `Save & auto-refund ${formatRupees(Math.abs(sub.priceDeltaPaise))}`
      : sub.priceDeltaPaise === 0
        ? 'Same price (₹0.00 difference)'
        : `Extra charge +${formatRupees(sub.priceDeltaPaise)} (explicit approval required)`;

  return (
    <div
      className={`meter-card ${sub.status === 'PENDING' ? 'warning' : 'unlocked'}`}
      style={{ marginBottom: 10 }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <strong>
          {sub.status === 'PENDING'
            ? `Substitution Action Required · ${mins}:${secs}`
            : `Substitution ${sub.status}`}
        </strong>
        <span className="badge badge-low">x{sub.affectedQty}</span>
      </div>
      <div style={{ marginTop: 4, fontSize: '0.83rem' }}>
        <span>{sub.originalProductName ?? `#${sub.originalProductId}`}</span> →{' '}
        <strong>{sub.substituteProductName ?? `#${sub.substituteProductId}`}</strong> (
        {formatRupees(sub.substituteUnitPaise)}/unit)
      </div>
      <div className="product-details" style={{ marginTop: 2 }}>
        {deltaText}
      </div>
      {sub.status === 'PENDING' && (
        <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={busy || remainingSec === 0}
            onClick={() => onRespond('ACCEPT')}
          >
            Accept Substitute
          </button>
          <button
            type="button"
            className="btn btn-sm btn-danger-ghost"
            disabled={busy}
            onClick={() => onRespond('REJECT')}
          >
            Reject &amp; Refund
          </button>
        </div>
      )}
    </div>
  );
}

export function OrdersView({
  orders,
  selectedDetail,
  loading,
  busyOrderId,
  pendingFeeWarning,
  onSelectOrder,
  onCancelFullOrder,
  onCancelItem,
  onRespondSubstitution,
  onDismissWarning
}: OrdersViewProps) {
  const [confirmingFullId, setConfirmingFullId] = useState<number | null>(null);

  if (loading) {
    return <div className="panel empty-state">Loading orders...</div>;
  }

  if (orders.length === 0) {
    return (
      <div className="panel empty-state">
        No orders yet. Add items in the catalog and place an order to inspect discount allocation,
        substitutions, and refund ledgers.
      </div>
    );
  }

  const activeOrder = selectedDetail?.order ?? null;

  return (
    <div className="workspace" style={{ padding: 0 }}>
      <section className="panel" aria-label="Order list">
        <h2 style={{ marginTop: 0, fontSize: '1.1rem' }}>Orders ({orders.length})</h2>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {orders.map((order) => {
            const isSelected = activeOrder?.id === order.id;
            const statusClass =
              order.status === 'CANCELLED'
                ? 'badge badge-oos'
                : order.status === 'SUBSTITUTION_PENDING' || order.partiallyRefunded
                  ? 'badge badge-low'
                  : 'badge badge-ok';
            return (
              <button
                key={order.id}
                type="button"
                className="product-card"
                style={{
                  textAlign: 'left',
                  cursor: 'pointer',
                  borderColor: isSelected ? 'var(--brand)' : 'var(--border)',
                  background: isSelected ? 'var(--brand-soft)' : 'var(--surface)'
                }}
                onClick={() => onSelectOrder(order.id)}
              >
                <div className="product-meta">
                  <strong>Order #{order.id}</strong>
                  <span className={statusClass}>
                    {order.status}
                    {order.partiallyRefunded ? ' · PARTIAL REFUND' : ''}
                  </span>
                </div>
                <div className="product-details">
                  Paid {formatRupees(order.totalPaidPaise)} · Refunded{' '}
                  {formatRupees(order.refundedPaise)} · {order.bagCount} bag(s) (
                  {formatWeight(order.totalWeightGrams)})
                </div>
              </button>
            );
          })}
        </div>
      </section>

      <aside className="panel cart-panel" aria-label="Order detail">
        {!selectedDetail ? (
          <div className="empty-state">Select an order to inspect items and refund ledger.</div>
        ) : (
          <>
            <div className="cart-header">
              <h2>Order #{selectedDetail.order.id}</h2>
              <span className="role-pill">{selectedDetail.order.status}</span>
            </div>

            {selectedDetail.order.deliveryFeePreserved && (
              <div className="meter-card unlocked">
                <strong>Free delivery preserved</strong> (store-fault stock-out protection)
              </div>
            )}

            {selectedDetail.substitutions.map((sub) => (
              <SubstitutionTimerCard
                key={sub.id}
                sub={sub}
                busy={busyOrderId === selectedDetail.order.id}
                onRespond={(action) =>
                  onRespondSubstitution(selectedDetail.order.id, sub.id, action)
                }
              />
            ))}

            {pendingFeeWarning && pendingFeeWarning.orderId === selectedDetail.order.id && (
              <div className="alert alert-info">
                <strong>Delivery Fee Warning:</strong> {pendingFeeWarning.message}
                <div style={{ marginTop: 6, fontSize: '0.8rem' }}>
                  Item refund: {formatRupees(pendingFeeWarning.itemRefundBeforeFeePaise)} − Fee:{' '}
                  {formatRupees(pendingFeeWarning.deliveryFeeAdjustmentPaise)} ={' '}
                  <strong>{formatRupees(pendingFeeWarning.netRefundAfterFeePaise)}</strong>
                </div>
                <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={busyOrderId === selectedDetail.order.id}
                    onClick={() =>
                      onCancelItem(
                        pendingFeeWarning.orderId,
                        pendingFeeWarning.orderItemId,
                        true
                      )
                    }
                  >
                    Confirm &amp; Refund {formatRupees(pendingFeeWarning.netRefundAfterFeePaise)}
                  </button>
                  <button type="button" className="btn btn-sm" onClick={onDismissWarning}>
                    Keep Item
                  </button>
                </div>
              </div>
            )}

            <div className="cart-items">
              {selectedDetail.items.map((item) => {
                const activeQty = item.orderedQty - item.refundedQty;
                const canCancelLine = CANCELLABLE.has(selectedDetail.order.status) && activeQty > 0;
                return (
                  <div key={item.id} className="cart-item">
                    <div>
                      <div className="cart-item-title">{item.productName}</div>
                      <div className="cart-item-sub">
                        {formatRupees(item.unitPricePaise)} × {item.orderedQty}
                        {item.allocatedDiscountPaise > 0
                          ? ` · Promo −${formatRupees(item.allocatedDiscountPaise)}`
                          : ''}
                        {item.refundedQty > 0 ? ` · Refunded ${item.refundedQty}` : ''}
                      </div>
                    </div>
                    {canCancelLine ? (
                      <button
                        type="button"
                        className="btn btn-sm btn-danger-ghost"
                        disabled={busyOrderId === selectedDetail.order.id}
                        onClick={() => onCancelItem(selectedDetail.order.id, item.id, false)}
                      >
                        Cancel 1
                      </button>
                    ) : (
                      <span className="badge badge-ok">{item.lineStatus}</span>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="totals-table">
              <div className="totals-row">
                <span>Subtotal</span>
                <span>{formatRupees(selectedDetail.order.originalSubtotalPaise)}</span>
              </div>
              {selectedDetail.order.discountPaise > 0 && (
                <div className="totals-row" style={{ color: 'var(--brand-dark)' }}>
                  <span>Coupon ({selectedDetail.order.couponCode})</span>
                  <span>−{formatRupees(selectedDetail.order.discountPaise)}</span>
                </div>
              )}
              <div className="totals-row">
                <span>Delivery fee</span>
                <span>
                  {selectedDetail.order.deliveryFeePaise === 0
                    ? 'FREE'
                    : formatRupees(selectedDetail.order.deliveryFeePaise)}
                </span>
              </div>
              <div className="totals-row">
                <span>Paid</span>
                <span>{formatRupees(selectedDetail.order.totalPaidPaise)}</span>
              </div>
              {selectedDetail.order.additionalChargedPaise > 0 && (
                <div className="totals-row">
                  <span>Substitution delta charged</span>
                  <span>+{formatRupees(selectedDetail.order.additionalChargedPaise)}</span>
                </div>
              )}
              <div className="totals-row" style={{ color: 'var(--danger)' }}>
                <span>Refunded</span>
                <span>−{formatRupees(selectedDetail.order.refundedPaise)}</span>
              </div>
              <div className="totals-row grand">
                <span>Net Effective</span>
                <span>{formatRupees(selectedDetail.order.netEffectivePaise)}</span>
              </div>
            </div>

            {CANCELLABLE.has(selectedDetail.order.status) && (
              <div style={{ marginTop: 12 }}>
                {confirmingFullId === selectedDetail.order.id ? (
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      type="button"
                      className="btn btn-sm btn-danger-ghost"
                      style={{ flex: 1 }}
                      disabled={busyOrderId === selectedDetail.order.id}
                      onClick={() => {
                        setConfirmingFullId(null);
                        onCancelFullOrder(selectedDetail.order.id);
                      }}
                    >
                      Confirm Cancel Order
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => setConfirmingFullId(null)}
                    >
                      Keep
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="btn btn-sm btn-danger-ghost"
                    style={{ width: '100%' }}
                    onClick={() => setConfirmingFullId(selectedDetail.order.id)}
                  >
                    Cancel Entire Order
                  </button>
                )}
              </div>
            )}

            {selectedDetail.refunds.length > 0 && (
              <div style={{ marginTop: 16, borderTop: '1px solid var(--border)', paddingTop: 10 }}>
                <strong style={{ fontSize: '0.85rem' }}>Refund Ledger</strong>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 6 }}>
                  {selectedDetail.refunds.map((entry) => (
                    <div key={entry.id} className="meter-card" style={{ marginBottom: 0 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span>
                          <strong>{entry.reason}</strong> ({entry.faultSource})
                        </span>
                        <strong>{formatRupees(entry.amountPaise)}</strong>
                      </div>
                      <div className="product-details">{entry.note}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </aside>
    </div>
  );
}
