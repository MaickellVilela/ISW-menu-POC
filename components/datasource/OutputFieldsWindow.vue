<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import type { CanvasNode, OutputFieldSettings } from '~/composables/useDataSourceCanvas';
import {
  ORIGIN_LABELS,
  fieldValueSources,
  fieldsWindowRows,
  groupFieldsWindowRows,
  type FieldValueSource,
  type FieldsWindowRow,
} from '~/composables/outputFieldSettings';
import {
  FILTER_VALUE_STORAGE_KEY,
  parseFilterValueConfiguration,
} from '~/composables/useFilterValueConfiguration';
import OutputFieldEditor, { type FieldEditorPanel } from './OutputFieldEditor.vue';
import ToggleSwitch from './ToggleSwitch.vue';

/**
 * The expanded view of the Output's fields: the full field table next to a
 * field editor. Dialogs it starts (derived field, hierarchy, capabilities,
 * translations) belong to the Output panel, which stacks them above this one.
 */
const props = withDefaults(
  defineProps<{
    open: boolean;
    node: CanvasNode;
    allNodes: CanvasNode[];
    /** Field to open in the editor first; the first listed field when unset. */
    initialKey?: string | null;
    /** False where Configure cannot be opened (the workspace). */
    canConfigure?: boolean;
  }>(),
  { initialKey: null, canConfigure: true },
);

const emit = defineEmits<{
  close: [];
  'set-field-visibility': [payload: { keys: string[]; visible: boolean }];
  'update-field': [payload: { key: string; label?: string; settings: OutputFieldSettings }];
  'remove-derived-field': [id: string];
  'remove-hierarchy-field': [id: string];
  'convert-field': [payload: { name: string; expression: string; dataType: string }];
  'edit-expression': [row: { removeId?: string; name: string; expression?: string }];
  'request-derived-field': [];
  'request-hierarchy-field': [];
  'request-capabilities': [];
  'request-translation': [];
  'open-performance-filters': [];
}>();

const TOOLBAR_BUTTON =
  'inline-flex h-9 flex-shrink-0 items-center gap-1.5 rounded-md border border-[#C9CED6] bg-white px-2.5 text-xs font-medium text-[#25262E] transition-colors hover:border-[#6F42A5] hover:text-[#6F42A5]';

const dialog = ref<HTMLElement | null>(null);
const query = ref('');
const sortDirection = ref<'asc' | 'desc'>('asc');
const activeKey = ref<string | null>(null);
const panel = ref<FieldEditorPanel>('info');
const editorDirty = ref(false);
const valueSources = ref<Record<string, FieldValueSource>>({});
/** Label of a field being created by a conversion; it is opened once it exists. */
const pendingFieldName = ref('');

interface Confirmation {
  title: string;
  message: string;
  confirmLabel: string;
  danger?: boolean;
  action: () => void;
}

const confirmation = ref<Confirmation | null>(null);

const rows = computed(() => fieldsWindowRows(props.allNodes, props.node));

const listedRows = computed(() => {
  const needle = query.value.trim().toLowerCase();
  if (!needle) return rows.value;
  return rows.value.filter(
    (row) => row.label.toLowerCase().includes(needle) || row.name.toLowerCase().includes(needle),
  );
});

const groups = computed(() => groupFieldsWindowRows(listedRows.value, sortDirection.value));
const activeRow = computed(() => rows.value.find((row) => row.key === activeKey.value) ?? null);
const visibleCount = computed(() => rows.value.filter((row) => row.visible).length);

/** Shown only when a field uses facet filtering. */
const showFacetOrder = computed(() => rows.value.some((row) => row.settings.facetOrder !== undefined));
/** Shown only when something listed can be deleted: derived and hierarchy fields. */
const showActions = computed(() => rows.value.some((row) => row.removeId));
const columnCount = computed(() => 4 + (showFacetOrder.value ? 1 : 0) + (showActions.value ? 1 : 0));

function firstListedKey(): string | null {
  return groups.value[0]?.rows[0]?.key ?? null;
}

function loadValueSources(): void {
  if (typeof window === 'undefined') return;
  valueSources.value = fieldValueSources(
    parseFilterValueConfiguration(window.localStorage.getItem(FILTER_VALUE_STORAGE_KEY)),
  );
}

watch(
  () => props.open,
  async (open) => {
    if (!open) return;
    query.value = '';
    sortDirection.value = 'asc';
    panel.value = 'info';
    editorDirty.value = false;
    confirmation.value = null;
    pendingFieldName.value = '';
    loadValueSources();
    activeKey.value =
      props.initialKey && rows.value.some((row) => row.key === props.initialKey)
        ? props.initialKey
        : firstListedKey();
    await nextTick();
    dialog.value?.focus();
  },
  { immediate: true },
);

