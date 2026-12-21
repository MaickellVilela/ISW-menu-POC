<script setup lang="ts">
import { computed } from 'vue';
import type { Principal } from '~/composables/libraryAccess';

/** A person's initials, or an icon for a group and for the whole tenant. */
const props = defineProps<{ principal: Principal }>();

/** Soft fills picked from the id, so a person keeps one colour everywhere. */
const TONES = [
  'bg-[#E9E2F6] text-[#3B1770]',
  'bg-[#DDEBFA] text-[#1D4E89]',
  'bg-[#DDF1E4] text-[#166534]',
  'bg-[#FBE9D7] text-[#8A4B0F]',
  'bg-[#F9E1E7] text-[#8E2440]',
  'bg-[#DFF0F1] text-[#155E63]',
];

const initials = computed(() =>
  props.principal.name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join(''),
);

const tone = computed(() => {
  let hash = 0;
  for (const char of props.principal.id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return TONES[hash % TONES.length];
});
</script>

<template>
  <span
    class="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full text-[11px] font-semibold"
    :class="principal.kind === 'user' ? tone : 'bg-canvas text-muted'"
    aria-hidden="true"
  >
    <template v-if="principal.kind === 'user'">{{ initials }}</template>
    <svg
      v-else
      viewBox="0 0 24 24"
      class="h-4 w-4"
      fill="none"
      stroke="currentColor"
      stroke-width="1.8"
      stroke-linecap="round"
      stroke-linejoin="round"
    >
      <template v-if="principal.kind === 'group'">
        <circle cx="9" cy="8" r="3" />
        <path d="M3 19c0-2.8 2.7-5 6-5s6 2.2 6 5" />
        <path d="M16 5.3a3 3 0 0 1 0 5.4M17.5 14.3c2 .6 3.5 2.4 3.5 4.7" />
      </template>
      <template v-else>
        <path d="M4 20V6.5A1.5 1.5 0 0 1 5.5 5h6A1.5 1.5 0 0 1 13 6.5V20M13 10h5.5A1.5 1.5 0 0 1 20 11.5V20M3 20h18" />
        <path d="M7.5 9h2M7.5 12.5h2M7.5 16h2M16 13.5h1M16 16.5h1" />
      </template>
    </svg>
  </span>
</template>
