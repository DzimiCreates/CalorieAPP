// Minimalni reaktivni "signal" za deljeno stanje između komponenti.
import { useEffect, useState } from 'preact/hooks';

export function signal(initial) {
  let value = initial;
  const subs = new Set();
  return {
    get: () => value,
    set: (v) => {
      value = v;
      subs.forEach((f) => f(v));
    },
    subscribe: (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
  };
}

export function useSignal(sig) {
  const [v, setV] = useState(sig.get());
  useEffect(() => sig.subscribe(setV), [sig]);
  return v;
}
