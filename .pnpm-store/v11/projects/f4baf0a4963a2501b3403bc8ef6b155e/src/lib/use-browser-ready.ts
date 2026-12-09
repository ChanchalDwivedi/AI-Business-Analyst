"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

// Use the same snapshot on the server and during hydration before reading browser storage.
export function useBrowserReady() {
  return useSyncExternalStore(subscribe, () => true, () => false);
}
