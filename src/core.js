/**
 * Throttle a function so it runs at most once per `interval` milliseconds.
 *
 * Semantics chosen for this library (one interpretation, stated plainly):
 *
 *   - The first call after an idle period invokes the function immediately
 *     (leading edge).
 *   - Calls made while the function is "cooling down" are remembered, not
 *     dropped entirely: the most recent arguments seen during the window are
 *     used to invoke the function once when the window closes (trailing edge).
 *   - Intermediate calls inside the window are discarded. Only the last one
 *     survives.
 *   - A call whose arguments are identical to a call that has already been
 *     scheduled for the trailing edge replaces it; it does not create a second
 *     trailing invocation.
 *
 * The clock is injected so tests never depend on wall-clock time. In
 * production you pass nothing and the real `Date.now` is used.
 *
 * The returned wrapper exposes two extra methods:
 *
 *   - `cancel()`: forget any pending trailing invocation and reset the
 *     cooldown. The next call behaves like a fresh leading call.
 *   - `flush()`: if a trailing invocation is pending, run it now with the
 *     most recent arguments and reset the cooldown. Returns the function's
 *     return value, or `undefined` if nothing was pending.
 *
 * @param {Function} fn the function to throttle
 * @param {number} interval minimum milliseconds between invocations
 * @param {{ now?: () => number }} [options]
 * @returns {Function & { cancel: () => void, flush: () => any }}
 */
export function throttle(fn, interval, options = {}) {
  if (typeof fn !== 'function') {
    throw new TypeError('throttle: fn must be a function');
  }
  if (typeof interval !== 'number' || !Number.isFinite(interval) || interval < 0) {
    throw new RangeError('throttle: interval must be a non-negative finite number');
  }

  const now = typeof options.now === 'function' ? options.now : Date.now;

  let lastInvoked = -Infinity;
  let timer = null;
  let pendingArgs = null;
  let pendingThis = null;

  function invoke(args, thisArg) {
    lastInvoked = now();
    return fn.apply(thisArg, args);
  }

  function clearTimer() {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  }

  function schedule() {
    clearTimer();
    const elapsed = now() - lastInvoked;
    const wait = Math.max(0, interval - elapsed);
    timer = setTimeout(() => {
      timer = null;
      const args = pendingArgs;
      const thisArg = pendingThis;
      pendingArgs = null;
      pendingThis = null;
      if (args !== null) {
        invoke(args, thisArg);
      }
    }, wait);
    // Node's timers keep the event loop alive; unref when available so a
    // throttled function does not pin a process open. Guarded because
    // browsers and some test doubles do not implement unref.
    if (timer && typeof timer.unref === 'function') {
      timer.unref();
    }
  }

  function throttled(...args) {
    const current = now();
    const sinceLast = current - lastInvoked;

    if (sinceLast >= interval) {
      // Cool window is over: run immediately on the leading edge and forget
      // anything that was queued during the previous window.
      pendingArgs = null;
      pendingThis = null;
      clearTimer();
      return invoke(args, this);
    }

    // Inside the window: remember the latest call for the trailing edge.
    pendingArgs = args;
    pendingThis = this;
    if (timer === null) {
      schedule();
    } else {
      // A timer is already running; restart it so the trailing call lands
      // `interval` after the most recent invocation attempt rather than
      // firing early with stale arguments.
      schedule();
    }
    return undefined;
  }

  throttled.cancel = function cancel() {
    clearTimer();
    pendingArgs = null;
    pendingThis = null;
    lastInvoked = -Infinity;
  };

  throttled.flush = function flush() {
    if (pendingArgs === null) {
      return undefined;
    }
    clearTimer();
    const args = pendingArgs;
    const thisArg = pendingThis;
    pendingArgs = null;
    pendingThis = null;
    return invoke(args, thisArg);
  };

  return throttled;
}

/**
 * Error type reserved for future strict-mode throttling. Exported so the
 * public surface is stable and consumers can feature-detect it.
 */
export class ThrottledError extends Error {
  constructor(message = 'call throttled') {
    super(message);
    this.name = 'ThrottledError';
  }
}
