<script setup lang="ts">
import { computed, ref } from 'vue';
import LibraryDialog from '~/components/library/LibraryDialog.vue';
import LibraryIcon from '~/components/library/LibraryIcon.vue';
import { BUTTON_PRIMARY, BUTTON_TEXT, FIELD } from '~/composables/libraryControls';
import { VISUAL_TYPES } from '~/composables/libraryVisualTypes';
import type { LibraryNode } from '~/composables/useLibrary';

/**
 * The product's "Available Visual Types" dialog, opened from a data source's
 * menu: a switch per visual type, with the product's All / Standard / Custom
 * filter, search and "Show Selected Only". Types switched off are not offered
 * when a visual is created on this data source.
 */
const props = defineProps<{ node: LibraryNode }>();
const emit = defineEmits<{ save: [hidden: string[]]; close: [] }>();

const hidden = ref<string[]>([...(props.node.hiddenVisualTypes ?? [])]);
const filter = ref<'all' | 'standard' | 'custom'>('all');
const search = ref('');
const selectedOnly = ref(false);

const shown = computed(() => {
  const term = search.value.trim().toLowerCase();
  return VISUAL_TYPES.filter(
    (type) =>
      (filter.value === 'all' || (filter.value === 'custom') === Boolean(type.custom)) &&
      (term === '' || type.name.toLowerCase().includes(term)) &&
      (!selectedOnly.value || !hidden.value.includes(type.name)),
  );
});

function toggle(name: string): void {
  hidden.value = hidden.value.includes(name) ? hidden.value.filter((entry) => entry !== name) : [...hidden.value, name];
}

const onCount = computed(() => VISUAL_TYPES.length - hidden.value.length);
const dirty = computed(
  () => [...hidden.value].sort().join('|') !== [...(props.node.hiddenVisualTypes ?? [])].sort().join('|'),
);

const FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'standard', label: 'Standard' },
  { value: 'custom', label: 'Custom' },
] as const;
</script>

<template>
  <LibraryDialog title="Available Visual Types" width-class="max-w-[560px]" @close="emit('close')">
    <div class="mt-2 flex items-center gap-2.5">
      <span class="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-md bg-canvas">
        <LibraryIcon kind="data-source" class="h-[18px] w-[18px] text-muted" />
      </span>
      <span class="min-w-0">
        <span class="block truncate text-sm font-medium text-ink">{{ node.name }}</span>
        <span class="block text-xs text-muted">Types switched off are not offered for new visuals on this data source.</span>
      </span>
    </div>

    <template #body>
      <div class="flex min-h-0 flex-1 flex-col border-t border-line">
        <div class="flex flex-shrink-0 items-center gap-2 px-6 py-3">
          <div class="flex flex-shrink-0 rounded-md border border-line p-0.5" role="group" aria-label="Kind of visual type">
            <button
              v-for="option in FILTERS"
              :key="option.value"
              type="button"
              class="h-7 rounded px-2.5 text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
              :class="filter === option.value ? 'bg-brand-tint-200 text-brand' : 'text-muted hover:text-ink'"
              :aria-pressed="filter === option.value"
              @click="filter = option.value"
            >
              {{ option.label }}
            </button>
          </div>
          <input v-model="search" data-autofocus type="search" aria-label="Search visual types" placeholder="Search" :class="[FIELD, 'h-8']" />
          <label class="flex flex-shrink-0 cursor-pointer items-center gap-1.5 text-xs text-muted">
            <input v-model="selectedOnly" type="checkbox" class="h-3.5 w-3.5 accent-brand" />
            Show selected only
          </label>
        </div>

        <ul class="min-h-0 flex-1 overflow-y-auto px-6 pb-3" aria-label="Visual types">
          <li v-for="type in shown" :key="type.name" class="flex h-11 items-center gap-3 border-b border-line last:border-b-0">
            <svg viewBox="0 0 24 24" class="h-5 w-5 flex-shrink-0 text-brand-accent" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path :d="type.path" />
            </svg>
            <span class="min-w-0 flex-1 truncate text-sm text-ink">{{ type.name }}</span>
            <span v-if="type.custom" class="flex-shrink-0 rounded bg-canvas px-1.5 py-0.5 text-[11px] text-muted">Custom</span>
            <button
              type="button"
              role="switch"
              :aria-checked="!hidden.includes(type.name)"
              :aria-label="type.name"
              class="relative h-5 w-9 flex-shrink-0 rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2"
              :class="hidden.includes(type.name) ? 'bg-line' : 'bg-brand'"
              @click="toggle(type.name)"
            >
              <span
                class="absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform"
                :class="hidden.includes(type.name) ? 'left-0.5' : 'left-0.5 translate-x-4'"
              ></span>
            </button>
          </li>
          <li v-if="shown.length === 0" class="py-6 text-center text-sm text-muted">No visual type matches.</li>
        </ul>
      </div>
    </template>

    <template #footer>
      <p class="mr-auto text-xs text-muted">{{ onCount }} of {{ VISUAL_TYPES.length }} on</p>
      <button type="button" :class="BUTTON_TEXT" @click="emit('close')">{{ dirty ? 'Cancel' : 'Close' }}</button>
      <button type="button" :class="BUTTON_PRIMARY" :disabled="!dirty" @click="emit('save', hidden)">Save</button>
    </template>
  </LibraryDialog>
</template>
