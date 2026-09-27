// Mirrors logs to the terminal when running inside Tauri (webview consoles aren't visible to us).
import { invoke, isTauri } from "@tauri-apps/api/core";

const fmt = (parts: unknown[]) =>
  parts.map((p) => (typeof p === "string" ? p : p instanceof Error ? `${p.name}: ${p.message}` : safeJson(p))).join(" ");
const safeJson = (v: unknown) => {
  try {
    return JSON.stringify(v);
  } catch {
    return String(v);
  }
};
// Last lines, shown on screen for devices without a readable console (iPhone).
export const recent: string[] = [];
const listeners = new Set<() => void>();
export const onRecent = (f: () => void) => listeners.add(f);

const send = (msg: string) => {
  recent.push(`${new Date().toISOString().slice(11, 19)} ${msg.slice(0, 200)}`);
  if (recent.length > 12) recent.shift();
  for (const f of listeners) f();
  if (isTauri()) void invoke("spike_log", { msg }).catch(() => {});
};

export const log = (...parts: unknown[]): void => {
  console.info(...parts);
};

for (const level of ["log", "info", "warn", "error", "debug"] as const) {
  const original = console[level].bind(console);
  console[level] = (...parts: unknown[]) => {
    original(...parts);
    send(`${level}: ${fmt(parts)}`);
  };
}

window.addEventListener("error", (e) => send(`window.error: ${String(e.error ?? e.message)}`));
window.addEventListener("unhandledrejection", (e) => send(`unhandledrejection: ${String(e.reason)}`));
