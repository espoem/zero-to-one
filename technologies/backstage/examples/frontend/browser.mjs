// Gives the tests a document. Import this file before React.
import { JSDOM } from 'jsdom';

const { window } = new JSDOM('<!doctype html><body></body>', {
  url: 'http://localhost/',
  pretendToBeVisual: true,
});
const own = new Set([
  'Event',
  'EventTarget',
  'CustomEvent',
  'localStorage',
  'sessionStorage',
  'navigator',
]);
for (const name of Object.getOwnPropertyNames(window)) {
  if (name in globalThis && !own.has(name)) continue;
  Object.defineProperty(globalThis, name, {
    value: window[name],
    configurable: true,
    writable: true,
  });
}
for (const name of ['addEventListener', 'removeEventListener', 'dispatchEvent']) {
  globalThis[name] = window[name].bind(window);
}
const query = () => ({
  matches: false,
  addEventListener() {},
  removeEventListener() {},
  addListener() {},
  removeListener() {},
});
window.matchMedia = query;
globalThis.matchMedia = query;
globalThis.window = window;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
