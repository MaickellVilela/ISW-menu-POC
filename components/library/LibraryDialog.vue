<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, useId } from 'vue';

/** Modal shell for the Library: title, body slot, footer slot, Escape to close. */
withDefaults(
  defineProps<{
    title: string;
    /** Tailwind max-width class of the panel. */
    widthClass?: string;
  }>(),
  { widthClass: 'max-w-[440px]' },
);

const emit = defineEmits<{ close: [] }>();

const panel = ref<HTMLElement | null>(null);
const titleId = useId();
let returnFocusTo: HTMLElement | null = null;

/** True once a press has started on the backdrop itself, not on the panel. */
let pressedBackdrop = false;

function onPointerDown(event: PointerEvent): void {
  pressedBackdrop = event.target === event.currentTarget;
}

function onBackdropClick(): void {
  if (pressedBackdrop) emit('close');
  pressedBackdrop = false;
}

const FOCUSABLE = 'input, select, textarea, button, [tabindex]:not([tabindex="-1"])';

function focusables(): HTMLElement[] {
  return Array.from(panel.value?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []).filter(
    (element) => !element.hasAttribute('disabled'),
  );
}

function onKeydown(event: KeyboardEvent): void {
  event.stopPropagation();
  if (event.key === 'Escape') {
    event.preventDefault();
    emit('close');
    return;
  }
  if (event.key !== 'Tab') return;
  const all = focusables();
  if (all.length === 0) return;
  const first = all[0];
  const last = all[all.length - 1];
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

/**
 * Focus falls back to the page when the focused control goes away, for
 * instance a row that turns into another one. Keep Escape and Tab working.
 */
function onDocumentKeydown(event: KeyboardEvent): void {
  if (document.activeElement && document.activeElement !== document.body) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    emit('close');
  } else if (event.key === 'Tab') {
    event.preventDefault();
    const all = focusables();
    (event.shiftKey ? all[all.length - 1] : all[0])?.focus();
  }
}

onMounted(() => {
  document.addEventListener('keydown', onDocumentKeydown);
  returnFocusTo = document.activeElement as HTMLElement | null;
  nextTick(() => {
    const preferred = panel.value?.querySelector<HTMLElement>('[data-autofocus]');
    (preferred ?? focusables()[0])?.focus();
    if (preferred instanceof HTMLInputElement) preferred.select();
  });
});

onBeforeUnmount(() => {
  document.removeEventListener('keydown', onDocumentKeydown);
  returnFocusTo?.focus?.();
});
</script>

<template>
  <Teleport to="body">
    <div
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-6"
      role="dialog"
      aria-modal="true"
      :aria-labelledby="titleId"
      @keydown="onKeydown"
      @pointerdown="onPointerDown"
      @click.self="onBackdropClick"
    >
      <div
        ref="panel"
        class="flex max-h-full w-full flex-col overflow-hidden rounded-xl bg-white shadow-xl"
        :class="widthClass"
      >
        <div class="px-6 pb-4 pt-5">
          <h2 :id="titleId" class="break-words text-base font-semibold text-ink">{{ title }}</h2>
          <slot></slot>
        </div>
        <slot name="body"></slot>
        <div class="flex items-center justify-end gap-2 border-t border-line px-6 py-3">
          <slot name="footer"></slot>
        </div>
      </div>
    </div>
  </Teleport>
</template>
