# Equivalence Partitioning (EP) & Boundary Value Analysis (BVA) Matrix

| Rule / Field | Invalid Partition (Low) | Boundary - 1 | On Boundary | Boundary + 1 | Invalid Partition (High) | Expected Outcome | Test Layer |
|---|---|---|---|---|---|---|---|
| **Free Delivery Threshold** (`₹199.00` = `19900` p) | Negative subtotal (rejected) | `19899` p (`₹198.99`) | `19900` p (`₹199.00`) | `19901` p (`₹199.01`) | — | `19899 -> fee 2500 (gap 1)` · `19900 -> fee 0 (gap 0)` · `19901 -> fee 0` | Unit + API + UI |
| **Bag Split Limit** (`5.00 kg` = `5000` g) | `< 0` g (rejected) | `4999` g (`4.999 kg`) | `5000` g (`5.000 kg`) | `5001` g (`5.001 kg`) | `> 20000` g (`maxOrderWeightExceeded = true`) | `4999 -> 1 bag` · `5000 -> 1 bag` · `5001 -> 2 bags` · `20000 -> 4 bags (ok)` · `20001 -> blocked` | Unit + API + UI |
| **Cart Item Quantity** | `-1`, `0` | `0` (`PATCH` removes; `POST` `400`) | `1`, `min(maxQty, stock)` | `min(maxQty, stock) + 1` | `999` | `POST 0/-1 -> 400` · `1..limit -> 200` · `limit+1 -> 409/400` | API |
| **Coupon Min Spend** (e.g., `₹300.00` = `30000` p) | `0` | `29999` p | `30000` p | `30001` p | — | `29999 -> ineligible` · `30000/30001 -> applied` | Unit (S1) + API (S2) |
| **Substitution Price Cap** (`+25%`) | `<= 0` p (rejected) | `cap - 1` | `floor(orig * 12500 / 10000)` | `cap + 1` | `+100%` | `<= cap -> allowed` · `cap+1 -> 400 cap exceeded` | Unit (S1) + API (S3) |
| **Substitution Timer** (`120` s) | `< 0` s elapsed | `119` s | `120` s | `121` s | — | `119 -> allowed` · `120 -> TIMED_OUT` · `121 -> 409 Expired` | Unit (S1) + API/E2E (S3) |
| **Password Length** | `""`, `7 chars` | `7 chars` | `8 chars` | `9 chars` | `> 128 chars` | `<8 or >128 -> 400` · `8..128 -> 201` | API |