/** Keeps a field open in the editor as fields come and go. */
watch(rows, (next) => {
  if (pendingFieldName.value) {
    const created = next.find((row) => row.origin === 'derived' && row.name === pendingFieldName.value);
    if (created) {
      pendingFieldName.value = '';
      activeKey.value = created.key;
      panel.value = 'settings';
      return;
    }
  }
  if (activeKey.value && !next.some((row) => row.key === activeKey.value)) activeKey.value = firstListedKey();
});

/* --------------------------- Confirmations --------------------------- */

/** Runs `action` at once, or after the author agrees to drop unsaved field changes. */
function guard(action: () => void): void {
  if (!editorDirty.value) {
    action();
    return;
  }
  confirmation.value = {
    title: 'Unsaved Changes',
    message:
      'Your changes have not been saved and your data will be lost. Are you sure you want to discard the changes?',
    confirmLabel: 'Discard',
    action,
  };
}

function runConfirmation(): void {
  const action = confirmation.value?.action;
  confirmation.value = null;
  action?.();
}

function requestClose(): void {
  guard(() => emit('close'));
}

function onEscape(): void {
  if (confirmation.value) confirmation.value = null;
  else requestClose();
}

/* ------------------------------ Table ------------------------------ */

function selectRow(row: FieldsWindowRow): void {
  if (row.key === activeKey.value) return;
  guard(() => {
    activeKey.value = row.key;
  });
}

function closeEditor(): void {
  guard(() => {
    activeKey.value = null;
  });
}

function requestDelete(row: FieldsWindowRow): void {
  const removeId = row.removeId;
  if (!removeId) return;
  confirmation.value = {
    title: 'Delete Field',
    message: `Are you sure you want to delete "${row.label}" field? This action cannot be undone.`,
    confirmLabel: 'Delete',
    danger: true,
    action: () => {
      if (row.origin === 'hierarchy') emit('remove-hierarchy-field', removeId);
      else emit('remove-derived-field', removeId);
    },
  };
}

function onConvert(payload: { name: string; expression: string; dataType: string }): void {
  pendingFieldName.value = payload.name;
  emit('convert-field', payload);
}

function onEditExpression(): void {
  const row = activeRow.value;
  if (row) emit('edit-expression', { removeId: row.removeId, name: row.name, expression: row.expression });
}

