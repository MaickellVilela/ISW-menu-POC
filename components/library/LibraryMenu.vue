<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
import type { LibraryCommand, LibraryMenuEntry } from '~/composables/libraryMenu';

/** Context menu opened at a screen position; it keeps itself inside the viewport. */
const props = defineProps<{
  x: number;
  y: number;
  entries: LibraryMenuEntry[];
  label: string;
}>();

const emit = defineEmits<{
  select: [command: LibraryCommand];
  close: [];
}>();

/** A menu with switches keeps room for the check mark on every entry, so the labels line up. */
const hasSwitches = computed(() => props.entries.some((entry) => entry.checked != null));

const menu = ref<HTMLElement | null>(null);
const position = ref({ left: props.x, top: props.y });

function items(): HTMLElement[] {
  return Array.from(menu.value?.querySelectorAll<HTMLElement>('[role^="menuitem"]') ?? []);
}

function focusItem(offset: number): void {
  const all = items();
  if (all.length === 0) return;
  const current = all.indexOf(document.activeElement as HTMLElement);
  const next = current === -1 ? (offset > 0 ? 0 : all.length - 1) : (current + offset + all.length) % all.length;
  all[next]?.focus();
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape' || event.key === 'Tab') {
    event.preventDefault();
    emit('close');
  } else if (event.key === 'ArrowDown') {
    event.preventDefault();
    focusItem(1);
  } else if (event.key === 'ArrowUp') {
    event.preventDefault();
    focusItem(-1);
  }
  event.stopPropagation();
}

function onPointerDown(event: PointerEvent): void {
  if (!menu.value?.contains(event.target as Node)) emit('close');
}

function onDismiss(): void {
  emit('close');
}

onMounted(() => {
  nextTick(() => {
    const rect = menu.value?.getBoundingClientRect();
    if (rect) {
      position.value = {
        left: Math.max(8, Math.min(props.x, window.innerWidth - rect.width - 8)),
        top: Math.max(8, Math.min(props.y, window.innerHeight - rect.height - 8)),
      };
    }
    items()[0]?.focus();
  });
  document.addEventListener('pointerdown', onPointerDown, true);
  window.addEventListener('resize', onDismiss);
  window.addEventListener('blur', onDismiss);
});

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onPointerDown, true);
  window.removeEventListener('resize', onDismiss);
  window.removeEventListener('blur', onDismiss);
});
</script>

<template>
  <Teleport to="body">
    <div
      ref="menu"
      role="menu"
      :aria-label="label"
      class="fixed z-50 min-w-[184px] overflow-hidden rounded-md border border-line bg-white py-1 shadow-lg"
      :style="{ left: `${position.left}px`, top: `${position.top}px` }"
      @keydown="onKeydown"
      @contextmenu.prevent
    >
      <template v-for="entry in entries" :key="entry.command">
        <div v-if="entry.dividerBefore" class="my-1 border-t border-line" role="separator"></div>
        <!-- A disabled entry stays focusable so its reason can be read. -->
        <button
          type="button"
          :role="entry.checked != null ? 'menuitemcheckbox' : 'menuitem'"
          :aria-checked="entry.checked != null ? entry.checked : undefined"
          class="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm focus:outline-none"
          :class="
            entry.disabled
              ? 'cursor-not-allowed text-subtle focus:bg-canvas'
              : [entry.danger ? 'text-danger' : 'text-ink', 'hover:bg-brand-tint focus:bg-brand-tint']
          "
          :aria-disabled="entry.disabled ? 'true' : undefined"
          :title="entry.disabled ? entry.reason : undefined"
          @click="!entry.disabled && emit('select', entry.command)"
        >
          <svg
            v-if="hasSwitches"
            viewBox="0 0 24 24"
            class="-ml-0.5 h-4 w-4 flex-shrink-0 text-brand"
            :class="entry.checked ? '' : 'invisible'"
            fill="none"
            stroke="currentColor"
            stroke-width="2.4"
            aria-hidden="true"
          >
            <path d="M5 12.5l4.5 4.5L19 7.5" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
          <span class="min-w-0 flex-1">
            <span class="block">{{ entry.label }}</span>
            <span v-if="entry.disabled && entry.reason" class="block max-w-[15rem] text-[11px] leading-4">
              {{ entry.reason }}
            </span>
          </span>
          <span v-if="entry.shortcut && !entry.disabled" class="text-[11px] text-subtle">{{ entry.shortcut }}</span>
        </button>
      </template>
    </div>
  </Teleport>
</template>
