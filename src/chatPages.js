// One page of older messages, as the store answered it (rows, or null when it
// didn't load): what to add, whether that was the last page (done), and whether
// it failed, so "Load older messages" stays for another try.
export function olderPage(rows, size) {
  if (!rows) return { msgs: [], done: false, failed: true };
  return { msgs: rows, done: rows.length < size, failed: false };
}
