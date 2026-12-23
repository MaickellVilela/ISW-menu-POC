<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, useId, watch } from 'vue';
import LibraryPrincipalAvatar from '~/components/library/LibraryPrincipalAvatar.vue';
import {
  memberNames,
  pickablePrincipals,
  principalDetail,
  type Principal,
  type PrincipalKind,
} from '~/composables/libraryAccess';

/**
 * A search field that finds people, groups or the whole tenant as you type,
 * the way the product's Share dialog adds users. Someone who is already on
 * the list stays in the results, greyed out, with the reason.
 */
const props = withDefaults(
  defineProps<{
    /** Principals that cannot be picked, with the reason shown beside them. */
    unavailable?: Record<string, string>;
    /** Limits the results, e.g. to users when picking a new owner. */
    kinds?: PrincipalKind[];
    placeholder?: string;
    /** Names the field for assistive technology. */
    label: string;
    autofocus?: boolean;
    /** Who is searching. They find the people and groups the product lets them see. */
    viewerId?: string | null;
    /** True when they manage the access being changed: every group can then be found. */
    manages?: boolean;
  }>(),
  {
    viewerId: null,
    manages: false,
    unavailable: () => ({}),
    kinds: () => ['everyone', 'group', 'user'],
    placeholder: 'Add people or groups',
    autofocus: false,
  },
);

const emit = defineEmits<{ pick: [principalId: string] }>();

const SECTION_LABEL: Record<PrincipalKind, string> = { everyone: 'Tenant', group: 'Groups', user: 'Users' };

const field = ref<HTMLElement | null>(null);
const input = ref<HTMLInputElement | null>(null);
const list = ref<HTMLElement | null>(null);
const listId = useId();
const query = ref('');
const open = ref(false);
const activeId = ref<string | null>(null);
const position = ref({ left: 0, top: 0, width: 0 });

const sections = computed(() => {
  const text = query.value.trim().toLowerCase();
  const matches = pickablePrincipals(props.viewerId, props.manages).filter(
    (principal) =>
      props.kinds.includes(principal.kind) &&
      (text === '' ||
        principal.name.toLowerCase().includes(text) ||
        memberNames(principal.id, props.viewerId).some((name) => name.toLowerCase().includes(text))),
  );
  return (['everyone', 'group', 'user'] as const)
    .map((kind) => ({ kind, label: SECTION_LABEL[kind], options: matches.filter((entry) => entry.kind === kind) }))
    .filter((section) => section.options.length > 0);
});

const pickable = computed(() =>
  sections.value.flatMap((section) => section.options).filter((option) => !(option.id in props.unavailable)),
);

function detailOf(principal: Principal): string {
  if (principal.kind !== 'group') return principalDetail(principal);
  const names = memberNames(principal.id, props.viewerId);
  return names.length > 0 ? `${principalDetail(principal)}: ${names.join(', ')}` : principalDetail(principal);
}

function place(): void {
  const rect = field.value?.getBoundingClientRect();
  if (rect) position.value = { left: rect.left, top: rect.bottom + 4, width: rect.width };
}

function onOutsidePointer(event: PointerEvent): void {
  const target = event.target as Node;
  if (field.value?.contains(target) || list.value?.contains(target)) return;
  close();
}

function onViewportChange(event: Event): void {
  // Scrolling the results themselves must not close them.
  if (event.target instanceof Node && list.value?.contains(event.target)) return;
  close();
}

function show(): void {
  if (open.value) return;
  open.value = true;
  place();
  document.addEventListener('pointerdown', onOutsidePointer, true);
  window.addEventListener('resize', onViewportChange);
  window.addEventListener('scroll', onViewportChange, true);
}

function close(): void {
  if (!open.value) return;
  open.value = false;
  activeId.value = null;
  document.removeEventListener('pointerdown', onOutsidePointer, true);
  window.removeEventListener('resize', onViewportChange);
  window.removeEventListener('scroll', onViewportChange, true);
}

function pick(principal: Principal): void {
  if (principal.id in props.unavailable) return;
  emit('pick', principal.id);
  query.value = '';
  close();
  input.value?.focus();
}

