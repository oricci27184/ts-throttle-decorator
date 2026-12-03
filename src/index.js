// Public surface of ts-throttle-decorator.
//
// The implementation lives in core.js so that the entry point stays a thin,
// stable re-export list. Consumers can import from either module; the names
// are identical.
export { throttle, ThrottledError } from './core.js';
