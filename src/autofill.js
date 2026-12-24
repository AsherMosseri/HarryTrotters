// No contact AutoFill on the team's own fields. iPhones offered to fill in
// a contact's name, phone or address on boxes like a battery's number, a
// tournament's title or the judging interview's minutes. Every box gets
// autocomplete="off" unless it already says what it's for (signing in:
// username, current-password, new-password; a person's own name). Safari's
// contact AutoFill also goes by the words around a box and can ignore "off",
// so boxes for things also stay away from the word "name" (see
// scripts/test-page-behavior.mjs). Installed in main.jsx.

const FIELDS = 'input, textarea';

// One box: off, unless it already says what it's for.
export function quietAutofill(el) {
  if (!el || el.hasAttribute('autocomplete')) return;
  el.setAttribute('autocomplete', 'off');
}

export function installNoAutofill() {
  if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;
  const sweep = (root) => {
    if (root.matches?.(FIELDS)) quietAutofill(root);
    root.querySelectorAll?.(FIELDS).forEach(quietAutofill);
  };
  sweep(document);
  new MutationObserver((changes) => {
    for (const c of changes) for (const n of c.addedNodes) if (n.nodeType === 1) sweep(n);
  }).observe(document.documentElement, { childList: true, subtree: true });
}
