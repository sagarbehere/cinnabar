// Must run before any Evolu code: Safari/WKWebView lack DisposableStack and Map upsert.
import { installPolyfills } from "@evolu/common/polyfills";

installPolyfills();

// Experiment: inside Tauri, hide SharedWorker so Evolu uses its one-tab polyfill.
if (new URLSearchParams(location.search).get("sw") !== "1" && "__TAURI_INTERNALS__" in window) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  delete (window as any).SharedWorker;
}
