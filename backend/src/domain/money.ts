export function assertIntegerPaise(value: number, label = 'amountPaise'): number {
  if (!Number.isSafeInteger(value)) {
    throw new Error(`${label} must be a safe integer in paise, received ${value}`);
  }
  return value;
}

export function assertNonNegativePaise(value: number, label = 'amountPaise'): number {
  assertIntegerPaise(value, label);
  if (value < 0) {
    throw new Error(`${label} must be non-negative, received ${value}`);
  }
  return value;
}

export function assertPositiveInt(value: number, label = 'value'): number {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new Error(`${label} must be a positive safe integer, received ${value}`);
  }
  return value;
}

export function multiplyPaiseByQty(unitPricePaise: number, qty: number): number {
  assertNonNegativePaise(unitPricePaise, 'unitPricePaise');
  if (!Number.isSafeInteger(qty) || qty < 0) {
    throw new Error(`qty must be a non-negative safe integer, received ${qty}`);
  }
  const product = unitPricePaise * qty;
  assertIntegerPaise(product, 'lineTotalPaise');
  return product;
}

export function formatRupees(paise: number): string {
  assertIntegerPaise(paise, 'paise');
  const sign = paise < 0 ? '-' : '';
  const abs = Math.abs(paise);
  const rupees = Math.floor(abs / 100);
  const remPaise = String(abs % 100).padStart(2, '0');
  return `${sign}₹${rupees}.${remPaise}`;
}
