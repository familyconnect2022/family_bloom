import {getAuth} from '@react-native-firebase/auth';
import {subscribeSharedRealtime} from '../realtime/sharedRealtimeRegistry';
const currentUid = () => getAuth().currentUser?.uid;

// Share only identical live queries. Never keep a private subscription idle.
export function watchModule<T>(
    familyId: string, kind: string, parameters: readonly (string | number | boolean)[],
    onChange: (value: T) => void, onError: ((error: unknown) => void) | undefined,
    open: (next: (value: T) => void, fail: (error: unknown) => void) => () => void,
    expectedUid?: string,
) {
    const uid = currentUid();
    if (!uid || !familyId || (expectedUid !== undefined && uid !== expectedUid)) {
      onError?.(Object.assign(new Error('AUTH_CHANGED'), {code:'unauthenticated'}));
      return () => {};
    }
    const deliver = (value: T) => { if (currentUid() === uid) onChange(value); };
    const report = (error: unknown) => { if (currentUid() === uid) onError?.(error); };
    return subscribeSharedRealtime<T>({
      key: JSON.stringify(['module', uid, familyId, kind, ...parameters]),
      listenerName: kind, keepAliveMs: 0, terminalOnError: true,
      start: (next, fail, current) => open(value => {
        if (current() && currentUid() === uid) next(value);
      }, fail),
      onData: deliver, onError: report,
    });
}
