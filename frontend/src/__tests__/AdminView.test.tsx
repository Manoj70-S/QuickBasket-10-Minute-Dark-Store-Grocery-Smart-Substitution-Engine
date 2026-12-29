import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { AdminView } from '../components/AdminView.tsx';

describe('AdminView metrics, low-stock & coupon overview', () => {
  it('renders revenue KPIs, preserved free-delivery count, refund breakdown, and coupons', () => {
    render(
      <AdminView
        metrics={{
          generatedAt: '2026-12-24T12:00:00.000Z',
          orders: {
            total: 4,
            grossPaidPaise: 85000,
            totalRefundedPaise: 12000,
            totalAdditionalChargedPaise: 1200,
            netRevenuePaise: 74200,
            preservedFreeDeliveryCount: 2,
            byStatus: { DELIVERED: 3, CANCELLED: 1 }
          },
          substitutions: { ACCEPTED: 1, TIMED_OUT: 1 },
          refundsByReason: [
            { reason: 'SUB_TIMED_OUT', faultSource: 'STORE', count: 1, totalPaise: 6600 }
          ],
          lowStockProducts: []
        }}
        products={[
          {
            id: 1,
            sku: 'DAI-MLK-1L',
            name: 'Full Cream Milk',
            category: 'Dairy',
            unitLabel: '1 L',
            unitPricePaise: 6600,
            weightGrams: 1030,
            stockQty: 1,
            maxQtyPerOrder: 6,
            isActive: true,
            inStock: true,
            updatedAt: '2026-12-24T12:00:00.000Z'
          }
        ]}
        coupons={[
          {
            id: 1,
            code: 'SAVE30',
            description: '₹30 off ₹200+',
            discountType: 'FLAT',
            discountValue: 3000,
            maxDiscountPaise: null,
            minSpendPaise: 20000,
            perUserLimit: 2,
            expiresAt: '2027-03-01T00:00:00.000Z',
            isActive: true,
            redemptions: 3
          }
        ]}
        loading={false}
        onRefresh={vi.fn()}
        onUpdateProduct={vi.fn()}
        onCreateCoupon={vi.fn()}
        onToggleCoupon={vi.fn()}
      />
    );

    expect(screen.getByText('₹850.00')).toBeInTheDocument();
    expect(screen.getByText('₹742.00')).toBeInTheDocument();
    expect(screen.getByText(/SUB_TIMED_OUT/i)).toBeInTheDocument();
    expect(screen.getByText('LOW')).toBeInTheDocument();
    expect(screen.getByText('SAVE30')).toBeInTheDocument();
  });
});