function move(offset: number): void {
  const options = pickable.value;
  if (options.length === 0) return;
  const current = options.findIndex((option) => option.id === activeId.value);
  const next = current === -1 ? (offset > 0 ? 0 : options.length - 1) : (current + offset + options.length) % options.length;
  activeId.value = options[next].id;
  nextTick(() => list.value?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }));
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    show();
    move(event.key === 'ArrowDown' ? 1 : -1);
  } else if (event.key === 'Enter') {
    const active = pickable.value.find((option) => option.id === activeId.value);
    if (open.value && active) {
      event.preventDefault();
      pick(active);
    }
  } else if (event.key === 'Escape' && open.value) {
    // Close the results only; the dialog around the field stays open.
    event.preventDefault();
    event.stopPropagation();
    close();
  } else if (event.key === 'Tab') {
    close();
  }
}

// Typing opens the results and points at the first match. Picking empties the field and must not reopen them.
watch(query, () => {
  if (query.value !== '') show();
  activeId.value = query.value.trim() ? (pickable.value[0]?.id ?? null) : null;
});

onBeforeUnmount(close);
</script>

<template>
  <div
    ref="field"
    class="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-md border bg-white px-2.5 transition-colors"
    :class="open ? 'border-brand ring-1 ring-brand' : 'border-line hover:border-subtle'"
  >
    <svg viewBox="0 0 24 24" class="h-4 w-4 flex-shrink-0 text-subtle" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
      <circle cx="11" cy="11" r="6.5" />
      <path d="M16 16l4 4" stroke-linecap="round" />
    </svg>
    <input
      ref="input"
      v-model="query"
      type="text"
      role="combobox"
      autocomplete="off"
      class="h-full min-w-0 flex-1 bg-transparent text-sm text-ink placeholder:text-subtle focus:outline-none"
      :placeholder="placeholder"
      :aria-label="label"
      :aria-expanded="open"
      :aria-controls="listId"
      aria-autocomplete="list"
      :aria-activedescendant="activeId ? `${listId}-${activeId}` : undefined"
      :data-autofocus="autofocus ? '' : undefined"
      @click="show"
      @keydown="onKeydown"
    />
  </div>

  <Teleport to="body">
    <div
      v-if="open"
      :id="listId"
      ref="list"
      role="listbox"
      :aria-label="label"
      class="fixed z-[60] max-h-[272px] overflow-y-auto rounded-lg border border-line bg-white py-1 shadow-lg"
      :style="{ left: `${position.left}px`, top: `${position.top}px`, width: `${position.width}px` }"
    >
      <template v-for="section in sections" :key="section.kind">
        <p class="px-3 pb-1 pt-2 text-[11px] font-medium uppercase tracking-wide text-subtle">{{ section.label }}</p>
        <div
          v-for="option in section.options"
          :id="`${listId}-${option.id}`"
          :key="option.id"
          role="option"
          :aria-selected="option.id === activeId"
          :aria-disabled="option.id in unavailable ? 'true' : undefined"
          class="flex items-center gap-2.5 px-3 py-1.5"
          :class="[
            option.id in unavailable ? 'cursor-not-allowed opacity-60' : 'cursor-pointer hover:bg-brand-tint',
            option.id === activeId ? 'bg-brand-tint-200' : '',
          ]"
          @mousedown.prevent
          @click="pick(option)"
        >
          <LibraryPrincipalAvatar :principal="option" />
          <span class="min-w-0 flex-1">
            <span class="block truncate text-sm text-ink">{{ option.name }}</span>
            <span v-if="detailOf(option)" class="block truncate text-xs text-muted">{{ detailOf(option) }}</span>
          </span>
          <span v-if="option.id in unavailable" class="flex-shrink-0 text-xs text-muted">{{ unavailable[option.id] }}</span>
        </div>
      </template>
      <p v-if="sections.length === 0" class="px-3 py-3 text-sm text-muted">
        No people or groups match "{{ query.trim() }}".
      </p>
    </div>
  </Teleport>
</template>
