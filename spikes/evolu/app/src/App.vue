<script setup lang="ts">
import * as Evolu from "@evolu/common";
import { provideEvolu, useQuery } from "@evolu/vue";
import { isTauri } from "@tauri-apps/api/core";
import { onMounted, ref, watch } from "vue";
import { treeQuery } from "../../src/queries.ts";
import { createQuery } from "../../src/schema.ts";
import { evolu } from "./evolu.ts";
import { log } from "./log.ts";

provideEvolu(evolu);

const platform = isTauri() ? "tauri" : "browser";
const title = (t: string) => Evolu.NonEmptyTrimmedString1000.orThrow(t);

// G2 inside the webview: same recursive CTE + raw WHERE fragment as the Node test.
const tree = useQuery(treeQuery("1 = 1"));
const titles = useQuery(
  createQuery((db) => db.selectFrom("task").select(["id", "title"]).where("isDeleted", "is not", Evolu.sqliteTrue)),
);

const env = ref<Record<string, unknown>>({});
onMounted(async () => {
  env.value = {
    platform,
    userAgent: navigator.userAgent,
    origin: location.origin,
    isSecureContext,
    crossOriginIsolated,
    sharedWorker: typeof SharedWorker,
    opfs: typeof navigator.storage?.getDirectory,
    persisted: await navigator.storage?.persisted?.(),
  };
  log("env", env.value);
  evolu.insert("task", { title: title(`hello from ${platform} ${new Date().toISOString()}`), status: "open", orderKey: "a0", parentId: null });
});

// G5 round trip: the Node replica inserts `ping:N`; the app answers with `pong:N:<platform>`.
watch(
  titles,
  (rows) => {
    const all = new Set(rows.map((r) => r.title ?? ""));
    for (const t of all) {
      const m = /^ping:(\S+)$/.exec(t);
      if (m && !all.has(`pong:${m[1]}:${platform}`)) {
        evolu.insert("task", { title: title(`pong:${m[1]}:${platform}`), status: "open", orderKey: "a0", parentId: null });
        log(`answered ping ${m[1]}`);
      }
    }
    log(`rows: ${rows.length}`);
  },
  { immediate: true },
);

watch(tree, (rows) => log(`tree (${rows.length}): ${rows.slice(0, 6).map((r) => `${"·".repeat(r.depth)}${r.title}`).join(" | ")}`));

const draft = ref("");
const add = () => {
  if (!draft.value.trim()) return;
  evolu.insert("task", { title: title(draft.value), status: "open", orderKey: "a0", parentId: null });
  draft.value = "";
};
</script>

<template>
  <main style="font: 14px system-ui; padding: 16px">
    <h1 style="font-size: 20px">Evolu spike ({{ platform }})</h1>
    <pre style="font-size: 11px; white-space: pre-wrap">{{ env }}</pre>
    <form @submit.prevent="add"><input v-model="draft" placeholder="New task" /> <button>Add</button></form>
    <p>{{ titles.length }} tasks · tree query rows: {{ tree.length }}</p>
    <ul style="list-style: none; padding: 0">
      <li v-for="r in tree" :key="r.id" :style="{ paddingLeft: `${r.depth * 20}px` }">{{ r.title }}</li>
    </ul>
  </main>
</template>