function openPerformanceFilters(): void {
  guard(() => emit('open-performance-filters'));
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="fixed inset-0 z-[110] flex items-center justify-center bg-[#202938]/45 p-4 backdrop-blur-[1px]"
      role="presentation"
      @click.self="requestClose"
    >
      <section
        ref="dialog"
        class="relative flex h-[90vh] w-[min(90vw,88rem)] flex-col overflow-hidden rounded-lg bg-white shadow-2xl outline-none"
        role="dialog"
        aria-modal="true"
        aria-labelledby="output-fields-window-title"
        tabindex="-1"
        @keydown.esc.stop="onEscape"
      >
        <header class="flex flex-shrink-0 items-center justify-between gap-4 px-5 pb-3 pt-4">
          <div class="min-w-0">
            <h2 id="output-fields-window-title" class="text-lg font-semibold text-[#25262E]">Fields</h2>
            <p class="text-xs text-[#667085]">{{ visibleCount }} of {{ rows.length }} visible in the output</p>
          </div>
          <button
            type="button"
            class="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#5A6270] outline-none hover:bg-[#F3F3F4] hover:text-[#25262E] focus-visible:ring-2 focus-visible:ring-[#6F42A5]"
            aria-label="Close"
            @click="requestClose"
          >
            <svg viewBox="0 0 24 24" class="h-5 w-5" fill="none" stroke="currentColor" stroke-width="2">
              <path d="m6 6 12 12M18 6 6 18" stroke-linecap="round" />
            </svg>
          </button>
        </header>

        <div class="flex min-h-0 flex-1 gap-4 px-5 pb-5">
          <!-- Field table -->
          <div class="flex min-w-0 flex-1 flex-col">
            <div class="flex flex-shrink-0 flex-wrap items-center gap-2 pb-3">
              <label class="relative block min-w-[9rem] max-w-[16rem] flex-1">
                <span class="sr-only">Search fields</span>
                <svg viewBox="0 0 24 24" class="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#9A9A9A]" fill="none" stroke="currentColor" stroke-width="2">
                  <circle cx="11" cy="11" r="7" />
                  <path d="m20 20-3-3" />
                </svg>
                <input
                  v-model="query"
                  type="search"
                  placeholder="Search"
                  class="h-9 w-full rounded-md border border-[#D8D8D8] bg-white pl-8 pr-2.5 text-sm text-[#25262E] outline-none focus:border-[#3B1770]"
                />
              </label>
              <button type="button" :class="TOOLBAR_BUTTON" class="ml-auto" @click="emit('request-translation')">
                Upload Translation File
                <span v-if="node.translationFile" class="max-w-[9rem] truncate font-normal text-[#7A7A7A]">
                  · {{ node.translationFile.fileName }}
                </span>
              </button>
              <button type="button" :class="TOOLBAR_BUTTON" @click="emit('request-capabilities')">
                Update Field Capabilities
              </button>
              <button type="button" :class="TOOLBAR_BUTTON" @click="emit('request-derived-field')">
                <span class="text-[#9A9A9A]">+</span> Add Derived Field
              </button>
              <button type="button" :class="TOOLBAR_BUTTON" @click="emit('request-hierarchy-field')">
                <span class="text-[#9A9A9A]">+</span> Add Hierarchy Field
              </button>
            </div>

            <div class="min-h-0 flex-1 overflow-auto rounded-md border border-[#E2E2E2]">
              <table class="min-w-full border-separate border-spacing-0 text-left">
                <thead>
                  <tr class="text-[11px] font-semibold text-[#52525B]">
                    <th scope="col" class="sticky top-0 z-10 w-20 border-b border-[#E2E2E2] bg-white px-3 py-2.5">Visible</th>
                    <th
                      scope="col"
                      class="sticky top-0 z-10 border-b border-[#E2E2E2] bg-white px-3 py-2.5"
                      :aria-sort="sortDirection === 'asc' ? 'ascending' : 'descending'"
                    >
                      <button
                        type="button"
                        class="inline-flex items-center gap-1 hover:text-[#3B1770]"
                        :title="sortDirection === 'asc' ? 'Sorted A to Z' : 'Sorted Z to A'"
                        @click="sortDirection = sortDirection === 'asc' ? 'desc' : 'asc'"
                      >
                        Label
                        <svg
                          viewBox="0 0 24 24"
                          class="h-3 w-3 transition-transform"
                          :class="sortDirection === 'desc' ? 'rotate-180' : ''"
                          fill="none"
                          stroke="currentColor"
                          stroke-width="2.2"
                        >
                          <path d="M12 19V5M6 11l6-6 6 6" stroke-linecap="round" stroke-linejoin="round" />
                        </svg>
                      </button>
                    </th>
                    <th scope="col" class="sticky top-0 z-10 w-32 border-b border-[#E2E2E2] bg-white px-3 py-2.5">Type</th>
                    <th scope="col" class="sticky top-0 z-10 w-32 border-b border-[#E2E2E2] bg-white px-3 py-2.5">Data Type</th>
                    <th
                      v-if="showFacetOrder"
                      scope="col"
                      class="sticky top-0 z-10 w-28 border-b border-[#E2E2E2] bg-white px-3 py-2.5"
                    >
                      Facet Order
                    </th>
                    <th
                      v-if="showActions"
                      scope="col"
                      class="sticky top-0 z-10 w-20 border-b border-[#E2E2E2] bg-white px-3 py-2.5 text-right"
                    >
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody v-for="group in groups" :key="group.name">
                  <tr>
                    <th
                      scope="colgroup"
                      :colspan="columnCount"
                      class="border-b border-[#EAEAEA] bg-[#F7F9FC] px-3 py-1.5 text-[11px] font-semibold text-[#52525B]"
                    >
                      {{ group.name }}
                      <span class="ml-1.5 font-medium text-[#9A9A9A]">{{ group.rows.length }}</span>
                    </th>
                  </tr>
                  <tr
                    v-for="row in group.rows"
                    :key="row.key"
                    class="cursor-pointer outline-none transition-colors focus-visible:bg-[#F5F1FC]"
                    :class="row.key === activeKey ? 'bg-[#F5F1FC]' : 'hover:bg-[#FAFAFA]'"
                    :aria-selected="row.key === activeKey"
                    tabindex="0"
                    @click="selectRow(row)"
                    @keydown.enter.prevent="selectRow(row)"
                    @keydown.space.prevent="selectRow(row)"
                  >
                    <td
                      class="border-b border-[#F0F0F0] px-3 py-2"
                      :class="row.key === activeKey ? 'shadow-[inset_3px_0_0_#3B1770]' : ''"
                      @click.stop
                    >
                      <ToggleSwitch
                        size="sm"
                        :model-value="row.visible"
                        :label="`Show ${row.label} in the output`"
                        @update:model-value="emit('set-field-visibility', { keys: [row.key], visible: $event })"
                      />
                    </td>
                    <td class="max-w-0 border-b border-[#F0F0F0] px-3 py-2">
                      <span
                        class="block truncate text-sm"
                        :class="row.visible ? 'text-[#25262E]' : 'text-[#9A9A9A]'"
                        :title="row.label === row.name ? row.label : `${row.label} (${row.name})`"
                      >
                        {{ row.label }}
                      </span>
                    </td>
                    <td class="border-b border-[#F0F0F0] px-3 py-2 text-xs text-[#52525B]">{{ ORIGIN_LABELS[row.origin] }}</td>
                    <td class="border-b border-[#F0F0F0] px-3 py-2 text-xs text-[#52525B]">{{ row.dataType }}</td>
                    <td v-if="showFacetOrder" class="border-b border-[#F0F0F0] px-3 py-2 text-xs text-[#52525B]">
                      {{ row.settings.facetOrder ?? '' }}
                    </td>
                    <td v-if="showActions" class="border-b border-[#F0F0F0] px-3 py-1 text-right" @click.stop>
                      <button
                        v-if="row.removeId"
                        type="button"
                        class="inline-flex h-7 w-7 items-center justify-center rounded text-[#7A7A7A] hover:bg-[#FCEEEF] hover:text-[#B4232D]"
                        :aria-label="`Delete ${row.label}`"
                        @click="requestDelete(row)"
                      >
                        <svg viewBox="0 0 24 24" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="1.8">
                          <path d="M4 7h16M9 7V4h6v3M8 10v9M12 10v9M16 10v9M6 7l1 14h10l1-14" stroke-linecap="round" stroke-linejoin="round" />
                        </svg>
                      </button>
                    </td>
                  </tr>
                </tbody>
                <tbody v-if="groups.length === 0">
                  <tr>
                    <td :colspan="columnCount" class="px-3 py-10 text-center text-xs text-[#7A7A7A]">
                      {{ rows.length > 0 ? 'No fields match the current search.' : 'No fields have been defined.' }}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <!-- Field editor -->
          <aside
            class="w-[22rem] flex-shrink-0 overflow-hidden rounded-md border border-[#E2E2E2]"
            aria-label="Field editor"
          >
            <OutputFieldEditor
              v-if="activeRow"
              :key="activeRow.key"
              v-model:panel="panel"
              :row="activeRow"
              :rows="rows"
              :value-source="valueSources[activeRow.key] ?? null"
              :can-configure="canConfigure"
              @close="closeEditor"
              @save="emit('update-field', $event)"
              @dirty-change="editorDirty = $event"
              @edit-expression="onEditExpression"
              @convert="onConvert"
              @open-performance-filters="openPerformanceFilters"
            />
            <div v-else class="flex h-full items-center justify-center px-6 text-center text-xs leading-relaxed text-[#7A7A7A]">
              Select a field to see its settings, filter values, info and metadata.
            </div>
          </aside>
        </div>

        <!-- Confirmation -->
        <div
          v-if="confirmation"
          class="absolute inset-0 z-20 flex items-center justify-center bg-[#202938]/35 p-4"
          role="presentation"
          @click.self="confirmation = null"
        >
          <div
            class="w-[min(26rem,100%)] rounded-lg bg-white p-5 shadow-2xl"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="output-fields-confirm-title"
          >
            <h3 id="output-fields-confirm-title" class="text-base font-semibold text-[#25262E]">{{ confirmation.title }}</h3>
            <p class="mt-2 text-sm leading-relaxed text-[#52525B]">{{ confirmation.message }}</p>
            <div class="mt-5 flex justify-end gap-2">
              <button
                type="button"
                class="rounded-md border border-[#C9CED6] bg-white px-4 py-2 text-sm font-medium text-[#25262E] hover:border-[#6F42A5] hover:text-[#6F42A5]"
                @click="confirmation = null"
              >
                Cancel
              </button>
              <button
                type="button"
                class="rounded-md px-4 py-2 text-sm font-medium text-white"
                :class="confirmation.danger ? 'bg-[#B4232D] hover:bg-[#9B1C25]' : 'bg-[#3B1770] hover:bg-[#4B1E8C]'"
                @click="runConfirmation"
              >
                {{ confirmation.confirmLabel }}
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  </Teleport>
</template>
