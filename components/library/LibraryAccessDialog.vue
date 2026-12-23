<script setup lang="ts">
import { computed, nextTick, ref } from 'vue';
import LibraryDialog from '~/components/library/LibraryDialog.vue';
import LibraryIcon from '~/components/library/LibraryIcon.vue';
import LibraryLevelMenu, {
  type LevelMenuAction,
  type LevelMenuOption,
} from '~/components/library/LibraryLevelMenu.vue';
import LibraryPeoplePicker from '~/components/library/LibraryPeoplePicker.vue';
import LibraryPrincipalAvatar from '~/components/library/LibraryPrincipalAvatar.vue';
import {
  LEVEL_LABEL,
  LIBRARY_USERS,
  accessEntries,
  accessSummary,
  atLeast,
  canSeePrincipal,
  coversUser,
  grantLevelsFor,
  hasPrivilege,
  inheritedEntries,
  isFormerNode,
  isPrivateNode,
  levelHint,
  levelOf,
  listedLevelOf,
  memberNames,
  mergeEntries,
  principalDetail,
  principalOf,
  userName,
  type AccessEntry,
  type AccessLevel,
  type Grant,
  type GrantLevel,
  type Principal,
} from '~/composables/libraryAccess';
import {
  KIND_LABEL,
  dataGaps,
  dependentsOf,
  findNode,
  isRoot,
  pathTo,
  subtreeIds,
  type LibraryNode,
} from '~/composables/useLibrary';

/**
 * Who can reach a folder or an item. Everyone appears once, with the level
 * they end up with and where it comes from: added here, or passed down by the
 * folder. A Manager or the owner can change it; everyone else can read it.
 *
 * Changes are kept as a draft and marked on the rows until Save, as the
 * product's permission dialogs do.
 */
const props = defineProps<{
  nodes: LibraryNode[];
  nodeId: string;
  userId: string;
}>();

const emit = defineEmits<{
  save: [grants: Grant[], restricted: boolean];
  transfer: [userId: string, keepAs: GrantLevel];
  share: [];
  'open-folder': [id: string];
  close: [];
}>();

const node = computed(() => findNode(props.nodes, props.nodeId));
const parent = computed(() => findNode(props.nodes, node.value?.parentId));
const isPrivate = computed(() => isPrivateNode(props.nodes, props.nodeId));
/** Kept from someone whose account was deleted: administrators look after it. */
const isFormer = computed(() => isFormerNode(props.nodes, props.nodeId));
/** The levels this kind has: "Data access" on data sources, "Commenter" on dashboards and reports. */
const levels = computed(() => grantLevelsFor(node.value?.kind));
const level = computed(() => levelOf(props.nodes, props.nodeId, props.userId));
const canManage = computed(() => !isPrivate.value && atLeast(level.value, 'manager'));
const canTransfer = computed(
  () => !isPrivate.value && (level.value === 'owner' || hasPrivilege(props.userId, 'administer')),
);
/** True when the person manages through the Administer privilege, not through the list. */
const asAdministrator = computed(
  () => canManage.value && !atLeast(listedLevelOf(props.nodes, props.nodeId, props.userId), 'manager'),
);

const kindLabel = computed(() => (node.value ? KIND_LABEL[node.value.kind] : ''));
const location = computed(() =>
  pathTo(props.nodes, props.nodeId)
    .slice(0, -1)
    .map((entry) => entry.name)
    .join(' / '),
);

function nameOf(principalId: string): string {
  return principalOf(principalId).name;
}

