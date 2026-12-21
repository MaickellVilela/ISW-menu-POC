<script setup lang="ts">
import type { LibraryNodeKind } from '~/composables/useLibrary';

/**
 * `private` and `shared` are the two spaces (the lock also marks Restricted
 * content), `star` and `info` are row controls; the rest are node kinds.
 * Size it from the parent.
 */
defineProps<{
  kind: LibraryNodeKind | 'private' | 'shared' | 'star' | 'info';
}>();
</script>

<template>
  <svg
    viewBox="0 0 24 24"
    class="flex-shrink-0"
    fill="none"
    stroke="currentColor"
    stroke-width="1.8"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path
      v-if="kind === 'folder'"
      d="M3 6.5A1.5 1.5 0 0 1 4.5 5h4.38a1.5 1.5 0 0 1 1.06.44L11.5 7h8A1.5 1.5 0 0 1 21 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5v-11Z"
      fill="currentColor"
      stroke="none"
    />
    <template v-else-if="kind === 'private'">
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </template>
    <template v-else-if="kind === 'shared'">
      <circle cx="9" cy="8" r="3" />
      <path d="M3 19c0-2.8 2.7-5 6-5s6 2.2 6 5" />
      <path d="M16 5.3a3 3 0 0 1 0 5.4M17.5 14.3c2 .6 3.5 2.4 3.5 4.7" />
    </template>
    <template v-else-if="kind === 'connection'">
      <path d="M9.5 7H7a5 5 0 0 0 0 10h2.5M14.5 7H17a5 5 0 0 1 0 10h-2.5M8.5 12h7" />
    </template>
    <template v-else-if="kind === 'data-source'">
      <ellipse cx="12" cy="6" rx="7" ry="3" />
      <path d="M5 6v6c0 1.66 3.13 3 7 3s7-1.34 7-3V6M5 12v6c0 1.66 3.13 3 7 3s7-1.34 7-3v-6" />
    </template>
    <template v-else-if="kind === 'visual'">
      <path d="M4 20h16M7.5 20v-6M12 20V5M16.5 20v-10" />
    </template>
    <path
      v-else-if="kind === 'star'"
      d="M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.2-4.1 5.8-.8L12 3.6Z"
    />
    <template v-else-if="kind === 'info'">
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 11v5M12 7.8v.2" />
    </template>
    <template v-else>
      <rect x="3.5" y="3.5" width="7" height="9" rx="1.5" />
      <rect x="13.5" y="3.5" width="7" height="5" rx="1.5" />
      <rect x="13.5" y="11.5" width="7" height="9" rx="1.5" />
      <rect x="3.5" y="15.5" width="7" height="5" rx="1.5" />
    </template>
  </svg>
</template>
