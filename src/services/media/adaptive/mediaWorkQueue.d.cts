export type QueueSignal = Pick<AbortSignal, 'addEventListener' | 'removeEventListener' | 'throwIfAborted' | 'reason'>;
export function queueMediaWork<T>(work: () => Promise<T>, signal?: QueueSignal): Promise<T>;
