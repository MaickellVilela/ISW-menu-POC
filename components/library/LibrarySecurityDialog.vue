<script setup lang="ts">
import { computed, ref } from 'vue';
import LibraryAssignees from '~/components/library/LibraryAssignees.vue';
import LibraryDialog from '~/components/library/LibraryDialog.vue';
import LibraryIcon from '~/components/library/LibraryIcon.vue';
import { BUTTON_OUTLINE, BUTTON_PRIMARY, BUTTON_TEXT, FIELD, FIELD_LABEL, ICON_BUTTON, SELECT } from '~/composables/libraryControls';
import { DEFAULT_FIELDS, type FieldRule, type LibraryNode, type RowFilter } from '~/composables/useLibrary';

/**
 * The product's two data security dialogs, opened from the Row and Column
 * columns of a data source. "Row Security" is a list of named filters: the
 * people a filter applies to see only the rows that match. "Column Security"
 * is a list of rules that allow or forbid fields for the people they name.
 * Both limit the data whatever level a person has on the data source.
 */
const props = defineProps<{
  mode: 'rows' | 'fields';
  node: LibraryNode;
  userId: string;
}>();

const emit = defineEmits<{
  save: [changes: Pick<LibraryNode, 'rowFilters' | 'fieldRules'>];
  close: [];
}>();

const OPERATORS = ['is', 'is not', 'is one of', 'is after', 'is before', 'contains'];

const fields = computed(() => props.node.fields ?? DEFAULT_FIELDS);

const filters = ref<RowFilter[]>((props.node.rowFilters ?? []).map((filter) => ({ ...filter, assigneeIds: [...filter.assigneeIds] })));
const rules = ref<FieldRule[]>((props.node.fieldRules ?? []).map((rule) => ({ ...rule, assigneeIds: [...rule.assigneeIds], fields: [...rule.fields] })));
/** The entry whose form is open. */
const openId = ref<string | null>(null);
const search = ref('');

let counter = 0;
function newId(): string {
  counter += 1;
  return `new-${Date.now().toString(36)}-${counter}`;
}

function addFilter(): void {
  const filter: RowFilter = { id: newId(), name: 'New filter', assigneeIds: [], field: fields.value[0], operator: 'is', values: '' };
  filters.value = [...filters.value, filter];
  openId.value = filter.id;
  search.value = '';
}

function addRule(): void {
  const rule: FieldRule = { id: newId(), assigneeIds: [], mode: 'forbid', fields: [] };
  rules.value = [...rules.value, rule];
  openId.value = rule.id;
}

function toggleField(rule: FieldRule, field: string): void {
  rule.fields = rule.fields.includes(field) ? rule.fields.filter((entry) => entry !== field) : [...rule.fields, field];
}

const shownFilters = computed(() => {
  const term = search.value.trim().toLowerCase();
  return filters.value.filter((filter) => term === '' || filter.name.toLowerCase().includes(term));
});

const dirty = computed(
  () =>
    JSON.stringify([filters.value, rules.value]) !==
    JSON.stringify([props.node.rowFilters ?? [], props.node.fieldRules ?? []]),
);

/** A filter needs a name and a value; a rule needs people and fields. */
const problem = computed(() => {
  if (props.mode === 'rows') {
    const bad = filters.value.find((filter) => filter.name.trim() === '' || filter.values.trim() === '');
    return bad ? `"${bad.name || 'A filter'}" needs a name and a value.` : '';
  }
  const bad = rules.value.find((rule) => rule.assigneeIds.length === 0 || rule.fields.length === 0);
  return bad ? 'Each rule needs people and at least one field.' : '';
});

function save(): void {
  if (problem.value) return;
  emit(
    'save',
    props.mode === 'rows'
      ? { rowFilters: filters.value.length > 0 ? filters.value : undefined }
      : { fieldRules: rules.value.length > 0 ? rules.value : undefined },
  );
}

function ruleSummary(rule: FieldRule): string {
  const verb = rule.mode === 'allow' ? 'See only' : 'Never see';
  return rule.fields.length > 0 ? `${verb} ${rule.fields.join(', ')}` : 'No fields chosen';
}
</script>

