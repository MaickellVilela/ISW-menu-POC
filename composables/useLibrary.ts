import { computed, ref } from 'vue';
import type { ConnectorKey } from '~/composables/connectorIcons';
import {
  LIBRARY_USERS,
  PRIVILEGE_LABEL,
  atLeast,
  currentUserId,
  hasPrivilege,
  levelOf,
  privateRootId,
  type Grant,
  type GrantLevel,
  type LibraryPrivilege,
} from '~/composables/libraryAccess';

/**
 * Library prototype: one tree of folders holding connections, data sources,
 * visuals and dashboards, split into a Private space and a Shared space.
 *
 * A node's space is never stored: it is whichever root the node sits under.
 * Sharing is therefore placement: an item is shared by moving or copying it
 * into the Shared tree, and Private folders have no sharing settings at all.
 * Who can reach Shared content is worked out in `libraryAccess.ts`.
 */

export type LibraryScope = 'private' | 'shared';
export type LibraryItemKind = 'connection' | 'data-source' | 'visual' | 'dashboard';
export type LibraryNodeKind = 'folder' | LibraryItemKind;

export interface LibraryNode {
  id: string;
  name: string;
  kind: LibraryNodeKind;
  /** Null only for the root folders. */
  parentId: string | null;
  /** User id of the owner. Empty for the Shared root. */
  owner: string;
  /** ISO timestamp used for sort and display. */
  modifiedAt: string;
  connector?: ConnectorKey | null;
  description?: string;
  tags?: string[];
  /** Ids of what this item is built on: dashboard, visual, data source, connection. */
  builtOn?: string[];
  /** Access granted on this node itself. The rest is inherited from its folder. */
  grants?: Grant[];
  /** True when the node no longer inherits access from its folder. */
  restricted?: boolean;
  /** Visuals: the chart type. */
  visualType?: string;
  /** Data sources: what the product's list shows as cache and security icons. */
  cache?: boolean;
  rowSecurityRules?: number;
  columnSecurity?: boolean;
  /** Dashboards: the delivery schedule, when there is one. */
  schedule?: string;
}

export type TransferAction = 'move' | 'copy';

/** What a drop does: `share` means "ask whether to move or copy into Shared". */
export type DropAction = TransferAction | 'share';

export interface TransferVerdict {
  ok: boolean;
  /** Why the target cannot be used, shown as a tooltip or dialog hint. */
  reason?: string;
}

export const SHARED_ROOT_ID = 'shared';

export const CONNECTOR_LABEL: Record<ConnectorKey, string> = {
  bigquery: 'BigQuery',
  elasticsearch: 'Elasticsearch',
  hive: 'Hive',
  impala: 'Impala',
  mongodb: 'MongoDB',
  postgresql: 'PostgreSQL',
  python: 'Python',
  redshift: 'Redshift',
  s3: 'Amazon S3',
  snowflake: 'Snowflake',
};

export const ITEM_KINDS: LibraryItemKind[] = ['connection', 'data-source', 'visual', 'dashboard'];

export const KIND_LABEL: Record<LibraryNodeKind, string> = {
  folder: 'Folder',
  connection: 'Connection',
  'data-source': 'Data source',
  visual: 'Visual',
  dashboard: 'Dashboard',
};

export const KIND_PLURAL_LABEL: Record<LibraryItemKind, string> = {
  connection: 'Connections',
  'data-source': 'Data sources',
  visual: 'Visuals',
  dashboard: 'Dashboards',
};

export const SCOPE_LABEL: Record<LibraryScope, string> = {
  private: 'Private',
  shared: 'Shared',
};

// --- Pure helpers ---

export function findNode(nodes: LibraryNode[], id: string | null | undefined): LibraryNode | undefined {
  return id ? nodes.find((node) => node.id === id) : undefined;
}

export function isRoot(node: LibraryNode): boolean {
  return node.parentId === null;
}

/** Ancestors from the root down to the node itself. */
export function pathTo(nodes: LibraryNode[], id: string): LibraryNode[] {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const path: LibraryNode[] = [];
  let current = byId.get(id);
  while (current) {
    path.unshift(current);
    current = current.parentId ? byId.get(current.parentId) : undefined;
  }
  return path;
}

export function scopeOf(nodes: LibraryNode[], id: string): LibraryScope {
  const [root] = pathTo(nodes, id);
  return root?.id === SHARED_ROOT_ID ? 'shared' : 'private';
}

export function childrenOf(nodes: LibraryNode[], parentId: string): LibraryNode[] {
  return nodes.filter((node) => node.parentId === parentId);
}

/** True when `id` is `ancestorId` or sits anywhere below it. */
export function isWithin(nodes: LibraryNode[], id: string, ancestorId: string): boolean {
  return pathTo(nodes, id).some((node) => node.id === ancestorId);
}

/** Ids of the nodes and everything below them. */
export function subtreeIds(nodes: LibraryNode[], ids: string[]): Set<string> {
  const result = new Set(ids);
  let grew = true;
  while (grew) {
    grew = false;
    for (const node of nodes) {
      if (node.parentId && result.has(node.parentId) && !result.has(node.id)) {
        result.add(node.id);
        grew = true;
      }
    }
  }
  return result;
}

