// Demo rates: value of one unit of currency in INR. Replace with a trusted FX feed in production.
const INR_PER_UNIT = { INR: 1, USD: 83.5, EUR: 90.5, GBP: 106, AED: 22.7, JPY: 0.56 };
export function convertToBase(amount, from, base) {
  const a = INR_PER_UNIT[from], b = INR_PER_UNIT[base];
  if (!a || !b) throw new Error(`Unsupported demo currency: ${!a ? from : base}`);
  const rate = a / b;
  return { baseAmount: Math.round(Number(amount) * rate * 100) / 100, fxRate: rate };
}
