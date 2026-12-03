import { test, mock } from 'node:test';
import assert from 'node:assert/strict';

import { throttle, ThrottledError } from '../src/index.js';

/**
 * A deterministic clock. We never touch Date.now or real timers in these
 * tests; `node:test`'s mock timers let us advance time explicitly.
 */
function makeClock(start = 1000) {
  let current = start;
  return {
    now: () => current,
    advance: (ms) => {
      current += ms;
    },
  };
}

/**
 * Drive mock timers forward. node:test exposes `mock.timers`; we enable it
 * per-test and tick it manually so nothing depends on wall-clock time.
 */
function withTimers(fn) {
  return () => {
    mock.timers.enable({ apis: ['setTimeout'] });
    try {
      fn();
    } finally {
      mock.timers.reset();
    }
  };
}

test('leading call runs immediately and returns its value', withTimers(() => {
  const clock = makeClock();
  let calls = 0;
  const fn = throttle(() => {
    calls += 1;
    return 'first';
  }, 100, { now: clock.now });

  assert.equal(fn(), 'first');
  assert.equal(calls, 1);
}));

test('calls inside the window are coalesced into one trailing call', withTimers(() => {
  const clock = makeClock();
  const seen = [];
  const fn = throttle((value) => {
    seen.push(value);
  }, 100, { now: clock.now });

  fn('a'); // leading
  clock.advance(10);
  fn('b');
  clock.advance(10);
  fn('c');
  clock.advance(10);
  fn('d');

  assert.deepEqual(seen, ['a']);

  // Advance past the window so the trailing timer fires.
  clock.advance(100);
  mock.timers.tick(100);

  assert.deepEqual(seen, ['a', 'd']);
}));

test('trailing call uses the most recent arguments and this', withTimers(() => {
  const clock = makeClock();
  const seen = [];
  const fn = throttle(function (value) {
    seen.push({ value, self: this });
  }, 100, { now: clock.now });

  const receiver = { tag: 'receiver' };
  fn.call(receiver, 'first');
  clock.advance(5);
  fn.call(receiver, 'second');
  clock.advance(5);
  fn.call(receiver, 'third');

  clock.advance(100);
  mock.timers.tick(100);

  assert.equal(seen.length, 2);
  assert.equal(seen[0].value, 'first');
  assert.equal(seen[0].self, receiver);
  assert.equal(seen[1].value, 'third');
  assert.equal(seen[1].self, receiver);
}));

test('a second leading call is allowed once the interval has elapsed', withTimers(() => {
  const clock = makeClock();
  const seen = [];
  const fn = throttle((value) => {
    seen.push(value);
  }, 100, { now: clock.now });

  fn('a');
  clock.advance(150);
  fn('b');

  assert.deepEqual(seen, ['a', 'b']);
}));

test('cancel drops the pending trailing call and resets the cooldown', withTimers(() => {
  const clock = makeClock();
  const seen = [];
  const fn = throttle((value) => {
    seen.push(value);
  }, 100, { now: clock.now });

  fn('a');
  clock.advance(10);
  fn('b');

  fn.cancel();
  clock.advance(200);
  mock.timers.tick(200);

  assert.deepEqual(seen, ['a']);

  // After cancel the next call is leading again.
  fn('c');
  assert.deepEqual(seen, ['a', 'c']);
}));

test('flush runs the pending trailing call immediately', withTimers(() => {
  const clock = makeClock();
  const seen = [];
  const fn = throttle((value) => {
    seen.push(value);
    return `trailing:${value}`;
  }, 100, { now: clock.now });

  fn('a');
  clock.advance(10);
  fn('b');

  assert.equal(fn.flush(), 'trailing:b');
  assert.deepEqual(seen, ['a', 'b']);

  // Nothing pending now.
  assert.equal(fn.flush(), undefined);
}));

test('flush with nothing pending returns undefined and does not call fn', withTimers(() => {
  const clock = makeClock();
  let calls = 0;
  const fn = throttle(() => {
    calls += 1;
  }, 100, { now: clock.now });

  assert.equal(fn.flush(), undefined);
  assert.equal(calls, 0);
}));

test('interval of zero makes every call leading', withTimers(() => {
  const clock = makeClock();
  const seen = [];
  const fn = throttle((value) => {
    seen.push(value);
  }, 0, { now: clock.now });

  fn('a');
  fn('b');
  fn('c');

  assert.deepEqual(seen, ['a', 'b', 'c']);
}));

test('rejects a non-function target', () => {
  assert.throws(() => throttle(42, 100), TypeError);
});

test('rejects a negative or non-finite interval', () => {
  assert.throws(() => throttle(() => {}, -1), RangeError);
  assert.throws(() => throttle(() => {}, Infinity), RangeError);
  assert.throws(() => throttle(() => {}, NaN), RangeError);
});

test('ThrottledError is an Error subclass with a stable name', () => {
  const err = new ThrottledError();
  assert.ok(err instanceof Error);
  assert.equal(err.name, 'ThrottledError');
  assert.equal(err.message, 'call throttled');
});
