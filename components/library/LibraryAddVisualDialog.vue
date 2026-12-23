<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import LibraryDialog from '~/components/library/LibraryDialog.vue';
import LibraryFolderTree from '~/components/library/LibraryFolderTree.vue';
import LibraryIcon from '~/components/library/LibraryIcon.vue';
import LibraryLevelMenu, { type LevelMenuOption } from '~/components/library/LibraryLevelMenu.vue';
import { CONNECTOR_ICONS, type ConnectorKey } from '~/composables/connectorIcons';
import { levelOf, privateRootId, userName, visibleNodes } from '~/composables/libraryAccess';
import { VISUAL_TYPES } from '~/composables/libraryVisualTypes';
import {
  CONNECTOR_LABEL,
  SHARED_ROOT_ID,
  childrenOf,
  findNode,
  isWithin,
  pathTo,
  scopeOf,
  type LibraryNode,
} from '~/composables/useLibrary';

/**
 * The product's "Add Visualization" dialog: step 1 picks a data source, step 2
 * a visual type. Step 1 is today's source list (connection type filter,
 * search, one row per source with its icon, name and creator, sorted by
 * name) with the Library's folders added beside it as a way to narrow down.
 * As today, one click on a source picks it and moves on.
 *
 * A report is a table on one data source, so creating one stops after step 1.
 */
const props = withDefaults(
  defineProps<{
    nodes: LibraryNode[];
    userId: string;
    /** Folder the new visual or report is saved in. */
    targetFolderId: string;
    favoriteIds: Set<string>;
    kind?: 'visual' | 'report';
  }>(),
  { kind: 'visual' },
);

const emit = defineEmits<{
  confirm: [choice: { sourceId: string; visualType: string }];
  cancel: [];
}>();

type View = { kind: 'all' } | { kind: 'favorites' } | { kind: 'folder'; id: string };

const step = ref<'source' | 'type'>('source');
/** When step 2 opened: the second click of a double-click on a source must not pick a type. */
let typeStepAt = 0;

function pickType(name: string): void {
  if (!sourceId.value || Date.now() - typeStepAt < 400) return;
  emit('confirm', { sourceId: sourceId.value, visualType: name });
}
const sourceId = ref<string | null>(null);
const view = ref<View>({ kind: 'all' });
const query = ref('');
const connector = ref<ConnectorKey | 'all'>('all');
const expandedIds = ref<string[]>([SHARED_ROOT_ID, privateRootId(props.userId)]);
const listEl = ref<HTMLElement | null>(null);
const searchEl = ref<HTMLInputElement | null>(null);

const visible = computed(() => visibleNodes(props.nodes, props.userId));

/**
 * Every data source the person can build on. The product asks for Read and
 * Data Access together, which is the Viewer level here; "Data access" alone
 * shows data through existing content and is not enough to build.
 */
const sources = computed(() =>
  visible.value.filter(
    (node) => node.kind === 'data-source' && levelOf(props.nodes, node.id, props.userId) != null,
  ),
);

const targetIsShared = computed(() => scopeOf(props.nodes, props.targetFolderId) === 'shared');
const targetPath = computed(() =>
  pathTo(props.nodes, props.targetFolderId)
    .map((entry) => entry.name)
    .join(' / '),
);

/** Shared content cannot be built on Private content, so those sources are shown but cannot be picked. */
function blockedReason(source: LibraryNode): string {
  if (targetIsShared.value && scopeOf(props.nodes, source.id) === 'private') {
    return 'Private. Share it first to build shared content on it.';
  }
  return '';
}

function locationOf(node: LibraryNode): string {
  return pathTo(props.nodes, node.id)
    .slice(0, -1)
    .map((entry) => entry.name)
    .join(' / ');
}

function byName(a: LibraryNode, b: LibraryNode): number {
  return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
}

// --- Folders that lead to a source ---

function sourcesWithin(folderId: string): LibraryNode[] {
  return sources.value.filter((source) => isWithin(props.nodes, source.id, folderId));
}

/** Only folders with a source somewhere inside: an empty branch is a dead end in a picker. */
const treeNodes = computed(() =>
  visible.value.filter((node) => node.kind === 'folder' && sourcesWithin(node.id).length > 0),
);
const rootIds = computed(() =>
  [privateRootId(props.userId), SHARED_ROOT_ID].filter((id) => treeNodes.value.some((node) => node.id === id)),
);

// --- The connection type filter ---

