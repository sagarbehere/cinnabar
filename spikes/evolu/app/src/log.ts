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
const send = (msg: string) => {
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
