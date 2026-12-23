<script setup lang="ts">
import { computed, nextTick, ref } from 'vue';
import LibraryIcon from '~/components/library/LibraryIcon.vue';
import { isFormerUser, privateOwnerOf } from '~/composables/libraryAccess';
import {
  SHARED_ROOT_ID,
  childrenOf,
  compareNodes,
  findNode,
  type LibraryNode,
} from '~/composables/useLibrary';

/**
 * Folder tree used by the Library sidebar and by the move / copy / share
 * dialog. It only lists folders; the caller owns selection and expansion.
 */
const props = withDefaults(
  defineProps<{
    nodes: LibraryNode[];
    /** Root folders to list, in order. */
    rootIds: string[];
    selectedId: string | null;
    expandedIds: string[];
    label: string;
    /** Folder highlighted as the drop target of a drag. */
    dropTargetId?: string | null;
    /** Why a folder cannot be picked. Such rows are dimmed and not selectable. */
    disabledReason?: (id: string) => string | undefined;
  }>(),
  { dropTargetId: null, disabledReason: undefined },
);

const emit = defineEmits<{
  select: [id: string];
  blocked: [id: string, reason: string];
  'update:expandedIds': [ids: string[]];
  menu: [id: string, event: MouseEvent];
  'row-dragover': [id: string, event: DragEvent];
  'row-dragleave': [id: string];
  'row-drop': [id: string, event: DragEvent];
}>();

interface TreeRow {
  node: LibraryNode;
  depth: number;
  parentId: string | null;
  hasChildren: boolean;
  expanded: boolean;
}

const rows = computed<TreeRow[]>(() => {
  const result: TreeRow[] = [];
  const visit = (node: LibraryNode, depth: number): void => {
    const folders = childrenOf(props.nodes, node.id)
      .filter((child) => child.kind === 'folder')
      .sort(compareNodes);
    const expanded = folders.length > 0 && props.expandedIds.includes(node.id);
    result.push({ node, depth, parentId: node.parentId, hasChildren: folders.length > 0, expanded });
    if (expanded) folders.forEach((child) => visit(child, depth + 1));
  };
  for (const id of props.rootIds) {
    const root = findNode(props.nodes, id);
    if (root) visit(root, 0);
  }
  return result;
});

const list = ref<HTMLElement | null>(null);
const focusedId = ref<string | null>(null);

/** The one row that takes Tab focus: the last one used, else the selected one. */
const tabStopId = computed(() => {
  const ids = rows.value.map((row) => row.node.id);
  if (focusedId.value && ids.includes(focusedId.value)) return focusedId.value;
  if (props.selectedId && ids.includes(props.selectedId)) return props.selectedId;
  return ids[0] ?? null;
});

function iconKind(node: LibraryNode): 'folder' | 'private' | 'shared' | 'former' {
  if (node.parentId !== null) return 'folder';
  if (node.id === SHARED_ROOT_ID) return 'shared';
  return isFormerUser(privateOwnerOf(node.id)) ? 'former' : 'private';
}

function reasonFor(id: string): string | undefined {
  return props.disabledReason?.(id);
}

function rowTitle(row: TreeRow): string | undefined {
  const reason = reasonFor(row.node.id);
  if (reason) return reason;
  if (iconKind(row.node) === 'former') return 'Kept from a deleted user: only administrators see it';
  if (iconKind(row.node) === 'private') return 'Private: only visible to you';
  if (iconKind(row.node) === 'shared') return 'Shared: visible to people with access';
  return row.node.restricted ? `${row.node.name} (restricted: does not inherit access)` : row.node.name;
}

function setExpanded(id: string, expanded: boolean): void {
  const without = props.expandedIds.filter((entry) => entry !== id);
  emit('update:expandedIds', expanded ? [...without, id] : without);
}

function select(row: TreeRow): void {
  focusedId.value = row.node.id;
  const reason = reasonFor(row.node.id);
  if (reason) {
    emit('blocked', row.node.id, reason);
    return;
  }
  emit('select', row.node.id);
}

function focusRow(id: string | null | undefined): void {
  if (!id) return;
  focusedId.value = id;
  nextTick(() => {
    list.value?.querySelector<HTMLElement>(`[data-tree-id="${CSS.escape(id)}"]`)?.focus();
  });
}

