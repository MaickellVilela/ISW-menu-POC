<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import type { FieldMetadataEntry, OutputFieldSettings } from '~/composables/useDataSourceCanvas';
import {
  DEFAULT_NUMBER_FORMAT,
  DEFAULT_TIME_FORMAT,
  DEFAULT_TIME_GRANULARITY,
  MAX_FACET_ORDER,
  MAX_METADATA_ROWS,
  MAX_NUMBER_DECIMALS,
  MAX_URL_IMAGE_SIZE,
  MIN_FACET_ORDER,
  ORIGIN_LABELS,
  PARTITION_FUNCTIONS,
  TIME_GRANULARITIES,
  TIME_ZONES,
  TIME_ZONE_NOT_SPECIFIED,
  aggregationOptions,
  conversionExpression,
  conversionTargets,
  facetOrderTaken,
  fieldSettingsSections,
  isTimeFormatValid,
  labelError,
  metadataIssues,
  nextFacetOrder,
  normalizeFieldSettings,
  numberFormatExample,
  partitionFieldOptions,
  timeFormatPreview,
  type FieldValueSource,
  type FieldsWindowRow,
} from '~/composables/outputFieldSettings';
import ToggleSwitch from './ToggleSwitch.vue';

export type FieldEditorPanel = 'settings' | 'filter-values' | 'info' | 'metadata';

const props = withDefaults(
  defineProps<{
    row: FieldsWindowRow;
    /** Every row of the window: partition choices, facet orders and hierarchy labels come from here. */
    rows: FieldsWindowRow[];
    panel: FieldEditorPanel;
    /** Where this field's filter values come from, when Performance filters map it. */
    valueSource?: FieldValueSource | null;
    /** False where Configure cannot be opened, so the link to Performance filters is left out. */
    canConfigure?: boolean;
  }>(),
  { valueSource: null, canConfigure: true },
);

const emit = defineEmits<{
  'update:panel': [panel: FieldEditorPanel];
  close: [];
  save: [payload: { key: string; label?: string; settings: OutputFieldSettings }];
  'dirty-change': [dirty: boolean];
  'edit-expression': [];
  convert: [payload: { name: string; expression: string; dataType: string }];
  'open-performance-filters': [];
}>();

const INPUT =
  'h-8 w-full min-w-0 rounded-md border border-[#D8D8D8] bg-white px-2 text-xs text-[#25262E] outline-none focus:border-[#3B1770]';
const READONLY = 'h-8 w-full min-w-0 rounded-md border border-[#E2E2E2] bg-[#F7F7F8] px-2 text-xs text-[#52525B] outline-none';
const FIELD_LABEL = 'mb-1 block text-[11px] font-medium text-[#52525B]';
const SECTION_TITLE = 'text-xs font-semibold text-[#25262E]';
const SMALL_BUTTON =
  'rounded-md border border-[#C9CED6] bg-white px-2.5 py-1.5 text-xs font-medium text-[#25262E] transition-colors hover:border-[#6F42A5] hover:text-[#6F42A5] disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:border-[#C9CED6] disabled:hover:text-[#25262E]';

const PANELS: { id: FieldEditorPanel; name: string }[] = [
  { id: 'settings', name: 'Settings' },
  { id: 'filter-values', name: 'Filter Values' },
  { id: 'info', name: 'Info' },
  { id: 'metadata', name: 'Field Metadata' },
];

/** Hierarchy fields have no filter values of their own. */
const availablePanels = computed(() =>
  PANELS.filter((panel) => panel.id !== 'filter-values' || props.row.origin !== 'hierarchy'),
);
const activePanel = computed<FieldEditorPanel>(() =>
  availablePanels.value.some((panel) => panel.id === props.panel) ? props.panel : 'info',
);
const activePanelName = computed(() => PANELS.find((panel) => panel.id === activePanel.value)?.name ?? '');

const sections = computed(() => fieldSettingsSections(props.row));

/* ------------------------------ Draft ------------------------------ */

function cloneSettings(settings: OutputFieldSettings): OutputFieldSettings {
  return JSON.parse(JSON.stringify(settings)) as OutputFieldSettings;
}

function startingMetadataRows(settings: OutputFieldSettings): FieldMetadataEntry[] {
  const rows = (settings.metadata ?? []).map((row) => ({ ...row }));
  return rows.length ? rows : [{ property: '', value: '' }];
}

const draftLabel = ref(props.row.label);
const draft = ref<OutputFieldSettings>(cloneSettings(props.row.settings));
const metadataRows = ref<FieldMetadataEntry[]>(startingMetadataRows(props.row.settings));
const labelMessage = ref('');

