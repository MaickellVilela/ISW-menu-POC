<script setup lang="ts">
import type { LibraryNodeKind } from '~/composables/useLibrary';

/**
 * `private` and `shared` are the two spaces (the lock also marks Restricted
 * content) and `former` is what is kept from deleted users. `star`, `info`,
 * `rows`, `fields`, `clock`, `tag`, `filter` and `columns` are list controls;
 * the rest are node kinds. Size it from the parent.
 */
defineProps<{
  kind:
    | LibraryNodeKind
    | 'private'
    | 'shared'
    | 'former'
    | 'star'
    | 'info'
    | 'rows'
    | 'fields'
    | 'clock'
    | 'tag'
    | 'filter'
    | 'columns';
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
    <template v-else-if="kind === 'former'">
      <circle cx="10" cy="8" r="3.2" />
      <path d="M3.5 19.5c0-3 2.9-5.2 6.5-5.2 1.2 0 2.3.2 3.2.7M16 15l5 5M21 15l-5 5" />
    </template>
    <template v-else-if="kind === 'report'">
      <path d="M6.5 3.5h7.5l4.5 4.5v11a1.5 1.5 0 0 1-1.5 1.5h-10.5a1.5 1.5 0 0 1-1.5-1.5v-14a1.5 1.5 0 0 1 1.5-1.5Z" />
      <path d="M14 3.5v4.5h4.5M8.5 12.5h7M8.5 16h7" />
    </template>
    <template v-else-if="kind === 'rows'">
      <rect x="3.5" y="4.5" width="17" height="15" rx="1.5" />
      <path d="M3.5 9.5h17M3.5 14.5h17" />
    </template>
    <template v-else-if="kind === 'fields'">
      <rect x="3.5" y="4.5" width="17" height="15" rx="1.5" />
      <path d="M9.2 4.5v15M14.8 4.5v15" />
    </template>
    <template v-else-if="kind === 'clock'">
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5v4.8l3 1.8" />
    </template>
    <template v-else-if="kind === 'tag'">
      <path d="M3.5 11.6v-6.6a1.5 1.5 0 0 1 1.5-1.5h6.6a1.5 1.5 0 0 1 1.06.44l7.4 7.4a1.5 1.5 0 0 1 0 2.12l-6.6 6.6a1.5 1.5 0 0 1-2.12 0l-7.4-7.4a1.5 1.5 0 0 1-.44-1.06Z" />
      <path d="M8 8v.01" />
    </template>
    <template v-else-if="kind === 'filter'">
      <path d="M4 5.5h16l-6.2 7.2v5.3l-3.6 1.5v-6.8L4 5.5Z" />
    </template>
    <template v-else-if="kind === 'columns'">
      <rect x="3.5" y="4.5" width="17" height="15" rx="1.5" />
      <path d="M12 4.5v15" />
    </template>
    <template v-else>
      <rect x="3.5" y="3.5" width="7" height="9" rx="1.5" />
      <rect x="13.5" y="3.5" width="7" height="5" rx="1.5" />
      <rect x="13.5" y="11.5" width="7" height="9" rx="1.5" />
      <rect x="3.5" y="15.5" width="7" height="5" rx="1.5" />
    </template>
  </svg>
</template>
