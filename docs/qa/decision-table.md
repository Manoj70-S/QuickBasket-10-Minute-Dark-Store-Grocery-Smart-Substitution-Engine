# Substitution & Coupon Decision Tables

## 1. Smart Substitution 5-Outcome Decision Table

| Rule # | Condition: Shopper Action | Condition: Substitute Unit Price vs Original | Condition: Within `+25%` Cap | Action: Item State | Action: Financial Adjustment (Integer Paise) | Action: Delivery Fee |
|---|---|---|---|---|---|---|
| **R1** | `ACCEPT` | Cheaper (`sub < orig`) | Yes | Replaced with substitute | Auto-refund exact net difference (`max(0, netPaid - max(0, subGross - lineDiscount))`) | Preserved (store fault) |
| **R2** | `ACCEPT` | Equal (`sub == orig`) | Yes | Replaced with substitute | `0` paise adjustment | Preserved |
| **R3** | `ACCEPT` | Costlier (`sub > orig`) | Yes (`<= +25%`) | Replaced with substitute | Charge exact delta `subGross - origGross` | Preserved |
| **R4** | `REJECT` | Any | N/A | Item removed / refunded | Full line net-paid refund (proportional coupon applied) | Preserved (store fault) |
| **R5** | `TIMEOUT` (elapsed `>= 120s`) | Any (cheaper / equal / costlier) | N/A | Auto-refunded | Full line net-paid refund; **never** silently charge extra | Preserved (store fault) |
| **Guard** | Picker proposes costlier | `sub > floor(orig * 1.25)` | **No** | Proposal rejected (`400`) | None | Unchanged |

## 2. Partial Cancellation Delivery-Fee Decision Table

| Fault Source | Original Delivery Fee | Remaining Active Gross Subtotal | Resulting Delivery Fee |
|---|---|---|---|
| `STORE` (stock-out / reject / timeout) | `0` p (free) | `< 19900` p | `0` p (**preserved**) |
| `STORE` | `2500` p | `> 0` p | `2500` p |
| `STORE` | `2500` p | `0` p (all items out) | `0` p (fee refunded) |
| `CUSTOMER` (partial cancel) | `0` p (free) | `> 0` and `< 19900` p | `2500` p (**re-applied**, deducted from refund) |
| `CUSTOMER` | `0` p (free) | `>= 19900` p | `0` p |
| `CUSTOMER` (full cancel) | `2500` p or `0` p | `0` p | `0` p (full refund incl. fee) |