const connectorOptions = computed<LevelMenuOption[]>(() => {
  const used = [...new Set(sources.value.map((source) => source.connector).filter((key): key is ConnectorKey => !!key))];
  return [
    { value: 'all', label: 'All Connection Types' },
    ...used
      .map((key) => ({ value: key as string, label: CONNECTOR_LABEL[key] }))
      .sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: 'base' })),
  ];
});
const connectorText = computed(
  () => connectorOptions.value.find((option) => option.value === connector.value)?.label ?? 'All Connection Types',
);

// --- The list ---

const searching = computed(() => query.value.trim() !== '');

function matches(source: LibraryNode): boolean {
  const text = query.value.trim().toLowerCase();
  return (
    (connector.value === 'all' || source.connector === connector.value) &&
    (text === '' || source.name.toLowerCase().includes(text))
  );
}

const folderRows = computed(() => {
  if (searching.value || view.value.kind !== 'folder') return [];
  return childrenOf(props.nodes, view.value.id)
    .filter((child) => child.kind === 'folder')
    .map((folder) => ({ folder, count: sourcesWithin(folder.id).filter(matches).length }))
    .filter((row) => row.count > 0 && treeNodes.value.some((node) => node.id === row.folder.id))
    .sort((a, b) => byName(a.folder, b.folder));
});

const sourceRows = computed(() => {
  let list = sources.value;
  if (!searching.value) {
    const current = view.value;
    if (current.kind === 'favorites') list = list.filter((source) => props.favoriteIds.has(source.id));
    else if (current.kind === 'folder') list = list.filter((source) => source.parentId === current.id);
  }
  return list.filter(matches).sort(byName);
});

/** A flat list says where each source lives; inside a folder that is already known. */
const showLocation = computed(() => searching.value || view.value.kind !== 'folder');

const crumbs = computed(() => (view.value.kind === 'folder' ? pathTo(props.nodes, view.value.id) : []));

const heading = computed(() => {
  if (searching.value) return 'Search results in all folders';
  return view.value.kind === 'favorites' ? 'Favorites' : 'All sources';
});

const empty = computed(() => {
  if (folderRows.value.length > 0 || sourceRows.value.length > 0) return null;
  if (!searching.value && connector.value === 'all' && view.value.kind === 'favorites') {
    return { title: 'No favorites yet', text: 'Star a data source in the Library to find it here.' };
  }
  return { title: 'No search results', text: 'No sources match the current search.' };
});

function showFlat(kind: 'all' | 'favorites'): void {
  view.value = { kind };
  query.value = '';
}

function openFolder(id: string): void {
  view.value = { kind: 'folder', id };
  query.value = '';
  const path = pathTo(props.nodes, id).map((entry) => entry.id);
  expandedIds.value = [...new Set([...expandedIds.value, ...path])];
}

function pickSource(source: LibraryNode): void {
  if (blockedReason(source)) return;
  if (props.kind === 'report') {
    emit('confirm', { sourceId: source.id, visualType: 'Table' });
    return;
  }
  sourceId.value = source.id;
  step.value = 'type';
  typeStepAt = Date.now();
}

function onListKeydown(event: KeyboardEvent): void {
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
  const rows = Array.from(listEl.value?.querySelectorAll<HTMLElement>('[data-row]') ?? []);
  if (rows.length === 0) return;
  event.preventDefault();
  const current = rows.indexOf(document.activeElement as HTMLElement);
  // Up from the first row goes back to the search field, as in a combobox.
  if (event.key === 'ArrowUp' && current <= 0) {
    searchEl.value?.focus();
    return;
  }
  const next = event.key === 'ArrowDown' ? Math.min(current + 1, rows.length - 1) : current - 1;
  rows[next]?.focus();
}

/** Down from the search field enters the list. */
function focusFirstRow(): void {
  listEl.value?.querySelector<HTMLElement>('[data-row]')?.focus();
}

// --- Step 2 ---

const chosen = computed(() => findNode(props.nodes, sourceId.value));

/** The types this data source offers: "Available Visual Types" can switch some off. */
const offeredTypes = computed(() =>
  VISUAL_TYPES.filter((type) => !(chosen.value?.hiddenVisualTypes ?? []).includes(type.name)),
);

function back(): void {
  sourceId.value = null;
  step.value = 'source';
}

// Focus follows the step, so the keyboard keeps working after the body is swapped.
watch(step, () => {
  nextTick(() => document.querySelector<HTMLElement>('[data-step-focus]')?.focus());
});

const BUTTON_TEXT =
  'h-9 rounded-md px-3 text-sm font-medium text-brand transition-colors hover:bg-brand-tint-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2';
const RAIL_ITEM =
  'flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand';
</script>

