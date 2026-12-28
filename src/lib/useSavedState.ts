/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { followValue, readLocal, saveValue } from "./storage";

// React state that is saved under `key` whenever it's set, and follows changes made in
// other tabs and on other devices. `parse` turns stored data, which can't be trusted to
// have the current shape, into a valid value; it gets null when nothing is saved and the
// current value (if there is one yet) to fall back on.
//
// `parse` must be a stable reference (defined outside the component).
export function useSavedState<T>(
  key: string,
  parse: (raw: unknown, current: T | null) => T,
): [T, (update: T | ((prev: T) => T)) => void] {
  const [value, setValue] = useState<T>(() => parse(readLocal(key), null));
  // The latest value, ahead of rendering, so updates in one event build on each other
  const latest = useRef(value);

  useEffect(
    () =>
      followValue(key, (raw) => {
        latest.current = parse(raw, latest.current);
        setValue(latest.current);
      }),
    [key, parse],
  );

  const update = useCallback(
    (next: T | ((prev: T) => T)) => {
      const resolved =
        typeof next === "function"
          ? (next as (prev: T) => T)(latest.current)
          : next;
      if (resolved === latest.current) return;
      latest.current = resolved;
      setValue(resolved);
      saveValue(key, resolved);
    },
    [key],
  );

  return [value, update];
}
