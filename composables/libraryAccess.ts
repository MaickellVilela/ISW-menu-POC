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
 * (Viewer, Editor, Manager, Owner). Two of the product's narrower grants are
 * kept as levels of the kinds that have them: "Data access" on a data source
 * (today's Data Access without Read) and "Commenter" on a dashboard or report.
 */

export type AccessLevel = 'data' | 'viewer' | 'commenter' | 'editor' | 'manager' | 'owner';
/** Levels that can be granted. Ownership is transferred, never granted. */
export type GrantLevel = Exclude<AccessLevel, 'owner'>;
export type PrincipalKind = 'user' | 'group' | 'everyone';

/**
 * Group privileges, as the product has them: they gate creating, the tools
 * that are not about one item's access, and administering. The product's
 * "Manage Permissions" privileges are not here: the Manager level replaces them.
 */
export type LibraryPrivilege =
  | 'administer'
  | 'create-folders'
  | 'create-tags'
  | 'embed'
  | 'export'
  | 'import'
  | 'schedule'
  | `create:${LibraryItemKind}`;

export interface LibraryUser {
  id: string;
  name: string;
  /** Shown under the name, as the product can show an e-mail beside a login. */
  email: string;
  /** Shown beside the name in the "Viewing as" switch. */
  role: string;
  privileges: LibraryPrivilege[];
  /**
   * The type pages the person has, when it is not all of them. Someone with
   * one page only never sees the Library of every type: that page is their
   * whole view of it.
   */
  pages?: LibraryItemKind[];
  /**
   * Stands for the tenant's "permission on condition": when it applies, the
   * person finds only the people who match it. Here: the people in their groups.
   */
  seesOwnGroupsOnly?: boolean;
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

/** The levels every kind of content has. */
export const GRANT_LEVELS: GrantLevel[] = ['viewer', 'editor', 'manager'];

/** The levels that can be granted on one kind: the common three, plus the one that kind keeps from the product. */
export function grantLevelsFor(kind?: LibraryNodeKind | null): GrantLevel[] {
  if (kind === 'data-source') return ['data', 'viewer', 'editor', 'manager'];
  if (kind === 'dashboard' || kind === 'report') return ['viewer', 'commenter', 'editor', 'manager'];
  return GRANT_LEVELS;
}

export const LEVEL_LABEL: Record<AccessLevel, string> = {
  data: 'Data access',
  viewer: 'Viewer',
  commenter: 'Commenter',
  editor: 'Editor',
  manager: 'Manager',
  owner: 'Owner',
};

export const LEVEL_HINT: Record<GrantLevel, string> = {
  data: 'Can see its data in visuals and dashboards only',
  viewer: 'Can open and use it',
  commenter: 'Can also comment',
  editor: 'Can also change, add and move',
  manager: 'Can also delete and manage access',
};

/**
 * What each level allows on each kind of content, in the words of the
 * product's per-type permissions: Viewer is today's Read (and Data Access on
 * a data source), Editor adds Write, Manager adds Delete and managing access.
 */
const LEVEL_HINT_BY_KIND: Record<LibraryNodeKind, Partial<Record<GrantLevel, string>>> = {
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
    data: 'See its data in visuals and dashboards. Not listed, and nothing can be built on it',
    viewer: 'Also see it in the Library and build visuals on it',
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
    commenter: 'Also add comments, and edit their own',
    editor: 'Also change it',
    manager: 'Also delete it and manage access',
  },
  report: {
    viewer: 'Open it',
    commenter: 'Also add comments, and edit their own',
    editor: 'Also change it',
    manager: 'Also delete it and manage access',
  },
};

export function levelHint(level: GrantLevel, kind?: LibraryNodeKind | null): string {
  return (kind ? LEVEL_HINT_BY_KIND[kind][level] : undefined) ?? LEVEL_HINT[level];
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
  'create-tags': 'Create Tags',
  embed: 'Generate Embed Code',
  export: 'Export',
  import: 'Import',
  schedule: 'Create Dashboard Reports',
  'create:connection': 'Manage Connections',
  'create:data-source': 'Create New Data Sources',
  'create:visual': 'Create Visuals',
  'create:dashboard': 'Create Dashboards',
  'create:report': 'Create Reports',
};

const LEVEL_RANK: Record<AccessLevel, number> = { data: 1, viewer: 2, commenter: 3, editor: 4, manager: 5, owner: 6 };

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
  'create:report',
];

