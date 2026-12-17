import {isCacheFresh} from './cachePolicy.cjs';

// Display projections only. A superseded promise cannot repopulate the cache.
export function displayRead<T>(ttl:number) {
  const values = new Map<string,{at:number;value:T}>();
  const flights = new Map<string,Promise<T>>();
  let epoch = 0;
  function forget(key:string) { flights.delete(key); values.delete(key); }
  function put(key:string,value:T,expected:number) {
    if (epoch !== expected) return;
    forget(key);
    values.set(key,{at:Date.now(),value});
    if (values.size > 64) values.delete(values.keys().next().value!);
  }
  function read(key:string,load:()=>Promise<T>,force=false):Promise<T> {
    const pending = flights.get(key);
    if (!force && pending) return pending;
    const hit = values.get(key);
    if (!force && hit && isCacheFresh(hit.at,Date.now(),ttl)) return Promise.resolve(hit.value);
    forget(key);
    const captured = epoch;
    const task:Promise<T> = load().then(value => {
      if (flights.get(key) === task) put(key,value,captured);
      return value;
    }).finally(() => { if (flights.get(key) === task) flights.delete(key); });
    flights.set(key,task);
    return task;
  }
  return {read,put,epoch:()=>epoch,delete:forget,
    clear(prefix?:string) {
      epoch++;
      if (!prefix) { flights.clear(); values.clear(); return; }
      for (const key of [...values.keys(), ...flights.keys()]) if (key.startsWith(prefix)) forget(key);
    },
  };
}
