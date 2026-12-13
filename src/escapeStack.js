// One Escape stack for the whole app (util.js useEscape): each open layer
// (a dialog, a sheet, a picker, the photo viewer) adds itself when it opens,
// and Escape closes only the newest one. Once a layer has the key, nothing
// else hears it, so the panel underneath (even one with its own listener)
// stays open. A layer's handler can return false to let this Escape go by
// (say, a panel that ignores Escape while you're typing); lower layers still
// don't get it.
export function createEscapeStack() {
  const stack = [];
  return {
    // ref: { current: (event) => … }. Returns the remove function.
    push(ref) {
      stack.push(ref);
      return () => {
        const i = stack.lastIndexOf(ref);
        if (i >= 0) stack.splice(i, 1);
      };
    },
    isTop: (ref) => stack.length > 0 && stack[stack.length - 1] === ref,
    get size() {
      return stack.length;
    },
    // The keydown handler: true when a layer took it.
    handle(e) {
      if (e.key !== 'Escape' || !stack.length || e.defaultPrevented || e.isComposing) return false;
      const top = stack[stack.length - 1];
      if (top.current?.(e) === false) return false;
      e.preventDefault?.();
      e.stopImmediatePropagation?.();
      return true;
    },
  };
}