function resetDraft(): void {
  draftLabel.value = props.row.label;
  draft.value = cloneSettings(props.row.settings);
  metadataRows.value = startingMetadataRows(props.row.settings);
  labelMessage.value = '';
  subPanel.value = null;
  convertOpen.value = false;
}

const draftSettings = computed(() =>
  normalizeFieldSettings({ ...draft.value, metadata: metadataRows.value }, props.row.dataType),
);
const savedSettings = computed(() => normalizeFieldSettings(props.row.settings, props.row.dataType));

const isDirty = computed(
  () =>
    draftLabel.value.trim() !== props.row.label
    || JSON.stringify(draftSettings.value) !== JSON.stringify(savedSettings.value),
);

watch(isDirty, (dirty) => emit('dirty-change', dirty), { immediate: true });
onBeforeUnmount(() => emit('dirty-change', false));

const metadataProblems = computed(() => metadataIssues(metadataRows.value));
const facetConflict = computed(() => facetOrderTaken(props.rows, props.row.key, draft.value.facetOrder));
const timeFormatInvalid = computed(
  () => draft.value.timeFormat !== undefined && !isTimeFormatValid(draft.value.timeFormat),
);

const isValid = computed(
  () =>
    !labelError(draftLabel.value)
    && !facetConflict.value
    && !timeFormatInvalid.value
    && metadataProblems.value.duplicates.size === 0
    && metadataProblems.value.missingValues.size === 0,
);

const SAVED_NOTICE_MS = 2200;
const savedNotice = ref(false);
let savedNoticeTimer: ReturnType<typeof setTimeout> | undefined;
onBeforeUnmount(() => clearTimeout(savedNoticeTimer));

function save(): void {
  if (!isDirty.value || !isValid.value) return;
  const label = draftLabel.value.trim();
  emit('save', {
    key: props.row.key,
    ...(label !== props.row.label ? { label } : {}),
    settings: draftSettings.value,
  });
  draftLabel.value = label;
  savedNotice.value = true;
  clearTimeout(savedNoticeTimer);
  savedNoticeTimer = setTimeout(() => {
    savedNotice.value = false;
  }, SAVED_NOTICE_MS);
}

function patch(next: Partial<OutputFieldSettings>): void {
  draft.value = { ...draft.value, ...next };
}

/* ------------------------------ Info ------------------------------ */

function onLabelBlur(): void {
  draftLabel.value = draftLabel.value.trim();
  labelMessage.value = labelError(draftLabel.value);
}

/* ------------------------- Data type conversion ------------------------- */

const convertOpen = ref(false);
const convertTarget = ref('');
const convertLabel = ref('');
const convertTargets = computed(() => conversionTargets(props.row.dataType));

function openConvert(): void {
  convertTarget.value = convertTargets.value[0] ?? '';
  convertLabel.value = `${props.row.label} (${convertTarget.value})`;
  convertOpen.value = true;
}

function onConvertTarget(event: Event): void {
  const previous = `${props.row.label} (${convertTarget.value})`;
  convertTarget.value = (event.target as HTMLSelectElement).value;
  // Follow the target in the proposed label unless the author already renamed it.
  if (convertLabel.value === previous) convertLabel.value = `${props.row.label} (${convertTarget.value})`;
}

function confirmConvert(): void {
  const name = convertLabel.value.trim();
  if (!name || !convertTarget.value) return;
  emit('convert', {
    name,
    expression: conversionExpression(convertTarget.value, props.row.name),
    dataType: convertTarget.value,
  });
  convertOpen.value = false;
}

/* ----------------------------- Aggregation ----------------------------- */

const aggregations = computed(() => aggregationOptions(props.row.dataType));
const aggregation = computed(() => draft.value.defaultAggregation ?? aggregations.value[0]);

/* ------------------------- Format sub-panels ------------------------- */

const subPanel = ref<'number-format' | 'time-format' | null>(null);
const formatDraft = ref({ ...DEFAULT_NUMBER_FORMAT });
const timeFormatDraft = ref(DEFAULT_TIME_FORMAT);

const numberFormat = computed(() => draft.value.numberFormat ?? DEFAULT_NUMBER_FORMAT);
const timeFormat = computed(() => draft.value.timeFormat ?? DEFAULT_TIME_FORMAT);

function openNumberFormat(): void {
  formatDraft.value = { ...numberFormat.value };
  subPanel.value = 'number-format';
}

function onDecimals(event: Event): void {
  const value = Number((event.target as HTMLInputElement).value);
  const decimals = Number.isFinite(value) ? Math.min(MAX_NUMBER_DECIMALS, Math.max(0, Math.round(value))) : 0;
  formatDraft.value = { ...formatDraft.value, decimals };
}

