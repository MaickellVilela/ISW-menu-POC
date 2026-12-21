import { ref } from 'vue';
import type { LibraryItemKind, LibraryNode, LibraryNodeKind } from '~/composables/useLibrary';

/**
 * Who can reach what in the Library.
 *
 * Private content belongs to one person and has no access settings. In Shared,
 * access is set on folders and inherited by what is inside them; a folder or
 * an item can also carry grants of its own, and can be Restricted so that it
 * stops inheriting. A person gets the highest level any of those gives them.
 *
 * The levels are the ones the product's folders already use on the server
 * (Viewer, Editor, Manager, Owner).
 */

export type AccessLevel = 'viewer' | 'editor' | 'manager' | 'owner';
/** Levels that can be granted. Ownership is transferred, never granted. */
export type GrantLevel = Exclude<AccessLevel, 'owner'>;
export type PrincipalKind = 'user' | 'group' | 'everyone';

/** Group privileges, as the product has them: they gate creating and administering. */
export type LibraryPrivilege = 'administer' | 'create-folders' | `create:${LibraryItemKind}`;

export interface LibraryUser {
  id: string;
  name: string;
  /** Shown under the name, as the product can show an e-mail beside a login. */
  email: string;
  /** Shown beside the name in the "Viewing as" switch. */
  role: string;
  privileges: LibraryPrivilege[];
}

export interface LibraryGroup {
  id: string;
  name: string;
  memberIds: string[];
}

export interface Principal {
  id: string;
  name: string;
  kind: PrincipalKind;
}

export interface Grant {
  principalId: string;
  level: GrantLevel;
}

export interface AccessEntry {
  principalId: string;
  level: AccessLevel;
  /** Folder the access comes from. Missing when it is set on the node itself. */
  fromId?: string;
}

export const EVERYONE_ID = 'everyone';

export const GRANT_LEVELS: GrantLevel[] = ['viewer', 'editor', 'manager'];

export const LEVEL_LABEL: Record<AccessLevel, string> = {
  viewer: 'Viewer',
  editor: 'Editor',
  manager: 'Manager',
  owner: 'Owner',
};

export const LEVEL_HINT: Record<GrantLevel, string> = {
  viewer: 'Can open and use it',
  editor: 'Can also change, add and move',
  manager: 'Can also delete and manage access',
};

/**
 * What each level allows on each kind of content, in the words of the
 * product's per-type permissions: Viewer is today's Read (and Data Access on
 * a data source), Editor adds Write, Manager adds Delete and managing access.
 */
const LEVEL_HINT_BY_KIND: Record<LibraryNodeKind, Record<GrantLevel, string>> = {
  folder: {
    viewer: 'See the folder and open what is inside',
    editor: 'Also add, change and move content',
    manager: 'Also delete and manage access',
  },
  connection: {
    viewer: 'Build data sources on it',
    editor: 'Also change its settings',
    manager: 'Also delete it and manage access',
  },
  'data-source': {
    viewer: 'Query its data and build visuals on it',
    editor: 'Also change it and clear its cache',
    manager: 'Also delete it, manage access and data security',
  },
  visual: {
    viewer: 'Open it and add it to dashboards',
    editor: 'Also change it',
    manager: 'Also delete it and manage access',
  },
  dashboard: {
    viewer: 'Open it',
    editor: 'Also change it',
    manager: 'Also delete it and manage access',
  },
};

export function levelHint(level: GrantLevel, kind?: LibraryNodeKind | null): string {
  return kind ? LEVEL_HINT_BY_KIND[kind][level] : LEVEL_HINT[level];
}

export const PRINCIPAL_KIND_LABEL: Record<PrincipalKind, string> = {
  user: 'User',
  group: 'Group',
  everyone: 'Tenant',
};

/** Privilege names as the product's group privileges page shows them. */
export const PRIVILEGE_LABEL: Record<LibraryPrivilege, string> = {
  administer: 'Administer',
  'create-folders': 'Create Folders',
  'create:connection': 'Manage Connections',
  'create:data-source': 'Create New Data Sources',
  'create:visual': 'Create Visuals',
  'create:dashboard': 'Create Dashboards',
};

const LEVEL_RANK: Record<AccessLevel, number> = { viewer: 1, editor: 2, manager: 3, owner: 4 };

function rank(level: AccessLevel | null | undefined): number {
  return level ? LEVEL_RANK[level] : 0;
}

export function atLeast(level: AccessLevel | null | undefined, needed: AccessLevel): boolean {
  return rank(level) >= LEVEL_RANK[needed];
}

// --- People (stand-ins for the tenant's users and groups) ---

const CREATE_EVERYTHING: LibraryPrivilege[] = [
  'create-folders',
  'create:connection',
  'create:data-source',
  'create:visual',
  'create:dashboard',
];