/** Drops ids whose ancestor is also listed, so a subtree is handled once. */
export function topLevelIds(nodes: LibraryNode[], ids: string[]): string[] {
  return ids.filter((id) => !ids.some((other) => other !== id && isWithin(nodes, id, other)));
}

/** Folders first, then by name: the order every file manager uses. */
export function compareNodes(a: LibraryNode, b: LibraryNode): number {
  if ((a.kind === 'folder') !== (b.kind === 'folder')) return a.kind === 'folder' ? -1 : 1;
  return a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true });
}

/** "Sales", "Sales (2)", "Sales (3)" … among siblings of the same kind. */
export function uniqueName(
  nodes: LibraryNode[],
  parentId: string,
  name: string,
  kind: LibraryNodeKind,
  ignoreId?: string,
): string {
  const taken = new Set(
    childrenOf(nodes, parentId)
      .filter((node) => node.kind === kind && node.id !== ignoreId)
      .map((node) => node.name.trim().toLowerCase()),
  );
  if (!taken.has(name.trim().toLowerCase())) return name;
  let index = 2;
  while (taken.has(`${name} (${index})`.toLowerCase())) index += 1;
  return `${name} (${index})`;
}

// --- What an item is built on ---

/** Everything the items, and what is inside the folders, are built on, directly or not. */
export function dependenciesOf(nodes: LibraryNode[], ids: string[]): Set<string> {
  const found = new Set<string>();
  const queue = [...subtreeIds(nodes, ids)];
  while (queue.length > 0) {
    const node = findNode(nodes, queue.pop());
    for (const id of node?.builtOn ?? []) {
      if (!found.has(id)) {
        found.add(id);
        queue.push(id);
      }
    }
  }
  return found;
}

/**
 * Private items the sources are built on and that are not going with them.
 * Shared content cannot depend on Private content, so these come along.
 */
export function privateDependencies(nodes: LibraryNode[], sourceIds: string[]): LibraryNode[] {
  const going = subtreeIds(nodes, sourceIds);
  return [...dependenciesOf(nodes, sourceIds)]
    .filter((id) => !going.has(id) && scopeOf(nodes, id) === 'private')
    .map((id) => findNode(nodes, id))
    .filter((node): node is LibraryNode => node != null);
}

/** The items built directly on this one. */
export function dependentsOf(nodes: LibraryNode[], id: string): LibraryNode[] {
  return nodes.filter((node) => node.builtOn?.includes(id));
}

/**
 * What the "Built on" column names, as the product's lists do: the data
 * sources behind a dashboard or a visual, and the connections behind a data
 * source.
 */
export function builtOnOf(nodes: LibraryNode[], node: LibraryNode): LibraryNode[] {
  if (node.kind === 'folder' || node.kind === 'connection') return [];
  const wanted: LibraryItemKind = node.kind === 'data-source' ? 'connection' : 'data-source';
  const candidates = node.kind === 'dashboard' ? [...dependenciesOf(nodes, [node.id])] : (node.builtOn ?? []);
  return candidates
    .map((id) => findNode(nodes, id))
    .filter((entry): entry is LibraryNode => entry?.kind === wanted);
}

/** "PostgreSQL" for a connection or data source, the chart type for a visual. */
export function subtypeOf(node: LibraryNode): string | null {
  if (node.kind === 'visual') return node.visualType ?? null;
  if (node.kind === 'connection' || node.kind === 'data-source') {
    return node.connector ? CONNECTOR_LABEL[node.connector] : null;
  }
  return null;
}

// --- Rules ---

/** A name for a message, without revealing content the person cannot see. */
function nameFor(nodes: LibraryNode[], node: LibraryNode, userId: string): string {
  return levelOf(nodes, node.id, userId) ? `"${node.name}"` : 'content you can\'t see';
}

/**
 * The rules of the two spaces, in one place.
 * Where it lands: your own Private space, or a Shared folder you can edit.
 * The Shared root holds folders only.
 * What leaves: a copy needs nothing more. A move inside Shared needs Editor on
 * the item and on its folder. A move from Shared to Private takes it away from
 * everyone else, so only its owner can do it, and not while shared content is
 * built on it.
 */
