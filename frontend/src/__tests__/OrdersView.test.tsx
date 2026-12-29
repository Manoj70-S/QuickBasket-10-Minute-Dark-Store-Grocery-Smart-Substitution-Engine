import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { OrdersView } from '../components/OrdersView.tsx';
import type { OrderDetailResponse } from '../types.ts';

describe('OrdersView live substitution card & preserved free delivery', () => {
  it('renders active substitution prompt, delta hint, and preserved free delivery badge', () => {
    const futureExpiry = new Date(Date.now() + 90 * 1000).toISOString();
    const detail: OrderDetailResponse = {
      order: {
        id: 7,
        userId: 1,
        darkStoreId: 1,
        pickerId: 2,
        status: 'SUBSTITUTION_PENDING',
        partiallyRefunded: false,
        originalSubtotalPaise: 21100,
        discountPaise: 0,
        deliveryFeePaise: 0,
        totalPaidPaise: 21100,
        refundedPaise: 0,
        additionalChargedPaise: 0,
        netEffectivePaise: 21100,
        totalWeightGrams: 2000,
        bagCount: 1,
        couponCode: null,
        deliveryFeePreserved: true,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      },
      items: [
        {
          id: 11,
          orderId: 7,
          productId: 1,
          productName: 'Full Cream Milk',
          unitPricePaise: 6600,
          weightGrams: 1030,
          orderedQty: 1,
          pickedQty: 0,
          refundedQty: 0,
          allocatedDiscountPaise: 0,
          netPaidPaise: 6600,
          refundedPaise: 0,
          lineStatus: 'OUT_OF_STOCK'
        }
      ],
      substitutions: [
        {
          id: 3,
          orderId: 7,
          orderItemId: 11,
          originalProductId: 1,
          substituteProductId: 2,
          originalProductName: 'Full Cream Milk',
          substituteProductName: 'Toned Fresh Milk',
          affectedQty: 1,
          originalUnitPaise: 6600,
          substituteUnitPaise: 5600,
          priceDeltaPaise: -1000,
          status: 'PENDING',
          expiresAt: futureExpiry,
          resolvedAt: null
        }
      ],
      refunds: []
    };

    render(
      <OrdersView
        orders={[detail.order]}
        selectedDetail={detail}
        loading={false}
        busyOrderId={null}
        pendingFeeWarning={null}
        onSelectOrder={vi.fn()}
        onCancelFullOrder={vi.fn()}
        onCancelItem={vi.fn()}
        onRespondSubstitution={vi.fn()}
        onDismissWarning={vi.fn()}
      />
    );

    expect(screen.getByText(/Free delivery preserved/i)).toBeInTheDocument();
    expect(screen.getByText(/Save & auto-refund ₹10\.00/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Accept Substitute/i })).toBeEnabled();
    expect(screen.getByRole('button', { name: /Reject & Refund/i })).toBeEnabled();
  });
});