export const LIBRARY_USERS: LibraryUser[] = [
  { id: 'john', name: 'John Doe', email: 'john.doe@example.com', role: 'Analyst', privileges: CREATE_EVERYTHING },
  { id: 'priya', name: 'Priya Nair', email: 'priya.nair@example.com', role: 'Finance lead', privileges: CREATE_EVERYTHING },
  { id: 'diego', name: 'Diego Alvarez', email: 'diego.alvarez@example.com', role: 'Marketing, no folder or data privileges', privileges: ['create:visual', 'create:dashboard'] },
  { id: 'tom', name: 'Tom Becker', email: 'tom.becker@example.com', role: 'Sales', privileges: ['create-folders', 'create:data-source', 'create:visual', 'create:dashboard'] },
  { id: 'ann', name: 'Ann Lee', email: 'ann.lee@example.com', role: 'Finance, no create privileges', privileges: [] },
  { id: 'mei', name: 'Mei Tanaka', email: 'mei.tanaka@example.com', role: 'Administrator', privileges: ['administer', ...CREATE_EVERYTHING] },
];

export const LIBRARY_GROUPS: LibraryGroup[] = [
  { id: 'g-finance', name: 'Finance team', memberIds: ['priya', 'ann'] },
  { id: 'g-marketing', name: 'Marketing team', memberIds: ['diego', 'john'] },
  { id: 'g-sales', name: 'Sales team', memberIds: ['tom', 'mei'] },
];

/** The person the Library is shown for. The prototype lets you switch it. */
export const currentUserId = ref<string>('john');

export function findUser(id: string | null | undefined): LibraryUser | undefined {
  return LIBRARY_USERS.find((user) => user.id === id);
}

export function userName(id: string | null | undefined): string {
  return findUser(id)?.name ?? '';
}

export function hasPrivilege(userId: string, privilege: LibraryPrivilege): boolean {
  return findUser(userId)?.privileges.includes(privilege) ?? false;
}

export function principalOf(id: string): Principal {
  if (id === EVERYONE_ID) return { id, name: 'Everyone', kind: 'everyone' };
  const group = LIBRARY_GROUPS.find((entry) => entry.id === id);
  if (group) return { id, name: group.name, kind: 'group' };
  return { id, name: userName(id) || id, kind: 'user' };
}

/** Everyone, then groups, then users: the order the pickers list them in. */
export function allPrincipals(): Principal[] {
  return [
    principalOf(EVERYONE_ID),
    ...LIBRARY_GROUPS.map((group) => principalOf(group.id)),
    ...LIBRARY_USERS.map((user) => principalOf(user.id)),
  ];
}

/** The people a group stands for; empty for a user or Everyone. */
export function memberNames(principalId: string): string[] {
  const group = LIBRARY_GROUPS.find((entry) => entry.id === principalId);
  return (group?.memberIds ?? []).map((id) => userName(id)).filter(Boolean);
}

/** The line under a principal's name: an e-mail, a group's size, or the tenant. */
export function principalDetail(principal: Principal): string {
  if (principal.kind === 'everyone') return 'Everyone in the tenant';
  if (principal.kind === 'group') {
    const count = memberNames(principal.id).length;
    return `Group \u00b7 ${count} ${count === 1 ? 'member' : 'members'}`;
  }
  return findUser(principal.id)?.email ?? '';
}

function includesUser(principalId: string, userId: string): boolean {
  if (principalId === EVERYONE_ID || principalId === userId) return true;
  return LIBRARY_GROUPS.find((group) => group.id === principalId)?.memberIds.includes(userId) ?? false;
}

// --- The two spaces ---

const PRIVATE_ROOT_PREFIX = 'private:';

export function privateRootId(userId: string): string {
  return `${PRIVATE_ROOT_PREFIX}${userId}`;
}

/** The person a Private root belongs to, or null for any other id. */
export function privateOwnerOf(rootId: string): string | null {
  return rootId.startsWith(PRIVATE_ROOT_PREFIX) ? rootId.slice(PRIVATE_ROOT_PREFIX.length) : null;
}

/** The node's ancestors from the root down, ending with the node itself. */
function ancestry(nodes: LibraryNode[], id: string): LibraryNode[] {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const chain: LibraryNode[] = [];
  let current = byId.get(id);
  while (current) {
    chain.unshift(current);
    current = current.parentId ? byId.get(current.parentId) : undefined;
  }
  return chain;
}

// --- Access ---

/**
 * What the folders above the node pass down to it, nearest folder first.
 * The node's own Restricted switch is not applied here, so a dialog can show
 * what restricting would cut off.
 */
export function inheritedEntries(nodes: LibraryNode[], id: string): AccessEntry[] {
  const chain = ancestry(nodes, id);
  const entries: AccessEntry[] = [];
  for (let index = chain.length - 2; index >= 0; index -= 1) {
    const folder = chain[index];
    if (folder.parentId === null) {
      // The Shared root is open to the whole tenant; a Private root passes nothing on.
      if (!privateOwnerOf(folder.id)) entries.push({ principalId: EVERYONE_ID, level: 'viewer', fromId: folder.id });
      break;
    }
    if (folder.owner) entries.push({ principalId: folder.owner, level: 'manager', fromId: folder.id });
    for (const grant of folder.grants ?? []) entries.push({ ...grant, fromId: folder.id });
    if (folder.restricted) break;
  }
  return entries;
}