const TOOLS: LibraryPrivilege[] = ['embed', 'export', 'schedule', 'create-tags'];

export const LIBRARY_USERS: LibraryUser[] = [
  { id: 'john', name: 'John Doe', email: 'john.doe@example.com', role: 'Analyst', privileges: [...CREATE_EVERYTHING, ...TOOLS] },
  { id: 'priya', name: 'Priya Nair', email: 'priya.nair@example.com', role: 'Finance lead', privileges: [...CREATE_EVERYTHING, ...TOOLS] },
  { id: 'diego', name: 'Diego Alvarez', email: 'diego.alvarez@example.com', role: 'Marketing, no folder or data privileges', privileges: ['create:visual', 'create:dashboard', 'create:report', 'schedule'] },
  { id: 'tom', name: 'Tom Becker', email: 'tom.becker@example.com', role: 'Sales, finds only people in their groups', privileges: ['create-folders', 'create:data-source', 'create:visual', 'create:dashboard', 'schedule'], seesOwnGroupsOnly: true },
  { id: 'ann', name: 'Ann Lee', email: 'ann.lee@example.com', role: 'Finance, Dashboards page only', privileges: [], pages: ['dashboard'] },
  { id: 'mei', name: 'Mei Tanaka', email: 'mei.tanaka@example.com', role: 'Administrator', privileges: ['administer', 'import', ...CREATE_EVERYTHING, ...TOOLS] },
];

/**
 * People whose accounts were deleted. Their content is kept: what they owned
 * in Shared stays where it is, and their Private space goes to the "Former
 * users" area, which administrators see.
 */
export const FORMER_USERS: LibraryUser[] = [
  { id: 'sam', name: 'Sam Ortiz', email: 'sam.ortiz@example.com', role: 'Deleted on Nov 28, 2026', privileges: [] },
];

/** Stands for everyone with the Administer privilege on a list of who has access. */
export const ADMINISTRATORS_ID = 'administrators';

export const LIBRARY_GROUPS: LibraryGroup[] = [
  { id: 'g-finance', name: 'Finance team', memberIds: ['priya', 'ann'] },
  { id: 'g-marketing', name: 'Marketing team', memberIds: ['diego', 'john'] },
  { id: 'g-sales', name: 'Sales team', memberIds: ['tom', 'mei'] },
];

/** The person the Library is shown for. The prototype lets you switch it. */
export const currentUserId = ref<string>('john');

export function findUser(id: string | null | undefined): LibraryUser | undefined {
  return LIBRARY_USERS.find((user) => user.id === id) ?? FORMER_USERS.find((user) => user.id === id);
}

export function isFormerUser(id: string | null | undefined): boolean {
  return FORMER_USERS.some((user) => user.id === id);
}

export function userName(id: string | null | undefined): string {
  const name = findUser(id)?.name ?? '';
  return isFormerUser(id) ? `${name} (deleted)` : name;
}

export function hasPrivilege(userId: string, privilege: LibraryPrivilege): boolean {
  return findUser(userId)?.privileges.includes(privilege) ?? false;
}