function onKeydown(event: KeyboardEvent, row: TreeRow): void {
  const index = rows.value.findIndex((entry) => entry.node.id === row.node.id);
  switch (event.key) {
    case 'ArrowDown':
      focusRow(rows.value[index + 1]?.node.id);
      break;
    case 'ArrowUp':
      focusRow(rows.value[index - 1]?.node.id);
      break;
    case 'ArrowRight':
      if (row.hasChildren && !row.expanded) setExpanded(row.node.id, true);
      else if (row.expanded) focusRow(rows.value[index + 1]?.node.id);
      break;
    case 'ArrowLeft':
      if (row.expanded) setExpanded(row.node.id, false);
      else if (row.depth > 0) focusRow(row.parentId);
      break;
    case 'Home':
      focusRow(rows.value[0]?.node.id);
      break;
    case 'End':
      focusRow(rows.value[rows.value.length - 1]?.node.id);
      break;
    case 'Enter':
    case ' ':
      select(row);
      break;
    default:
      return;
  }
  event.preventDefault();
  event.stopPropagation();
}
</script>

<template>
  <ul ref="list" role="tree" :aria-label="label">
    <li v-for="row in rows" :key="row.node.id" role="none" :class="row.depth === 0 ? 'mt-1 first:mt-0' : ''">
      <div
        role="treeitem"
        :data-tree-id="row.node.id"
        :aria-level="row.depth + 1"
        :aria-selected="row.node.id === selectedId"
        :aria-expanded="row.hasChildren ? row.expanded : undefined"
        :aria-disabled="reasonFor(row.node.id) ? 'true' : undefined"
        :tabindex="row.node.id === tabStopId ? 0 : -1"
        :title="rowTitle(row)"
        class="flex h-8 items-center gap-1 rounded-md pr-2 text-[13px] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand"
        :class="[
          reasonFor(row.node.id) ? 'cursor-not-allowed text-subtle' : 'cursor-pointer',
          row.node.id === dropTargetId
            ? 'bg-brand-tint-200 text-brand ring-2 ring-inset ring-brand-accent'
            : row.node.id === selectedId
              ? 'bg-brand-tint-200 font-medium text-brand'
              : reasonFor(row.node.id)
                ? ''
                : 'text-ink hover:bg-brand-tint',
          row.depth === 0 && row.node.id !== selectedId ? 'font-medium' : '',
        ]"
        :style="{ paddingLeft: `${4 + row.depth * 16}px` }"
        @click="select(row)"
        @keydown="onKeydown($event, row)"
        @contextmenu.prevent="emit('menu', row.node.id, $event)"
        @dragover="emit('row-dragover', row.node.id, $event)"
        @dragleave="emit('row-dragleave', row.node.id)"
        @drop="emit('row-drop', row.node.id, $event)"
      >
        <button
          v-if="row.hasChildren"
          type="button"
          tabindex="-1"
          class="flex h-5 w-5 flex-shrink-0 items-center justify-center rounded text-muted hover:bg-white/70 hover:text-ink"
          :aria-label="`${row.expanded ? 'Collapse' : 'Expand'} ${row.node.name}`"
          @click.stop="setExpanded(row.node.id, !row.expanded)"
        >
          <svg
            viewBox="0 0 24 24"
            class="h-3 w-3 transition-transform"
            :class="row.expanded ? 'rotate-90' : ''"
            fill="none"
            stroke="currentColor"
            stroke-width="2.5"
            aria-hidden="true"
          >
            <path d="M9 6l6 6-6 6" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </button>
        <span v-else class="w-5 flex-shrink-0"></span>

        <LibraryIcon
          :kind="iconKind(row.node)"
          class="h-4 w-4"
          :class="
            reasonFor(row.node.id)
              ? 'text-subtle'
              : iconKind(row.node) === 'folder'
                ? 'text-brand-accent'
                : 'text-muted'
          "
        />
        <span class="ml-1 min-w-0 flex-1 truncate">{{ row.node.name }}</span>
        <LibraryIcon
          v-if="row.node.restricted && row.depth > 0"
          kind="private"
          class="h-3 w-3 text-subtle"
        />
      </div>
    </li>
  </ul>
</template>