<template>
  <LibraryDialog
    :title="mode === 'rows' ? 'Row Security' : 'Column Security'"
    width-class="max-w-[600px]"
    @close="emit('close')"
  >
    <div class="mt-2 flex items-center gap-2.5">
      <span class="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-md bg-canvas">
        <LibraryIcon kind="data-source" class="h-[18px] w-[18px] text-muted" />
      </span>
      <span class="min-w-0">
        <span class="block truncate text-sm font-medium text-ink">{{ node.name }}</span>
        <span class="block text-xs text-muted">
          {{
            mode === 'rows'
              ? 'People a filter applies to see only the rows that match it.'
              : 'Rules decide which fields the people they name can see.'
          }}
        </span>
      </span>
    </div>

    <template #body>
      <div class="min-h-0 flex-1 overflow-y-auto border-t border-line px-6 py-4">
        <!-- Row filters -->
        <template v-if="mode === 'rows'">
          <div class="flex items-center gap-2">
            <input v-model="search" type="search" aria-label="Search filters" placeholder="Search filters" :class="FIELD" />
            <button type="button" data-autofocus :class="[BUTTON_OUTLINE, 'h-9 flex-shrink-0']" @click="addFilter">
              Add filter
            </button>
          </div>

          <ul class="mt-3 space-y-2" aria-label="Row filters">
            <li v-for="filter in shownFilters" :key="filter.id" class="rounded-lg border border-line">
              <div class="flex items-center gap-2 px-3 py-2">
                <button
                  type="button"
                  class="flex min-w-0 flex-1 items-center gap-2 rounded text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                  :aria-expanded="openId === filter.id"
                  @click="openId = openId === filter.id ? null : filter.id"
                >
                  <svg viewBox="0 0 24 24" class="h-3.5 w-3.5 flex-shrink-0 text-muted transition-transform" :class="openId === filter.id ? 'rotate-90' : ''" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true">
                    <path d="M9 6l6 6-6 6" stroke-linecap="round" stroke-linejoin="round" />
                  </svg>
                  <span class="min-w-0">
                    <span class="block truncate text-sm font-medium text-ink">{{ filter.name || 'Unnamed filter' }}</span>
                    <span class="block truncate text-xs text-muted">
                      {{ filter.field }} {{ filter.operator }} {{ filter.values || '…' }} ·
                      {{ filter.assigneeIds.length }} {{ filter.assigneeIds.length === 1 ? 'assignee' : 'assignees' }}
                    </span>
                  </span>
                </button>
                <button type="button" :class="ICON_BUTTON" :aria-label="`Delete ${filter.name}`" title="Delete filter" @click="filters = filters.filter((entry) => entry.id !== filter.id)">
                  <svg viewBox="0 0 24 24" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
                    <path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12" stroke-linecap="round" stroke-linejoin="round" />
                  </svg>
                </button>
              </div>

              <div v-if="openId === filter.id" class="space-y-3 border-t border-line px-3 py-3">
                <div class="grid grid-cols-2 gap-3">
                  <label>
                    <span :class="FIELD_LABEL">Name</span>
                    <input v-model="filter.name" type="text" :class="FIELD" />
                  </label>
                  <label>
                    <span :class="FIELD_LABEL">Description</span>
                    <input v-model="filter.description" type="text" :class="FIELD" />
                  </label>
                </div>
                <div>
                  <span :class="FIELD_LABEL">Restriction</span>
                  <div class="grid grid-cols-[1fr_8rem_1.3fr] gap-2">
                    <select v-model="filter.field" aria-label="Field" :class="SELECT">
                      <option v-for="field in fields" :key="field">{{ field }}</option>
                    </select>
                    <select v-model="filter.operator" aria-label="Operator" :class="SELECT">
                      <option v-for="operator in OPERATORS" :key="operator">{{ operator }}</option>
                    </select>
                    <input v-model="filter.values" type="text" aria-label="Values" placeholder="Values or a user attribute" :class="FIELD" />
                  </div>
                </div>
                <div>
                  <span :class="FIELD_LABEL">Applies to</span>
                  <LibraryAssignees v-model="filter.assigneeIds" label="People the filter applies to" :viewer-id="userId" />
                </div>
              </div>
            </li>
          </ul>
          <p v-if="shownFilters.length === 0" class="mt-4 text-sm text-muted">
            {{ filters.length === 0 ? 'No row filters. Everyone with access sees every row.' : 'No filter matches the search.' }}
          </p>
        </template>

        <!-- Field rules -->
        <template v-else>
          <div class="flex items-center justify-between gap-2">
            <p class="text-xs leading-5 text-muted">Fields not named by any rule stay visible to everyone with access.</p>
            <button type="button" data-autofocus :class="[BUTTON_OUTLINE, 'h-9 flex-shrink-0']" @click="addRule">Add rule</button>
          </div>

          <ul class="mt-3 space-y-2" aria-label="Field rules">
            <li v-for="(rule, index) in rules" :key="rule.id" class="rounded-lg border border-line">
              <div class="flex items-center gap-2 px-3 py-2">
                <button
                  type="button"
                  class="flex min-w-0 flex-1 items-center gap-2 rounded text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                  :aria-expanded="openId === rule.id"
                  @click="openId = openId === rule.id ? null : rule.id"
                >
                  <svg viewBox="0 0 24 24" class="h-3.5 w-3.5 flex-shrink-0 text-muted transition-transform" :class="openId === rule.id ? 'rotate-90' : ''" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true">
                    <path d="M9 6l6 6-6 6" stroke-linecap="round" stroke-linejoin="round" />
                  </svg>
                  <span class="min-w-0">
                    <span class="block truncate text-sm font-medium text-ink">Rule {{ index + 1 }}</span>
                    <span class="block truncate text-xs text-muted">
                      {{ ruleSummary(rule) }} ·
                      {{ rule.assigneeIds.length }} {{ rule.assigneeIds.length === 1 ? 'assignee' : 'assignees' }}
                    </span>
                  </span>
                </button>
                <button type="button" :class="ICON_BUTTON" :aria-label="`Delete rule ${index + 1}`" title="Delete rule" @click="rules = rules.filter((entry) => entry.id !== rule.id)">
                  <svg viewBox="0 0 24 24" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
                    <path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12" stroke-linecap="round" stroke-linejoin="round" />
                  </svg>
                </button>
              </div>

              <div v-if="openId === rule.id" class="space-y-3 border-t border-line px-3 py-3">
                <div>
                  <span :class="FIELD_LABEL">Applies to</span>
                  <LibraryAssignees v-model="rule.assigneeIds" label="People the rule applies to" :viewer-id="userId" />
                </div>
                <div role="radiogroup" aria-label="Mode" class="flex gap-4 text-sm text-ink">
                  <label class="flex cursor-pointer items-center gap-2">
                    <input v-model="rule.mode" type="radio" value="allow" class="h-4 w-4 accent-brand" />
                    Allow only these fields
                  </label>
                  <label class="flex cursor-pointer items-center gap-2">
                    <input v-model="rule.mode" type="radio" value="forbid" class="h-4 w-4 accent-brand" />
                    Forbid these fields
                  </label>
                </div>
                <div class="grid grid-cols-3 gap-x-3 gap-y-1.5">
                  <label v-for="field in fields" :key="field" class="flex cursor-pointer items-center gap-2 text-sm text-ink">
                    <input type="checkbox" class="h-3.5 w-3.5 accent-brand" :checked="rule.fields.includes(field)" @change="toggleField(rule, field)" />
                    <span class="truncate">{{ field }}</span>
                  </label>
                </div>
              </div>
            </li>
          </ul>
          <p v-if="rules.length === 0" class="mt-4 text-sm text-muted">
            No field rules. Everyone with access sees every field.
          </p>
        </template>
      </div>
    </template>

    <template #footer>
      <p class="mr-auto min-w-0 text-xs leading-5" :class="problem ? 'font-medium text-danger' : 'text-muted'" aria-live="polite">
        {{ problem || 'The owner and Managers are not limited by these.' }}
      </p>
      <button type="button" :class="BUTTON_TEXT" @click="emit('close')">{{ dirty ? 'Cancel' : 'Close' }}</button>
      <button type="button" :class="BUTTON_PRIMARY" :disabled="!dirty || problem !== ''" @click="save">Save</button>
    </template>
  </LibraryDialog>
</template>