export function principalOf(id: string): Principal {
  if (id === EVERYONE_ID) return { id, name: 'Everyone', kind: 'everyone' };
  if (id === ADMINISTRATORS_ID) return { id, name: 'Administrators', kind: 'group' };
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

/**
 * Who the person can find and see named on a list of who has access, as the
 * product's Share dialog decides it today. Groups: their own, or every group
 * when they manage the access in question (today's "Manage Permissions"
 * holders). Users: everyone, unless the tenant's condition applies to them.
 * Administrators see everyone. Entries for anyone else stay on the list and
 * are counted instead of named.
 */
export function canSeePrincipal(principalId: string, viewerId: string, manages = false): boolean {
  if (principalId === EVERYONE_ID || principalId === ADMINISTRATORS_ID || principalId === viewerId) return true;
  if (hasPrivilege(viewerId, 'administer')) return true;
  const mine = LIBRARY_GROUPS.filter((group) => group.memberIds.includes(viewerId));
  const group = LIBRARY_GROUPS.find((entry) => entry.id === principalId);
  if (group) return manages || group.memberIds.includes(viewerId);
  return !findUser(viewerId)?.seesOwnGroupsOnly || mine.some((entry) => entry.memberIds.includes(principalId));
}

/** The principals the person can pick from, in the pickers' order. */
export function pickablePrincipals(viewerId: string | null | undefined, manages = false): Principal[] {
  const all = allPrincipals();
  return viewerId ? all.filter((principal) => canSeePrincipal(principal.id, viewerId, manages)) : all;
}

/** The people a group stands for; empty for a user or Everyone. */
/** The members of a group; with a viewer, only the ones that person may see. */
export function memberNames(principalId: string, viewerId?: string | null): string[] {
  const group = LIBRARY_GROUPS.find((entry) => entry.id === principalId);
  return (group?.memberIds ?? [])
    .filter((id) => !viewerId || canSeePrincipal(id, viewerId))
    .map((id) => userName(id))
    .filter(Boolean);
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
  if (principalId === ADMINISTRATORS_ID) return hasPrivilege(userId, 'administer');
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
  // A deleted person's Private space is kept, and administrators take care of it.
  if (privateOwner) return [{ principalId: isFormerUser(privateOwner) ? ADMINISTRATORS_ID : privateOwner, level: 'owner' }];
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

/** True for what sits in the Private space of someone whose account was deleted. */
export function isFormerNode(nodes: LibraryNode[], id: string): boolean {
  const [root] = ancestry(nodes, id);
  return root != null && isFormerUser(privateOwnerOf(root.id));
}

/** The strongest entry the node's access list has for the person, "Data access" included. */
function strongestEntry(nodes: LibraryNode[], id: string, userId: string): AccessLevel | null {
  let best: AccessLevel | null = null;
  for (const entry of accessEntries(nodes, id)) {
    if (includesUser(entry.principalId, userId) && rank(entry.level) > rank(best)) best = entry.level;
  }
  return best;
}

/**
 * The level the node's access list gives the person, leaving out what a
 * privilege adds. "Data access" alone is not a level on the item: it does not
 * list it or open it, so it counts as none here.
 */
export function listedLevelOf(nodes: LibraryNode[], id: string, userId: string): AccessLevel | null {
  const best = strongestEntry(nodes, id, userId);
  return best === 'data' ? null : best;
}

/** True when the person is on the node's access list at any level, "Data access" included. */
export function hasOwnAccess(nodes: LibraryNode[], id: string, userId: string): boolean {
  return strongestEntry(nodes, id, userId) != null || levelOf(nodes, id, userId) != null;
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
  /** Private content of someone whose account was deleted. */
  isFormer?: boolean;
}

export function accessSummary(nodes: LibraryNode[], id: string, userId: string): AccessSummary {
  if (isFormerNode(nodes, id)) {
    return {
      label: 'Administrators',
      detail: 'Kept from a deleted user: only administrators see it',
      restricted: false,
      isPrivate: true,
      isFormer: true,
    };
  }
  if (isPrivateNode(nodes, id)) {
    return { label: 'Only you', detail: 'Private: only visible to you', restricted: false, isPrivate: true };
  }
  const node = nodes.find((entry) => entry.id === id);
  const manages = atLeast(levelOf(nodes, id, userId), 'manager');
  const all = sortedAccess(accessEntries(nodes, id));
  const entries = all.filter((entry) => entry.level === 'owner' || canSeePrincipal(entry.principalId, userId, manages));
  const hidden = all.length - entries.length;
  const others = entries.filter((entry) => entry.level !== 'owner');
  const owner = entries.find((entry) => entry.level === 'owner');
  const name = (entry: AccessEntry): string =>
    entry.principalId === userId ? 'You' : principalOf(entry.principalId).name;

  let label: string;
  const more = others.length - 1 + hidden;
  if (others.length === 0 && hidden === 0) label = owner ? `Only ${owner.principalId === userId ? 'you' : name(owner)}` : 'Nobody';
  else if (others.length === 0) label = `${hidden} you can't see`;
  else label = more > 0 ? `${name(others[0])} +${more}` : name(others[0]);

  const lines = entries.map((entry) => `${name(entry)}: ${LEVEL_LABEL[entry.level]}`);
  if (hidden > 0) lines.push(`${hidden} more you can't see`);

  return { label, detail: lines.join('\n'), restricted: node?.restricted === true, isPrivate: false };
}
