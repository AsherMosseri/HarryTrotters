// One page of older messages, as the store answered it (rows, or null when it
// failed): what to add, whether that was the last page (done), and whether it
// didn't really load (failed), so "Load older messages" stays for another try.
// rows.partial: read offline from this phone's own copy, which can be missing
// messages: a short page like that isn't the end of the chat.
export function olderPage(rows, size) {
  if (!rows) return { msgs: [], done: false, failed: true };
  const failed = !!rows.partial;
  return { msgs: rows, done: !failed && rows.length < size, failed };
}
