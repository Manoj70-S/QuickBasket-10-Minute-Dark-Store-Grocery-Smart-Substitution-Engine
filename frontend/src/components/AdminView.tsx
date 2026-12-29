import { useState, type FormEvent } from 'react';
import {
  formatRupees,
  type AdminCoupon,
  type AdminMetrics,
  type AdminProduct
} from '../types.ts';

interface AdminViewProps {
  metrics: AdminMetrics | null;
  products: AdminProduct[];
  coupons: AdminCoupon[];
  loading: boolean;
  onRefresh: () => void;
  onUpdateProduct: (
    productId: number,
    patch: { stockQty?: number; unitPricePaise?: number; isActive?: boolean }
  ) => void;
  onCreateCoupon: (payload: {
    code: string;
    description: string;
    discountType: 'FLAT' | 'PERCENT';
    discountValue: number;
    maxDiscountPaise: number | null;
    minSpendPaise: number;
    perUserLimit: number;
    expiresAt: string;
  }) => void;
  onToggleCoupon: (couponId: number, isActive: boolean) => void;
}

export function AdminView({
  metrics,
  products,
  coupons,
  loading,
  onRefresh,
  onUpdateProduct,
  onCreateCoupon,
  onToggleCoupon
}: AdminViewProps) {
  const [stockDrafts, setStockDrafts] = useState<Record<number, string>>({});
  const [priceDrafts, setPriceDrafts] = useState<Record<number, string>>({});

  const [code, setCode] = useState('');
  const [description, setDescription] = useState('');
  const [discountType, setDiscountType] = useState<'FLAT' | 'PERCENT'>('FLAT');
  const [valueInput, setValueInput] = useState('40');
  const [minSpendRupees, setMinSpendRupees] = useState('250');
  const [perUserLimit, setPerUserLimit] = useState('1');

  const handleCouponSubmit = (e: FormEvent) => {
    e.preventDefault();
    const numericVal = Number(valueInput);
    const minSpendPaise = Math.round(Number(minSpendRupees) * 100);
    const discountValue =
      discountType === 'FLAT' ? Math.round(numericVal * 100) : Math.round(numericVal * 100);

    const expiresAt = new Date(Date.now() + 30 * 86400 * 1000).toISOString();
    onCreateCoupon({
      code: code.trim().toUpperCase(),
      description: description.trim(),
      discountType,
      discountValue,
      maxDiscountPaise: discountType === 'PERCENT' ? 10000 : null,
      minSpendPaise,
      perUserLimit: Math.max(1, Math.round(Number(perUserLimit))),
      expiresAt
    });
    setCode('');
    setDescription('');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <section className="panel" aria-label="Store metrics overview">
        <div className="cart-header">
          <h2>Store Metrics &amp; Financial Integrity</h2>
          <button type="button" className="btn btn-sm" onClick={onRefresh} disabled={loading}>
            Refresh
          </button>
        </div>

        {!metrics ? (
          <div className="empty-state">Loading metrics...</div>
        ) : (
          <>
            <div className="product-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))' }}>
              <div className="meter-card">
                <div className="product-details">Total Orders</div>
                <strong style={{ fontSize: '1.35rem' }}>{metrics.orders.total}</strong>
              </div>
              <div className="meter-card">
                <div className="product-details">Gross Collected</div>
                <strong style={{ fontSize: '1.35rem' }}>
                  {formatRupees(metrics.orders.grossPaidPaise)}
                </strong>
              </div>
              <div className="meter-card warning">
                <div className="product-details">Total Refunded</div>
                <strong style={{ fontSize: '1.35rem' }}>
                  {formatRupees(metrics.orders.totalRefundedPaise)}
                </strong>
              </div>
              <div className="meter-card unlocked">
                <div className="product-details">Net Revenue</div>
                <strong style={{ fontSize: '1.35rem' }}>
                  {formatRupees(metrics.orders.netRevenuePaise)}
                </strong>
              </div>
              <div className="meter-card unlocked">
                <div className="product-details">Free Delivery Preserved</div>
                <strong style={{ fontSize: '1.35rem' }}>
                  {metrics.orders.preservedFreeDeliveryCount}
                </strong>
              </div>
            </div>

            {metrics.refundsByReason.length > 0 && (
              <div style={{ marginTop: 12 }}>
                <strong style={{ fontSize: '0.88rem' }}>Refund Breakdown (STORE vs CUSTOMER)</strong>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
                  {metrics.refundsByReason.map((r) => (
                    <div key={`${r.reason}-${r.faultSource}`} className="meter-card" style={{ marginBottom: 0 }}>
                      <strong>{r.reason}</strong> ({r.faultSource}) · {r.count}× ·{' '}
                      <strong>{formatRupees(r.totalPaise)}</strong>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {Object.keys(metrics.substitutions).length > 0 && (
              <div style={{ marginTop: 12 }}>
                <strong style={{ fontSize: '0.88rem' }}>Substitution Outcomes</strong>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
                  {Object.entries(metrics.substitutions).map(([status, count]) => (
                    <span key={status} className="badge badge-ok">
                      {status}: {count}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </section>

      <section className="panel" aria-label="Inventory management">
        <h2 style={{ marginTop: 0, fontSize: '1.1rem' }}>Dark-Store Inventory</h2>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.88rem' }}>
            <thead>
              <tr style={{ textAlign: 'left', borderBottom: '1px solid var(--border)' }}>
                <th style={{ padding: 8 }}>SKU</th>
                <th style={{ padding: 8 }}>Product</th>
                <th style={{ padding: 8 }}>Stock</th>
                <th style={{ padding: 8 }}>Price (paise)</th>
                <th style={{ padding: 8 }}>Status</th>
                <th style={{ padding: 8 }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {products.map((p) => {
                const stockStr = stockDrafts[p.id] ?? String(p.stockQty);
                const priceStr = priceDrafts[p.id] ?? String(p.unitPricePaise);
                return (
                  <tr key={p.id} style={{ borderBottom: '1px solid #eef2ee' }}>
                    <td style={{ padding: 8 }}>{p.sku}</td>
                    <td style={{ padding: 8 }}>
                      <strong>{p.name}</strong>{' '}
                      {p.stockQty <= 2 && <span className="badge badge-low">LOW</span>}
                    </td>
                    <td style={{ padding: 8 }}>
                      <input
                        aria-label={`Stock for ${p.sku}`}
                        type="number"
                        min={0}
                        style={{ width: 72, padding: '4px 6px' }}
                        value={stockStr}
                        onChange={(e) =>
                          setStockDrafts((prev) => ({ ...prev, [p.id]: e.target.value }))
                        }
                      />
                    </td>
                    <td style={{ padding: 8 }}>
                      <input
                        aria-label={`Price paise for ${p.sku}`}
                        type="number"
                        min={1}
                        style={{ width: 90, padding: '4px 6px' }}
                        value={priceStr}
                        onChange={(e) =>
                          setPriceDrafts((prev) => ({ ...prev, [p.id]: e.target.value }))
                        }
                      />
                    </td>
                    <td style={{ padding: 8 }}>
                      <span className={p.isActive ? 'badge badge-ok' : 'badge badge-oos'}>
                        {p.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td style={{ padding: 8, display: 'flex', gap: 6 }}>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() =>
                          onUpdateProduct(p.id, {
                            stockQty: Number(stockStr),
                            unitPricePaise: Number(priceStr)
                          })
                        }
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => onUpdateProduct(p.id, { isActive: !p.isActive })}
                      >
                        {p.isActive ? 'Disable' : 'Enable'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="panel" aria-label="Coupon management">
        <h2 style={{ marginTop: 0, fontSize: '1.1rem' }}>Coupons</h2>
        <form
          onSubmit={handleCouponSubmit}
          className="controls-row"
          style={{ marginBottom: 16 }}
        >
          <input
            className="search-input"
            style={{ minWidth: 120 }}
            placeholder="Code (e.g. WEEKEND40)"
            required
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
          <input
            className="search-input"
            style={{ minWidth: 180 }}
            placeholder="Description"
            required
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
          <select
            className="search-input"
            style={{ minWidth: 110, flex: 0 }}
            value={discountType}
            onChange={(e) => setDiscountType(e.target.value as 'FLAT' | 'PERCENT')}
          >
            <option value="FLAT">FLAT (₹)</option>
            <option value="PERCENT">PERCENT (%)</option>
          </select>
          <input
            className="search-input"
            style={{ minWidth: 80, flex: 0 }}
            type="number"
            min={1}
            required
            aria-label="Coupon value"
            value={valueInput}
            onChange={(e) => setValueInput(e.target.value)}
          />
          <input
            className="search-input"
            style={{ minWidth: 90, flex: 0 }}
            type="number"
            min={0}
            required
            aria-label="Min spend rupees"
            placeholder="Min ₹"
            value={minSpendRupees}
            onChange={(e) => setMinSpendRupees(e.target.value)}
          />
          <input
            className="search-input"
            style={{ minWidth: 70, flex: 0 }}
            type="number"
            min={1}
            required
            aria-label="Per user limit"
            value={perUserLimit}
            onChange={(e) => setPerUserLimit(e.target.value)}
          />
          <button type="submit" className="btn btn-primary btn-sm">
            Create Coupon
          </button>
        </form>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {coupons.map((c) => (
            <div key={c.id} className="meter-card" style={{ marginBottom: 0 }}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 10,
                  flexWrap: 'wrap'
                }}
              >
                <div>
                  <strong>{c.code}</strong> · {c.description}{' '}
                  <span className="product-details">
                    (Min {formatRupees(c.minSpendPaise)} · Limit {c.perUserLimit}/user · Used{' '}
                    {c.redemptions}×)
                  </span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span className={c.isActive ? 'badge badge-ok' : 'badge badge-oos'}>
                    {c.isActive ? 'Active' : 'Disabled'}
                  </span>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => onToggleCoupon(c.id, !c.isActive)}
                  >
                    {c.isActive ? 'Disable' : 'Enable'}
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