/** Everyone who can reach the node and how: its owner, its own grants, and what it inherits. */
export function accessEntries(nodes: LibraryNode[], id: string): AccessEntry[] {
  const chain = ancestry(nodes, id);
  const node = chain[chain.length - 1];
  if (!node) return [];

  const privateOwner = privateOwnerOf(chain[0].id);
  if (privateOwner) return [{ principalId: privateOwner, level: 'owner' }];
  if (node.parentId === null) return [{ principalId: EVERYONE_ID, level: 'viewer' }];

  const entries: AccessEntry[] = [];
  if (node.owner) entries.push({ principalId: node.owner, level: 'owner' });
  for (const grant of node.grants ?? []) entries.push({ ...grant });
  if (!node.restricted) entries.push(...inheritedEntries(nodes, id));
  return entries;
}

/** One entry per principal, keeping the highest level ("most permissive"). */
export function mergeEntries(entries: AccessEntry[]): AccessEntry[] {
  const best = new Map<string, AccessEntry>();
  for (const entry of entries) {
    const known = best.get(entry.principalId);
    if (!known || rank(entry.level) > rank(known.level)) best.set(entry.principalId, entry);
  }
  return [...best.values()];
}

export function isPrivateNode(nodes: LibraryNode[], id: string): boolean {
  const [root] = ancestry(nodes, id);
  return root != null && privateOwnerOf(root.id) != null;
}

/** The level the node's access list gives the person, leaving out what a privilege adds. */
export function listedLevelOf(nodes: LibraryNode[], id: string, userId: string): AccessLevel | null {
  let best: AccessLevel | null = null;
  for (const entry of accessEntries(nodes, id)) {
    if (includesUser(entry.principalId, userId) && rank(entry.level) > rank(best)) best = entry.level;
  }
  return best;
}

/** The person's level on the node, or null when they cannot reach it. */
export function levelOf(nodes: LibraryNode[], id: string, userId: string): AccessLevel | null {
  let best = listedLevelOf(nodes, id, userId);
  // Administrators act as Manager on everything in Shared, never in someone's Private space.
  const inShared = accessEntries(nodes, id).length > 0 && !isPrivateNode(nodes, id);
  if (inShared && !atLeast(best, 'manager') && hasPrivilege(userId, 'administer')) best = 'manager';
  return best;
}

/** True when any of the principals stands for the person. */
export function coversUser(principalIds: Iterable<string>, userId: string): boolean {
  for (const id of principalIds) if (includesUser(id, userId)) return true;
  return false;
}

/**
 * The nodes the person can see: everything they have a level on, plus the
 * folders on the way to it (the product's "path access").
 */
export function visibleNodes(nodes: LibraryNode[], userId: string): LibraryNode[] {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const visible = new Set<string>();
  for (const node of nodes) {
    if (!levelOf(nodes, node.id, userId)) continue;
    let current: LibraryNode | undefined = node;
    while (current && !visible.has(current.id)) {
      visible.add(current.id);
      current = current.parentId ? byId.get(current.parentId) : undefined;
    }
  }
  return nodes.filter((node) => visible.has(node.id));
}

const KIND_ORDER: Record<PrincipalKind, number> = { everyone: 0, group: 1, user: 2 };

/** Merged entries in display order: the owner, then Everyone, groups and users. */
export function sortedAccess(entries: AccessEntry[]): AccessEntry[] {
  return [...mergeEntries(entries)].sort((a, b) => {
    if ((a.level === 'owner') !== (b.level === 'owner')) return a.level === 'owner' ? -1 : 1;
    const kindA = principalOf(a.principalId);
    const kindB = principalOf(b.principalId);
    return KIND_ORDER[kindA.kind] - KIND_ORDER[kindB.kind] || kindA.name.localeCompare(kindB.name);
  });
}

export interface AccessSummary {
  /** Short text for a table cell, e.g. "Finance team +1". */
  label: string;
  /** Everyone with access and their level, one per line. */
  detail: string;
  restricted: boolean;
  isPrivate: boolean;
}

export function accessSummary(nodes: LibraryNode[], id: string, userId: string): AccessSummary {
  if (isPrivateNode(nodes, id)) {
    return { label: 'Only you', detail: 'Private: only visible to you', restricted: false, isPrivate: true };
  }
  const node = nodes.find((entry) => entry.id === id);
  const entries = sortedAccess(accessEntries(nodes, id));
  const others = entries.filter((entry) => entry.level !== 'owner');
  const owner = entries.find((entry) => entry.level === 'owner');
  const name = (entry: AccessEntry): string =>
    entry.principalId === userId ? 'You' : principalOf(entry.principalId).name;

  let label: string;
  if (others.length === 0) label = owner ? `Only ${owner.principalId === userId ? 'you' : name(owner)}` : 'Nobody';
  else label = others.length === 1 ? name(others[0]) : `${name(others[0])} +${others.length - 1}`;

  return {
    label,
    detail: entries.map((entry) => `${name(entry)}: ${LEVEL_LABEL[entry.level]}`).join('\n'),
    restricted: node?.restricted === true,
    isPrivate: false,
  };
}