<template>
  <LibraryDialog
    :title="kind === 'report' ? 'Select a Source' : step === 'source' ? 'Step 1 of 2: Select a Source' : 'Step 2 of 2: Select Visual Type'"
    width-class="max-w-[820px]"
    @close="emit('cancel')"
  >
    <p class="mt-1 text-xs text-muted">The new {{ kind }} is saved in {{ targetPath }}.</p>

    <template #body>
      <div v-if="step === 'source'" class="flex h-[min(460px,60vh)] min-h-0 flex-col border-t border-line">
        <div class="flex flex-shrink-0 items-center gap-2 px-6 py-3">
          <LibraryLevelMenu
            outlined
            :text="connectorText"
            :value="connector"
            :options="connectorOptions"
            label="Connection type"
            @select="connector = $event as ConnectorKey | 'all'"
          />
          <div class="flex h-8 min-w-0 flex-1 items-center gap-2 rounded-md border border-line bg-white px-2.5 focus-within:border-brand focus-within:ring-1 focus-within:ring-brand">
            <svg viewBox="0 0 24 24" class="h-4 w-4 flex-shrink-0 text-subtle" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <circle cx="11" cy="11" r="6.5" />
              <path d="M16 16l4 4" stroke-linecap="round" />
            </svg>
            <input
              ref="searchEl"
              v-model="query"
              type="text"
              data-autofocus
              data-step-focus
              @keydown.down.prevent="focusFirstRow"
              class="h-full min-w-0 flex-1 bg-transparent text-sm text-ink placeholder:text-subtle focus:outline-none"
              placeholder="Search"
              aria-label="Search sources by name"
            />
          </div>
        </div>

        <div class="flex min-h-0 flex-1 border-t border-line">
          <!-- Where to look: everything, favorites, or one folder. -->
          <nav class="w-56 flex-shrink-0 overflow-y-auto border-r border-line bg-[#FAFAFA] px-2 py-2" aria-label="Where to look">
            <button
              type="button"
              :class="[RAIL_ITEM, !searching && view.kind === 'all' ? 'bg-brand-tint-200 font-medium text-brand' : 'text-ink hover:bg-brand-tint']"
              :aria-current="!searching && view.kind === 'all' ? 'true' : undefined"
              @click="showFlat('all')"
            >
              <LibraryIcon kind="data-source" class="h-4 w-4" />
              All sources
            </button>
            <button
              type="button"
              :class="[RAIL_ITEM, !searching && view.kind === 'favorites' ? 'bg-brand-tint-200 font-medium text-brand' : 'text-ink hover:bg-brand-tint']"
              :aria-current="!searching && view.kind === 'favorites' ? 'true' : undefined"
              @click="showFlat('favorites')"
            >
              <LibraryIcon kind="star" class="h-4 w-4" />
              Favorites
            </button>
            <p class="px-2 pb-1 pt-3 text-[11px] font-medium uppercase tracking-wide text-subtle">Folders</p>
            <LibraryFolderTree
              :nodes="treeNodes"
              :root-ids="rootIds"
              :selected-id="!searching && view.kind === 'folder' ? view.id : null"
              :expanded-ids="expandedIds"
              label="Folders with data sources"
              @select="openFolder"
              @update:expanded-ids="expandedIds = $event"
            />
          </nav>

          <div class="flex min-w-0 flex-1 flex-col">
            <div class="flex h-9 flex-shrink-0 items-center gap-1 border-b border-line px-4 text-xs text-muted">
              <template v-if="!searching && crumbs.length > 0">
                <template v-for="(crumb, index) in crumbs" :key="crumb.id">
                  <span v-if="index > 0" aria-hidden="true">/</span>
                  <button
                    v-if="index < crumbs.length - 1"
                    type="button"
                    class="rounded px-1 hover:bg-canvas hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                    @click="openFolder(crumb.id)"
                  >
                    {{ crumb.name }}
                  </button>
                  <span v-else class="px-1 font-medium text-ink">{{ crumb.name }}</span>
                </template>
              </template>
              <span v-else class="font-medium text-ink">{{ heading }}</span>
              <span class="ml-auto">{{ sourceRows.length }} {{ sourceRows.length === 1 ? 'source' : 'sources' }}</span>
            </div>

            <div ref="listEl" class="min-h-0 flex-1 overflow-y-auto py-1" @keydown="onListKeydown">
              <button
                v-for="row in folderRows"
                :key="row.folder.id"
                type="button"
                data-row
                class="flex h-10 w-full items-center gap-3 px-4 text-left transition-colors hover:bg-brand-tint focus:bg-brand-tint focus:outline-none"
                @click="openFolder(row.folder.id)"
              >
                <LibraryIcon kind="folder" class="h-5 w-5 text-brand-accent" />
                <span class="min-w-0 flex-1 truncate text-sm text-ink">{{ row.folder.name }}</span>
                <span class="flex-shrink-0 text-xs text-muted">{{ row.count }} {{ row.count === 1 ? 'source' : 'sources' }}</span>
                <svg viewBox="0 0 24 24" class="h-4 w-4 flex-shrink-0 text-subtle" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                  <path d="M9 6l6 6-6 6" stroke-linecap="round" stroke-linejoin="round" />
                </svg>
              </button>

              <!-- A source that cannot be used stays focusable so its reason can be read. -->
              <button
                v-for="source in sourceRows"
                :key="source.id"
                type="button"
                data-row
                class="flex h-10 w-full items-center gap-3 px-4 text-left transition-colors focus:outline-none"
                :class="blockedReason(source) ? 'cursor-not-allowed focus:bg-canvas' : 'hover:bg-brand-tint focus:bg-brand-tint'"
                :aria-disabled="blockedReason(source) ? 'true' : undefined"
                :title="blockedReason(source) || undefined"
                @click="pickSource(source)"
              >
                <img
                  v-if="source.connector"
                  :src="CONNECTOR_ICONS[source.connector]"
                  alt=""
                  class="h-5 w-5 flex-shrink-0 object-contain"
                  :class="blockedReason(source) ? 'opacity-40' : ''"
                />
                <span class="min-w-0 flex-1">
                  <span class="block truncate text-sm" :class="blockedReason(source) ? 'text-subtle' : 'text-ink'">
                    {{ source.name }}
                  </span>
                </span>
                <span v-if="blockedReason(source)" class="flex flex-shrink-0 items-center gap-1 text-xs text-muted">
                  <LibraryIcon kind="private" class="h-3.5 w-3.5" />
                  Private: share it to use it here
                </span>
                <template v-else>
                  <span v-if="showLocation" class="w-[190px] flex-shrink-0 truncate text-xs text-muted" :title="locationOf(source)">
                    {{ locationOf(source) }}
                  </span>
                  <span class="w-[120px] flex-shrink-0 truncate text-right text-xs text-muted" :title="userName(source.owner)">
                    {{ userName(source.owner) }}
                  </span>
                </template>
              </button>

              <div v-if="empty" class="flex h-full flex-col items-center justify-center gap-1 px-6 text-center">
                <svg viewBox="0 0 24 24" class="mb-1 h-8 w-8 text-line" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
                  <circle cx="11" cy="11" r="6.5" />
                  <path d="M16 16l4 4" stroke-linecap="round" />
                </svg>
                <p class="text-sm font-medium text-ink">{{ empty.title }}</p>
                <p class="text-sm text-muted">{{ empty.text }}</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div v-else class="flex h-[min(460px,60vh)] min-h-0 flex-col border-t border-line px-6 py-4">
        <div v-if="chosen" class="flex flex-shrink-0 items-center gap-2.5 rounded-md bg-canvas px-3 py-2">
          <img v-if="chosen.connector" :src="CONNECTOR_ICONS[chosen.connector]" alt="" class="h-5 w-5 flex-shrink-0 object-contain" />
          <span class="min-w-0 flex-1 truncate text-sm font-medium text-ink">{{ chosen.name }}</span>
          <span class="flex-shrink-0 truncate text-xs text-muted">{{ locationOf(chosen) }}</span>
        </div>
        <div class="mt-4 grid grid-cols-4 gap-3" role="group" aria-label="Visual types">
          <button
            v-for="(type, index) in offeredTypes"
            :key="type.name"
            type="button"
            :data-step-focus="index === 0 ? '' : undefined"
            class="flex h-24 flex-col items-center justify-center gap-2 rounded-lg border border-line text-sm text-ink transition-colors hover:border-brand-accent hover:bg-brand-tint focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
            @click="pickType(type.name)"
          >
            <svg viewBox="0 0 24 24" class="h-7 w-7 text-brand-accent" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path :d="type.path" />
            </svg>
            {{ type.name }}
          </button>
        </div>
      </div>
    </template>

    <template #footer>
      <p v-if="step === 'source'" class="mr-auto text-xs text-muted">
        Only data sources you can build on are listed.
        {{ kind === 'report' ? 'Choosing one creates the report.' : 'Choosing one moves to the next step.' }}
      </p>
      <button v-if="step === 'type'" type="button" :class="[BUTTON_TEXT, 'mr-auto']" @click="back">Back</button>
      <button type="button" :class="BUTTON_TEXT" @click="emit('cancel')">Cancel</button>
    </template>
  </LibraryDialog>
</template>
