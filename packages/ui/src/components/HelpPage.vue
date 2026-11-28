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
  line-height: var(--leading-reading);
  color: var(--ink);
}

.help h3 {
  margin: var(--space-6) 0 var(--space-2);
}

.help .intro {
  margin: 0 0 var(--space-2);
}

.help .row {
  display: grid;
  grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr);
  gap: var(--space-4);
  padding: var(--space-1) 0;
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
    gap: var(--space-half);
  }
}

.help ul {
  margin: var(--space-2) 0;
  padding-left: var(--space-4);
}

.help li {
  margin: var(--space-1) 0;
}

/* A long code span wrapped over lines keeps its tint on each (`.help-code` itself is app.css's). */
.help-code {
  -webkit-box-decoration-break: clone;
  box-decoration-break: clone;
}

/* What you see is what you type: no ligatures turning <= into ≤, as `.help-code` (app.css). */
.help kbd {
  font-family: var(--font-mono);
  font-size: var(--text-key);
  font-variant-ligatures: none;
  color: var(--ink);
  padding: 0 var(--space-1);
  border: 1px solid var(--line);
  border-radius: var(--radius-tint);
  background: var(--pane);
}
</style>
