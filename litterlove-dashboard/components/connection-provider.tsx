"use client";

import {
  createContext,
  useContext,
  useMemo,
  useSyncExternalStore,
} from "react";
import { normalizeConnection } from "@/lib/connection";
import type { Connection } from "@/lib/types";

const storageKey = "litterlove.connection.v1";
const changeEvent = "litterlove:connection";
const Context = createContext<{
  connection: Connection | null;
  hydrated: boolean;
  save: (connection: Connection) => void;
  clear: () => void;
} | null>(null);

function subscribe(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(changeEvent, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(changeEvent, callback);
  };
}
function snapshot() {
  try {
    return (
      sessionStorage.getItem(storageKey) ?? localStorage.getItem(storageKey)
    );
  } catch {
    return null;
  }
}
function save(connection: Connection) {
  const value = normalizeConnection(connection);
  const target = value.remember ? localStorage : sessionStorage;
  // Save first so a storage failure cannot discard the existing working connection.
  target.setItem(storageKey, JSON.stringify(value));
  (value.remember ? sessionStorage : localStorage).removeItem(storageKey);
  window.dispatchEvent(new Event(changeEvent));
}
function clear() {
  sessionStorage.removeItem(storageKey);
  localStorage.removeItem(storageKey);
  window.dispatchEvent(new Event(changeEvent));
}

export function ConnectionProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const raw = useSyncExternalStore(subscribe, snapshot, () => undefined);
  const connection = useMemo(() => {
    if (!raw) return null;
    try {
      return normalizeConnection(JSON.parse(raw));
    } catch {
      return null;
    }
  }, [raw]);
  return (
    <Context.Provider
      value={{ connection, hydrated: raw !== undefined, save, clear }}
    >
      {children}
    </Context.Provider>
  );
}

export function useConnection() {
  const value = useContext(Context);
  if (!value) throw new Error("ConnectionProvider is required");
  return value;
}
