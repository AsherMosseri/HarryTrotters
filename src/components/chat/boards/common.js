import { useEffect, useState } from 'react';

// Selection on a board you tap twice (a piece, then where it goes): cleared
// whenever the position changes.
export function useSelect(st) {
  const [sel, setSel] = useState(null);
  const key = JSON.stringify([st?.turn, st?.ply, st?.chain, st?.remove, st?.dice]);
  useEffect(() => setSel(null), [key]);
  return [sel, setSel];
}
// The first name, or Trotbot.
export const firstName = (n) => (n === 'Trotbot' ? 'Trotbot' : String(n || '').split(' ')[0]);