function applyNumberFormat(): void {
  patch({ numberFormat: { ...formatDraft.value } });
  subPanel.value = null;
}

function openTimeFormat(): void {
  timeFormatDraft.value = timeFormat.value;
  subPanel.value = 'time-format';
}

function applyTimeFormat(): void {
  if (!isTimeFormatValid(timeFormatDraft.value)) return;
  patch({ timeFormat: timeFormatDraft.value.trim() });
  subPanel.value = null;
}

/* --------------------------- URL formatting --------------------------- */

function setUrlFormatting(enabled: boolean): void {
  patch({ urlFormat: enabled ? { type: 'hyperlink' } : undefined });
}

function setUrlType(event: Event): void {
  const type = (event.target as HTMLSelectElement).value === 'image' ? 'image' : 'hyperlink';
  const source = draft.value.urlFormat?.source;
  // Width and height belong to images only.
  patch({ urlFormat: { type, ...(source !== undefined ? { source } : {}) } });
}

function setUrlSize(dimension: 'width' | 'height', event: Event): void {
  if (!draft.value.urlFormat) return;
  const value = Math.round(Number((event.target as HTMLInputElement).value));
  patch({ urlFormat: { ...draft.value.urlFormat, [dimension]: value > 0 ? value : undefined } });
}

function setUrlSource(source: string | undefined): void {
  if (!draft.value.urlFormat) return;
  const { source: _dropped, ...rest } = draft.value.urlFormat;
  patch({ urlFormat: source === undefined ? rest : { ...rest, source } });
}

/* ------------------------------ Partition ------------------------------ */

const partitionOptions = computed(() => partitionFieldOptions(props.rows, props.row.key));
const partitionHasFunction = computed(() => props.row.dataType !== 'Time');

function setPartition(enabled: boolean): void {
  if (!enabled) {
    patch({ partition: undefined });
    return;
  }
  const first = partitionOptions.value[0];
  if (!first) return;
  patch({
    partition: { field: first.key, ...(partitionHasFunction.value ? { fn: PARTITION_FUNCTIONS[0] } : {}) },
  });
}

function setPartitionField(event: Event): void {
  if (!draft.value.partition) return;
  patch({ partition: { ...draft.value.partition, field: (event.target as HTMLSelectElement).value } });
}

function setPartitionFunction(event: Event): void {
  if (!draft.value.partition) return;
  patch({ partition: { ...draft.value.partition, fn: (event.target as HTMLSelectElement).value } });
}

/* --------------------------- Facet filtering --------------------------- */

function setFacetFiltering(enabled: boolean): void {
  patch({
    facetOrder: enabled ? props.row.settings.facetOrder ?? nextFacetOrder(props.rows, props.row.key) : undefined,
  });
}

function onFacetOrder(event: Event): void {
  const input = event.target as HTMLInputElement;
  const value = Math.round(Number(input.value));
  // Out-of-range entries are ignored, so the order stays what it was.
  if (value >= MIN_FACET_ORDER && value <= MAX_FACET_ORDER) patch({ facetOrder: value });
  else input.value = String(draft.value.facetOrder ?? '');
}

/* ------------------------------ Hierarchy ------------------------------ */

function fieldLabelFor(key: string | undefined): string {
  if (!key) return '';
  return props.rows.find((row) => row.key === key)?.label ?? key;
}

/* --------------------------- Field metadata --------------------------- */

function setMetadata(index: number, key: keyof FieldMetadataEntry, event: Event): void {
  const value = (event.target as HTMLInputElement).value;
  metadataRows.value = metadataRows.value.map((row, rowIndex) =>
    rowIndex === index ? { ...row, [key]: value } : row,
  );
}

function addMetadataRow(): void {
  if (metadataRows.value.length >= MAX_METADATA_ROWS) return;
  metadataRows.value = [...metadataRows.value, { property: '', value: '' }];
}

function removeMetadataRow(index: number): void {
  const next = metadataRows.value.filter((_, rowIndex) => rowIndex !== index);
  metadataRows.value = next.length ? next : [{ property: '', value: '' }];
}
</script>

