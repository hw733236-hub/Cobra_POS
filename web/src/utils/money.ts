/**
 * Amounts are stored as MMK in the smallest currency unit (integer, no
 * decimals). Format without fractions, e.g. 3500 -> "MMK 3,500".
 */
export function formatMoney(fen: number): string {
  const value = Number.isFinite(fen) ? Math.round(fen) : 0;
  return `MMK ${value.toLocaleString('en-US')}`;
}
