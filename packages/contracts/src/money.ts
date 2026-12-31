const limit = BigInt(Number.MAX_SAFE_INTEGER);
const rupeeFormatter = new Intl.NumberFormat('en-IN');

/** Blank means unknown. A defined price must be positive and fit in safe integer paise. */
export function parseInrPrice(input: string): number | null {
  const text = input.trim();
  if (!text) return null;
  if (!/^\d{1,14}(?:\.\d{1,2})?$/.test(text))
    throw Error(
      'Enter INR with at most two decimal places, without grouping or signs.',
    );
  const [whole, fraction = ''] = text.split('.');
  const amount = BigInt(whole + fraction.padEnd(2, '0'));
  if (amount <= 0n || amount > limit)
    throw Error('Enter a positive price within the supported paise range.');
  return Number(amount);
}
export function inrPriceInput(paise: number) {
  const amount = BigInt(paise);
  return (
    (amount / 100n).toString() +
    '.' +
    (amount % 100n).toString().padStart(2, '0')
  );
}
export function formatInrPaise(paise: number) {
  if (!Number.isSafeInteger(paise) || paise < 0) throw Error('Invalid paise');
  const amount = BigInt(paise);
  const cents = amount % 100n;
  return (
    '₹' +
    rupeeFormatter.format(amount / 100n) +
    (cents ? '.' + cents.toString().padStart(2, '0') : '')
  );
}
