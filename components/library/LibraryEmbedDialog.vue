<script setup lang="ts">
import { computed, ref } from 'vue';
import LibraryDialog from '~/components/library/LibraryDialog.vue';
import LibraryIcon from '~/components/library/LibraryIcon.vue';
import { BUTTON_PRIMARY, BUTTON_TEXT, FIELD, FIELD_LABEL, SELECT } from '~/composables/libraryControls';
import { KIND_LABEL, type LibraryNode } from '~/composables/useLibrary';

/**
 * The product's Embed dialog. It always produces the code for one thing:
 * a single dashboard or report (the only kinds the product embeds), or a
 * whole list page, which the product offers as "Embed Library", "Embed
 * Sources Inventory" and so on. The fields are today's: width, height, the
 * interactivity profile (dashboards and reports only), theme, and the code.
 */
const props = defineProps<{
  /** The dashboard or report, or null to embed the list named by `listLabel`. */
  node: LibraryNode | null;
  listLabel?: string;
  /** Path of the list page, e.g. /dashboards. */
  listPath?: string;
}>();

const emit = defineEmits<{ close: []; copied: [] }>();

const width = ref('100%');
const height = ref('600px');
const profile = ref('Default');
const theme = ref('Default');
const copied = ref(false);

const title = computed(() => (props.node ? `Embed ${KIND_LABEL[props.node.kind]}` : `Embed ${props.listLabel ?? 'Library'}`));

const code = computed(() => {
  const target = props.node
    ? [`data-type="${props.node.kind}"`, `data-id="${props.node.id}"`]
    : [`data-type="inventory"`, `data-path="${props.listPath ?? '/library'}"`];
  const attributes = [
    'data-name="composer-embed"',
    'src="https://analytics.example.com/composer/embed/embed.js"',
    ...target,
    `data-width="${width.value}"`,
    `data-height="${height.value}"`,
    ...(props.node && profile.value !== 'Default' ? [`data-interactivity="${profile.value.toLowerCase().replace(' ', '-')}"`] : []),
    ...(theme.value !== 'Default' ? [`data-theme="${theme.value.toLowerCase()}"`] : []),
  ];
  return `<script\n  ${attributes.join('\n  ')}>\n<\/script>`;
});

async function copy(): Promise<void> {
  try {
    await navigator.clipboard.writeText(code.value);
  } catch {
    // The clipboard can be unavailable in an embedded preview; the code stays selectable.
  }
  copied.value = true;
  emit('copied');
}
</script>

<template>
  <LibraryDialog :title="title" width-class="max-w-[560px]" @close="emit('close')">
    <div class="mt-2 flex items-center gap-2.5">
      <span class="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-md bg-canvas">
        <LibraryIcon :kind="node ? node.kind : 'folder'" class="h-[18px] w-[18px] text-muted" />
      </span>
      <span class="min-w-0">
        <span class="block truncate text-sm font-medium text-ink">{{ node ? node.name : `${listLabel} list` }}</span>
        <span class="block text-xs text-muted">
          Paste the code into a page. People who open it still sign in and see only what their access allows.
        </span>
      </span>
    </div>

    <template #body>
      <div class="min-h-0 flex-1 space-y-3 overflow-y-auto border-t border-line px-6 py-4">
        <div class="grid grid-cols-2 gap-3">
          <label>
            <span :class="FIELD_LABEL">Width</span>
            <input v-model="width" data-autofocus type="text" :class="FIELD" />
          </label>
          <label>
            <span :class="FIELD_LABEL">Height</span>
            <input v-model="height" type="text" :class="FIELD" />
          </label>
          <label v-if="node">
            <span :class="FIELD_LABEL">Interactivity profile</span>
            <select v-model="profile" :class="SELECT">
              <option>Default</option>
              <option>Interactive</option>
              <option>Read Only</option>
            </select>
          </label>
          <label>
            <span :class="FIELD_LABEL">Theme</span>
            <select v-model="theme" :class="SELECT">
              <option>Default</option>
              <option>Light</option>
              <option>Dark</option>
            </select>
          </label>
        </div>
        <label class="block">
          <span :class="FIELD_LABEL">Code</span>
          <textarea
            readonly
            rows="8"
            :value="code"
            class="w-full resize-none rounded-md border border-line bg-canvas px-3 py-2 font-mono text-xs leading-5 text-ink focus:border-brand focus:outline-none"
            aria-label="Embed code"
            @focus="($event.target as HTMLTextAreaElement).select()"
          ></textarea>
        </label>
      </div>
    </template>

    <template #footer>
      <p class="mr-auto text-xs text-muted" aria-live="polite">{{ copied ? 'Copied to the clipboard.' : '' }}</p>
      <button type="button" :class="BUTTON_TEXT" @click="emit('close')">Close</button>
      <button type="button" :class="BUTTON_PRIMARY" @click="copy">Copy to Clipboard</button>
    </template>
  </LibraryDialog>
</template>
