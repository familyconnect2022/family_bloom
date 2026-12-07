'use strict';

let active = false;
const waiting = [];

function drain() {
 if (active || !waiting.length) return;
 const { work, resolve, reject, signal, onAbort } = waiting.shift();
 signal?.removeEventListener('abort', onAbort);
 active = true;
 Promise.resolve().then(() => {
  signal?.throwIfAborted();
  return work();
 }).then(resolve, reject).finally(() => {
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
   reject(signal.reason);
  }};
  waiting.push(entry);
  signal?.addEventListener('abort', entry.onAbort, { once: true });
  drain();
 });
}

module.exports = { queueMediaWork };