function joinNames(names: string[]): string {
  if (names.length <= 2) return names.join(' and ');
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

// --- The draft ---

const original = {
  grants: (node.value?.grants ?? []).map((grant) => ({ ...grant })),
  restricted: node.value?.restricted === true,
};
const draftGrants = ref<Grant[]>(original.grants.map((grant) => ({ ...grant })));
const draftRestricted = ref(original.restricted);
/** People added in this session, newest first, so they show at the top. */
const addedIds = ref<string[]>([]);
const addLevel = ref<GrantLevel>('viewer');

/** What the folders above pass down: one entry per principal, the strongest. */
const inheritedBest = computed(() => {
  const best = new Map<string, AccessEntry>();
  for (const entry of mergeEntries(inheritedEntries(props.nodes, props.nodeId))) {
    if (entry.principalId !== node.value?.owner) best.set(entry.principalId, entry);
  }
  return best;
});

function sourceName(entry: AccessEntry): string {
  return findNode(props.nodes, entry.fromId)?.name ?? '';
}

/** Everyone's level with the given settings. */
function effective(grants: Grant[], restricted: boolean): Map<string, AccessLevel> {
  const entries: AccessEntry[] = [];
  if (node.value?.owner) entries.push({ principalId: node.value.owner, level: 'owner' });
  entries.push(...grants);
  if (!restricted) entries.push(...inheritedBest.value.values());
  return new Map(mergeEntries(entries).map((entry) => [entry.principalId, entry.level]));
}

const before = effective(original.grants, original.restricted);
const after = computed(() => effective(draftGrants.value, draftRestricted.value));

function fingerprint(grants: Grant[], restricted: boolean): string {
  const sorted = [...grants].sort((a, b) => a.principalId.localeCompare(b.principalId));
  return JSON.stringify([restricted, sorted.map((grant) => [grant.principalId, grant.level])]);
}

const dirty = computed(
  () => fingerprint(draftGrants.value, draftRestricted.value) !== fingerprint(original.grants, original.restricted),
);

// --- The list ---

type RowState = 'same' | 'new' | 'changed' | 'removed';

interface Row {
  principal: Principal;
  isOwner: boolean;
  level: AccessLevel;
  state: RowState;
  was: AccessLevel | null;
  direct: GrantLevel | null;
  /** What the folder gives, when it applies. */
  inherited: AccessEntry | null;
  /** The line under the name. */
  detail: string;
}

const KIND_ORDER = { everyone: 0, group: 1, user: 2 } as const;

/** For a person: a higher level they get through a group or the tenant on the same list. */
function boostFor(principal: Principal, own: AccessLevel): string {
  if (principal.kind !== 'user') return '';
  let best: { level: AccessLevel; via: string } | null = null;
  for (const [id, entryLevel] of after.value) {
    if (id === principal.id || !coversUser([id], principal.id)) continue;
    if (!atLeast(own, entryLevel) && (!best || !atLeast(best.level, entryLevel))) {
      best = { level: entryLevel, via: nameOf(id) };
    }
  }
  return best ? `${LEVEL_LABEL[best.level]} through ${best.via}` : '';
}

/**
 * The product hides the people a person may not see on a list of who has
 * access. Their entries stay as they are, are saved untouched, and are
 * counted here instead of named.
 */
function shows(principalId: string): boolean {
  return principalId === node.value?.owner || canSeePrincipal(principalId, props.userId, canManage.value);
}

const hiddenCount = computed(() => [...after.value.keys()].filter((id) => !shows(id)).length);

const rows = computed<Row[]>(() => {
  const ownerId = node.value?.owner ?? '';
  const direct = new Map(draftGrants.value.map((grant) => [grant.principalId, grant.level]));
  const ids = new Set([...after.value.keys(), ...before.keys()]);

  const list = [...ids].filter(shows).map((id): Row => {
    const principal = principalOf(id);
    const now = after.value.get(id) ?? null;
    const was = before.get(id) ?? null;
    const inherited = draftRestricted.value ? null : (inheritedBest.value.get(id) ?? null);
    const own = direct.get(id) ?? null;

    const parts = [principalDetail(principal)];
    if (now && id !== ownerId) {
      if (inherited && own && !atLeast(inherited.level, own)) {
        parts.push(`${LEVEL_LABEL[inherited.level]} from "${sourceName(inherited)}", raised here`);
      } else if (inherited) {
        parts.push(`From "${sourceName(inherited)}"`);
      }
      parts.push(boostFor(principal, now));
    }

    return {
      principal,
      isOwner: id === ownerId,
      level: now ?? was ?? 'viewer',
      state: !now ? 'removed' : !was ? 'new' : was !== now ? 'changed' : 'same',
      was,
      direct: own,
      inherited,
      detail: parts.filter(Boolean).join(' \u00b7 '),
    };
  });

  const addedRank = (id: string): number => {
    const index = addedIds.value.indexOf(id);
    return index === -1 ? Number.MAX_SAFE_INTEGER : index;
  };
  return list.sort(
    (a, b) =>
      Number(b.isOwner) - Number(a.isOwner) ||
      addedRank(a.principal.id) - addedRank(b.principal.id) ||
      KIND_ORDER[a.principal.kind] - KIND_ORDER[b.principal.kind] ||
      a.principal.name.localeCompare(b.principal.name),
  );
});

const activeCount = computed(() => rows.value.filter((row) => row.state !== 'removed').length);

/** Who cannot be added, with the reason shown in the search results. */
const unavailable = computed(() =>
  Object.fromEntries(
    rows.value.filter((row) => row.state !== 'removed').map((row) => [row.principal.id, LEVEL_LABEL[row.level]]),
  ),
);

function levelOptionsFor(row: Row): LevelMenuOption[] {
  return levels.value.map((entry) => {
    const below = row.inherited != null && !atLeast(entry, row.inherited.level);
    return {
      value: entry,
      label: LEVEL_LABEL[entry],
      hint: levelHint(entry, node.value?.kind),
      disabled: below,
      reason: below && row.inherited ? `"${sourceName(row.inherited)}" already gives ${LEVEL_LABEL[row.inherited.level]}` : undefined,
    };
  });
}

function actionsFor(row: Row): LevelMenuAction[] {
  return row.inherited ? [] : [{ id: 'remove', label: 'Remove access', danger: true }];
}

function noteFor(row: Row): string {
  if (!row.inherited) return '';
  return `${LEVEL_LABEL[row.inherited.level]} comes from "${sourceName(row.inherited)}". To take it away, restrict access below or change that folder.`;
}

const addOptions = computed<LevelMenuOption[]>(() =>
  levels.value.map((entry) => ({ value: entry, label: LEVEL_LABEL[entry], hint: levelHint(entry, node.value?.kind) })),
);

function setDirect(principalId: string, next: GrantLevel | null): void {
  const rest = draftGrants.value.filter((grant) => grant.principalId !== principalId);
  draftGrants.value = next ? [...rest, { principalId, level: next }] : rest;
}

const listEl = ref<HTMLElement | null>(null);
const addEl = ref<HTMLElement | null>(null);

/** A row's control changes when it is removed or brought back; keep the focus on the row. */
function focusRow(principalId: string): void {
  nextTick(() => {
    const row = Array.from(listEl.value?.children ?? []).find(
      (entry) => (entry as HTMLElement).dataset.principal === principalId,
    );
    row?.querySelector<HTMLElement>('button')?.focus();
  });
}

function add(principalId: string): void {
  setDirect(principalId, addLevel.value);
  addedIds.value = [principalId, ...addedIds.value.filter((id) => id !== principalId)];
}

function setLevel(row: Row, next: string): void {
  // Picking what the folder gives anyway drops the entry added here.
  const sameAsFolder = row.inherited != null && row.inherited.level === next;
  setDirect(row.principal.id, sameAsFolder ? null : (next as GrantLevel));
}

function remove(row: Row): void {
  setDirect(row.principal.id, null);
  // Someone added a moment ago simply leaves the list; anyone else stays, marked as removed.
  if (row.was) focusRow(row.principal.id);
  else nextTick(() => addEl.value?.querySelector('input')?.focus());
}

function undoRemove(row: Row): void {
  if (row.was && row.was !== 'owner') setDirect(row.principal.id, row.was);
  focusRow(row.principal.id);
}

// --- Inheritance ---

const inheritsFromRoot = computed(() => parent.value != null && isRoot(parent.value));
/** True right after restricting in this session, to explain the copied list. */
const justRestricted = computed(() => draftRestricted.value && !original.restricted && inheritedBest.value.size > 0);

/**
 * Restricting starts from a copy of what was inherited, as the product does,
 * so nobody loses access until they are removed. Inheriting again drops the
 * entries the folder gives anyway.
 */
function setRestricted(next: boolean): void {
  if (next === draftRestricted.value) return;
  draftRestricted.value = next;
  const own = new Map(draftGrants.value.map((grant) => [grant.principalId, grant]));
  for (const entry of inheritedBest.value.values()) {
    const known = own.get(entry.principalId);
    if (next) {
      if (!known || !atLeast(known.level, entry.level)) {
        own.set(entry.principalId, { principalId: entry.principalId, level: entry.level as GrantLevel });
      }
    } else if (known && atLeast(entry.level, known.level)) {
      own.delete(entry.principalId);
    }
  }
  draftGrants.value = [...own.values()];
}

// --- What the change does ---

const changeCount = computed(
  () =>
    rows.value.filter((row) => row.state !== 'same').length + (draftRestricted.value !== original.restricted ? 1 : 0),
);

const losing = computed(() => rows.value.filter((row) => row.state === 'removed').map((row) => row.principal.name));

/** The person's own level once the draft is saved. */
const ownLevelAfter = computed<AccessLevel | null>(() => {
  let best: AccessLevel | null = null;
  for (const [id, entryLevel] of after.value) {
    if (coversUser([id], props.userId) && !atLeast(best, entryLevel)) best = entryLevel;
  }
  if (!atLeast(best, 'manager') && hasPrivilege(props.userId, 'administer')) best = 'manager';
  return best;
});

const warning = computed(() => {
  if (!dirty.value) return '';
  if (!ownLevelAfter.value) return 'You will lose your own access when you save.';
  if (!atLeast(ownLevelAfter.value, 'manager')) return 'You will no longer be able to manage access here once you save.';
  if (losing.value.length > 0) {
    return `${joinNames(losing.value)} will lose access when you save.`;
  }
  return '';
});

// --- What a folder's access reaches ---

const inside = computed(() => {
  // Only for those who manage it: the count includes content a Viewer may not see.
  if (node.value?.kind !== 'folder' || !canManage.value) return null;
  const below = [...subtreeIds(props.nodes, [props.nodeId])]
    .filter((id) => id !== props.nodeId)
    .map((id) => findNode(props.nodes, id))
    .filter((entry): entry is LibraryNode => entry != null);
  if (below.length === 0) return 'The folder is empty. What is added to it later gets this access.';
  const restricted = below.filter((entry) => entry.restricted).length;
  const count = `${below.length} ${below.length === 1 ? 'item' : 'items'}`;
  return restricted > 0
    ? `Applies to the ${count} inside, except ${restricted} with restricted access.`
    : `Applies to the ${count} inside.`;
});

/** People who see the folder only because they can reach something inside it. */
const passingThrough = computed(() => {
  if (node.value?.kind !== 'folder') return [];
  const names = new Set<string>();
  for (const id of subtreeIds(props.nodes, [props.nodeId])) {
    if (id === props.nodeId) continue;
    for (const entry of accessEntries(props.nodes, id)) {
      if (!after.value.has(entry.principalId) && !coversAll(entry.principalId)) names.add(nameOf(entry.principalId));
    }
  }
  return [...names].sort();
});

/** True when the principal's people are all covered by the folder's own list. */
function coversAll(principalId: string): boolean {
  const principal = principalOf(principalId);
  if (principal.kind === 'everyone') return false;
  const people = principal.kind === 'user' ? [principalId] : LIBRARY_USERS.filter((user) => coversUser([principalId], user.id)).map((user) => user.id);
  return people.length > 0 && people.every((id) => coversUser(after.value.keys(), id));
}

// --- Access through what is built on it ---

const dependents = computed(() => {
  if (!node.value || node.value.kind === 'folder' || isPrivate.value) return null;
  const all = dependentsOf(props.nodes, props.nodeId);
  if (all.length === 0) return null;
  const visible = all
    .filter((entry) => levelOf(props.nodes, entry.id, props.userId))
    .map((entry) => ({ node: entry, access: accessSummary(props.nodes, entry.id, props.userId).label }));
  return { total: all.length, visible, hidden: all.length - visible.length };
});

/** Row and column security, for those who manage the data source, as in the product. */
const security = computed(() => {
  if (node.value?.kind !== 'data-source' || !canManage.value) return '';
  const filters = node.value.rowFilters?.length ?? 0;
  const rules = node.value.fieldRules?.length ?? 0;
  // Nothing to say when neither is in use.
  if (filters === 0 && rules === 0) return '';
  const row = filters === 0 ? 'Row security: off' : `Row security: ${filters} ${filters === 1 ? 'filter' : 'filters'}`;
  const column = rules === 0 ? 'Column security: off' : `Column security: ${rules} ${rules === 1 ? 'rule' : 'rules'}`;
  return `${row} \u00b7 ${column}`;
});

/**
 * Where this content shows less than the list promises: something it is
 * built on that its owner cannot manage, so its use is not passed on, and the
 * people on the list who have no access of their own to it.
 */
const gaps = computed(() => {
  if (!node.value || node.value.kind === 'folder' || isPrivate.value) return [];
  return dataGaps(props.nodes, props.nodeId).map((gap) => ({
    id: gap.node.id,
    name: levelOf(props.nodes, gap.node.id, props.userId)
      ? gap.node.name
      : `A ${KIND_LABEL[gap.node.kind].toLowerCase()} you can't see`,
    kind: gap.node.kind,
    people: joinNames(gap.userIds.map((id) => (id === props.userId ? 'You' : userName(id)))),
  }));
});

// --- Leaving with unsaved changes ---

type Leaving = { kind: 'close' } | { kind: 'open-folder'; id: string };
const leaving = ref<Leaving | null>(null);

function leave(target: Leaving): void {
  if (target.kind === 'open-folder') emit('open-folder', target.id);
  else emit('close');
}

function requestLeave(target: Leaving): void {
  if (view.value === 'transfer' && target.kind === 'close') {
    view.value = 'list';
    return;
  }
  if (leaving.value) {
    // A second Escape keeps the changes: it backs out of the question.
    leaving.value = null;
    return;
  }
  if (canManage.value && dirty.value) leaving.value = target;
  else leave(target);
}

// --- Ownership ---

const view = ref<'list' | 'transfer'>('list');
const newOwnerId = ref('');
const ownerSearch = ref('');
const keepAs = ref<GrantLevel>('editor');

const candidates = computed(() => {
  const text = ownerSearch.value.trim().toLowerCase();
  return LIBRARY_USERS.filter(
    (user) =>
      user.id !== node.value?.owner &&
      canSeePrincipal(user.id, props.userId, true) &&
      (text === '' || user.name.toLowerCase().includes(text) || user.email.toLowerCase().includes(text)),
  ).map((user) => principalOf(user.id));
});

const keepOptions = computed<LevelMenuOption[]>(() =>
  levels.value.map((entry) => ({ value: entry, label: LEVEL_LABEL[entry], hint: levelHint(entry, node.value?.kind) })),
);

function startTransfer(): void {
  newOwnerId.value = '';
  ownerSearch.value = '';
  keepAs.value = 'editor';
  view.value = 'transfer';
}

function confirmTransfer(): void {
  if (newOwnerId.value) emit('transfer', newOwnerId.value, keepAs.value);
}

const ownerActions = computed<LevelMenuAction[]>(() => [
  {
    id: 'transfer',
    label: 'Transfer ownership\u2026',
    disabled: dirty.value,
    reason: 'Save or discard your changes first.',
  },
]);

const title = computed(() => {
  if (isFormer.value) return 'Kept from a deleted user';
  if (isPrivate.value) return 'Private content';
  if (view.value === 'transfer') return 'Transfer ownership';
  return canManage.value ? 'Manage access' : 'Who has access';
});

const STATE_CHIP: Record<Exclude<RowState, 'same'>, { label: string; tone: string }> = {
  new: { label: 'New', tone: 'bg-[#E7F4EC] text-success' },
  changed: { label: 'Changed', tone: 'bg-brand-tint-200 text-brand' },
  removed: { label: 'Removed', tone: 'bg-[#FBEAE8] text-danger' },
};

const BUTTON_TEXT =
  'h-9 rounded-md px-3 text-sm font-medium text-brand transition-colors hover:bg-brand-tint-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2';
const BUTTON_PRIMARY =
  'h-9 rounded-md bg-brand px-4 text-sm font-medium text-white transition-colors hover:bg-brand-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-brand/40 disabled:hover:bg-brand/40';
</script>

<template>
  <LibraryDialog :title="title" width-class="max-w-[560px]" @close="requestLeave({ kind: 'close' })">
    <div v-if="node" class="mt-2 flex items-center gap-2.5">
      <span class="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-md bg-canvas">
        <LibraryIcon
          :kind="node.kind"
          class="h-[18px] w-[18px]"
          :class="node.kind === 'folder' ? 'text-brand-accent' : 'text-muted'"
        />
      </span>
      <span class="min-w-0">
        <span class="block truncate text-sm font-medium text-ink">{{ node.name }}</span>
        <span class="block truncate text-xs text-muted">{{ kindLabel }} in {{ location }}</span>
      </span>
    </div>

    <template #body>
      <!-- Private: nothing to manage, only a way out to Shared. -->
      <div v-if="isPrivate" class="flex items-start gap-3 border-t border-line px-6 py-5">
        <span class="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-canvas text-muted">
          <LibraryIcon kind="private" class="h-4 w-4" />
        </span>
        <span v-if="isFormer">
          <span class="block text-sm font-medium text-ink">Only administrators can see this</span>
          <span class="mt-0.5 block text-sm leading-6 text-muted">
            It was Private content of {{ nameOf(node?.owner ?? '') }}. Hand it over to someone, or move it to a Shared
            folder.
          </span>
        </span>
        <span v-else>
          <span class="block text-sm font-medium text-ink">Only you can see this</span>
          <span class="mt-0.5 block text-sm leading-6 text-muted">
            Private content is never shared. To give others access, move or copy it to a Shared folder.
          </span>
        </span>
      </div>

      <!-- Handing the ownership to someone else. -->
      <div v-else-if="node && view === 'transfer'" class="min-h-0 flex-1 overflow-y-auto border-t border-line px-6 py-4">
        <p class="text-sm leading-6 text-muted">
          Choose who takes over. There is always one owner, and the owner can do everything, including moving it to
          their Private space.
        </p>
        <div class="mt-3 flex h-9 items-center gap-2 rounded-md border border-line bg-white px-2.5 focus-within:border-brand focus-within:ring-1 focus-within:ring-brand">
          <svg viewBox="0 0 24 24" class="h-4 w-4 flex-shrink-0 text-subtle" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <circle cx="11" cy="11" r="6.5" />
            <path d="M16 16l4 4" stroke-linecap="round" />
          </svg>
          <input
            v-model="ownerSearch"
            type="text"
            data-autofocus
            class="h-full min-w-0 flex-1 bg-transparent text-sm text-ink placeholder:text-subtle focus:outline-none"
            placeholder="Search users"
            aria-label="Search users"
          />
        </div>
        <div class="mt-2" role="radiogroup" aria-label="New owner">
          <label
            v-for="candidate in candidates"
            :key="candidate.id"
            class="flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 transition-colors"
            :class="newOwnerId === candidate.id ? 'bg-brand-tint-200' : 'hover:bg-brand-tint'"
          >
            <input v-model="newOwnerId" type="radio" class="h-4 w-4 accent-brand" :value="candidate.id" />
            <LibraryPrincipalAvatar :principal="candidate" />
            <span class="min-w-0">
              <span class="block truncate text-sm text-ink">{{ candidate.name }}</span>
              <span class="block truncate text-xs text-muted">{{ principalDetail(candidate) }}</span>
            </span>
          </label>
          <p v-if="candidates.length === 0" class="px-2 py-3 text-sm text-muted">No users match the current search.</p>
        </div>
        <div class="mt-3 flex items-center gap-2 border-t border-line pt-3 text-sm text-ink">
          <span class="min-w-0 flex-1">After the transfer, {{ nameOf(node.owner) }} stays on as</span>
          <LibraryLevelMenu
            outlined
            :text="LEVEL_LABEL[keepAs]"
            :value="keepAs"
            :options="keepOptions"
            label="Access the previous owner keeps"
            @select="keepAs = $event as GrantLevel"
          />
        </div>
      </div>

      <div v-else-if="node" class="min-h-0 flex-1 overflow-y-auto border-t border-line">
        <!-- Why the person can, or cannot, change this. -->
        <p v-if="!canManage" class="flex gap-2.5 bg-canvas px-6 py-2.5 text-xs leading-5 text-muted">
          <LibraryIcon kind="info" class="mt-0.5 h-4 w-4" />
          <span>
            You have {{ level ? LEVEL_LABEL[level] : 'no' }} access. {{ nameOf(node.owner) }}, the owner, or a Manager can
            change who has access.
          </span>
        </p>
        <p v-else-if="asAdministrator" class="flex gap-2.5 bg-canvas px-6 py-2.5 text-xs leading-5 text-muted">
          <LibraryIcon kind="info" class="mt-0.5 h-4 w-4" />
          <span>You are not on this list. You can manage it because you are an administrator.</span>
        </p>

        <div v-if="canManage" ref="addEl" class="flex items-center gap-2 px-6 pt-4">
          <LibraryPeoplePicker
            :unavailable="unavailable"
            :viewer-id="userId"
            manages
            label="Add people or groups"
            autofocus
            @pick="add"
          />
          <LibraryLevelMenu
            outlined
            :text="LEVEL_LABEL[addLevel]"
            :value="addLevel"
            :options="addOptions"
            label="Access for the people you add"
            @select="addLevel = $event as GrantLevel"
          />
        </div>

        <section class="px-6 pb-2 pt-4">
          <div class="flex items-baseline justify-between gap-3">
            <h3 class="text-xs font-semibold text-ink">People with access ({{ activeCount }})</h3>
            <p class="text-xs text-muted">People get the highest access they are given</p>
          </div>

          <ul ref="listEl" class="mt-1.5" aria-label="People with access">
            <li
              v-for="row in rows"
              :key="row.principal.id"
              :data-principal="row.principal.id"
              class="-mx-2 flex min-h-[48px] items-center gap-2.5 rounded-md px-2 py-1"
              :class="row.state === 'new' ? 'bg-[#F3FAF5]' : ''"
            >
              <LibraryPrincipalAvatar :principal="row.principal" :class="row.state === 'removed' ? 'opacity-40' : ''" />
              <span class="min-w-0 flex-1" :class="row.state === 'removed' ? 'opacity-60' : ''">
                <span class="flex min-w-0 items-center gap-1.5">
                  <span class="truncate text-sm text-ink" :class="row.state === 'removed' ? 'line-through' : ''">
                    {{ row.principal.name }}
                  </span>
                  <span v-if="row.principal.id === userId" class="flex-shrink-0 text-sm text-muted">(you)</span>
                  <span
                    v-if="row.state !== 'same'"
                    class="flex-shrink-0 rounded px-1.5 py-px text-[11px] font-medium"
                    :class="STATE_CHIP[row.state].tone"
                  >
                    {{ STATE_CHIP[row.state].label }}
                  </span>
                </span>
                <span
                  v-if="row.detail"
                  class="block truncate text-xs text-muted"
                  :title="memberNames(row.principal.id, userId).join(', ') || row.detail"
                >
                  {{ row.detail }}
                </span>
              </span>

              <template v-if="row.state === 'removed'">
                <button
                  v-if="canManage"
                  type="button"
                  class="h-8 flex-shrink-0 rounded-md px-2.5 text-sm font-medium text-brand transition-colors hover:bg-brand-tint-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                  :aria-label="`Undo removing ${row.principal.name}`"
                  @click="undoRemove(row)"
                >
                  Undo
                </button>
              </template>
              <template v-else-if="row.isOwner">
                <LibraryLevelMenu
                  v-if="canTransfer"
                  text="Owner"
                  :actions="ownerActions"
                  :label="`Access for ${row.principal.name}`"
                  @action="startTransfer"
                />
                <span v-else class="flex-shrink-0 pr-2.5 text-sm text-muted">Owner</span>
              </template>
              <template v-else-if="canManage">
                <span v-if="row.state === 'changed' && row.was" class="flex-shrink-0 text-xs text-muted">
                  was {{ LEVEL_LABEL[row.was] }}
                </span>
                <LibraryLevelMenu
                  :text="LEVEL_LABEL[row.level]"
                  :value="row.level"
                  :options="levelOptionsFor(row)"
                  :actions="actionsFor(row)"
                  :note="noteFor(row)"
                  :label="`Access for ${row.principal.name}`"
                  @select="setLevel(row, $event)"
                  @action="remove(row)"
                />
              </template>
              <span v-else class="flex-shrink-0 pr-2.5 text-sm text-muted">{{ LEVEL_LABEL[row.level] }}</span>
            </li>
          </ul>

          <p v-if="hiddenCount > 0" class="mt-1 text-xs leading-5 text-muted">
            {{ hiddenCount }} more {{ hiddenCount === 1 ? 'person or group has' : 'people or groups have' }} access.
            You can only see the groups you belong to.
          </p>
          <p v-if="passingThrough.length > 0" class="mt-1 text-xs leading-5 text-muted">
            {{ joinNames(passingThrough) }} can also see this folder's name, because they have access to something
            inside it.
          </p>
        </section>

        <!-- Where the access comes from: the folder above, or only this list. -->
        <section v-if="parent" class="border-t border-line px-6 py-4">
          <div class="flex items-baseline justify-between gap-3">
            <h3 class="text-xs font-semibold text-ink">Access from the folder</h3>
            <button
              v-if="!inheritsFromRoot"
              type="button"
              class="rounded text-xs font-medium text-brand hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
              @click="requestLeave({ kind: 'open-folder', id: parent.id })"
            >
              Open "{{ parent.name }}"
            </button>
          </div>

          <div v-if="canManage" class="mt-2 grid grid-cols-2 gap-2" role="radiogroup" aria-label="Access from the folder">
            <label
              class="flex cursor-pointer gap-2.5 rounded-lg border px-3 py-2.5 transition-colors"
              :class="!draftRestricted ? 'border-brand-accent bg-brand-tint' : 'border-line hover:border-subtle'"
            >
              <input
                type="radio"
                name="library-access-inheritance"
                class="mt-0.5 h-4 w-4 flex-shrink-0 accent-brand"
                :checked="!draftRestricted"
                @change="setRestricted(false)"
              />
              <span class="min-w-0">
                <span class="block text-sm font-medium text-ink">
                  {{ inheritsFromRoot ? 'Open to everyone' : `Same as "${parent.name}"` }}
                </span>
                <span class="block text-xs leading-4 text-muted">
                  {{ inheritsFromRoot ? 'Everyone in the tenant can view it.' : 'Follows the access of the folder.' }}
                </span>
              </span>
            </label>
            <label
              class="flex cursor-pointer gap-2.5 rounded-lg border px-3 py-2.5 transition-colors"
              :class="draftRestricted ? 'border-brand-accent bg-brand-tint' : 'border-line hover:border-subtle'"
            >
              <input
                type="radio"
                name="library-access-inheritance"
                class="mt-0.5 h-4 w-4 flex-shrink-0 accent-brand"
                :checked="draftRestricted"
                @change="setRestricted(true)"
              />
              <span class="min-w-0">
                <span class="flex items-center gap-1 text-sm font-medium text-ink">
                  <LibraryIcon kind="private" class="h-3.5 w-3.5 text-muted" />
                  Restricted
                </span>
                <span class="block text-xs leading-4 text-muted">Only the people listed above.</span>
              </span>
            </label>
          </div>
          <p v-else class="mt-1.5 flex items-center gap-1.5 text-sm text-muted">
            <template v-if="draftRestricted">
              <LibraryIcon kind="private" class="h-3.5 w-3.5" />
              Restricted: only the people listed above.
            </template>
            <template v-else-if="inheritsFromRoot">Open to everyone in the tenant.</template>
            <template v-else>Same as "{{ parent.name }}": it follows the access of the folder.</template>
          </p>

          <p v-if="justRestricted" class="mt-2 rounded-md bg-canvas px-3 py-2 text-xs leading-5 text-muted" aria-live="polite">
            The list now holds a copy of what {{ inheritsFromRoot ? 'Shared' : `"${parent.name}"` }} gave, so nobody
            lost access. Remove anyone who should not have it.
          </p>
          <p v-if="inside" class="mt-2 text-xs leading-5 text-muted">{{ inside }}</p>
        </section>

        <!-- What the people on the list will not see, although they can open this. -->
        <section v-if="gaps.length > 0" class="border-t border-line px-6 py-3">
          <p class="flex items-center gap-1.5 text-xs font-semibold text-ink">
            <LibraryIcon kind="info" class="h-3.5 w-3.5 text-danger" />
            Some people can open this without seeing all of its data
          </p>
          <ul class="mt-1.5">
            <li v-for="gap in gaps" :key="gap.id" class="flex min-h-[1.75rem] items-baseline gap-2 text-xs leading-5">
              <LibraryIcon :kind="gap.kind" class="h-3.5 w-3.5 flex-shrink-0 self-center text-muted" />
              <span class="w-40 flex-shrink-0 truncate text-ink" :title="gap.name">{{ gap.name }}</span>
              <span class="min-w-0 text-muted">{{ gap.people }}</span>
            </li>
          </ul>
          <p class="mt-1 text-xs leading-5 text-muted">
            {{ nameOf(node.owner) }}, the owner of this {{ kindLabel.toLowerCase() }}, does not manage
            {{ gaps.length === 1 ? 'that item' : 'those items' }}, so {{ gaps.length === 1 ? 'its' : 'their' }} use is
            not passed on. A Manager of {{ gaps.length === 1 ? 'it' : 'them' }} can give these people access:
            "Data access" is enough on a data source.
          </p>
        </section>

        <!-- Access that does not come from this list. -->
        <section v-if="dependents || security" class="border-t border-line px-6 py-3">
          <p v-if="security" class="text-xs leading-5 text-muted">
            <span class="font-medium text-ink">{{ security }}.</span>
            They still limit the data each person sees.
          </p>
          <details v-if="dependents" class="group" :class="security ? 'mt-2' : ''">
            <summary
              class="flex cursor-pointer list-none items-center gap-1.5 rounded text-xs font-medium text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-brand [&::-webkit-details-marker]:hidden"
            >
              <svg viewBox="0 0 24 24" class="h-3.5 w-3.5 text-muted transition-transform group-open:rotate-90" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true">
                <path d="M9 6l6 6-6 6" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
              Also used through {{ dependents.total }} {{ dependents.total === 1 ? 'item' : 'items' }} built on it
            </summary>
            <p class="mt-1.5 pl-5 text-xs leading-5 text-muted">
              People who can open these use this {{ kindLabel.toLowerCase() }} through them. They need no access here,
              and they cannot see it in the Library or build on it.
            </p>
            <ul class="mt-1 pl-5">
              <li v-for="entry in dependents.visible" :key="entry.node.id" class="flex h-7 items-center gap-2 text-xs">
                <LibraryIcon :kind="entry.node.kind" class="h-3.5 w-3.5 text-muted" />
                <span class="min-w-0 flex-1 truncate text-ink">{{ entry.node.name }}</span>
                <span class="flex-shrink-0 text-muted">{{ entry.access }}</span>
              </li>
              <li v-if="dependents.hidden > 0" class="flex h-7 items-center text-xs text-muted">
                {{ dependents.visible.length > 0 ? 'And ' : '' }}{{ dependents.hidden }}
                {{ dependents.hidden === 1 ? 'item' : 'items' }} you don't have access to.
              </li>
            </ul>
          </details>
        </section>
      </div>
    </template>

    <template #footer>
      <template v-if="isPrivate">
        <button type="button" :class="BUTTON_TEXT" @click="emit('close')">Close</button>
        <button type="button" data-autofocus :class="BUTTON_PRIMARY" @click="emit('share')">
          {{ isFormer ? 'Move to Shared…' : 'Share…' }}
        </button>
      </template>

      <template v-else-if="view === 'transfer'">
        <button type="button" :class="BUTTON_TEXT" @click="view = 'list'">Back</button>
        <button type="button" :class="BUTTON_PRIMARY" :disabled="!newOwnerId" @click="confirmTransfer">
          Transfer ownership
        </button>
      </template>

      <template v-else-if="!canManage">
        <button type="button" data-autofocus :class="BUTTON_TEXT" @click="emit('close')">Close</button>
      </template>

      <template v-else-if="leaving">
        <p class="mr-auto text-sm text-ink" role="alert">
          Discard {{ changeCount === 1 ? 'your change' : `your ${changeCount} changes` }}?
        </p>
        <button type="button" :class="BUTTON_TEXT" @click="leaving = null">Keep editing</button>
        <button
          type="button"
          class="h-9 rounded-md border border-danger px-3 text-sm font-medium text-danger transition-colors hover:bg-[#FBEAE8] focus:outline-none focus-visible:ring-2 focus-visible:ring-danger focus-visible:ring-offset-2"
          @click="leave(leaving)"
        >
          Discard
        </button>
      </template>

      <template v-else>
        <p
          class="mr-auto min-w-0 text-xs leading-5"
          :class="warning ? 'font-medium text-danger' : 'text-muted'"
          aria-live="polite"
        >
          <template v-if="warning">{{ warning }}</template>
          <template v-else-if="dirty">{{ changeCount }} unsaved {{ changeCount === 1 ? 'change' : 'changes' }}</template>
        </p>
        <button type="button" :class="BUTTON_TEXT" @click="requestLeave({ kind: 'close' })">
          {{ dirty ? 'Cancel' : 'Close' }}
        </button>
        <button type="button" :class="BUTTON_PRIMARY" :disabled="!dirty" @click="emit('save', draftGrants, draftRestricted)">
          Save
        </button>
      </template>
    </template>
  </LibraryDialog>
</template>
