// A part's second line on the Parts page (4.0): "Amazon · 8 for $0.40".
export const money = (n) => (Number(n) || 0).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
export const partTotal = (p) => (Number(p.qty) || 0) * (Number(p.unitCost) || 0);
export function partLine(p) {
  const qty = Number(p.qty) || 0;
  const total = partTotal(p);
  const many = qty > 1 ? qty.toLocaleString('en-US') : '';
  const cost = total ? (many ? `${many} for ${money(total)}` : money(total)) : many && `Qty ${many}`;
  return [p.vendor, cost].filter(Boolean).join(' · ') || 'No price yet';
}