export function checkTransfer(
  nodes: LibraryNode[],
  sourceIds: string[],
  targetId: string,
  action: TransferAction,
  userId: string,
): TransferVerdict {
  const target = findNode(nodes, targetId);
  if (!target || target.kind !== 'folder') return { ok: false, reason: 'Choose a folder.' };

  const sources = sourceIds
    .map((id) => findNode(nodes, id))
    .filter((node): node is LibraryNode => node != null);
  if (sources.length === 0) return { ok: false };
  if (sources.some(isRoot)) {
    return { ok: false, reason: 'Private and Shared themselves stay where they are.' };
  }

  if (sources.some((source) => source.kind === 'folder' && isWithin(nodes, targetId, source.id))) {
    return { ok: false, reason: `A folder can't be ${action === 'move' ? 'moved' : 'copied'} into itself.` };
  }
  if (action === 'move' && sources.every((source) => source.parentId === targetId)) {
    return { ok: false, reason: 'Already in this folder.' };
  }

  const targetScope = scopeOf(nodes, targetId);
  if (targetScope === 'private') {
    if (levelOf(nodes, targetId, userId) !== 'owner') return { ok: false, reason: 'This Private space is not yours.' };
  } else if (isRoot(target)) {
    if (sources.some((source) => source.kind !== 'folder')) {
      return { ok: false, reason: 'Shared holds folders only. Choose a folder inside it.' };
    }
    if (!hasPrivilege(userId, 'create-folders')) {
      return { ok: false, reason: `A top-level shared folder needs the "${PRIVILEGE_LABEL['create-folders']}" privilege.` };
    }
  } else if (!atLeast(levelOf(nodes, targetId, userId), 'editor')) {
    return { ok: false, reason: `You need Editor access to add to "${target.name}".` };
  }

  if (action === 'copy') return { ok: true };

  const sharedSources = sources.filter((source) => scopeOf(nodes, source.id) === 'shared');
  if (sharedSources.length === 0) return { ok: true };

  if (targetScope === 'private') {
    const leaving = subtreeIds(nodes, sharedSources.map((source) => source.id));
    if ([...leaving].some((id) => findNode(nodes, id)?.owner !== userId)) {
      return { ok: false, reason: 'Only the owner can move shared content to Private. Copy it instead.' };
    }
    const dependent = nodes.find(
      (node) =>
        !leaving.has(node.id) &&
        scopeOf(nodes, node.id) === 'shared' &&
        node.builtOn?.some((id) => leaving.has(id)),
    );
    if (dependent) {
      return { ok: false, reason: `Shared content is built on it (${nameFor(nodes, dependent, userId)}). Copy it instead.` };
    }
    return { ok: true };
  }

  for (const source of sharedSources) {
    const parent = findNode(nodes, source.parentId);
    const level = levelOf(nodes, source.id, userId);
    // A top-level folder has no folder above it to edit, so moving it takes Manager.
    const folderAllows =
      !parent || isRoot(parent) ? atLeast(level, 'manager') : atLeast(levelOf(nodes, parent.id, userId), 'editor');
    if (!atLeast(level, 'editor') || !folderAllows) {
      return { ok: false, reason: `You need Editor access to "${source.name}" and to the folder it is in.` };
    }
  }
  return { ok: true };
}

/**
 * What dropping the sources on a folder does, following file-manager habits:
 * a drop inside one space moves, a drop from Shared into Private copies (like
 * dragging between two drives), and a drop from Private into Shared asks.
 */
export function dropActionFor(
  nodes: LibraryNode[],
  sourceIds: string[],
  targetId: string,
  userId: string,
): DropAction | null {
  const target = findNode(nodes, targetId);
  if (!target || target.kind !== 'folder' || sourceIds.length === 0) return null;

  const targetScope = scopeOf(nodes, targetId);
  const sourceScopes = sourceIds.map((id) => scopeOf(nodes, id));

  if (targetScope === 'shared' && sourceScopes.includes('private')) {
    return checkTransfer(nodes, sourceIds, targetId, 'move', userId).ok ? 'share' : null;
  }
  if (targetScope === 'private' && sourceScopes.includes('shared')) {
    return checkTransfer(nodes, sourceIds, targetId, 'copy', userId).ok ? 'copy' : null;
  }
  return checkTransfer(nodes, sourceIds, targetId, 'move', userId).ok ? 'move' : null;
}

/** Whether "Move to…" has anywhere to go: Shared content needs Editor before it can move at all. */
export function checkMovable(nodes: LibraryNode[], ids: string[], userId: string): TransferVerdict {
  const blocked = ids
    .map((id) => findNode(nodes, id))
    .find((node) => node && scopeOf(nodes, node.id) === 'shared' && !atLeast(levelOf(nodes, node.id, userId), 'editor'));
  return blocked ? { ok: false, reason: `You need Editor access to move "${blocked.name}".` } : { ok: true };
}

export function checkRename(nodes: LibraryNode[], id: string, userId: string): TransferVerdict {
  const node = findNode(nodes, id);
  if (!node || isRoot(node)) return { ok: false };
  return atLeast(levelOf(nodes, id, userId), 'editor')
    ? { ok: true }
    : { ok: false, reason: `You need Editor access to rename "${node.name}".` };
}

/**
 * Creating needs the privilege for that kind, as in the product, and Editor on
 * the folder. Your own Private folders are yours to organise.
 */
