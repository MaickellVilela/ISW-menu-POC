<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import LibraryAccessDialog from '~/components/library/LibraryAccessDialog.vue';
import LibraryAddVisualDialog from '~/components/library/LibraryAddVisualDialog.vue';
import LibraryDetailsPanel from '~/components/library/LibraryDetailsPanel.vue';
import LibraryDialog from '~/components/library/LibraryDialog.vue';
import LibraryFolderTree from '~/components/library/LibraryFolderTree.vue';
import LibraryIcon from '~/components/library/LibraryIcon.vue';
import LibraryMenu from '~/components/library/LibraryMenu.vue';
import LibraryTransferDialog from '~/components/library/LibraryTransferDialog.vue';
import {
  LEVEL_LABEL,
  LIBRARY_USERS,
  accessSummary,
  atLeast,
  levelOf,
  privateRootId,
  userName,
  visibleNodes,
  type AccessSummary,
  type Grant,
  type GrantLevel,
} from '~/composables/libraryAccess';
import {
  createMenuEntries,
  menuEntriesFor,
  type LibraryCommand,
  type LibraryMenuEntry,
} from '~/composables/libraryMenu';
import {
  ITEM_KINDS,
  KIND_LABEL,
  KIND_PLURAL_LABEL,
  SHARED_ROOT_ID,
  builtOnOf,
  checkCreate,
  checkDelete,
  checkRename,
  childrenOf,
  compareNodes,
  dependentsOf,
  dropActionFor,
  findNode,
  isRoot,
  pathTo,
  privateDependencies,
  scopeOf,
  subtreeIds,
  subtypeOf,
  topLevelIds,
  useLibrary,
  validateName,
  type LibraryItemKind,
  type LibraryNode,
  type TransferAction,
} from '~/composables/useLibrary';

const route = useRoute();
const router = useRouter();
const library = useLibrary();
const nodes = library.nodes;

// --- Who is looking ---

/** The person the Library is shown for. Switching it is a prototype control. */
const viewerId = library.currentUserId;
/** What that person can see. The rules always run on the whole tree. */
const visible = computed(() => visibleNodes(nodes.value, viewerId.value));
const homeId = computed(() => privateRootId(viewerId.value));

function canSee(id: string): boolean {
  return levelOf(nodes.value, id, viewerId.value) != null;
}

// --- Selection ---

const selectedIds = ref<string[]>([]);
/** Where a Shift-click range starts. */
const anchorId = ref<string | null>(null);
/** The row the arrow keys move from. */
const cursorId = ref<string | null>(null);
const selectedSet = computed(() => new Set(selectedIds.value));

function clearSelection(): void {
  selectedIds.value = [];
  anchorId.value = null;
  cursorId.value = null;
}

function selectOnly(id: string): void {
  selectedIds.value = [id];
  anchorId.value = id;
  cursorId.value = id;
}

function toggleSelected(id: string): void {
  selectedIds.value = selectedSet.value.has(id)
    ? selectedIds.value.filter((entry) => entry !== id)
    : [...selectedIds.value, id];
  anchorId.value = id;
  cursorId.value = id;
}

// --- Where we are ---

const currentFolderId = computed(() => {
  const requested = typeof route.query.folder === 'string' ? route.query.folder : null;
  const node = findNode(visible.value, requested);
  return node?.kind === 'folder' ? node.id : homeId.value;
});
const currentFolder = computed(() => findNode(nodes.value, currentFolderId.value));
const currentScope = computed(() => scopeOf(nodes.value, currentFolderId.value));
const currentLevel = computed(() => levelOf(nodes.value, currentFolderId.value, viewerId.value));
const trail = computed(() => pathTo(nodes.value, currentFolderId.value));

const search = ref('');
const searchTerm = computed(() => search.value.trim().toLowerCase());
const isSearching = computed(() => searchTerm.value.length > 0);

const expandedIds = ref<string[]>([homeId.value, SHARED_ROOT_ID]);

function expand(ids: string[]): void {
  expandedIds.value = [...new Set([...expandedIds.value, ...ids])];
}

function folderQuery(id: string): Record<string, string> {
  return id === homeId.value ? {} : { folder: id };
}

/** Opening a folder is a history entry, so the browser's Back works like a file manager's. */
function openFolder(id: string): void {
  search.value = '';
  clearSelection();
  if (id !== currentFolderId.value) router.push({ query: folderQuery(id) });
}

watch(
  currentFolderId,
  (id) => {
    expand(pathTo(nodes.value, id).slice(0, -1).map((node) => node.id));
    clearSelection();
  },
  { immediate: true },
);

// --- What is listed ---

type SortKey = 'name' | 'kind' | 'owner' | 'modifiedAt';
type QuickFilter = 'favorites' | 'mine';
type ColumnKey = 'name' | 'kind' | 'location' | 'builtOn' | 'tags' | 'owner' | 'modifiedAt' | 'access';
type OptionalColumn = Exclude<ColumnKey, 'name' | 'kind'>;

const kindFilter = ref<LibraryItemKind | null>(null);
const quickFilter = ref<QuickFilter | null>(null);
/** Newest first, as the product's lists open. Folders stay on top. */
const sortKey = ref<SortKey>('modifiedAt');
const sortAscending = ref(false);

const filterOptions: { value: LibraryItemKind | null; label: string }[] = [
  { value: null, label: 'All' },
  ...ITEM_KINDS.map((kind) => ({ value: kind, label: KIND_PLURAL_LABEL[kind] })),
];

/** The product's fast filters. "Shared with Me" is what the Shared tree is for. */
const quickFilterOptions: { value: QuickFilter; label: string }[] = [
  { value: 'favorites', label: 'Favorites' },
  { value: 'mine', label: 'My items' },
];

const favoriteIds = library.favoriteIds;

/** The kinds the product lets you mark as a favorite. */
function canStar(node: LibraryNode): boolean {
  return node.kind === 'data-source' || node.kind === 'visual' || node.kind === 'dashboard';
}

function typeLabel(node: LibraryNode): string {
  const subtype = subtypeOf(node);
  return subtype ? `${KIND_LABEL[node.kind]} · ${subtype}` : KIND_LABEL[node.kind];
}

function ownerLabel(node: LibraryNode): string {
  return node.owner === viewerId.value ? 'You' : userName(node.owner);
}

const dateFormat = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});

function formatDate(iso: string): string {
  return dateFormat.format(new Date(iso));
}

function locationOf(folderId: string | null): string {
  return folderId ? pathTo(nodes.value, folderId).map((node) => node.name).join(' / ') : '';
}

/**
 * The data behind an item, as the product's Data Source and Connection
 * columns name it. A connection shows how many data sources use it instead.
 * Content the person has no access to is counted, never named.
 */
function builtOnLabel(node: LibraryNode): string {
  if (node.kind === 'folder') return '';
  if (node.kind === 'connection') {
    const count = dependentsOf(nodes.value, node.id).length;
    return count === 0 ? 'Not in use' : `Used by ${count} data ${count === 1 ? 'source' : 'sources'}`;
  }
  const all = builtOnOf(nodes.value, node);
  const names = all.filter((entry) => canSee(entry.id)).map((entry) => entry.name);
  const hidden = all.length - names.length;
  if (hidden > 0) names.push(`${hidden} you can't see`);
  return names.join(', ');
}

