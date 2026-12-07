'use strict';

// React Native's AbortSignal exposes events and aborted, while the shared Web
// queue also expects the browser's reason and throwIfAborted extensions.
function mediaQueueSignal(signal) {
  if (!signal) return undefined;
  const reason = () => signal.reason ?? Object.assign(new Error('ABORTED'), { name: 'AbortError' });
  return {
    get reason() { return reason(); },
    throwIfAborted() { if (signal.aborted) throw reason(); },
    addEventListener: signal.addEventListener.bind(signal),
    removeEventListener: signal.removeEventListener.bind(signal),
  };
}

module.exports = { mediaQueueSignal };
