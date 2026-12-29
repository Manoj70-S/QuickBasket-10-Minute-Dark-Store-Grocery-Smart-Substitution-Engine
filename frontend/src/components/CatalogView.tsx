import { formatRupees, formatWeight, type Product } from '../types.ts';

interface CatalogViewProps {
  products: Product[];
  categories: string[];
  selectedCategory: string;
  search: string;
  inStockOnly: boolean;
  cartQuantities: Map<number, number>;
  canShop: boolean;
  loading: boolean;
  busyProductId: number | null;
  onCategoryChange: (cat: string) => void;
  onSearchChange: (val: string) => void;
  onInStockToggle: (val: boolean) => void;
  onAdd: (productId: number) => void;
  onSetQty: (productId: number, qty: number) => void;
}

function formatExpiry(iso: string | null): string {
  if (!iso) return 'No active batch';
  const days = Math.max(0, Math.ceil((Date.parse(iso) - Date.now()) / 86400000));
  return days <= 3 ? `Exp in ${days}d` : `Fresh (${days}d)`;
}

export function CatalogView({
  products,
  categories,
  selectedCategory,
  search,
  inStockOnly,
  cartQuantities,
  canShop,
  loading,
  busyProductId,
  onCategoryChange,
  onSearchChange,
  onInStockToggle,
  onAdd,
  onSetQty
}: CatalogViewProps) {
  return (
    <section className="panel" aria-label="Dark-store product catalog">
      <div className="controls-row">
        <input
          className="search-input"
          type="search"
          aria-label="Search groceries"
          placeholder="Search groceries or SKU (e.g. Milk, DAI-MLK-1L)..."
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
        />
        <label className="checkbox-label">
          <input
            type="checkbox"
            checked={inStockOnly}
            onChange={(e) => onInStockToggle(e.target.checked)}
          />
          In stock only
        </label>
      </div>

      <div className="category-pills">
        {['All', ...categories].map((cat) => (
          <button
            key={cat}
            type="button"
            className={`pill ${selectedCategory === cat ? 'active' : ''}`}
            onClick={() => onCategoryChange(cat)}
          >
            {cat}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="empty-state">Loading dark-store inventory...</div>
      ) : products.length === 0 ? (
        <div className="empty-state">No products match your current filters.</div>
      ) : (
        <div className="product-grid">
          {products.map((product) => {
            const qtyInCart = cartQuantities.get(product.id) ?? 0;
            const isBusy = busyProductId === product.id;
            const atLimit = qtyInCart >= Math.min(product.stockQty, product.maxQtyPerOrder);
            const stockBadgeClass =
              product.stockQty === 0
                ? 'badge badge-oos'
                : product.stockQty <= 2
                  ? 'badge badge-low'
                  : 'badge badge-ok';

            return (
              <article
                key={product.id}
                className={`product-card ${product.inStock ? '' : 'out-of-stock'}`}
              >
                <div className="product-meta">
                  <span className={stockBadgeClass}>
                    {product.stockQty === 0 ? 'Out of stock' : `${product.stockQty} left`}
                  </span>
                  <span className="product-details">{formatExpiry(product.earliestExpiryAt)}</span>
                </div>

                <h3 className="product-title">{product.name}</h3>
                <div className="product-details">
                  {product.unitLabel} · {formatWeight(product.weightGrams)} · Max{' '}
                  {product.maxQtyPerOrder}/order
                </div>

                <div className="product-footer">
                  <span className="price">{formatRupees(product.unitPricePaise)}</span>
                  {canShop &&
                    (qtyInCart > 0 ? (
                      <div className="qty-stepper" aria-label={`Quantity controls for ${product.name}`}>
                        <button
                          type="button"
                          disabled={isBusy}
                          aria-label={`Decrease ${product.name}`}
                          onClick={() => onSetQty(product.id, qtyInCart - 1)}
                        >
                          −
                        </button>
                        <span>{qtyInCart}</span>
                        <button
                          type="button"
                          disabled={isBusy || atLimit}
                          aria-label={`Increase ${product.name}`}
                          onClick={() => onSetQty(product.id, qtyInCart + 1)}
                        >
                          +
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={!product.inStock || isBusy}
                        onClick={() => onAdd(product.id)}
                      >
                        {product.inStock ? 'Add' : 'Unavailable'}
                      </button>
                    ))}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
