import { useState, type FormEvent } from 'react';
import { formatRupees, formatWeight, type CartResponse } from '../types.ts';

interface CartDrawerProps {
  cart: CartResponse | null;
  busyProductId: number | null;
  checkoutBusy: boolean;
  couponBusy: boolean;
  couponError: string | null;
  onSetQty: (productId: number, qty: number) => void;
  onClear: () => void;
  onApplyCoupon: (code: string) => void;
  onRemoveCoupon: () => void;
  onCheckout: () => void;
}

export function CartDrawer({
  cart,
  busyProductId,
  checkoutBusy,
  couponBusy,
  couponError,
  onSetQty,
  onClear,
  onApplyCoupon,
  onRemoveCoupon,
  onCheckout
}: CartDrawerProps) {
  const [couponInput, setCouponInput] = useState('');

  if (!cart) {
    return (
      <aside className="panel cart-panel" aria-label="Shopping cart">
        <div className="empty-state">Loading your cart...</div>
      </aside>
    );
  }

  const { items, summary, thresholds, coupon } = cart;
  const threshold = thresholds.freeDeliveryThresholdPaise;
  const progressPct = Math.min(100, Math.round((summary.subtotalPaise / threshold) * 100));

  const handleCouponSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = couponInput.trim();
    if (!trimmed) return;
    onApplyCoupon(trimmed);
  };

  return (
    <aside className="panel cart-panel" aria-label="Shopping cart">
      <div className="cart-header">
        <h2>Your Basket ({items.reduce((sum, i) => sum + i.quantity, 0)})</h2>
        {items.length > 0 && (
          <button type="button" className="btn btn-sm btn-danger-ghost" onClick={onClear}>
            Clear
          </button>
        )}
      </div>

      <div className={`meter-card ${summary.freeDeliveryUnlocked ? 'unlocked' : ''}`}>
        {summary.freeDeliveryUnlocked ? (
          <strong>Free delivery unlocked!</strong>
        ) : items.length === 0 ? (
          <span>
            Add <strong>{formatRupees(threshold)}</strong> for free delivery
          </span>
        ) : (
          <span>
            Add <strong>{formatRupees(summary.freeDeliveryGapPaise)}</strong> more for free
            delivery
          </span>
        )}
        <div className="progress-track" aria-hidden="true">
          <div className="progress-fill" style={{ width: `${progressPct}%` }} />
        </div>
      </div>

      <div className={`meter-card ${summary.maxOrderWeightExceeded ? 'warning' : ''}`}>
        <div>
          <strong>Weight:</strong> {formatWeight(summary.totalWeightGrams)} ·{' '}
          <strong>Bags:</strong> {summary.bagCount}{' '}
          <span className="product-details">
            ({formatWeight(thresholds.bagWeightLimitGrams)} max/bag)
          </span>
        </div>
        {summary.maxOrderWeightExceeded && (
          <div style={{ marginTop: 4 }}>
            Exceeds {formatWeight(thresholds.maxOrderWeightGrams)} max order limit — remove items
            before placing order.
          </div>
        )}
      </div>

      {items.length === 0 ? (
        <div className="empty-state">
          Your cart is empty. Add groceries from the dark store to verify live delivery &amp; bag
          calculations.
        </div>
      ) : (
        <>
          <div className="cart-items">
            {items.map((item) => {
              const isBusy = busyProductId === item.productId;
              const atLimit = item.quantity >= Math.min(item.stockQty, item.maxQtyPerOrder);
              return (
                <div key={item.productId} className="cart-item">
                  <div>
                    <div className="cart-item-title">{item.name}</div>
                    <div className="cart-item-sub">
                      {formatRupees(item.unitPricePaise)} × {item.quantity} ·{' '}
                      {formatWeight(item.lineWeightGrams)}
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <div className="qty-stepper">
                      <button
                        type="button"
                        disabled={isBusy}
                        aria-label={`Remove one ${item.name}`}
                        onClick={() => onSetQty(item.productId, item.quantity - 1)}
                      >
                        −
                      </button>
                      <span>{item.quantity}</span>
                      <button
                        type="button"
                        disabled={isBusy || atLimit}
                        aria-label={`Add one ${item.name}`}
                        onClick={() => onSetQty(item.productId, item.quantity + 1)}
                      >
                        +
                      </button>
                    </div>
                    <strong style={{ minWidth: 64, textAlign: 'right', fontSize: '0.88rem' }}>
                      {formatRupees(item.lineTotalPaise)}
                    </strong>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="meter-card">
            {coupon ? (
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <div>
                  <strong>{coupon.code}</strong>{' '}
                  {coupon.eligible ? (
                    <span className="badge badge-ok">−{formatRupees(coupon.discountPaise)}</span>
                  ) : (
                    <span className="badge badge-oos">{coupon.reason ?? 'INELIGIBLE'}</span>
                  )}
                  <div className="product-details">{coupon.description}</div>
                </div>
                <button
                  type="button"
                  className="btn btn-sm btn-danger-ghost"
                  disabled={couponBusy}
                  onClick={onRemoveCoupon}
                >
                  Remove
                </button>
              </div>
            ) : (
              <>
                <form onSubmit={handleCouponSubmit} style={{ display: 'flex', gap: 8 }}>
                  <input
                    className="search-input"
                    style={{ minWidth: 0, padding: '6px 10px' }}
                    placeholder="Coupon (SAVE30, FRESH10)"
                    aria-label="Coupon code"
                    value={couponInput}
                    onChange={(e) => setCouponInput(e.target.value)}
                  />
                  <button type="submit" className="btn btn-sm" disabled={couponBusy}>
                    Apply
                  </button>
                </form>
                <div className="product-details" style={{ marginTop: 6 }}>
                  Single coupon only · Demo codes: SAVE30, FRESH10, EXPIRED10
                </div>
              </>
            )}
            {couponError && (
              <div className="alert alert-error" style={{ marginTop: 8, marginBottom: 0 }}>
                {couponError}
              </div>
            )}
          </div>

          <div className="totals-table" aria-label="Bill summary">
            <div className="totals-row">
              <span>Item subtotal</span>
              <span>{formatRupees(summary.subtotalPaise)}</span>
            </div>
            {summary.discountPaise > 0 && (
              <div className="totals-row" style={{ color: 'var(--brand-dark)' }}>
                <span>Coupon discount</span>
                <span>−{formatRupees(summary.discountPaise)}</span>
              </div>
            )}
            <div className="totals-row">
              <span>Delivery fee</span>
              <span>
                {summary.deliveryFeePaise === 0 ? 'FREE' : formatRupees(summary.deliveryFeePaise)}
              </span>
            </div>
            <div className="totals-row grand">
              <span>To pay</span>
              <span>{formatRupees(summary.totalPaise)}</span>
            </div>
          </div>

          <button
            type="button"
            className="btn btn-primary"
            style={{ width: '100%', marginTop: 12 }}
            disabled={checkoutBusy || summary.maxOrderWeightExceeded}
            onClick={onCheckout}
          >
            {checkoutBusy
              ? 'Reserving inventory...'
              : `Place Order · ${formatRupees(summary.totalPaise)}`}
          </button>
          <div className="sprint-note">
            Atomic stock reservation with Idempotency-Key &amp; integer-paise math.
          </div>
        </>
      )}
    </aside>
  );
}
