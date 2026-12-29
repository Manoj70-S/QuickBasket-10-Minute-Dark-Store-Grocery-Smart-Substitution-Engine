# User Stories & BDD Acceptance Criteria (Gherkin)

## Sprint 1 (Implemented)

### US-01: Secure Account Registration & Session Lifecycle
```gherkin
Feature: User authentication
  Scenario: Register a new shopper
    Given no account exists for "maya@example.com"
    When she registers with a valid password of at least 8 characters
    Then the API returns 201 with a session token and role "SHOPPER"
    And the client cannot escalate her role by passing role "ADMIN" in the request body

  Scenario: Revoke session on logout
    Given an authenticated shopper with an active Bearer token
    When she calls POST /api/auth/logout
    Then subsequent requests using that token return 401
```

### US-02: Role-Based Access Control (RBAC)
```gherkin
Feature: RBAC isolation
  Scenario: Picker cannot modify a shopper cart
    Given a user logged in with role "PICKER"
    When the picker sends POST /api/cart/items
    Then the API returns 403 Forbidden
```

### US-03: Dark-Store Catalog Browsing
```gherkin
Feature: Live dark-store catalog
  Scenario: Filter catalog by search query and category
    Given dark store "DS-01" has 16 seeded grocery products
    When a shopper queries category "Dairy" and search "Milk"
    Then only matching active products are returned with integer paise prices, weight in grams, stock_qty, and earliest batch expiry
```

### US-04: Server-Authoritative Cart Math & Tampering Defense
```gherkin
Feature: Server-computed cart
  Scenario: Client tampers with unit price
    Given "Full Cream Milk 1L" costs 6600 paise on the server
    When a shopper posts { productId, quantity: 2, unitPricePaise: 100 }
    Then the server ignores unitPricePaise and computes subtotalPaise = 13200
```

### US-05: Free Delivery Threshold & Bag Weight Limits
```gherkin
Feature: Delivery fee and bag splitting
  Scenario Outline: Free delivery boundary at ₹199.00
    Given a shopper cart has subtotal <subtotal> paise
    Then deliveryFeePaise equals <fee> and freeDeliveryGapPaise equals <gap>

    Examples:
      | subtotal | fee  | gap   |
      | 19899    | 2500 | 1     |
      | 19900    | 0    | 0     |
      | 19901    | 0    | 0     |

  Scenario Outline: Bag splitting at 5.00 kg per bag
    Given a shopper cart weighs <grams> grams
    Then bagCount equals <bags> and maxOrderWeightExceeded equals <exceeded>

    Examples:
      | grams | bags | exceeded |
      | 4999  | 1    | false    |
      | 5000  | 1    | false    |
      | 5001  | 2    | false    |
      | 20000 | 4    | false    |
      | 20001 | 5    | true     |
```

## Sprints 2–4 (Planned)

### US-07: Atomic Oversell Prevention (Sprint 2)
```gherkin
Feature: Concurrent checkout safety
  Scenario: 20 shoppers race for the last carton
    Given "Full Cream Milk 1L" has stock_qty = 1
    When 20 shoppers submit checkout concurrently for quantity 1
    Then exactly 1 request returns 201 "PLACED"
    And exactly 19 requests return 409 "OUT_OF_STOCK"
    And stock_qty in the database equals 0
```

### US-10 & US-11: 2-Minute Substitution & Timeout Fallback (Sprint 3)
```gherkin
Feature: Live substitution workflow
  Scenario: Timer expires with costlier substitute proposed
    Given an order is in "SUBSTITUTION_PENDING" with a substitute costing ₹15 more
    When 120 seconds elapse via ClockProvider with no shopper action
    Then the substitution resolves to "TIMED_OUT"
    And the missing item is refunded at its exact net-paid paise value
    And the extra ₹15 is never charged
```

### US-12: Store-Fault Free Delivery Preservation & Proportional Coupon Refund (Sprint 4)
```gherkin
Feature: Partial refund billing invariants
  Scenario: Store stock-out drops subtotal below ₹199
    Given a shopper paid ₹215 with ₹0 delivery fee
    When a ₹40 out-of-stock item is refunded (gross remaining ₹175)
    Then deliveryFeePaise stays 0 and refund equals ₹40 exactly
```
