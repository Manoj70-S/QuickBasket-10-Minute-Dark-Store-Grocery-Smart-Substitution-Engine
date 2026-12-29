import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { CartDrawer } from '../components/CartDrawer.tsx';
import type { CartResponse } from '../types.ts';

const baseThresholds = {
  freeDeliveryThresholdPaise: 19900,
  deliveryFeePaise: 2500,
  bagWeightLimitGrams: 5000,
  maxOrderWeightGrams: 20000
};

const defaultHandlers = {
  busyProductId: null,
  checkoutBusy: false,
  couponBusy: false,
  couponError: null,
  onSetQty: vi.fn(),
  onClear: vi.fn(),
  onApplyCoupon: vi.fn(),
  onRemoveCoupon: vi.fn(),
  onCheckout: vi.fn()
};

describe('CartDrawer threshold, coupon & checkout indicators', () => {
  it('shows exact gap to free delivery when below ₹199.00', () => {
    const cart: CartResponse = {
      cartId: 1,
      thresholds: baseThresholds,
      coupon: null,
      items: [
        {
          productId: 1,
          sku: 'DAI-MLK-1L',
          name: 'Full Cream Milk',
          category: 'Dairy',
          unitLabel: '1 L',
          unitPricePaise: 19899,
          weightGrams: 1000,
          stockQty: 5,
          maxQtyPerOrder: 5,
          quantity: 1,
          lineTotalPaise: 19899,
          lineWeightGrams: 1000
        }
      ],
      summary: {
        subtotalPaise: 19899,
        discountPaise: 0,
        deliveryFeePaise: 2500,
        freeDeliveryGapPaise: 1,
        freeDeliveryUnlocked: false,
        totalWeightGrams: 1000,
        bagCount: 1,
        maxOrderWeightExceeded: false,
        totalPaise: 22399
      }
    };

    render(<CartDrawer cart={cart} {...defaultHandlers} />);
    expect(screen.getByText('₹0.01')).toBeInTheDocument();
    expect(screen.getByText('₹223.99')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Place Order/i })).toBeEnabled();
  });

  it('displays applied coupon discount and disables checkout when total weight exceeds 20.00 kg', () => {
    const cart: CartResponse = {
      cartId: 2,
      thresholds: baseThresholds,
      coupon: {
        code: 'FRESH10',
        description: '10% off up to ₹75',
        eligible: true,
        discountPaise: 7500
      },
      items: [
        {
          productId: 2,
          sku: 'STA-RIC-5KG',
          name: 'Basmati Rice Classic',
          category: 'Staples',
          unitLabel: '5 kg',
          unitPricePaise: 49900,
          weightGrams: 5000,
          stockQty: 10,
          maxQtyPerOrder: 10,
          quantity: 5,
          lineTotalPaise: 249500,
          lineWeightGrams: 25000
        }
      ],
      summary: {
        subtotalPaise: 249500,
        discountPaise: 7500,
        deliveryFeePaise: 0,
        freeDeliveryGapPaise: 0,
        freeDeliveryUnlocked: true,
        totalWeightGrams: 25000,
        bagCount: 5,
        maxOrderWeightExceeded: true,
        totalPaise: 242000
      }
    };

    render(<CartDrawer cart={cart} {...defaultHandlers} />);
    expect(screen.getByText(/Free delivery unlocked!/i)).toBeInTheDocument();
    expect(screen.getByText(/Exceeds 20\.00 kg max order limit/i)).toBeInTheDocument();
    expect(screen.getByText('FRESH10')).toBeInTheDocument();
    expect(screen.getByText('FREE')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Place Order/i })).toBeDisabled();
  });
});
