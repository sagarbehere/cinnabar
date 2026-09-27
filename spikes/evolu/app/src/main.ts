import "./polyfills.ts";
import { createApp, defineComponent, h, Suspense } from "vue";
import "./log.ts";
import App from "./App.vue";

createApp(defineComponent(() => () => h(Suspense, null, { default: () => h(App), fallback: () => h("p", "Loading…") }))).mount("#app");