<template>
  <div class="flex h-full min-h-0">
    <!-- Panel rail -->
    <nav class="flex w-11 flex-shrink-0 flex-col items-center gap-1 border-r border-[#E2E2E2] bg-[#F7F9FC] py-2" aria-label="Field editor panels">
      <button
        v-for="item in availablePanels"
        :key="item.id"
        type="button"
        class="relative flex h-8 w-8 items-center justify-center rounded-md transition-colors"
        :class="
          activePanel === item.id
            ? 'bg-white text-[#3B1770] shadow-[0_0_0_1px_#D9CCF0]'
            : 'text-[#667085] hover:bg-white hover:text-[#25262E]'
        "
        :title="item.name"
        :aria-label="item.name"
        :aria-current="activePanel === item.id ? 'true' : undefined"
        @click="emit('update:panel', item.id)"
      >
        <svg v-if="item.id === 'settings'" viewBox="0 0 24 24" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="1.8">
          <path d="M5 4v6M5 14v6M12 4v2M12 10v10M19 4v10M19 18v2M3 12h4M10 8h4M17 16h4" stroke-linecap="round" />
        </svg>
        <svg v-else-if="item.id === 'filter-values'" viewBox="0 0 24 24" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="1.8">
          <path d="M3 5h11l-4 5v5l-3 2v-7L3 5Z" stroke-linejoin="round" />
          <path d="M16 9h5M16 13h5M16 17h5" stroke-linecap="round" />
        </svg>
        <svg v-else-if="item.id === 'info'" viewBox="0 0 24 24" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="1.8">
          <circle cx="12" cy="12" r="9" />
          <path d="M12 11v6M12 7.5v.5" stroke-linecap="round" />
        </svg>
        <template v-else>
          <svg viewBox="0 0 24 24" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="1.8">
            <path d="M6 3h9l4 4v14H6V3Z" stroke-linejoin="round" />
            <path d="m10.5 12-2 2 2 2M13.5 12l2 2-2 2" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
          <span class="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-[#6F42A5]" aria-hidden="true" />
        </template>
      </button>
    </nav>

    <div class="flex min-h-0 min-w-0 flex-1 flex-col">
      <header class="flex flex-shrink-0 items-start justify-between gap-2 border-b border-[#EAEAEA] px-4 pb-2.5 pt-3">
        <div class="min-w-0">
          <h3 class="truncate text-sm font-semibold text-[#25262E]" :title="row.label">{{ row.label }}</h3>
          <p class="mt-0.5 flex items-center gap-1.5 text-[11px] text-[#667085]">
            {{ activePanelName }}
            <span
              v-if="activePanel === 'metadata'"
              class="rounded-full bg-[#F1ECFA] px-1.5 text-[9px] font-semibold uppercase text-[#3B1770]"
            >
              new
            </span>
          </p>
        </div>
        <button
          type="button"
          class="inline-flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-md text-[#5A6270] hover:bg-[#F3F3F4] hover:text-[#25262E]"
          aria-label="Close field editor"
          @click="emit('close')"
        >
          <svg viewBox="0 0 24 24" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="2">
            <path d="m6 6 12 12M18 6 6 18" stroke-linecap="round" />
          </svg>
        </button>
      </header>

      <div class="min-h-0 flex-1 overflow-y-auto px-4">
        <!-- Number format sub-panel -->
        <div v-if="subPanel === 'number-format'" class="space-y-3 py-3">
          <button
            type="button"
            class="inline-flex items-center gap-1 text-xs font-medium text-[#3B1770] hover:underline"
            @click="subPanel = null"
          >
            <svg viewBox="0 0 24 24" class="h-3.5 w-3.5" fill="none" stroke="currentColor" stroke-width="2">
              <path d="m14.5 6-6 6 6 6" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
            Format
          </button>
          <label class="block">
            <span :class="FIELD_LABEL">Decimals</span>
            <input
              type="number"
              min="0"
              :max="MAX_NUMBER_DECIMALS"
              :value="formatDraft.decimals"
              :class="INPUT"
              @change="onDecimals"
            />
          </label>
          <div class="flex items-center justify-between gap-3">
            <span class="text-xs text-[#25262E]">Thousands separator</span>
            <ToggleSwitch
              size="sm"
              :model-value="formatDraft.thousandsSeparator"
              label="Thousands separator"
              @update:model-value="formatDraft = { ...formatDraft, thousandsSeparator: $event }"
            />
          </div>
          <p class="rounded-md border border-[#E2E2E2] bg-[#FAFAFA] px-2.5 py-2 text-xs text-[#52525B]">
            Number Format - {{ numberFormatExample(formatDraft) }}
          </p>
          <div class="flex justify-end">
            <button type="button" :class="SMALL_BUTTON" @click="applyNumberFormat">Apply</button>
          </div>
        </div>

        <!-- Time format sub-panel -->
        <div v-else-if="subPanel === 'time-format'" class="space-y-3 py-3">
          <button
            type="button"
            class="inline-flex items-center gap-1 text-xs font-medium text-[#3B1770] hover:underline"
            @click="subPanel = null"
          >
            <svg viewBox="0 0 24 24" class="h-3.5 w-3.5" fill="none" stroke="currentColor" stroke-width="2">
              <path d="m14.5 6-6 6 6 6" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
            Format
          </button>
          <label class="block">
            <span :class="FIELD_LABEL">Format</span>
            <input v-model="timeFormatDraft" type="text" :class="INPUT" class="font-mono" />
          </label>
          <p class="text-[11px] leading-relaxed text-[#667085]">
            Format should be defined as a combination of the time parts (YYYY, MM, DD, HH24, MI, SS, MS) divided by the
            separators ( - : . / and [SPACE])
          </p>
          <p
            v-if="isTimeFormatValid(timeFormatDraft)"
            class="rounded-md border border-[#E2E2E2] bg-[#FAFAFA] px-2.5 py-2 text-xs text-[#52525B]"
          >
            {{ timeFormatPreview(timeFormatDraft) }}
          </p>
          <p v-else class="text-[11px] text-[#B4232D]" role="alert">This format is not valid.</p>
          <div class="flex justify-end">
            <button
              type="button"
              :class="SMALL_BUTTON"
              :disabled="!isTimeFormatValid(timeFormatDraft)"
              @click="applyTimeFormat"
            >
              Apply
            </button>
          </div>
        </div>

        <!-- Settings -->
        <div v-else-if="activePanel === 'settings'" class="divide-y divide-[#EAEAEA]">
          <section v-if="sections.includes('expression')" class="py-3">
            <div class="flex items-center justify-between gap-2">
              <h4 :class="SECTION_TITLE">Expression</h4>
              <button
                type="button"
                class="text-xs font-medium text-[#3B1770] hover:underline"
                @click="emit('edit-expression')"
              >
                Edit
              </button>
            </div>
            <p class="mt-1.5 break-words rounded-md border border-[#E2E2E2] bg-[#F7F7F8] px-2 py-1.5 font-mono text-[11px] text-[#52525B]">
              {{ row.expression }}
            </p>
          </section>

          <section v-if="sections.includes('data-details')" class="py-3">
            <h4 :class="SECTION_TITLE">Data Details</h4>
            <div class="mt-2">
              <span :class="FIELD_LABEL">Data Type</span>
              <div class="flex items-center gap-2">
                <input type="text" readonly :value="row.dataType" :class="READONLY" aria-label="Data Type" />
                <button
                  type="button"
                  :class="SMALL_BUTTON"
                  class="flex-shrink-0"
                  :disabled="isDirty || convertTargets.length === 0"
                  :title="isDirty ? 'Save or cancel your changes before converting' : 'Convert to another data type'"
                  @click="openConvert"
                >
                  Convert
                </button>
              </div>
            </div>
            <div v-if="convertOpen" class="mt-2 space-y-2 rounded-md border border-[#D9CCF0] bg-[#F9F6FE] p-2.5">
              <p class="text-[11px] font-semibold text-[#25262E]">Conversion</p>
              <div class="flex items-center gap-2 text-xs text-[#25262E]">
                <span class="flex-shrink-0">{{ row.dataType }}</span>
                <span class="flex-shrink-0 text-[#667085]">to</span>
                <select :value="convertTarget" :class="INPUT" aria-label="Convert to" @change="onConvertTarget">
                  <option v-for="target in convertTargets" :key="target" :value="target">{{ target }}</option>
                </select>
              </div>
              <label class="block">
                <span :class="FIELD_LABEL">Label</span>
                <input v-model="convertLabel" type="text" :class="INPUT" />
              </label>
              <p class="text-[11px] text-[#667085]">This will create a new derived field.</p>
              <div class="flex justify-end gap-2">
                <button type="button" :class="SMALL_BUTTON" @click="convertOpen = false">Cancel</button>
                <button
                  type="button"
                  class="rounded-md bg-[#3B1770] px-2.5 py-1.5 text-xs font-medium text-white hover:bg-[#4B1E8C] disabled:cursor-not-allowed disabled:opacity-45"
                  :disabled="!convertLabel.trim()"
                  @click="confirmConvert"
                >
                  Convert
                </button>
              </div>
            </div>
          </section>

          <section v-if="sections.includes('default-aggregation')" class="py-3">
            <label class="block">
              <span :class="SECTION_TITLE">Default Aggregation</span>
              <select
                :value="aggregation"
                :class="INPUT"
                class="mt-2"
                @change="patch({ defaultAggregation: ($event.target as HTMLSelectElement).value })"
              >
                <option v-for="option in aggregations" :key="option" :value="option">{{ option }}</option>
              </select>
            </label>
          </section>

          <section v-if="sections.includes('number-format')" class="py-3">
            <div class="flex items-center justify-between gap-2">
              <h4 :class="SECTION_TITLE">Format</h4>
              <button
                type="button"
                class="inline-flex h-6 w-6 items-center justify-center rounded text-[#667085] hover:bg-[#F5F1FC] hover:text-[#3B1770]"
                aria-label="Edit format"
                @click="openNumberFormat"
              >
                <svg viewBox="0 0 24 24" class="h-3.5 w-3.5" fill="none" stroke="currentColor" stroke-width="1.8">
                  <path d="m4 20 4-1L19 8l-3-3L5 16l-1 4Z" stroke-linejoin="round" />
                </svg>
              </button>
            </div>
            <p class="mt-1 text-xs text-[#52525B]">Number Format - {{ numberFormatExample(numberFormat) }}</p>
          </section>

          <section v-if="sections.includes('time-format')" class="space-y-2.5 py-3">
            <label class="block">
              <span :class="FIELD_LABEL">Granularity</span>
              <select
                :value="draft.granularity ?? DEFAULT_TIME_GRANULARITY"
                :class="INPUT"
                @change="patch({ granularity: ($event.target as HTMLSelectElement).value })"
              >
                <option v-for="option in TIME_GRANULARITIES" :key="option" :value="option">{{ option }}</option>
              </select>
            </label>
            <label class="block">
              <span :class="FIELD_LABEL">Time Zone</span>
              <select
                :value="draft.timeZone ?? TIME_ZONE_NOT_SPECIFIED"
                :class="INPUT"
                @change="patch({ timeZone: ($event.target as HTMLSelectElement).value })"
              >
                <option v-for="option in TIME_ZONES" :key="option" :value="option">{{ option }}</option>
              </select>
              <span class="mt-1 block text-[11px] leading-relaxed text-[#667085]">
                This property affects only the display time zone label. It does not change the actual time zone of
                stored data. If you want to change the actual time zone, you can use the Convert option.
              </span>
            </label>
            <div>
              <div class="flex items-center justify-between gap-2">
                <h4 :class="SECTION_TITLE">Format</h4>
                <button
                  type="button"
                  class="inline-flex h-6 w-6 items-center justify-center rounded text-[#667085] hover:bg-[#F5F1FC] hover:text-[#3B1770]"
                  aria-label="Edit format"
                  @click="openTimeFormat"
                >
                  <svg viewBox="0 0 24 24" class="h-3.5 w-3.5" fill="none" stroke="currentColor" stroke-width="1.8">
                    <path d="m4 20 4-1L19 8l-3-3L5 16l-1 4Z" stroke-linejoin="round" />
                  </svg>
                </button>
              </div>
              <p class="mt-1 text-xs text-[#52525B]">{{ timeFormatPreview(timeFormat) }}</p>
            </div>
          </section>

          <section v-if="sections.includes('url-formatting')" class="py-3">
            <div class="flex items-center justify-between gap-3">
              <h4 :class="SECTION_TITLE">URL Formatting</h4>
              <ToggleSwitch
                size="sm"
                :model-value="Boolean(draft.urlFormat)"
                label="URL Formatting"
                @update:model-value="setUrlFormatting"
              />
            </div>
            <div v-if="draft.urlFormat" class="mt-2 space-y-2">
              <label class="block">
                <span :class="FIELD_LABEL">Type</span>
                <select :value="draft.urlFormat.type" :class="INPUT" @change="setUrlType">
                  <option value="hyperlink">Hyperlink</option>
                  <option value="image">Image</option>
                </select>
              </label>
              <div v-if="draft.urlFormat.type === 'image'" class="grid grid-cols-2 gap-2">
                <label class="block">
                  <span :class="FIELD_LABEL">Width</span>
                  <input
                    type="number"
                    min="1"
                    :max="MAX_URL_IMAGE_SIZE"
                    :value="draft.urlFormat.width ?? ''"
                    :class="INPUT"
                    @change="setUrlSize('width', $event)"
                  />
                </label>
                <label class="block">
                  <span :class="FIELD_LABEL">Height</span>
                  <input
                    type="number"
                    min="1"
                    :max="MAX_URL_IMAGE_SIZE"
                    :value="draft.urlFormat.height ?? ''"
                    :class="INPUT"
                    @change="setUrlSize('height', $event)"
                  />
                </label>
              </div>
              <button
                v-if="draft.urlFormat.source === undefined"
                type="button"
                class="text-xs font-medium text-[#3B1770] hover:underline"
                @click="setUrlSource('')"
              >
                + Interpolated Expression
              </button>
              <div v-else>
                <span :class="FIELD_LABEL">Interpolated Expression</span>
                <div class="flex items-center gap-1.5">
                  <input
                    type="text"
                    placeholder="Enter expression"
                    :value="draft.urlFormat.source"
                    :class="INPUT"
                    aria-label="Interpolated Expression"
                    @input="setUrlSource(($event.target as HTMLInputElement).value)"
                  />
                  <button
                    type="button"
                    class="inline-flex h-7 w-7 flex-shrink-0 items-center justify-center rounded text-[#7A7A7A] hover:bg-[#FCEEEF] hover:text-[#B4232D]"
                    aria-label="Remove interpolated expression"
                    @click="setUrlSource(undefined)"
                  >
                    <svg viewBox="0 0 24 24" class="h-3.5 w-3.5" fill="none" stroke="currentColor" stroke-width="2">
                      <path d="m6 6 12 12M18 6 6 18" stroke-linecap="round" />
                    </svg>
                  </button>
                </div>
                <span class="mt-1 block text-[11px] text-[#667085]">Format for url: https://www.website.com/${value}</span>
              </div>
            </div>
          </section>

          <section v-if="sections.includes('partition')" class="py-3">
            <div class="flex items-center justify-between gap-3">
              <h4 :class="SECTION_TITLE">Partition</h4>
              <span :title="partitionOptions.length === 0 ? 'No available partition fields' : undefined">
                <ToggleSwitch
                  size="sm"
                  :model-value="Boolean(draft.partition)"
                  :disabled="partitionOptions.length === 0"
                  label="Partition"
                  @update:model-value="setPartition"
                />
              </span>
            </div>
            <div v-if="draft.partition" class="mt-2 space-y-2">
              <label class="block">
                <span :class="FIELD_LABEL">Partition Field</span>
                <select :value="draft.partition.field" :class="INPUT" @change="setPartitionField">
                  <option v-for="option in partitionOptions" :key="option.key" :value="option.key">
                    {{ option.origin === 'native' ? `${option.dataEntityLabel} · ${option.label}` : option.label }}
                  </option>
                </select>
              </label>
              <label v-if="partitionHasFunction" class="block">
                <span :class="FIELD_LABEL">Partition Function</span>
                <select :value="draft.partition.fn" :class="INPUT" @change="setPartitionFunction">
                  <option v-for="option in PARTITION_FUNCTIONS" :key="option" :value="option">{{ option }}</option>
                </select>
              </label>
            </div>
          </section>

          <section v-if="sections.includes('facet-filtering')" class="py-3">
            <div class="flex items-center justify-between gap-3">
              <h4 :class="SECTION_TITLE">Facet Filtering</h4>
              <ToggleSwitch
                size="sm"
                :model-value="draft.facetOrder !== undefined"
                label="Facet Filtering"
                @update:model-value="setFacetFiltering"
              />
            </div>
            <label v-if="draft.facetOrder !== undefined" class="mt-2 block">
              <span :class="FIELD_LABEL">Order</span>
              <input
                type="number"
                :min="MIN_FACET_ORDER"
                :max="MAX_FACET_ORDER"
                :value="draft.facetOrder"
                :class="[INPUT, facetConflict ? 'border-[#B4232D]' : '']"
                @change="onFacetOrder"
              />
              <span v-if="facetConflict" class="mt-1 block text-[11px] text-[#B4232D]" role="alert">
                Field with facet filtering order {{ draft.facetOrder }} already exists
              </span>
            </label>
          </section>

          <section v-if="sections.includes('hierarchy-details')" class="space-y-2.5 py-3">
            <h4 :class="SECTION_TITLE">Hierarchy Details</h4>
            <label class="block">
              <span :class="FIELD_LABEL">Parent Field</span>
              <input type="text" readonly :value="fieldLabelFor(row.hierarchy?.parentField)" :class="READONLY" />
            </label>
            <label class="block">
              <span :class="FIELD_LABEL">Child Field</span>
              <input type="text" readonly :value="fieldLabelFor(row.hierarchy?.childField)" :class="READONLY" />
            </label>
            <label v-if="row.hierarchy?.labelField" class="block">
              <span :class="FIELD_LABEL">Label Field</span>
              <input type="text" readonly :value="fieldLabelFor(row.hierarchy.labelField)" :class="READONLY" />
            </label>
          </section>
        </div>

        <!-- Filter values -->
        <div v-else-if="activePanel === 'filter-values'" class="space-y-3 py-3">
          <h4 :class="SECTION_TITLE">Source of Filter Values</h4>
          <div class="rounded-md border border-[#E2E2E2] bg-[#FAFAFA] px-3 py-2.5">
            <p class="text-xs font-semibold text-[#25262E]">{{ valueSource ? 'Dynamic Override' : 'Default' }}</p>
            <p class="mt-0.5 text-[11px] leading-relaxed text-[#667085]">
              <template v-if="valueSource">
                Values come from {{ valueSource.sourceName }} · {{ valueSource.valueColumn
                }}<template v-if="valueSource.labelColumn">, shown as {{ valueSource.labelColumn }}</template>
              </template>
              <template v-else>Inherit values from the source data</template>
            </p>
          </div>
          <p class="text-[11px] leading-relaxed text-[#667085]">
            Value sources are set for the whole source in Configure, under Performance filters.
          </p>
          <button v-if="canConfigure" type="button" :class="SMALL_BUTTON" @click="emit('open-performance-filters')">
            Open Performance filters
          </button>
        </div>

        <!-- Info -->
        <div v-else-if="activePanel === 'info'" class="space-y-3 py-3">
          <label class="block">
            <span :class="FIELD_LABEL">Name</span>
            <input type="text" readonly :value="row.name" :class="READONLY" />
          </label>
          <label class="block">
            <span :class="FIELD_LABEL">Label</span>
            <input
              v-model="draftLabel"
              type="text"
              :class="[INPUT, labelMessage ? 'border-[#B4232D]' : '']"
              @input="labelMessage = ''"
              @blur="onLabelBlur"
            />
            <span v-if="labelMessage" class="mt-1 block text-[11px] text-[#B4232D]" role="alert">{{ labelMessage }}</span>
          </label>
          <label v-if="row.origin === 'native'" class="block">
            <span :class="FIELD_LABEL">Data Entity Label</span>
            <input type="text" readonly :value="row.dataEntityLabel" :class="READONLY" />
          </label>
          <p class="text-[11px] text-[#667085]">{{ ORIGIN_LABELS[row.origin] }} · {{ row.dataType }}</p>
        </div>

        <!-- Field metadata -->
        <div v-else class="space-y-3 py-3">
          <p class="text-[11px] leading-relaxed text-[#667085]">
            Add additional context to improve the understanding of this field. We recommend up to 5 properties for
            optimal performance.
          </p>
          <div class="space-y-1.5">
            <div class="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_1.75rem] gap-1.5 text-[11px] font-medium text-[#52525B]">
              <span>Property</span>
              <span>Value</span>
            </div>
            <div
              v-for="(entry, index) in metadataRows"
              :key="index"
              class="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_1.75rem] items-center gap-1.5"
            >
              <input
                type="text"
                :value="entry.property"
                :class="[INPUT, metadataProblems.duplicates.has(index) ? 'border-[#B4232D]' : '']"
                :aria-label="`Property ${index + 1}`"
                @input="setMetadata(index, 'property', $event)"
              />
              <input
                type="text"
                :value="entry.value"
                :class="[INPUT, metadataProblems.missingValues.has(index) ? 'border-[#B4232D]' : '']"
                :aria-label="`Value ${index + 1}`"
                @input="setMetadata(index, 'value', $event)"
              />
              <button
                type="button"
                class="inline-flex h-7 w-7 items-center justify-center rounded text-[#7A7A7A] hover:bg-[#FCEEEF] hover:text-[#B4232D]"
                :aria-label="`Remove property ${index + 1}`"
                @click="removeMetadataRow(index)"
              >
                <svg viewBox="0 0 24 24" class="h-3.5 w-3.5" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="m6 6 12 12M18 6 6 18" stroke-linecap="round" />
                </svg>
              </button>
            </div>
          </div>
          <p v-if="metadataProblems.duplicates.size > 0" class="text-[11px] text-[#B4232D]" role="alert">
            Each property can be used once.
          </p>
          <p v-else-if="metadataProblems.missingValues.size > 0" class="text-[11px] text-[#B4232D]" role="alert">
            Give every property a value.
          </p>
          <button
            type="button"
            :class="SMALL_BUTTON"
            :disabled="metadataRows.length >= MAX_METADATA_ROWS"
            @click="addMetadataRow"
          >
            + Add property
          </button>
        </div>
      </div>

      <footer class="flex flex-shrink-0 items-center justify-end gap-2 border-t border-[#E2E2E2] px-4 py-3">
        <span v-if="savedNotice && !isDirty" class="mr-auto text-[11px] font-medium text-[#1D7A4D]" role="status">
          Saved
        </span>
        <button type="button" :class="SMALL_BUTTON" :disabled="!isDirty" @click="resetDraft">Cancel</button>
        <button
          type="button"
          class="rounded-md bg-[#3B1770] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#4B1E8C] disabled:cursor-not-allowed disabled:opacity-45"
          :disabled="!isDirty || !isValid"
          @click="save"
        >
          Save
        </button>
      </footer>
    </div>
  </div>
</template>