const rows = computed<LibraryNode[]>(() => {
  let list = isSearching.value
    ? visible.value.filter((node) => !isRoot(node) && node.name.toLowerCase().includes(searchTerm.value))
    : childrenOf(visible.value, currentFolderId.value);
  if (kindFilter.value) list = list.filter((node) => node.kind === kindFilter.value);
  if (quickFilter.value === 'favorites') list = list.filter((node) => favoriteIds.value.has(node.id));
  if (quickFilter.value === 'mine') list = list.filter((node) => node.owner === viewerId.value);

  const direction = sortAscending.value ? 1 : -1;
  return [...list].sort((a, b) => {
    if ((a.kind === 'folder') !== (b.kind === 'folder')) return a.kind === 'folder' ? -1 : 1;
    let result = 0;
    if (sortKey.value === 'kind') result = typeLabel(a).localeCompare(typeLabel(b));
    else if (sortKey.value === 'owner') result = ownerLabel(a).localeCompare(ownerLabel(b));
    else if (sortKey.value === 'modifiedAt') result = a.modifiedAt.localeCompare(b.modifiedAt);
    return (result || compareNodes(a, b)) * direction;
  });
});

const accessByRow = computed(
  () => new Map(rows.value.map((node) => [node.id, accessSummary(nodes.value, node.id, viewerId.value)])),
);

const NO_ACCESS: AccessSummary = { label: '', detail: '', restricted: false, isPrivate: false };

function accessOf(id: string): AccessSummary {
  return accessByRow.value.get(id) ?? NO_ACCESS;
}

function accessTitle(node: LibraryNode): string {
  const access = accessOf(node.id);
  if (access.isPrivate) return 'Private: only visible to you. Open to share it.';
  const inheritance = access.restricted
    ? 'Restricted: it does not take the access of its folder.'
    : 'It takes the access of its folder.';
  return `${access.detail}\n${inheritance}`;
}

function toggleSort(key: SortKey): void {
  if (sortKey.value === key) {
    sortAscending.value = !sortAscending.value;
    return;
  }
  sortKey.value = key;
  sortAscending.value = key !== 'modifiedAt';
}

function ariaSort(key: SortKey | undefined): 'ascending' | 'descending' | 'none' | undefined {
  if (!key) return undefined;
  if (sortKey.value !== key) return 'none';
  return sortAscending.value ? 'ascending' : 'descending';
}

// --- Columns ---

/** Pixel widths of the columns that can give way. The name takes what is left. */
const COLUMN_WIDTH: Record<OptionalColumn, number> = {
  location: 190,
  access: 172,
  modifiedAt: 188,
  owner: 120,
  builtOn: 184,
  tags: 150,
};
/** The order columns are kept in as the list gets narrower. What is dropped stays in Details. */
const COLUMN_PRIORITY: OptionalColumn[] = ['location', 'access', 'modifiedAt', 'owner', 'builtOn', 'tags'];
const TYPE_WIDTH = 196;
/** Select, favorite, type and the actions button. */
const FIXED_WIDTH = 40 + 32 + TYPE_WIDTH + 48;
const NAME_MIN_WIDTH = 280;

/** Inner width of the list. Measured on the client; the default keeps the server render stable. */
const listWidth = ref(1100);

const shownColumns = computed(() => {
  let room = listWidth.value - FIXED_WIDTH - NAME_MIN_WIDTH;
  const shown = new Set<OptionalColumn>();
  for (const key of COLUMN_PRIORITY) {
    if (key === 'location' && !isSearching.value) continue;
    if (COLUMN_WIDTH[key] > room) break;
    shown.add(key);
    room -= COLUMN_WIDTH[key];
  }
  return shown;
});

interface Column {
  key: ColumnKey;
  label: string;
  width?: number;
  sortKey?: SortKey;
}

const ALL_COLUMNS: Column[] = [
  { key: 'name', label: 'Name', sortKey: 'name' },
  { key: 'kind', label: 'Type', width: TYPE_WIDTH, sortKey: 'kind' },
  { key: 'location', label: 'Location', width: COLUMN_WIDTH.location },
  { key: 'builtOn', label: 'Built on', width: COLUMN_WIDTH.builtOn },
  { key: 'tags', label: 'Tags', width: COLUMN_WIDTH.tags },
  { key: 'owner', label: 'Owner', width: COLUMN_WIDTH.owner, sortKey: 'owner' },
  { key: 'modifiedAt', label: 'Modified', width: COLUMN_WIDTH.modifiedAt, sortKey: 'modifiedAt' },
  { key: 'access', label: 'Access', width: COLUMN_WIDTH.access },
];

const columns = computed(() =>
  ALL_COLUMNS.filter(
    (column) => column.key === 'name' || column.key === 'kind' || shownColumns.value.has(column.key),
  ),
);

const allSelected = computed(
  () => rows.value.length > 0 && rows.value.every((node) => selectedSet.value.has(node.id)),
);
const someSelected = computed(() => selectedIds.value.length > 0 && !allSelected.value);

function toggleAll(): void {
  if (allSelected.value) clearSelection();
  else selectedIds.value = rows.value.map((node) => node.id);
}

function selectRange(toId: string): void {
  const ids = rows.value.map((node) => node.id);
  const from = ids.indexOf(anchorId.value ?? toId);
  const to = ids.indexOf(toId);
  if (from === -1 || to === -1) {
    selectOnly(toId);
    return;
  }
  selectedIds.value = ids.slice(Math.min(from, to), Math.max(from, to) + 1);
  cursorId.value = toId;
}

/** A selection only ever holds rows that are still listed. */
watch(rows, (list) => {
  const listed = new Set(list.map((node) => node.id));
  if (selectedIds.value.some((id) => !listed.has(id))) {
    selectedIds.value = selectedIds.value.filter((id) => listed.has(id));
  }
});

function onRowClick(node: LibraryNode, event: MouseEvent): void {
  if (event.shiftKey) selectRange(node.id);
  else if (event.metaKey || event.ctrlKey) toggleSelected(node.id);
  else selectOnly(node.id);
}

/** The list takes focus back after a menu or dialog, so its shortcuts keep working. */
const listEl = ref<HTMLElement | null>(null);

function focusList(): void {
  nextTick(() => listEl.value?.focus({ preventScroll: true }));
}

let resizeObserver: ResizeObserver | undefined;

onMounted(() => {
  if (!listEl.value) return;
  resizeObserver = new ResizeObserver(([entry]) => {
    if (entry) listWidth.value = entry.contentRect.width;
  });
  resizeObserver.observe(listEl.value);
});

// --- Feedback ---

const toast = ref<{ message: string; canUndo: boolean } | null>(null);
let toastTimer: ReturnType<typeof setTimeout> | undefined;

function showToast(message: string, canUndo = false): void {
  clearTimeout(toastTimer);
  toast.value = { message, canUndo };
  toastTimer = setTimeout(() => {
    toast.value = null;
  }, 7000);
}

function undoLast(): void {
  if (!library.undo()) return;
  clearSelection();
  showToast('Undone');
}

