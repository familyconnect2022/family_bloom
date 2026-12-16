'use strict';

let active = false;
const waiting = [];

function drain() {
 if (active || !waiting.length) return;
 const { work, resolve, reject, signal, onAbort } = waiting.shift();
 active = true;
 Promise.resolve().then(() => {
  signal?.throwIfAborted();
  return work();
 }).then(resolve, reject).finally(() => {
  signal?.removeEventListener('abort', onAbort);
  active = false;
  drain();
 });
}

function queueMediaWork(work, signal) {
 return new Promise((resolve, reject) => {
  signal?.throwIfAborted();
  const entry = { work, resolve, reject, signal, onAbort() {
   const index = waiting.indexOf(entry);
   if (index >= 0) waiting.splice(index, 1);
   // Reject the caller immediately; keep the execution lane occupied until
   // the active work reaches its abort checkpoint and releases resources.
   reject(signal.reason);
  }};
  waiting.push(entry);
  signal?.addEventListener('abort', entry.onAbort, { once: true });
  drain();
 });
}

module.exports = { queueMediaWork };
