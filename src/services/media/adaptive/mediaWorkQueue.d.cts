export function queueMediaWork<T>(work: () => Promise<T>, signal?: AbortSignal): Promise<T>;