onBeforeUnmount(() => {
  clearTimeout(toastTimer);
  resizeObserver?.disconnect();
});

function describe(ids: string[]): string {
  const targets = topLevelIds(nodes.value, ids)
    .map((id) => findNode(nodes.value, id))
    .filter((node): node is LibraryNode => node != null);
  return targets.length === 1 ? `"${targets[0].name}"` : `${targets.length} items`;
}

// --- Opening, creating, renaming ---

function openNode(node: LibraryNode): void {
  if (node.kind === 'folder') {
    openFolder(node.id);
  } else if (node.kind === 'data-source') {
    navigateTo('/data-sources');
  } else {
    showToast(`Opening a ${KIND_LABEL[node.kind].toLowerCase()} is not part of this prototype yet.`);
  }
}

const nameDialog = ref<{ mode: 'new-folder' | 'rename'; targetId: string; value: string } | null>(null);
const nameError = computed(() => (nameDialog.value ? validateName(nameDialog.value.value) : null));

const newFolderVerdict = computed(() => checkCreate(nodes.value, currentFolderId.value, 'folder', viewerId.value));

function startNewFolder(parentId: string): void {
  const verdict = checkCreate(nodes.value, parentId, 'folder', viewerId.value);
  if (!verdict.ok) {
    showToast(verdict.reason ?? 'A folder can\'t be created here.');
    return;
  }
  nameDialog.value = { mode: 'new-folder', targetId: parentId, value: 'Untitled folder' };
}

function startRename(node: LibraryNode): void {
  const verdict = checkRename(nodes.value, node.id, viewerId.value);
  if (!verdict.ok) {
    if (verdict.reason) showToast(verdict.reason);
    return;
  }
  nameDialog.value = { mode: 'rename', targetId: node.id, value: node.name };
}

