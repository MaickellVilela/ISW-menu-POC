<script setup lang="ts">
import { computed, ref } from 'vue';
import LibraryDialog from '~/components/library/LibraryDialog.vue';
import { BUTTON_PRIMARY, BUTTON_TEXT, FIELD } from '~/composables/libraryControls';
import type { LibraryNode } from '~/composables/useLibrary';

/**
 * The product's tag selector, reached from the list. Tags belong to the whole
 * tenant: existing ones are attached by anyone who can change the item, and a
 * new name is created only by people with the "Create Tags" privilege.
 */
const props = defineProps<{
  node: LibraryNode;
  /** Every tag of the tenant. */
  catalog: string[];
  canCreate: boolean;
}>();

const emit = defineEmits<{ save: [tags: string[]]; close: [] }>();

const selected = ref<string[]>([...(props.node.tags ?? [])]);
const query = ref('');
const term = computed(() => query.value.trim());

function has(tag: string): boolean {
  return selected.value.some((entry) => entry.toLowerCase() === tag.toLowerCase());
}

const options = computed(() => {
  const all = [...new Set([...props.catalog, ...selected.value])].sort((a, b) => a.localeCompare(b));
  return all.filter((tag) => tag.toLowerCase().includes(term.value.toLowerCase()));
});

/** Tag names are unique whatever the case, as in the product. */
const isNew = computed(
  () => term.value !== '' && !options.value.some((tag) => tag.toLowerCase() === term.value.toLowerCase()),
);

function toggle(tag: string): void {
  selected.value = has(tag)
    ? selected.value.filter((entry) => entry.toLowerCase() !== tag.toLowerCase())
    : [...selected.value, tag];
}

function create(): void {
  if (!isNew.value || !props.canCreate) return;
  selected.value = [...selected.value, term.value];
  query.value = '';
}

const dirty = computed(
  () => [...selected.value].sort().join('\n') !== [...(props.node.tags ?? [])].sort().join('\n'),
);
</script>

<template>
  <LibraryDialog :title="`Tags of &quot;${node.name}&quot;`" width-class="max-w-[440px]" @close="emit('close')">
    <p class="mt-1 text-xs leading-5 text-muted">Tags are shared by everyone in the tenant.</p>

    <template #body>
      <div class="border-t border-line px-6 py-4">
        <input
          v-model="query"
          data-autofocus
          type="text"
          autocomplete="off"
          aria-label="Search or add a tag"
          placeholder="Search or add a tag"
          :class="FIELD"
          @keydown.enter.prevent="create"
        />

        <ul class="mt-3 flex max-h-[220px] flex-wrap gap-1.5 overflow-y-auto" aria-label="Tags">
          <li v-for="tag in options" :key="tag">
            <button
              type="button"
              class="flex h-7 items-center gap-1 rounded-full border px-2.5 text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-1"
              :class="
                has(tag)
                  ? 'border-brand-accent bg-brand-tint-200 text-brand'
                  : 'border-line text-muted hover:bg-brand-tint hover:text-ink'
              "
              :aria-pressed="has(tag)"
              @click="toggle(tag)"
            >
              <svg
                v-if="has(tag)"
                viewBox="0 0 24 24"
                class="h-3 w-3"
                fill="none"
                stroke="currentColor"
                stroke-width="2.6"
                aria-hidden="true"
              >
                <path d="M5 12.5l4.5 4.5L19 7.5" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
              {{ tag }}
            </button>
          </li>
        </ul>

        <p v-if="options.length === 0 && !isNew" class="mt-3 text-sm text-muted">The tenant has no tags yet.</p>

        <div v-if="isNew" class="mt-3 rounded-md bg-canvas px-3 py-2 text-xs leading-5 text-muted">
          <button
            v-if="canCreate"
            type="button"
            class="font-medium text-brand hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
            @click="create"
          >
            Create the tag "{{ term }}"
          </button>
          <template v-else>
            There is no tag "{{ term }}". Creating one needs the "Create Tags" privilege.
          </template>
        </div>
      </div>
    </template>

    <template #footer>
      <p class="mr-auto text-xs text-muted">{{ selected.length }} attached</p>
      <button type="button" :class="BUTTON_TEXT" @click="emit('close')">Cancel</button>
      <button type="button" :class="BUTTON_PRIMARY" :disabled="!dirty" @click="emit('save', selected)">Save</button>
    </template>
  </LibraryDialog>
</template>
