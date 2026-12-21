<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref } from 'vue';

export interface LevelMenuOption {
  value: string;
  label: string;
  hint?: string;
  disabled?: boolean;
  /** Why a disabled option cannot be picked. */
  reason?: string;
}

export interface LevelMenuAction {
  id: string;
  label: string;
  danger?: boolean;
  disabled?: boolean;
  reason?: string;
}

/**
 * The control on the right of an access row: it shows the level and opens a
 * menu that explains each one. The menu is placed on the page, not inside the
 * dialog, so a scrolling list never clips it.
 */
const props = withDefaults(
  defineProps<{
    /** Text on the button, e.g. "Editor". */
    text: string;
    /** The option marked as current. */
    value?: string | null;
    options?: LevelMenuOption[];
    actions?: LevelMenuAction[];
    /** A line under the options, e.g. where inherited access comes from. */
    note?: string;
    /** Names the control for assistive technology. */
    label: string;
    /** Draws the button with a border, for use beside a field. */
    outlined?: boolean;
  }>(),
  { value: null, options: () => [], actions: () => [], note: '', outlined: false },
);

const emit = defineEmits<{ select: [value: string]; action: [id: string] }>();

const MENU_WIDTH = 288;

const trigger = ref<HTMLButtonElement | null>(null);
const menu = ref<HTMLElement | null>(null);
const open = ref(false);
const position = ref({ left: 0, top: 0 });

function items(): HTMLElement[] {
  return Array.from(menu.value?.querySelectorAll<HTMLElement>('[role^="menuitem"]') ?? []);
}

function place(): void {
  const rect = trigger.value?.getBoundingClientRect();
  if (!rect) return;
  const height = menu.value?.offsetHeight ?? 0;
  const left = Math.max(8, Math.min(rect.right - MENU_WIDTH, window.innerWidth - MENU_WIDTH - 8));
  const below = rect.bottom + 4;
  const top = below + height > window.innerHeight - 8 ? Math.max(8, rect.top - height - 4) : below;
  position.value = { left, top };
}

function onOutsidePointer(event: PointerEvent): void {
  const target = event.target as Node;
  if (menu.value?.contains(target) || trigger.value?.contains(target)) return;
  close(false);
}

function onViewportChange(): void {
  close(false);
}

function show(): void {
  open.value = true;
  place();
  nextTick(() => {
    place();
    const all = items();
    (all.find((item) => item.getAttribute('aria-checked') === 'true') ?? all[0])?.focus();
  });
  document.addEventListener('pointerdown', onOutsidePointer, true);
  window.addEventListener('resize', onViewportChange);
  window.addEventListener('scroll', onViewportChange, true);
}

function close(returnFocus: boolean): void {
  if (!open.value) return;
  open.value = false;
  document.removeEventListener('pointerdown', onOutsidePointer, true);
  window.removeEventListener('resize', onViewportChange);
  window.removeEventListener('scroll', onViewportChange, true);
  if (returnFocus) trigger.value?.focus();
}

function toggle(): void {
  if (open.value) close(true);
  else show();
}

function onMenuKeydown(event: KeyboardEvent): void {
  const all = items();
  const current = all.indexOf(document.activeElement as HTMLElement);
  if (event.key === 'Escape' || event.key === 'Tab') {
    event.preventDefault();
    close(true);
  } else if (event.key === 'ArrowDown') {
    event.preventDefault();
    all[(current + 1) % all.length]?.focus();
  } else if (event.key === 'ArrowUp') {
    event.preventDefault();
    all[(current - 1 + all.length) % all.length]?.focus();
  } else if (event.key === 'Home') {
    event.preventDefault();
    all[0]?.focus();
  } else if (event.key === 'End') {
    event.preventDefault();
    all[all.length - 1]?.focus();
  }
}

function pick(option: LevelMenuOption): void {
  if (option.disabled) return;
  close(true);
  emit('select', option.value);
}

function run(action: LevelMenuAction): void {
  if (action.disabled) return;
  close(true);
  emit('action', action.id);
}

onBeforeUnmount(() => close(false));
</script>

<template>
  <button
    ref="trigger"
    type="button"
    class="flex h-8 flex-shrink-0 items-center gap-1 rounded-md pl-2.5 pr-1.5 text-sm text-ink transition-colors hover:bg-canvas focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
    :class="[outlined ? 'border border-line bg-white' : '', open ? 'bg-canvas' : '']"
    aria-haspopup="menu"
    :aria-expanded="open"
    :aria-label="`${label}: ${text}`"
    @click="toggle"
    @keydown.down.prevent="show"
  >
    <span>{{ text }}</span>
    <svg viewBox="0 0 24 24" class="h-4 w-4 text-muted" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
      <path d="M7 10l5 5 5-5" stroke-linecap="round" stroke-linejoin="round" />
    </svg>
  </button>

  <Teleport to="body">
    <div
      v-if="open"
      ref="menu"
      role="menu"
      :aria-label="label"
      class="fixed z-[60] overflow-hidden rounded-lg border border-line bg-white py-1 shadow-lg"
      :style="{ left: `${position.left}px`, top: `${position.top}px`, width: `${MENU_WIDTH}px` }"
      @keydown.stop="onMenuKeydown"
    >
      <!-- A disabled entry stays focusable so its reason can be read. -->
      <button
        v-for="option in options"
        :key="option.value"
        type="button"
        role="menuitemradio"
        :aria-checked="option.value === value"
        :aria-disabled="option.disabled ? 'true' : undefined"
        class="flex w-full items-start gap-2 px-3 py-2 text-left focus:outline-none"
        :class="option.disabled ? 'cursor-not-allowed focus:bg-canvas' : 'hover:bg-brand-tint focus:bg-brand-tint'"
        @click="pick(option)"
      >
        <svg
          viewBox="0 0 24 24"
          class="mt-0.5 h-4 w-4 flex-shrink-0 text-brand"
          :class="option.value === value ? '' : 'invisible'"
          fill="none"
          stroke="currentColor"
          stroke-width="2.4"
          aria-hidden="true"
        >
          <path d="M5 12.5l4.5 4.5L19 7.5" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
        <span class="min-w-0">
          <span class="block text-sm font-medium" :class="option.disabled ? 'text-subtle' : 'text-ink'">
            {{ option.label }}
          </span>
          <span class="block text-xs leading-4" :class="option.disabled ? 'text-subtle' : 'text-muted'">
            {{ option.disabled && option.reason ? option.reason : option.hint }}
          </span>
        </span>
      </button>

      <p v-if="note" class="mx-3 mt-1 border-t border-line pb-1.5 pt-2 text-xs leading-4 text-muted">{{ note }}</p>

      <template v-if="actions.length > 0">
        <div v-if="options.length > 0" class="my-1 border-t border-line" role="separator"></div>
        <button
          v-for="action in actions"
          :key="action.id"
          type="button"
          role="menuitem"
          :aria-disabled="action.disabled ? 'true' : undefined"
          class="block w-full px-3 py-2 text-left text-sm focus:outline-none"
          :class="
            action.disabled
              ? 'cursor-not-allowed text-subtle focus:bg-canvas'
              : [action.danger ? 'text-danger' : 'text-ink', 'hover:bg-brand-tint focus:bg-brand-tint']
          "
          @click="run(action)"
        >
          <span class="block pl-6">{{ action.label }}</span>
          <span v-if="action.disabled && action.reason" class="block pl-6 text-xs leading-4">{{ action.reason }}</span>
        </button>
      </template>
    </div>
  </Teleport>
</template>