function revealInList(id: string): void {
  search.value = '';
  kindFilter.value = null;
  quickFilter.value = null;
  nextTick(() => {
    selectOnly(id);
    document.querySelector(`[data-row-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'nearest' });
    focusList();
  });
}

/** Goes to the folder an item is in and selects it there. */
async function revealNode(id: string): Promise<void> {
  const node = findNode(visible.value, id);
  if (!node?.parentId) return;
  search.value = '';
  if (node.parentId !== currentFolderId.value) await router.push({ query: folderQuery(node.parentId) });
  revealInList(id);
}

function submitName(): void {
  const dialog = nameDialog.value;
  if (!dialog || nameError.value) return;
  nameDialog.value = null;

  if (dialog.mode === 'rename') {
    library.rename(dialog.targetId, dialog.value);
    focusList();
    return;
  }

  const id = library.createFolder(dialog.targetId, dialog.value);
  expand([dialog.targetId]);
  if (dialog.targetId === currentFolderId.value) revealInList(id);
  if (dialog.targetId === SHARED_ROOT_ID) {
    showToast('Folder created. Only you can see it until you add people in "Manage access".', true);
  } else if (dialog.targetId !== currentFolderId.value) {
    showToast(`Folder created in ${locationOf(dialog.targetId)}`, true);
  }
}

function createItem(kind: LibraryItemKind): void {
  const verdict = checkCreate(nodes.value, currentFolderId.value, kind, viewerId.value);
  if (!verdict.ok) {
    if (verdict.reason) showToast(verdict.reason);
    return;
  }
  // A visual starts from a data source, as in the product: pick it first.
  if (kind === 'visual') {
    addVisual.value = { folderId: currentFolderId.value };
    return;
  }
  const id = library.createItem(currentFolderId.value, kind);
  revealInList(id);
  showToast(`${KIND_LABEL[kind]} created in ${locationOf(currentFolderId.value)}`, true);
}

/** The "Add Visualization" flow: where the new visual goes while its data source is picked. */
const addVisual = ref<{ folderId: string } | null>(null);

function closeAddVisual(): void {
  addVisual.value = null;
  focusList();
}

function onAddVisualConfirm(choice: { sourceId: string; visualType: string }): void {
  const folderId = addVisual.value?.folderId;
  addVisual.value = null;
  if (!folderId) return;
  const source = findNode(nodes.value, choice.sourceId);
  const id = library.createItem(folderId, 'visual', { builtOn: [choice.sourceId], visualType: choice.visualType });
  revealInList(id);
  showToast(`Visual created in ${locationOf(folderId)}, built on "${source?.name ?? ''}"`, true);
}

// --- Moving, copying, sharing ---

const transfer = ref<{
  mode: TransferAction | 'share';
  ids: string[];
  initialTargetId: string | null;
} | null>(null);

/** Opens the destination in the tree when a folder has just landed in it. */
function revealFolders(ids: string[], targetId: string): void {
  if (ids.some((id) => findNode(nodes.value, id)?.kind === 'folder')) expand([targetId]);
}

/** Says how much came along because shared content can't be built on Private content. */
function alongNote(ids: string[], targetId: string): string {
  if (scopeOf(nodes.value, targetId) !== 'shared') return '';
  const count = privateDependencies(nodes.value, ids).length;
  return count > 0 ? `, with ${count} ${count === 1 ? 'item' : 'items'} it is built on,` : '';
}

function performMove(ids: string[], targetId: string, grants: Grant[] | null = null): void {
  const label = describe(ids);
  const along = alongNote(ids, targetId);
  if (!library.move(ids, targetId, { grants })) return;
  revealFolders(ids, targetId);
  clearSelection();
  showToast(`Moved ${label}${along} to ${locationOf(targetId)}`, true);
}

function performCopy(ids: string[], targetId: string, grants: Grant[] | null = null): void {
  const label = describe(ids);
  const along = alongNote(ids, targetId);
  const created = library.copy(ids, targetId, { grants });
  if (created.length === 0) return;
  revealFolders(created, targetId);
  if (targetId === currentFolderId.value && !isSearching.value) {
    nextTick(() => {
      selectedIds.value = created;
      anchorId.value = created[0];
      cursorId.value = created[0];
    });
  } else {
    clearSelection();
  }
  showToast(`Copied ${label}${along} to ${locationOf(targetId)}`, true);
}

function onTransferConfirm(payload: { targetId: string; action: TransferAction; grants: Grant[] | null }): void {
  const ids = transfer.value?.ids ?? [];
  transfer.value = null;
  if (payload.action === 'move') performMove(ids, payload.targetId, payload.grants);
  else performCopy(ids, payload.targetId, payload.grants);
  focusList();
}

// --- Access ---

const accessId = ref<string | null>(null);

function openAccess(id: string): void {
  accessId.value = id;
}

function closeAccess(): void {
  accessId.value = null;
  focusList();
}

function onAccessSave(grants: Grant[], restricted: boolean): void {
  const node = findNode(nodes.value, accessId.value);
  accessId.value = null;
  if (!node) return;
  library.setAccess(node.id, grants, restricted);
  showToast(`Access to "${node.name}" updated`, true);
  focusList();
}

function onAccessTransfer(userId: string, keepAs: GrantLevel): void {
  const node = findNode(nodes.value, accessId.value);
  accessId.value = null;
  if (!node) return;
  library.transferOwnership(node.id, userId, keepAs);
  showToast(`"${node.name}" now belongs to ${userName(userId)}`, true);
  focusList();
}

function onAccessShare(): void {
  const id = accessId.value;
  accessId.value = null;
  if (id) transfer.value = { mode: 'share', ids: [id], initialTargetId: null };
}

function onAccessOpenFolder(id: string): void {
  accessId.value = null;
  openFolder(id);
}

// --- Details ---

const detailsId = ref<string | null>(null);

/** While the panel is open it follows the selection, as in a file manager. */
watch(selectedIds, (ids) => {
  if (detailsId.value && ids.length === 1) detailsId.value = ids[0];
});

watch(visible, (list) => {
  if (detailsId.value && !list.some((node) => node.id === detailsId.value)) detailsId.value = null;
});

// --- Deleting ---

const pendingDelete = ref<string[] | null>(null);

/** The product refuses these outright, so the reason is given instead of a confirmation. */
function requestDelete(ids: string[]): void {
  if (ids.length === 0) return;
  const verdict = checkDelete(nodes.value, ids, viewerId.value);
  if (!verdict.ok) {
    if (verdict.reason) showToast(verdict.reason);
    return;
  }
  pendingDelete.value = ids;
}

const deleteSummary = computed(() => {
  const ids = pendingDelete.value ?? [];
  const top = topLevelIds(nodes.value, ids);
  const single = top.length === 1 ? findNode(nodes.value, top[0]) : undefined;
  const shared = top.some((id) => scopeOf(nodes.value, id) === 'shared');

  let body: string;
  if (single) {
    body = `This ${single.kind === 'folder' ? 'empty folder' : KIND_LABEL[single.kind].toLowerCase()} will be deleted.`;
  } else {
    body = `These ${subtreeIds(nodes.value, top).size} items will be deleted.`;
  }
  if (shared) body += ` Everyone with access will no longer see ${single ? 'it' : 'them'}.`;

  return { title: `Delete ${describe(ids)}?`, body };
});

function confirmDelete(): void {
  const ids = pendingDelete.value;
  pendingDelete.value = null;
  if (!ids?.length) return;

  const label = describe(ids);
  // When the open folder goes too, step out to its surviving parent.
  const doomed = trail.value.find((node) => ids.includes(node.id));
  if (!library.remove(ids)) return;
  clearSelection();
  if (doomed?.parentId) router.replace({ query: folderQuery(doomed.parentId) });
  showToast(`Deleted ${label}`, true);
  focusList();
}

// --- Menus and commands ---

const menu = ref<{ x: number; y: number; ids: string[]; entries: LibraryMenuEntry[]; label: string } | null>(null);

function runCommand(command: LibraryCommand, ids: string[]): void {
  const first = findNode(nodes.value, ids[0]);
  if (command.startsWith('create:')) {
    createItem(command.slice('create:'.length) as LibraryItemKind);
    return;
  }
  switch (command) {
    case 'open':
      if (first) openNode(first);
      break;
    case 'new-folder':
      startNewFolder(first?.kind === 'folder' ? first.id : currentFolderId.value);
      break;
    case 'rename':
      if (first) startRename(first);
      break;
    case 'share':
    case 'move':
      if (ids.length) transfer.value = { mode: command, ids, initialTargetId: null };
      break;
    case 'copy':
      // Starts on the folder the item is in, so "Copy here" duplicates it in place.
      if (ids.length) transfer.value = { mode: 'copy', ids, initialTargetId: first?.parentId ?? null };
      break;
    case 'access':
      if (first) openAccess(first.id);
      break;
    case 'details':
      if (first) detailsId.value = first.id;
      break;
    case 'delete':
      requestDelete(ids);
      break;
  }
}

function onMenuSelect(command: LibraryCommand): void {
  const ids = menu.value?.ids ?? [];
  menu.value = null;
  runCommand(command, ids);
}

function openRowMenu(node: LibraryNode, event: MouseEvent): void {
  if (!selectedSet.value.has(node.id)) selectOnly(node.id);
  const ids = [...selectedIds.value];
  menu.value = {
    x: event.clientX,
    y: event.clientY,
    ids,
    entries: menuEntriesFor(nodes.value, ids, viewerId.value),
    label: `Actions for ${describe(ids)}`,
  };
}

function openRowMenuFromButton(node: LibraryNode, event: MouseEvent): void {
  if (!selectedSet.value.has(node.id)) selectOnly(node.id);
  const ids = [...selectedIds.value];
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
  menu.value = {
    x: rect.right - 184,
    y: rect.bottom + 4,
    ids,
    entries: menuEntriesFor(nodes.value, ids, viewerId.value),
    label: `Actions for ${describe(ids)}`,
  };
}

function openTreeMenu(id: string, event: MouseEvent): void {
  const node = findNode(nodes.value, id);
  menu.value = {
    x: event.clientX,
    y: event.clientY,
    ids: [id],
    // The list's shortcuts do not apply to the tree, so the hints are left out.
    entries: menuEntriesFor(nodes.value, [id], viewerId.value, { newFolderInside: true }).map(
      ({ shortcut: _shortcut, ...entry }) => entry,
    ),
    label: `Actions for ${node?.name ?? 'folder'}`,
  };
}

function openBackgroundMenu(event: MouseEvent): void {
  clearSelection();
  menu.value = {
    x: event.clientX,
    y: event.clientY,
    ids: [],
    entries: menuEntriesFor(nodes.value, [], viewerId.value, { folderId: currentFolderId.value }),
    label: 'Folder actions',
  };
}

function openCreateMenu(event: MouseEvent): void {
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
  menu.value = {
    x: rect.right - 184,
    y: rect.bottom + 4,
    ids: [],
    entries: createMenuEntries(nodes.value, currentFolderId.value, viewerId.value),
    label: 'Create',
  };
}

const BAR_COMMANDS: LibraryCommand[] = ['share', 'move', 'copy', 'access', 'details', 'delete'];

/** The bar that replaces the filters while something is selected. */
const selectionActions = computed(() =>
  menuEntriesFor(nodes.value, selectedIds.value, viewerId.value)
    .filter((entry) => BAR_COMMANDS.includes(entry.command))
    .map((entry) => ({ ...entry, label: entry.label.replace(/ to…$|…$/, '') })),
);

/** What the person's access does not allow stays in the bar and says why. */
function runBarAction(entry: LibraryMenuEntry): void {
  if (entry.disabled) {
    showToast(entry.reason ?? 'Not available for this selection.');
    return;
  }
  runCommand(entry.command, [...selectedIds.value]);
}

// --- Drag and drop ---

const draggingIds = ref<string[]>([]);
const dropTargetId = ref<string | null>(null);

function onDragStart(node: LibraryNode, event: DragEvent): void {
  if (!selectedSet.value.has(node.id)) selectOnly(node.id);
  draggingIds.value = [...selectedIds.value];
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'copyMove';
    event.dataTransfer.setData('text/plain', describe(draggingIds.value));
  }
}

function onDragEnd(): void {
  draggingIds.value = [];
  dropTargetId.value = null;
}

function onDragOverFolder(targetId: string, event: DragEvent): void {
  if (draggingIds.value.length === 0) return;
  const action = dropActionFor(nodes.value, draggingIds.value, targetId, viewerId.value);
  if (!action) {
    if (dropTargetId.value === targetId) dropTargetId.value = null;
    return;
  }
  event.preventDefault();
  if (event.dataTransfer) event.dataTransfer.dropEffect = action === 'copy' ? 'copy' : 'move';
  dropTargetId.value = targetId;
}

function onDragLeaveFolder(targetId: string): void {
  if (dropTargetId.value === targetId) dropTargetId.value = null;
}

function onDropOnFolder(targetId: string, event: DragEvent): void {
  const ids = [...draggingIds.value];
  const action = dropActionFor(nodes.value, ids, targetId, viewerId.value);
  onDragEnd();
  if (!action) return;
  event.preventDefault();
  if (action === 'share') transfer.value = { mode: 'share', ids, initialTargetId: targetId };
  else if (action === 'move') performMove(ids, targetId);
  else performCopy(ids, targetId);
}

// --- Keyboard ---

function stepSelection(offset: number, extend: boolean): void {
  const ids = rows.value.map((node) => node.id);
  if (ids.length === 0) return;
  const index = cursorId.value ? ids.indexOf(cursorId.value) : -1;
  const next = index === -1 ? (offset > 0 ? 0 : ids.length - 1) : Math.max(0, Math.min(ids.length - 1, index + offset));
  if (extend && anchorId.value) selectRange(ids[next]);
  else selectOnly(ids[next]);
  nextTick(() => {
    document.querySelector(`[data-row-id="${CSS.escape(ids[next])}"]`)?.scrollIntoView({ block: 'nearest' });
  });
}

function onListKeydown(event: KeyboardEvent): void {
  const inControl = (event.target as HTMLElement).closest('button, input, select, a') != null;

  if (event.key === 'Escape') {
    clearSelection();
    return;
  }
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'a') {
    event.preventDefault();
    selectedIds.value = rows.value.map((node) => node.id);
    return;
  }
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    stepSelection(event.key === 'ArrowDown' ? 1 : -1, event.shiftKey);
    return;
  }
  if (inControl) return;

  const single = selectedIds.value.length === 1 ? findNode(nodes.value, selectedIds.value[0]) : undefined;
  if (event.key === 'Enter' && single) {
    event.preventDefault();
    openNode(single);
  } else if (event.key === 'F2' && single) {
    event.preventDefault();
    startRename(single);
  } else if ((event.key === 'Delete' || event.key === 'Backspace') && selectedIds.value.length > 0) {
    event.preventDefault();
    requestDelete([...selectedIds.value]);
  }
}

// --- The prototype's person switch ---

function switchViewer(id: string): void {
  if (id === viewerId.value) return;
  viewerId.value = id;
  search.value = '';
  kindFilter.value = null;
  quickFilter.value = null;
  menu.value = null;
  transfer.value = null;
  accessId.value = null;
  addVisual.value = null;
  detailsId.value = null;
  pendingDelete.value = null;
  nameDialog.value = null;
  clearTimeout(toastTimer);
  toast.value = null;
  expandedIds.value = [privateRootId(id), SHARED_ROOT_ID];
  clearSelection();
  router.replace({ query: {} });
}

// --- Notes and empty states ---

/** What the open folder means for who sees its content. */
const scopeNote = computed(() => {
  if (currentScope.value === 'private') return 'Only visible to you. To share, move or copy to Shared.';
  if (currentFolder.value && isRoot(currentFolder.value)) {
    return 'The shared folders you have access to. Access is set on each folder.';
  }
  return currentFolder.value?.restricted
    ? 'Restricted: this folder does not take the access of the folder above it.'
    : 'This folder takes the access of the folder above it, plus what is added here.';
});

const canManageCurrent = computed(() => atLeast(currentLevel.value, 'manager'));
const showsFolderAccess = computed(
  () => currentScope.value === 'shared' && currentFolder.value != null && !isRoot(currentFolder.value),
);

const emptyState = computed(() => {
  if (isSearching.value) {
    return { title: 'No results', hint: `Nothing you have access to matches "${search.value.trim()}".` };
  }
  if (quickFilter.value) {
    return {
      title: quickFilter.value === 'favorites' ? 'No favorites in this folder' : 'Nothing of yours in this folder',
      hint: 'Clear the filter to see everything in this folder.',
    };
  }
  if (kindFilter.value) {
    return {
      title: `No ${KIND_PLURAL_LABEL[kindFilter.value].toLowerCase()} in this folder`,
      hint: 'Clear the filter to see everything in this folder.',
    };
  }
  if (currentFolderId.value === SHARED_ROOT_ID) {
    return {
      title: 'No shared folders yet',
      hint: 'Folders appear here when someone gives you access to them, or when you create one.',
    };
  }
  if (currentScope.value === 'shared' && !atLeast(currentLevel.value, 'editor')) {
    return {
      title: 'No content in this folder',
      hint: "There's nothing here yet. Ask the folder's owner to add content.",
    };
  }
  return {
    title: 'No content in this folder',
    hint: "There's nothing here yet. Add an item to start organizing your files.",
  };
});

function rowClass(node: LibraryNode): string {
  if (node.id === dropTargetId.value) return 'bg-brand-tint-200 outline outline-2 -outline-offset-2 outline-brand-accent';
  if (draggingIds.value.includes(node.id)) return 'bg-brand-tint-200 opacity-50';
  if (selectedSet.value.has(node.id)) return 'bg-brand-tint-200';
  return 'hover:bg-[#FAFAFA]';
}
</script>

<template>
  <div class="flex h-full flex-col overflow-hidden bg-white">
    <div class="flex flex-shrink-0 items-end justify-between gap-4 border-b border-line px-6 pb-3 pt-5">
      <h1 class="text-2xl font-semibold text-ink">Library</h1>
      <label
        class="flex min-w-0 items-center gap-1.5 rounded-md border border-dashed border-line py-0.5 pl-2.5 pr-1 text-xs text-muted"
        title="Prototype control. Switch person to see how access changes what the Library shows and allows."
      >
        <span class="whitespace-nowrap">Prototype: viewing as</span>
        <select
          class="h-7 min-w-0 rounded bg-transparent text-xs font-medium text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
          :value="viewerId"
          @change="switchViewer(($event.target as HTMLSelectElement).value)"
        >
          <option v-for="user in LIBRARY_USERS" :key="user.id" :value="user.id">
            {{ user.name }} ({{ user.role }})
          </option>
        </select>
      </label>
    </div>

    <div class="flex min-h-0 flex-1">
      <!-- Folders: Private and Shared -->
      <aside class="flex w-60 flex-shrink-0 flex-col border-r border-line">
        <div class="flex flex-shrink-0 items-center justify-between pb-1 pl-4 pr-2 pt-3">
          <span class="text-[11px] font-medium uppercase tracking-wide text-muted">Folders</span>
          <button
            type="button"
            class="flex h-7 w-7 items-center justify-center rounded-md text-muted transition-colors hover:bg-canvas hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
            :class="newFolderVerdict.ok ? '' : 'cursor-not-allowed opacity-40'"
            :aria-disabled="!newFolderVerdict.ok"
            :title="newFolderVerdict.ok ? `New folder in ${currentFolder?.name}` : newFolderVerdict.reason"
            :aria-label="`New folder in ${currentFolder?.name}`"
            @click="startNewFolder(currentFolderId)"
          >
            <svg viewBox="0 0 24 24" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <path d="M12 5v14M5 12h14" stroke-linecap="round" />
            </svg>
          </button>
        </div>
        <nav class="min-h-0 flex-1 overflow-y-auto px-2 pb-3" aria-label="Library folders">
          <LibraryFolderTree
            v-model:expanded-ids="expandedIds"
            :nodes="visible"
            :root-ids="[homeId, SHARED_ROOT_ID]"
            :selected-id="isSearching ? null : currentFolderId"
            :drop-target-id="dropTargetId"
            label="Library folders"
            @select="openFolder"
            @menu="openTreeMenu"
            @row-dragover="onDragOverFolder"
            @row-dragleave="onDragLeaveFolder"
            @row-drop="onDropOnFolder"
          />
        </nav>
      </aside>

      <section class="flex min-w-0 flex-1 flex-col">
        <!-- Where you are, search, create -->
        <div class="flex flex-shrink-0 items-center gap-3 px-6 pt-3">
          <nav class="flex min-w-0 flex-1 items-center gap-0.5 text-sm" aria-label="Folder path">
            <template v-if="isSearching">
              <span class="px-1.5 py-1 font-semibold text-ink">Search results</span>
              <span class="truncate text-muted">in Private and Shared</span>
            </template>
            <template v-for="(crumb, index) in trail" v-else :key="crumb.id">
              <svg
                v-if="index > 0"
                viewBox="0 0 24 24"
                class="h-3.5 w-3.5 flex-shrink-0 text-subtle"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                aria-hidden="true"
              >
                <path d="M9 6l6 6-6 6" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
              <button
                v-if="index < trail.length - 1"
                type="button"
                class="flex min-w-0 items-center gap-1.5 rounded px-1.5 py-1 text-muted transition-colors hover:bg-brand-tint hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                :class="crumb.id === dropTargetId ? 'bg-brand-tint-200 text-brand ring-2 ring-brand-accent' : ''"
                @click="openFolder(crumb.id)"
                @dragover="onDragOverFolder(crumb.id, $event)"
                @dragleave="onDragLeaveFolder(crumb.id)"
                @drop="onDropOnFolder(crumb.id, $event)"
              >
                <LibraryIcon
                  v-if="index === 0"
                  :kind="crumb.id === SHARED_ROOT_ID ? 'shared' : 'private'"
                  class="h-4 w-4"
                />
                <span class="truncate">{{ crumb.name }}</span>
              </button>
              <span
                v-else
                class="flex min-w-0 items-center gap-1.5 px-1.5 py-1 font-semibold text-ink"
                aria-current="page"
              >
                <LibraryIcon
                  v-if="index === 0"
                  :kind="crumb.id === SHARED_ROOT_ID ? 'shared' : 'private'"
                  class="h-4 w-4"
                />
                <span class="truncate">{{ crumb.name }}</span>
              </span>
              <span
                v-if="index === trail.length - 1 && showsFolderAccess"
                class="ml-1 flex-shrink-0 whitespace-nowrap rounded-full border border-line px-2 py-0.5 text-[11px] font-medium text-muted"
                :title="scopeNote"
              >
                Your access: {{ currentLevel ? LEVEL_LABEL[currentLevel] : 'None' }}
              </span>
            </template>
          </nav>

          <div class="relative w-64 flex-shrink-0">
            <svg
              viewBox="0 0 24 24"
              class="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              aria-hidden="true"
            >
              <circle cx="11" cy="11" r="7" />
              <path d="M20 20l-3.5-3.5" stroke-linecap="round" />
            </svg>
            <input
              v-model="search"
              type="search"
              aria-label="Search the library"
              placeholder="Search the library"
              class="h-9 w-full rounded-md border border-line bg-white pl-8 pr-2 text-sm text-ink outline-none placeholder:text-subtle focus:border-brand"
            />
          </div>

          <button
            type="button"
            class="flex h-9 flex-shrink-0 items-center gap-1.5 rounded-md bg-brand pl-4 pr-3 text-sm font-medium text-white transition-colors hover:bg-brand-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2"
            aria-haspopup="menu"
            @click="openCreateMenu"
          >
            Create
            <svg viewBox="0 0 24 24" class="h-3.5 w-3.5" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <path d="M6 9l6 6 6-6" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
          </button>
        </div>

        <!-- Filters, or the actions for the current selection -->
        <div class="flex h-14 flex-shrink-0 items-center px-6">
          <div
            v-if="selectedIds.length > 0"
            class="flex h-10 min-w-0 flex-1 items-center gap-1 rounded-lg bg-brand-tint-200 px-1.5"
            role="toolbar"
            aria-label="Actions for the selection"
          >
            <button
              type="button"
              class="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-md text-muted hover:bg-white hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
              aria-label="Clear selection"
              @click="clearSelection"
            >
              <svg viewBox="0 0 24 24" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                <path d="M6 6l12 12M18 6L6 18" stroke-linecap="round" />
              </svg>
            </button>
            <span class="mr-2 whitespace-nowrap text-sm font-medium text-ink">
              {{ selectedIds.length }} selected
            </span>
            <button
              v-for="entry in selectionActions"
              :key="entry.command"
              type="button"
              class="h-7 whitespace-nowrap rounded-md px-2.5 text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
              :class="[
                entry.danger ? 'text-danger' : 'text-brand',
                entry.disabled ? 'cursor-not-allowed opacity-40' : 'hover:bg-white',
              ]"
              :aria-disabled="entry.disabled ? 'true' : undefined"
              :title="entry.disabled ? entry.reason : undefined"
              @click="runBarAction(entry)"
            >
              {{ entry.label }}
            </button>
          </div>

          <template v-else>
            <div class="flex flex-shrink-0 items-center gap-1.5" role="group" aria-label="Filter by type">
              <button
                v-for="option in filterOptions"
                :key="option.label"
                type="button"
                class="h-7 whitespace-nowrap rounded-full border px-3 text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-1"
                :class="
                  kindFilter === option.value
                    ? 'border-brand-accent bg-brand-tint-200 text-brand'
                    : 'border-line text-muted hover:bg-brand-tint hover:text-ink'
                "
                :aria-pressed="kindFilter === option.value"
                @click="kindFilter = option.value"
              >
                {{ option.label }}
              </button>
            </div>
            <span class="mx-3 h-5 w-px flex-shrink-0 bg-line" aria-hidden="true" />
            <div class="flex flex-shrink-0 items-center gap-1.5" role="group" aria-label="Quick filters">
              <button
                v-for="option in quickFilterOptions"
                :key="option.value"
                type="button"
                class="flex h-7 items-center gap-1 whitespace-nowrap rounded-full border px-3 text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-1"
                :class="
                  quickFilter === option.value
                    ? 'border-brand-accent bg-brand-tint-200 text-brand'
                    : 'border-line text-muted hover:bg-brand-tint hover:text-ink'
                "
                :aria-pressed="quickFilter === option.value"
                @click="quickFilter = quickFilter === option.value ? null : option.value"
              >
                <LibraryIcon v-if="option.value === 'favorites'" kind="star" class="h-3 w-3" />
                {{ option.label }}
              </button>
            </div>
            <p
              v-if="!isSearching"
              class="ml-auto flex min-w-0 items-center gap-1.5 pl-4 text-xs text-muted"
            >
              <template v-if="!showsFolderAccess">
                <LibraryIcon :kind="currentScope" class="h-3.5 w-3.5" />
                <span class="truncate" :title="scopeNote">{{ scopeNote }}</span>
              </template>
              <button
                v-else
                type="button"
                class="flex-shrink-0 whitespace-nowrap rounded px-1 font-medium text-brand hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                @click="openAccess(currentFolderId)"
              >
                {{ canManageCurrent ? 'Manage access' : 'Who has access' }}
              </button>
            </p>
          </template>
        </div>

        <!-- Contents -->
        <div
          ref="listEl"
          tabindex="0"
          class="min-h-0 flex-1 overflow-auto px-6 pb-6 focus:outline-none"
          aria-label="Folder contents"
          @keydown="onListKeydown"
          @click.self="clearSelection"
          @contextmenu.prevent="openBackgroundMenu"
        >
          <table v-if="rows.length > 0" class="w-full table-fixed border-collapse text-left text-sm">
            <thead class="sticky top-0 z-[1] bg-white">
              <tr class="text-muted [&>th]:shadow-[inset_0_-1px_0_#E2E2E2]">
                <th class="h-10 w-10 px-3">
                  <input
                    type="checkbox"
                    class="h-3.5 w-3.5 align-middle accent-brand"
                    aria-label="Select all"
                    :checked="allSelected"
                    :indeterminate.prop="someSelected"
                    @change="toggleAll"
                  />
                </th>
                <th class="h-10 w-8 px-0"><span class="sr-only">Favorite</span></th>
                <th
                  v-for="column in columns"
                  :key="column.key"
                  class="h-10 whitespace-nowrap px-3 font-medium"
                  :style="column.width ? { width: `${column.width}px` } : undefined"
                  :aria-sort="ariaSort(column.sortKey)"
                >
                  <button
                    v-if="column.sortKey"
                    type="button"
                    class="inline-flex items-center gap-1 rounded hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                    @click="toggleSort(column.sortKey)"
                  >
                    {{ column.label }}
                    <svg
                      viewBox="0 0 24 24"
                      class="h-3 w-3 transition-transform"
                      :class="[
                        sortKey === column.sortKey ? 'opacity-100' : 'opacity-0',
                        sortKey === column.sortKey && !sortAscending ? '' : 'rotate-180',
                      ]"
                      fill="none"
                      stroke="currentColor"
                      stroke-width="2"
                      aria-hidden="true"
                    >
                      <path d="M6 9l6 6 6-6" stroke-linecap="round" stroke-linejoin="round" />
                    </svg>
                  </button>
                  <template v-else>{{ column.label }}</template>
                </th>
                <th class="h-10 w-12 px-2"><span class="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="node in rows"
                :key="node.id"
                :data-row-id="node.id"
                draggable="true"
                class="group h-10 cursor-default select-none border-b border-line transition-colors"
                :class="rowClass(node)"
                :aria-selected="selectedSet.has(node.id)"
                @click="onRowClick(node, $event)"
                @dblclick="openNode(node)"
                @contextmenu.prevent.stop="openRowMenu(node, $event)"
                @dragstart="onDragStart(node, $event)"
                @dragend="onDragEnd"
                @dragover="node.kind === 'folder' && onDragOverFolder(node.id, $event)"
                @dragleave="onDragLeaveFolder(node.id)"
                @drop="node.kind === 'folder' && onDropOnFolder(node.id, $event)"
              >
                <td class="px-3 py-0 align-middle">
                  <input
                    type="checkbox"
                    class="h-3.5 w-3.5 align-middle accent-brand"
                    :aria-label="`Select ${node.name}`"
                    :checked="selectedSet.has(node.id)"
                    @click.stop
                    @dblclick.stop
                    @change="toggleSelected(node.id)"
                  />
                </td>
                <td class="px-0 py-0 align-middle">
                  <button
                    v-if="canStar(node)"
                    type="button"
                    class="flex h-7 w-7 items-center justify-center rounded transition-colors hover:bg-white focus:opacity-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand group-hover:opacity-100"
                    :class="favoriteIds.has(node.id) ? 'text-brand-accent opacity-100' : 'text-subtle opacity-0'"
                    :aria-pressed="favoriteIds.has(node.id)"
                    :aria-label="`Favorite ${node.name}`"
                    :title="favoriteIds.has(node.id) ? 'Remove from favorites' : 'Add to favorites'"
                    @click.stop="library.toggleFavorite(node.id)"
                    @dblclick.stop
                  >
                    <LibraryIcon kind="star" class="h-4 w-4" :class="favoriteIds.has(node.id) ? 'fill-current' : ''" />
                  </button>
                </td>
                <td
                  v-for="column in columns"
                  :key="column.key"
                  class="overflow-hidden px-3 py-0 align-middle text-muted"
                >
                  <span v-if="column.key === 'name'" class="flex min-w-0 items-center gap-2.5">
                    <LibraryIcon
                      :kind="node.kind"
                      class="h-[18px] w-[18px]"
                      :class="node.kind === 'folder' ? 'text-brand-accent' : 'text-muted'"
                    />
                    <span class="truncate font-medium text-ink" :title="node.name">{{ node.name }}</span>
                    <button
                      v-if="node.description"
                      type="button"
                      class="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded text-subtle transition-colors hover:bg-white hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                      :title="node.description"
                      :aria-label="`Details of ${node.name}`"
                      @click.stop="detailsId = node.id"
                      @dblclick.stop
                    >
                      <LibraryIcon kind="info" class="h-4 w-4" />
                    </button>
                  </span>
                  <span v-else-if="column.key === 'kind'" class="block truncate" :title="typeLabel(node)">
                    {{ typeLabel(node) }}
                  </span>
                  <span
                    v-else-if="column.key === 'location'"
                    class="block truncate"
                    :title="locationOf(node.parentId)"
                  >
                    {{ locationOf(node.parentId) }}
                  </span>
                  <span v-else-if="column.key === 'builtOn'" class="block truncate" :title="builtOnLabel(node)">
                    {{ builtOnLabel(node) }}
                  </span>
                  <span v-else-if="column.key === 'tags'" class="flex min-w-0 items-center gap-1">
                    <span
                      v-for="tag in (node.tags ?? []).slice(0, 2)"
                      :key="tag"
                      class="truncate rounded-full bg-canvas px-2 py-0.5 text-xs"
                    >
                      {{ tag }}
                    </span>
                    <span
                      v-if="(node.tags?.length ?? 0) > 2"
                      class="flex-shrink-0 text-xs"
                      :title="(node.tags ?? []).slice(2).join(', ')"
                    >
                      +{{ (node.tags?.length ?? 0) - 2 }}
                    </span>
                  </span>
                  <span v-else-if="column.key === 'owner'" class="block truncate">{{ ownerLabel(node) }}</span>
                  <span v-else-if="column.key === 'modifiedAt'" class="block truncate">
                    {{ formatDate(node.modifiedAt) }}
                  </span>
                  <button
                    v-else
                    type="button"
                    class="-mx-1.5 flex max-w-[calc(100%+0.75rem)] items-center gap-1.5 rounded px-1.5 py-1 text-left transition-colors hover:bg-white hover:text-brand focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                    :title="accessTitle(node)"
                    :aria-label="`Access to ${node.name}: ${accessOf(node.id).label}`"
                    @click.stop="openAccess(node.id)"
                    @dblclick.stop
                  >
                    <LibraryIcon
                      v-if="accessOf(node.id).isPrivate || accessOf(node.id).restricted"
                      kind="private"
                      class="h-3.5 w-3.5"
                    />
                    <span class="truncate">{{ accessOf(node.id).label }}</span>
                  </button>
                </td>
                <td class="px-2 py-0 align-middle">
                  <button
                    type="button"
                    class="flex h-7 w-7 items-center justify-center rounded text-muted transition-colors hover:bg-white hover:text-ink focus:opacity-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand group-hover:opacity-100"
                    :class="selectedSet.has(node.id) ? 'opacity-100' : 'opacity-0'"
                    aria-haspopup="menu"
                    :aria-label="`Actions for ${node.name}`"
                    @click.stop="openRowMenuFromButton(node, $event)"
                    @dblclick.stop
                  >
                    <svg viewBox="0 0 24 24" class="h-4 w-4" fill="currentColor" aria-hidden="true">
                      <circle cx="5" cy="12" r="1.5" />
                      <circle cx="12" cy="12" r="1.5" />
                      <circle cx="19" cy="12" r="1.5" />
                    </svg>
                  </button>
                </td>
              </tr>
            </tbody>
          </table>

          <div v-else class="flex flex-col items-center px-6 py-20 text-center">
            <LibraryIcon kind="folder" class="h-10 w-10 text-line" />
            <p class="mt-3 text-sm font-medium text-ink">{{ emptyState.title }}</p>
            <p class="mt-1 max-w-sm text-sm text-muted">{{ emptyState.hint }}</p>
          </div>
        </div>
      </section>

      <LibraryDetailsPanel
        v-if="detailsId"
        :nodes="nodes"
        :node-id="detailsId"
        :user-id="viewerId"
        @close="detailsId = null"
        @reveal="revealNode"
        @access="openAccess"
      />
    </div>

    <LibraryMenu
      v-if="menu"
      :key="`${menu.x}-${menu.y}`"
      :x="menu.x"
      :y="menu.y"
      :entries="menu.entries"
      :label="menu.label"
      @select="onMenuSelect"
      @close="menu = null"
    />

    <LibraryTransferDialog
      v-if="transfer"
      :mode="transfer.mode"
      :nodes="nodes"
      :source-ids="transfer.ids"
      :user-id="viewerId"
      :initial-target-id="transfer.initialTargetId"
      @confirm="onTransferConfirm"
      @cancel="transfer = null"
    />

    <LibraryAddVisualDialog
      v-if="addVisual"
      :nodes="nodes"
      :user-id="viewerId"
      :target-folder-id="addVisual.folderId"
      :favorite-ids="favoriteIds"
      @confirm="onAddVisualConfirm"
      @cancel="closeAddVisual"
    />

    <LibraryAccessDialog
      v-if="accessId"
      :key="accessId"
      :nodes="nodes"
      :node-id="accessId"
      :user-id="viewerId"
      @save="onAccessSave"
      @transfer="onAccessTransfer"
      @share="onAccessShare"
      @open-folder="onAccessOpenFolder"
      @close="closeAccess"
    />

    <LibraryDialog
      v-if="nameDialog"
      :title="nameDialog.mode === 'rename' ? 'Rename' : 'New folder'"
      width-class="max-w-[400px]"
      @close="nameDialog = null"
    >
      <form id="library-name-form" class="mt-3" @submit.prevent="submitName">
        <label class="block text-xs text-muted" for="library-name-input">
          {{ nameDialog.mode === 'rename' ? 'Name' : `Folder in ${locationOf(nameDialog.targetId)}` }}
        </label>
        <input
          id="library-name-input"
          v-model="nameDialog.value"
          data-autofocus
          type="text"
          autocomplete="off"
          class="mt-1.5 h-9 w-full rounded-md border bg-white px-2.5 text-sm text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-1"
          :class="nameError ? 'border-danger' : 'border-line focus:border-brand'"
          :aria-invalid="nameError ? 'true' : 'false'"
          :aria-describedby="nameError ? 'library-name-help' : undefined"
        />
        <p v-if="nameError" id="library-name-help" class="mt-1 text-xs text-danger">{{ nameError }}</p>
        <p
          v-else-if="nameDialog.mode === 'new-folder' && nameDialog.targetId === SHARED_ROOT_ID"
          class="mt-2 text-xs leading-5 text-muted"
        >
          A top-level shared folder starts with only you. Add people from "Manage access" afterwards.
        </p>
      </form>
      <template #footer>
        <button
          type="button"
          class="h-9 rounded-md px-3 text-sm font-medium text-brand transition-colors hover:bg-brand-tint-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2"
          @click="nameDialog = null"
        >
          Cancel
        </button>
        <button
          type="submit"
          form="library-name-form"
          class="h-9 rounded-md bg-brand px-4 text-sm font-medium text-white transition-colors hover:bg-brand-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-brand/40"
          :disabled="nameError != null"
        >
          {{ nameDialog.mode === 'rename' ? 'Rename' : 'Create' }}
        </button>
      </template>
    </LibraryDialog>

    <LibraryDialog
      v-if="pendingDelete"
      :title="deleteSummary.title"
      width-class="max-w-[400px]"
      @close="pendingDelete = null"
    >
      <p class="mt-2 text-sm leading-6 text-muted">{{ deleteSummary.body }}</p>
      <template #footer>
        <button
          type="button"
          data-autofocus
          class="h-9 rounded-md px-3 text-sm font-medium text-brand transition-colors hover:bg-brand-tint-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2"
          @click="pendingDelete = null"
        >
          Cancel
        </button>
        <button
          type="button"
          class="h-9 rounded-md bg-danger px-4 text-sm font-medium text-white transition-opacity hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-danger focus-visible:ring-offset-2"
          @click="confirmDelete"
        >
          Delete
        </button>
      </template>
    </LibraryDialog>

    <Teleport to="body">
      <div
        v-if="toast"
        role="status"
        aria-live="polite"
        class="fixed bottom-6 left-1/2 z-40 flex max-w-[min(32rem,90vw)] -translate-x-1/2 items-center gap-4 rounded-lg bg-ink px-4 py-2.5 text-sm text-white shadow-lg"
      >
        <span class="min-w-0">{{ toast.message }}</span>
        <button
          v-if="toast.canUndo"
          type="button"
          class="flex-shrink-0 rounded font-semibold underline underline-offset-2 hover:no-underline focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
          @click="undoLast"
        >
          Undo
        </button>
      </div>
    </Teleport>
  </div>
</template>
