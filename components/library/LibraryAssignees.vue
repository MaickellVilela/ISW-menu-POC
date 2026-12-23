<script setup lang="ts">
import { computed } from 'vue';
import LibraryPeoplePicker from '~/components/library/LibraryPeoplePicker.vue';
import { canSeePrincipal, principalOf } from '~/composables/libraryAccess';

/**
 * A set of users, groups or the whole tenant with no level: who a row filter
 * or a field rule applies to, and who a scheduled report goes to.
 */
const props = withDefaults(
  defineProps<{
    modelValue: string[];
    label: string;
    /** Who is choosing: they find the people the product lets them see. */
    viewerId: string;
    placeholder?: string;
    readonly?: boolean;
  }>(),
  { placeholder: 'Add people or groups', readonly: false },
);

const emit = defineEmits<{ 'update:modelValue': [ids: string[]] }>();

/** Outside e-mail addresses are kept as they were typed. */
const chips = computed(() =>
  props.modelValue.map((id) => {
    if (id.includes('@')) return { id, name: id };
    return { id, name: canSeePrincipal(id, props.viewerId, true) ? principalOf(id).name : 'Someone you can\'t see' };
  }),
);

const taken = computed(() => Object.fromEntries(props.modelValue.map((id) => [id, 'Added'])));

function add(id: string): void {
  if (!props.modelValue.includes(id)) emit('update:modelValue', [...props.modelValue, id]);
}

function remove(id: string): void {
  emit('update:modelValue', props.modelValue.filter((entry) => entry !== id));
}
</script>

<template>
  <div>
    <div v-if="!readonly" class="flex">
      <LibraryPeoplePicker
        :unavailable="taken"
        :label="label"
        :placeholder="placeholder"
        :viewer-id="viewerId"
        manages
        @pick="add"
      />
    </div>
    <ul v-if="chips.length > 0" class="flex flex-wrap gap-1.5" :class="readonly ? '' : 'mt-2'" :aria-label="label">
      <li
        v-for="chip in chips"
        :key="chip.id"
        class="flex h-7 items-center gap-1 rounded-full bg-canvas pl-2.5 text-xs text-ink"
        :class="readonly ? 'pr-2.5' : 'pr-1'"
      >
        {{ chip.name }}
        <button
          v-if="!readonly"
          type="button"
          class="flex h-5 w-5 items-center justify-center rounded-full text-muted hover:bg-white hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
          :aria-label="`Remove ${chip.name}`"
          @click="remove(chip.id)"
        >
          <svg viewBox="0 0 24 24" class="h-3 w-3" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" stroke-linecap="round" />
          </svg>
        </button>
      </li>
    </ul>
    <p v-else class="text-xs text-muted" :class="readonly ? '' : 'mt-2'">Nobody yet.</p>
  </div>
</template>