export function checkCreate(
  nodes: LibraryNode[],
  parentId: string,
  kind: LibraryNodeKind,
  userId: string,
): TransferVerdict {
  const parent = findNode(nodes, parentId);
  if (!parent || parent.kind !== 'folder') return { ok: false };

  const privilege: LibraryPrivilege = kind === 'folder' ? 'create-folders' : `create:${kind}`;
  const needsPrivilege = { ok: false, reason: `Needs the "${PRIVILEGE_LABEL[privilege]}" privilege.` };

  if (scopeOf(nodes, parentId) === 'private') {
    if (levelOf(nodes, parentId, userId) !== 'owner') return { ok: false };
    return kind === 'folder' || hasPrivilege(userId, privilege) ? { ok: true } : needsPrivilege;
  }
  if (isRoot(parent) && kind !== 'folder') {
    return { ok: false, reason: 'Shared holds folders only. Open a folder first.' };
  }
  if (!hasPrivilege(userId, privilege)) return needsPrivilege;
  if (!isRoot(parent) && !atLeast(levelOf(nodes, parentId, userId), 'editor')) {
    return { ok: false, reason: `You need Editor access to add to "${parent.name}".` };
  }
  return { ok: true };
}

/**
 * Deleting follows the product: it takes Manager, a folder has to be empty,
 * and nothing can go while other content is built on it.
 */
export function checkDelete(nodes: LibraryNode[], ids: string[], userId: string): TransferVerdict {
  const targets = ids
    .map((id) => findNode(nodes, id))
    .filter((node): node is LibraryNode => node != null);
  if (targets.length === 0) return { ok: false };
  if (targets.some(isRoot)) return { ok: false, reason: 'Private and Shared themselves can\'t be deleted.' };

  const doomed = new Set(targets.map((node) => node.id));
  for (const target of targets) {
    if (!atLeast(levelOf(nodes, target.id, userId), 'manager')) {
      return { ok: false, reason: `You need Manager access to delete "${target.name}".` };
    }
    if (target.kind === 'folder' && childrenOf(nodes, target.id).some((child) => !doomed.has(child.id))) {
      return { ok: false, reason: `"${target.name}" isn't empty. Move or delete what is inside it first.` };
    }
    const dependents = dependentsOf(nodes, target.id).filter((node) => !doomed.has(node.id));
    // Name one the person can see, so they know where to look.
    const dependent = dependents.find((node) => levelOf(nodes, node.id, userId)) ?? dependents[0];
    if (dependent) {
      return { ok: false, reason: `"${target.name}" is in use: ${nameFor(nodes, dependent, userId)} is built on it.` };
    }
  }
  return { ok: true };
}

let idCounter = 0;

