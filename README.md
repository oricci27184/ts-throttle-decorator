# ts-throttle-decorator

Wrap a function so it runs at most once per interval, dropping intermediate calls and running the last one on the trailing edge.

```js
import { throttle } from 'ts-throttle-decorator';

const server = {
  save(doc) {
    // called immediately on the first edit, then at most once per second
  },
};

const save = throttle((doc) => {
  server.save(doc);
}, 1000);

const draft = { text: 'hello' };

save(draft);   // runs now
save(draft);   // queued
save(draft);   // replaces the queued call
// ... 1s later the queued call runs with the latest draft
```

The wrapper also exposes two methods:

```js
save.cancel(); // drop any pending trailing call and reset the cooldown
save.flush();  // run the pending trailing call now; returns its value
```

## Why this exists

Debouncing waits for silence; throttling guarantees a steady maximum rate. The awkward part is the trailing call: if you only run on the leading edge, the last edit in a burst is lost forever. This library keeps the leading call and remembers the most recent arguments for one trailing call, so the final state still reaches the server. The trade-off is that inside a window, intermediate arguments are discarded — only the last one survives.

## Edge you will hit

The trailing call is scheduled with `setTimeout`, so `flush()` and `cancel()` exist for shutdown paths. If a throttled function is the only thing keeping a Node process alive, the timer is `unref`'d so it will not pin the event loop open. In the browser that call is a no-op.

## API

- `throttle(fn, interval, options?)` — returns the throttled function. `interval` is milliseconds and must be a non-negative finite number. `options.now` lets you inject a clock; it defaults to `Date.now`.
- `throttled.cancel()` — clears any pending trailing call and resets the cooldown.
- `throttled.flush()` — runs the pending trailing call immediately and returns its value, or `undefined` if nothing was pending.
- `ThrottledError` — an `Error` subclass reserved for strict-mode throttling; exported so consumers can feature-detect it.

## Performance

The window keeps a bounded buffer, so `push` is constant time and memory does not
grow with the length of the stream. `peak` and `trough` are linear in the window
size, which is the trade that keeps `push` cheap.

