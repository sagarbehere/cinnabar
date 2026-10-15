<script setup lang="ts">
// [UI-60] The look shared by the help pages (headings, rows, code and keys).
defineProps<{ label: string }>();
</script>

<template>
  <div class="help" :aria-label="label"><slot /></div>
</template>

<style>
/* Not scoped: it styles the pages' slotted content. Classes are under .help. */
.help {
  container: help / inline-size;
  font-size: var(--text-ui);
  line-height: 1.5;
  color: var(--ink);
}

.help h3 {
  margin: 22px 0 6px;
  font-size: var(--text-label);
  font-weight: 600;
  letter-spacing: 0.07em;
  text-transform: uppercase;
  color: var(--mute);
}

.help .intro {
  margin: 0 0 6px;
}

.help .row {
  display: grid;
  grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr);
  gap: 14px;
  padding: 6px 0;
  border-bottom: 1px solid var(--line);
}

.help .meaning,
.help .keys {
  color: var(--mute);
}

/* In the narrow side pane, each example sits above its meaning. */
@container help (width < 480px) {
  .help .row {
    grid-template-columns: minmax(0, 1fr);
    gap: 2px;
  }
}

.help ul {
  margin: 6px 0;
  padding-left: 18px;
}

.help li {
  margin: 4px 0;
}

/* What you see is what you type: no ligatures turning <= into ≤. */
.help-code,
.help kbd {
  font-family: var(--font-mono);
  font-size: var(--text-key);
  font-variant-ligatures: none;
  color: var(--ink);
}

.help-code {
  padding: 1px 5px;
  border-radius: var(--radius-tint);
  background: var(--acc-soft);
  overflow-wrap: anywhere;
  -webkit-box-decoration-break: clone;
  box-decoration-break: clone;
}

.help kbd {
  padding: 0 5px;
  border: 1px solid var(--line);
  border-radius: var(--radius-tint);
  background: var(--pane);
}
</style>