function nextId(prefix: string): string {
  idCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${idCounter}`;
}

type LandingAccess = Pick<LibraryNode, 'grants' | 'restricted'>;

const INHERITS: LandingAccess = { grants: undefined, restricted: undefined };
const OWNER_ONLY: LandingAccess = { grants: [], restricted: true };

/**
 * The access something starts with when it arrives in Shared from Private or
 * as a copy. Chosen people make it Restricted; a new top-level folder starts
 * with its owner only, as in the product; anything else inherits its folder.
 */
function landingAccess(intoRoot: boolean, grants: Grant[] | null | undefined): LandingAccess {
  if (grants) return { grants, restricted: true };
  return intoRoot ? OWNER_ONLY : INHERITS;
}

/**
 * What a dependency that comes along starts with. It follows the product's
 * share cascade: a visual gets the same audience as the dashboard, while data
 * sources and connections stay with their owner and are used through it.
 */
function companionAccess(node: LibraryNode, main: LandingAccess): LandingAccess {
  return node.kind === 'visual' ? main : OWNER_ONLY;
}

export interface TransferOptions {
  /** "Only specific people": the sources land Restricted with these grants. */
  grants?: Grant[] | null;
}

export function moveNodes(
  nodes: LibraryNode[],
  sourceIds: string[],
  targetId: string,
  options: TransferOptions = {},
): LibraryNode[] {
  const top = topLevelIds(nodes, sourceIds);
  const target = findNode(nodes, targetId);
  const targetScope = scopeOf(nodes, targetId);
  const intoRoot = target != null && isRoot(target);
  const companions = targetScope === 'shared' ? privateDependencies(nodes, top) : [];
  const main = landingAccess(intoRoot, options.grants);

  let result = nodes;
  const relocate = (id: string, parentId: string, access: LandingAccess | null): void => {
    const source = findNode(result, id);
    if (!source || source.parentId === parentId) return;
    const name = uniqueName(result, parentId, source.name, source.kind, id);
    // Crossing between Private and Shared resets the access of everything that moves.
    const inside = access ? subtreeIds(result, [id]) : null;
    result = result.map((node) => {
      if (node.id === id) return { ...node, parentId, name, ...(access ?? {}) };
      return inside?.has(node.id) ? { ...node, ...INHERITS } : node;
    });
  };

  for (const id of top) {
    const crossing = scopeOf(result, id) !== targetScope;
    relocate(id, targetId, crossing ? (targetScope === 'shared' ? main : INHERITS) : null);
  }
  // The Shared root holds folders only, so dependencies go inside the first folder moved.
  const companionHome = intoRoot ? top[0] : targetId;
  for (const companion of companions) relocate(companion.id, companionHome, companionAccess(companion, main));

  return result;
}

export interface CopyResult {
  nodes: LibraryNode[];
  /** Ids of the new top-level copies, in source order. */
  createdIds: string[];
}

/**
 * A copy belongs to whoever makes it and carries none of the original's
 * grants. Only what the person can see is copied.
 */
export function copyNodes(
  nodes: LibraryNode[],
  sourceIds: string[],
  targetId: string,
  userId: string,
  options: TransferOptions = {},
  now: string = new Date().toISOString(),
): CopyResult {
  const top = topLevelIds(nodes, sourceIds);
  const target = findNode(nodes, targetId);
  const intoRoot = target != null && isRoot(target);
  const toShared = scopeOf(nodes, targetId) === 'shared';
  const main = toShared ? landingAccess(intoRoot, options.grants) : INHERITS;

  let result = nodes;
  const createdIds: string[] = [];
  const copyOf = new Map<string, string>();

  function cloneInto(source: LibraryNode, parentId: string, name: string, access: LandingAccess): string {
    const id = nextId(source.kind);
    copyOf.set(source.id, id);
    result = [...result, { ...source, id, parentId, name, owner: userId, modifiedAt: now, ...access }];
    for (const child of childrenOf(nodes, source.id)) {
      if (levelOf(nodes, child.id, userId)) cloneInto(child, id, child.name, INHERITS);
    }
    return id;
  }

  for (const id of top) {
    const source = findNode(nodes, id);
    if (!source) continue;
    const base = source.parentId === targetId ? `Copy of ${source.name}` : source.name;
    createdIds.push(cloneInto(source, targetId, uniqueName(result, targetId, base, source.kind), main));
  }

  const companionHome = intoRoot ? createdIds[0] : targetId;
  for (const companion of toShared ? privateDependencies(nodes, top) : []) {
    const name = uniqueName(result, companionHome, companion.name, companion.kind);
    cloneInto(companion, companionHome, name, companionAccess(companion, main));
  }

  // Copies made together point at each other, not at the originals.
  const created = new Set(copyOf.values());
  result = result.map((node) =>
    created.has(node.id) && node.builtOn
      ? { ...node, builtOn: node.builtOn.map((id) => copyOf.get(id) ?? id) }
      : node,
  );

  return { nodes: result, createdIds };
}

export function deleteNodes(nodes: LibraryNode[], ids: string[]): LibraryNode[] {
  const doomed = subtreeIds(nodes, ids.filter((id) => findNode(nodes, id)?.parentId != null));
  return nodes.filter((node) => !doomed.has(node.id));
}

export function validateName(name: string): string | null {
  if (name.trim().length === 0) return 'Enter a name.';
  if (name.trim().length > 80) return 'Use 80 characters or fewer.';
  return null;
}

// --- Seed content ---

function seedNodes(): LibraryNode[] {
  const at = (date: string, time = '12:00') => `${date}T${time}:00.000Z`;
  const john = 'john';
  const priya = 'priya';
  const diego = 'diego';
  const tom = 'tom';
  const mei = 'mei';
  const mine = privateRootId(john);

  return [
    // One Private root per person. Nobody else ever sees inside it.
    ...LIBRARY_USERS.map(
      (user): LibraryNode => ({
        id: privateRootId(user.id),
        name: 'Private',
        kind: 'folder',
        parentId: null,
        owner: user.id,
        modifiedAt: at('2026-12-10'),
      }),
    ),

    { id: 'p-drafts', name: 'Drafts', kind: 'folder', parentId: mine, owner: john, modifiedAt: at('2026-12-09', '16:20') },
    { id: 'p-churn-ds', name: 'Churn exploration', kind: 'data-source', parentId: 'p-drafts', owner: john, modifiedAt: at('2026-12-09', '16:20'), connector: 'postgresql', builtOn: ['p-local-pg'], description: 'Churn signals joined from orders and support tickets.', tags: ['churn', 'draft'], cache: false },
    { id: 'p-churn-vis', name: 'Churn by cohort', kind: 'visual', parentId: 'p-drafts', owner: john, modifiedAt: at('2026-12-08', '10:05'), visualType: 'Bars', builtOn: ['p-churn-ds'], description: 'Churn rate by signup cohort.', tags: ['churn'] },
    { id: 'p-retention', name: 'Retention draft', kind: 'dashboard', parentId: 'p-drafts', owner: john, modifiedAt: at('2026-12-08', '11:40'), builtOn: ['p-churn-vis'], description: 'Working draft of the retention review.', tags: ['churn'] },
    { id: 'p-sandbox', name: 'Sandbox', kind: 'folder', parentId: mine, owner: john, modifiedAt: at('2026-11-30', '09:12') },
    { id: 'p-local-pg', name: 'Local Postgres', kind: 'connection', parentId: 'p-sandbox', owner: john, modifiedAt: at('2026-11-18', '14:02'), connector: 'postgresql', description: 'Local database for experiments.' },
    { id: 'p-orders', name: 'Sample orders', kind: 'data-source', parentId: 'p-sandbox', owner: john, modifiedAt: at('2026-11-30', '09:12'), connector: 'postgresql', builtOn: ['p-local-pg'], cache: true },
    { id: 'p-experiments', name: 'Experiments', kind: 'folder', parentId: 'p-sandbox', owner: john, modifiedAt: at('2026-11-21', '17:45') },
    { id: 'p-forecast-test', name: 'Forecast test', kind: 'visual', parentId: 'p-experiments', owner: john, modifiedAt: at('2026-11-21', '17:45'), visualType: 'Line', builtOn: ['p-orders'] },
    { id: 'p-snowflake', name: 'My Snowflake trial', kind: 'connection', parentId: mine, owner: john, modifiedAt: at('2026-10-02', '08:30'), connector: 'snowflake' },
    { id: 'p-sessions', name: 'Web sessions (personal)', kind: 'data-source', parentId: mine, owner: john, modifiedAt: at('2026-12-10', '13:15'), connector: 'bigquery', builtOn: ['s-mkt-conn'], description: 'My own cut of the web sessions table.', tags: ['web'], cache: true },
    { id: 'p-sessions-vis', name: 'Sessions by channel', kind: 'visual', parentId: mine, owner: john, modifiedAt: at('2026-12-04', '15:50'), visualType: 'Stacked bars', builtOn: ['p-sessions'] },
    { id: 'p-checkin', name: 'My weekly check-in', kind: 'dashboard', parentId: mine, owner: john, modifiedAt: at('2026-12-01', '09:00'), builtOn: ['p-sessions-vis', 's-spend'], description: 'The numbers I check every Monday.' },

    { id: 'pp-budget', name: 'Budget scratchpad', kind: 'dashboard', parentId: privateRootId(priya), owner: priya, modifiedAt: at('2026-12-06', '18:10'), builtOn: ['s-rev-budget'] },

    // Shared: the root is open to the tenant and holds folders only.
    { id: SHARED_ROOT_ID, name: 'Shared', kind: 'folder', parentId: null, owner: '', modifiedAt: at('2026-12-11') },

    // John is a Viewer here through a grant of his own; the Finance team edits.
    { id: 's-finance', name: 'Finance', kind: 'folder', parentId: SHARED_ROOT_ID, owner: priya, modifiedAt: at('2026-12-11', '08:45'), restricted: true, grants: [{ principalId: 'g-finance', level: 'editor' }, { principalId: john, level: 'viewer' }], description: 'Finance reporting and the data behind it.' },
    { id: 's-fin-conn', name: 'Finance Warehouse', kind: 'connection', parentId: 's-finance', owner: priya, modifiedAt: at('2026-06-14', '10:00'), connector: 'snowflake' },
    // Restricted inside the folder: the Finance team only, so John cannot see it.
    { id: 's-ledger', name: 'General Ledger', kind: 'data-source', parentId: 's-finance', owner: priya, modifiedAt: at('2026-11-03', '11:30'), connector: 'snowflake', builtOn: ['s-fin-conn'], restricted: true, grants: [{ principalId: 'g-finance', level: 'viewer' }], description: 'Posted journal lines from the finance warehouse.', tags: ['finance', 'ledger'], cache: true, rowSecurityRules: 2, columnSecurity: true },
    { id: 's-rev-budget', name: 'Revenue vs. budget', kind: 'visual', parentId: 's-finance', owner: priya, modifiedAt: at('2026-12-02', '14:20'), visualType: 'Bars and line', builtOn: ['s-ledger'], tags: ['finance'] },
    { id: 's-close', name: 'Monthly close', kind: 'dashboard', parentId: 's-finance', owner: priya, modifiedAt: at('2026-12-11', '08:45'), builtOn: ['s-rev-budget'], description: 'Close status, accruals and variance for the month.', tags: ['finance', 'close'], schedule: 'Monthly, on day 1 at 08:00' },
    { id: 's-quarterly', name: 'Quarterly reviews', kind: 'folder', parentId: 's-finance', owner: priya, modifiedAt: at('2026-10-15', '16:00') },
    { id: 's-q3', name: 'Q3 2026 review', kind: 'dashboard', parentId: 's-quarterly', owner: priya, modifiedAt: at('2026-10-15', '16:00'), builtOn: ['s-rev-budget'], tags: ['finance'] },
    { id: 's-q2', name: 'Q2 2026 review', kind: 'dashboard', parentId: 's-quarterly', owner: john, modifiedAt: at('2026-07-12', '12:25'), builtOn: ['s-rev-budget'], tags: ['finance'] },

    // John is an Editor here as a member of the Marketing team.
    { id: 's-marketing', name: 'Marketing', kind: 'folder', parentId: SHARED_ROOT_ID, owner: diego, modifiedAt: at('2026-12-07', '09:30'), restricted: true, grants: [{ principalId: 'g-marketing', level: 'editor' }] },
    { id: 's-mkt-conn', name: 'Campaign Lake', kind: 'connection', parentId: 's-marketing', owner: diego, modifiedAt: at('2026-05-22', '13:00'), connector: 'bigquery', description: 'Campaign and web analytics lake.' },
    { id: 's-campaigns', name: 'Marketing Campaigns', kind: 'data-source', parentId: 's-marketing', owner: diego, modifiedAt: at('2026-12-07', '09:30'), connector: 'bigquery', builtOn: ['s-mkt-conn'], tags: ['campaigns'], cache: true },
    { id: 's-spend', name: 'Spend by channel', kind: 'visual', parentId: 's-marketing', owner: john, modifiedAt: at('2026-11-26', '15:10'), visualType: 'Stacked bars', builtOn: ['s-campaigns'], description: 'Media spend split by channel.', tags: ['campaigns'] },
    { id: 's-performance', name: 'Campaign performance', kind: 'dashboard', parentId: 's-marketing', owner: diego, modifiedAt: at('2026-12-05', '17:35'), builtOn: ['s-spend', 's-funnel'], tags: ['campaigns'], schedule: 'Weekly, on Monday at 07:00' },
    { id: 's-campaigns-2026', name: 'Campaigns 2026', kind: 'folder', parentId: 's-marketing', owner: diego, modifiedAt: at('2026-09-18', '10:40') },
    { id: 's-funnel', name: 'Launch funnel', kind: 'visual', parentId: 's-campaigns-2026', owner: diego, modifiedAt: at('2026-09-18', '10:40'), visualType: 'Funnel', builtOn: ['s-campaigns'] },

    // Everyone can view Sales; its connection is restricted to the Sales team.
    { id: 's-sales', name: 'Sales', kind: 'folder', parentId: SHARED_ROOT_ID, owner: tom, modifiedAt: at('2026-12-03', '11:15'), restricted: true, grants: [{ principalId: 'g-sales', level: 'editor' }, { principalId: 'everyone', level: 'viewer' }] },
    { id: 's-crm', name: 'CRM Replica', kind: 'connection', parentId: 's-sales', owner: tom, modifiedAt: at('2026-04-09', '09:00'), connector: 'redshift', restricted: true, grants: [{ principalId: 'g-sales', level: 'viewer' }] },
    { id: 's-opps', name: 'Opportunities', kind: 'data-source', parentId: 's-sales', owner: tom, modifiedAt: at('2026-11-28', '14:50'), connector: 'redshift', builtOn: ['s-crm'], cache: true, rowSecurityRules: 1 },
    { id: 's-pipeline', name: 'Pipeline by stage', kind: 'visual', parentId: 's-sales', owner: tom, modifiedAt: at('2026-12-03', '11:15'), visualType: 'Bars', builtOn: ['s-opps'] },
    { id: 's-forecast', name: 'Sales forecast', kind: 'dashboard', parentId: 's-sales', owner: tom, modifiedAt: at('2026-12-01', '16:05'), builtOn: ['s-pipeline'], description: 'Forecast against quota by region.' },

    // Not restricted, so it inherits the root: everyone can view.
    { id: 's-company', name: 'Company', kind: 'folder', parentId: SHARED_ROOT_ID, owner: mei, modifiedAt: at('2026-12-09', '08:00') },
    { id: 's-kpis', name: 'Company KPIs', kind: 'dashboard', parentId: 's-company', owner: priya, modifiedAt: at('2026-12-09', '08:00'), builtOn: ['s-pipeline', 's-rev-budget'], description: 'The numbers every team reviews on Monday.', tags: ['kpi'] },

    // John's own shared folder.
    { id: 's-analytics', name: 'Analytics', kind: 'folder', parentId: SHARED_ROOT_ID, owner: john, modifiedAt: at('2026-12-10', '10:30'), restricted: true, grants: [{ principalId: priya, level: 'editor' }, { principalId: 'g-marketing', level: 'viewer' }] },
    { id: 's-web-ds', name: 'Web sessions', kind: 'data-source', parentId: 's-analytics', owner: john, modifiedAt: at('2026-12-10', '10:30'), connector: 'bigquery', builtOn: ['s-mkt-conn'], tags: ['web'], cache: true },
    { id: 's-traffic', name: 'Traffic by source', kind: 'visual', parentId: 's-analytics', owner: john, modifiedAt: at('2026-12-08', '09:20'), visualType: 'Line', builtOn: ['s-web-ds'], tags: ['web'] },
    { id: 's-growth', name: 'Growth overview', kind: 'dashboard', parentId: 's-analytics', owner: john, modifiedAt: at('2026-12-09', '15:00'), builtOn: ['s-traffic', 's-spend'], description: 'Traffic, spend and signups in one place.', tags: ['growth'] },

    // Owner only: John does not see this folder at all.
    { id: 's-people', name: 'People', kind: 'folder', parentId: SHARED_ROOT_ID, owner: mei, modifiedAt: at('2026-11-20', '12:00'), restricted: true, grants: [] },
    { id: 's-hris', name: 'Headcount', kind: 'data-source', parentId: 's-people', owner: mei, modifiedAt: at('2026-11-20', '12:00'), connector: 'postgresql', rowSecurityRules: 3, columnSecurity: true },
    { id: 's-headcount', name: 'Headcount plan', kind: 'dashboard', parentId: 's-people', owner: mei, modifiedAt: at('2026-11-19', '10:10'), builtOn: ['s-hris'] },
  ];
}

// --- Store (in memory: a reload brings the seed content back) ---

const nodes = ref<LibraryNode[]>(seedNodes());
const undoSnapshot = ref<LibraryNode[] | null>(null);
/** Favorites are personal: one list of ids per person. */
const favorites = ref<Record<string, string[]>>({ john: ['s-close', 's-growth', 'p-checkin'] });

function commit(next: LibraryNode[]): void {
  undoSnapshot.value = nodes.value;
  nodes.value = next;
}

export function useLibrary() {
  const favoriteIds = computed(() => new Set(favorites.value[currentUserId.value] ?? []));

  function toggleFavorite(id: string): void {
    const mine = favorites.value[currentUserId.value] ?? [];
    favorites.value = {
      ...favorites.value,
      [currentUserId.value]: mine.includes(id) ? mine.filter((entry) => entry !== id) : [...mine, id],
    };
  }

  function createFolder(parentId: string, name: string): string {
    const id = nextId('folder');
    commit([
      ...nodes.value,
      {
        id,
        name: uniqueName(nodes.value, parentId, name.trim(), 'folder'),
        kind: 'folder',
        parentId,
        owner: currentUserId.value,
        modifiedAt: new Date().toISOString(),
        // A new top-level shared folder starts with its creator only, as in the product.
        ...(parentId === SHARED_ROOT_ID ? OWNER_ONLY : {}),
      },
    ]);
    return id;
  }

  /** Stand-in for the real editors: drops an empty item into the folder. */
  /** `extra` carries what a creation flow already knows, e.g. the data source a new visual is built on. */
  function createItem(
    parentId: string,
    kind: LibraryItemKind,
    extra: Pick<LibraryNode, 'builtOn' | 'visualType'> = {},
  ): string {
    const id = nextId(kind);
    const hasConnector = kind === 'connection' || kind === 'data-source';
    commit([
      ...nodes.value,
      {
        id,
        name: uniqueName(nodes.value, parentId, `Untitled ${KIND_LABEL[kind].toLowerCase()}`, kind),
        kind,
        parentId,
        owner: currentUserId.value,
        modifiedAt: new Date().toISOString(),
        connector: hasConnector ? 'postgresql' : null,
        ...extra,
      },
    ]);
    return id;
  }

  function rename(id: string, name: string): void {
    const node = findNode(nodes.value, id);
    if (!node || !node.parentId || !checkRename(nodes.value, id, currentUserId.value).ok) return;
    const nextName = uniqueName(nodes.value, node.parentId, name.trim(), node.kind, id);
    commit(
      nodes.value.map((entry) =>
        entry.id === id ? { ...entry, name: nextName, modifiedAt: new Date().toISOString() } : entry,
      ),
    );
  }

  function move(sourceIds: string[], targetId: string, options: TransferOptions = {}): boolean {
    if (!checkTransfer(nodes.value, sourceIds, targetId, 'move', currentUserId.value).ok) return false;
    commit(moveNodes(nodes.value, sourceIds, targetId, options));
    return true;
  }

  function copy(sourceIds: string[], targetId: string, options: TransferOptions = {}): string[] {
    if (!checkTransfer(nodes.value, sourceIds, targetId, 'copy', currentUserId.value).ok) return [];
    const result = copyNodes(nodes.value, sourceIds, targetId, currentUserId.value, options);
    commit(result.nodes);
    return result.createdIds;
  }

  function remove(ids: string[]): boolean {
    if (!checkDelete(nodes.value, ids, currentUserId.value).ok) return false;
    commit(deleteNodes(nodes.value, ids));
    return true;
  }

  /** Replaces what is granted on the node itself and whether it still inherits. */
  function setAccess(id: string, grants: Grant[], restricted: boolean): void {
    commit(
      nodes.value.map((entry) =>
        entry.id === id
          ? { ...entry, grants: grants.length > 0 || restricted ? grants : undefined, restricted: restricted || undefined }
          : entry,
      ),
    );
  }

  /** The previous owner stays on as an Editor, the product's default for a hand-over. */
  /** Hands the node to a new owner. The previous owner stays on at `keepAs`, Editor unless said otherwise. */
  function transferOwnership(id: string, newOwnerId: string, keepAs: GrantLevel = 'editor'): void {
    const node = findNode(nodes.value, id);
    if (!node || isRoot(node) || node.owner === newOwnerId) return;
    const grants = (node.grants ?? []).filter(
      (grant) => grant.principalId !== newOwnerId && grant.principalId !== node.owner,
    );
    if (node.owner) grants.push({ principalId: node.owner, level: keepAs });
    commit(nodes.value.map((entry) => (entry.id === id ? { ...entry, owner: newOwnerId, grants } : entry)));
  }

  /** Reverts the last change. Returns false when there is nothing to undo. */
  function undo(): boolean {
    if (!undoSnapshot.value) return false;
    nodes.value = undoSnapshot.value;
    undoSnapshot.value = null;
    return true;
  }

  return {
    nodes,
    currentUserId,
    favoriteIds,
    toggleFavorite,
    createFolder,
    createItem,
    rename,
    move,
    copy,
    remove,
    setAccess,
    transferOwnership,
    undo,
  };
}
