import { atLeast, levelOf } from '~/composables/libraryAccess';
import {
  ITEM_KINDS,
  KIND_LABEL,
  canEmbed,
  canExport,
  canSchedule,
  checkCreate,
  checkDelete,
  checkEmbed,
  checkExport,
  checkHandOver,
  checkImport,
  checkMovable,
  checkRename,
  checkSchedule,
  checkSecurity,
  checkSourceTool,
  checkTags,
  checkVisualTypes,
  findNode,
  hasTags,
  isFormerSpace,
  isRoot,
  scopeOf,
  type LibraryItemKind,
  type LibraryNode,
  type TransferVerdict,
} from '~/composables/useLibrary';

/** Everything a menu, the selection bar or a keyboard shortcut can ask for. */
export type LibraryCommand =
  | 'open'
  | 'new-folder'
  | 'rename'
  | 'share'
  | 'move'
  | 'copy'
  | 'access'
  | 'details'
  | 'delete'
  // What the product's own lists offer on a row, kept as they are.
  | 'tags'
  | 'row-security'
  | 'field-security'
  | 'schedule'
  | 'embed'
  | 'export'
  | 'import'
  | 'clear-cache'
  | 'visual-types'
  | 'materialized-views'
  // For what is kept from a deleted user.
  | 'hand-over'
  | `create:${LibraryItemKind}`
  | `column:${string}`
  | `tag:${string}`;

export interface LibraryMenuEntry {
  command: LibraryCommand;
  label: string;
  danger?: boolean;
  dividerBefore?: boolean;
  shortcut?: string;
  /** Shown but not available; `reason` says why, so nothing just goes missing. */
  disabled?: boolean;
  reason?: string;
  /** Set for entries that switch something on and off: draws a check mark. */
  checked?: boolean;
}

function gate(verdict: TransferVerdict): Pick<LibraryMenuEntry, 'disabled' | 'reason'> {
  return verdict.ok ? {} : { disabled: true, reason: verdict.reason };
}

/**
 * The Create button: a folder first, then one entry per kind of library item,
 * then Import. On a type page only that type is offered, as on today's page.
 */
export function createMenuEntries(
  nodes: LibraryNode[],
  folderId: string,
  userId: string,
  onlyKind: LibraryItemKind | null = null,
): LibraryMenuEntry[] {
  const kinds = onlyKind ? [onlyKind] : ITEM_KINDS;
  // The product imports dashboards, visuals and data sources; the rest travel inside those files.
  const importable = !onlyKind || canExport(onlyKind);
  return [
    { command: 'new-folder', label: 'Folder', ...gate(checkCreate(nodes, folderId, 'folder', userId)) },
    ...kinds.map(
      (kind, index): LibraryMenuEntry => ({
        command: `create:${kind}`,
        label: KIND_LABEL[kind],
        dividerBefore: index === 0,
        ...gate(checkCreate(nodes, folderId, kind, userId)),
      }),
    ),
    ...(importable
      ? [
          {
            command: 'import' as const,
            label: onlyKind ? `Import ${KIND_LABEL[onlyKind].toLowerCase()}…` : 'Import…',
            dividerBefore: true,
            ...gate(checkImport(nodes, folderId, userId)),
          },
        ]
      : []),
  ];
}

/**
 * The menu for a selection. `Share…` is offered only for Private content,
 * because that is how it gets shared; Shared content offers its access
 * instead. What the person's level does not allow stays listed, disabled,
 * with the reason. The entries the product's own lists have for one kind
 * (tags, data security, schedule, embed, export and the data source tools)
 * follow, each only for the kinds that have it today.
 */
export function menuEntriesFor(
  nodes: LibraryNode[],
  ids: string[],
  userId: string,
  options: { newFolderInside?: boolean; folderId?: string } = {},
): LibraryMenuEntry[] {
  const targets = ids
    .map((id) => findNode(nodes, id))
    .filter((node): node is LibraryNode => node != null);

  if (targets.length === 0) {
    const verdict = options.folderId ? checkCreate(nodes, options.folderId, 'folder', userId) : { ok: true };
    return [{ command: 'new-folder', label: 'New folder', ...gate(verdict) }];
  }

  const single = targets.length === 1 ? targets[0] : null;
  const anyRoot = targets.some(isRoot);
  const former = targets.every((node) => isFormerSpace(nodes, node.id));
  const entries: LibraryMenuEntry[] = [];

  if (single) entries.push({ command: 'open', label: 'Open', shortcut: 'Enter' });
  if (single?.kind === 'folder' && options.newFolderInside && !former) {
    entries.push({ command: 'new-folder', label: 'New folder', ...gate(checkCreate(nodes, single.id, 'folder', userId)) });
  }
  if (single && !anyRoot) {
    entries.push({ command: 'rename', label: 'Rename', shortcut: 'F2', ...gate(checkRename(nodes, single.id, userId)) });
  }

  if (!anyRoot) {
    const allPrivate = targets.every((node) => scopeOf(nodes, node.id) === 'private');
    if (former) {
      entries.push({ command: 'hand-over', label: 'Hand over to…', dividerBefore: true, ...gate(checkHandOver(nodes, ids, userId)) });
      entries.push({ command: 'share', label: 'Move to Shared…' });
    } else {
      if (allPrivate) entries.push({ command: 'share', label: 'Share…', dividerBefore: true });
      entries.push({ command: 'move', label: 'Move to…', dividerBefore: !allPrivate, ...gate(checkMovable(nodes, ids, userId)) });
      entries.push({ command: 'copy', label: 'Copy to…' });
    }
  }

  if (single && !anyRoot && scopeOf(nodes, single.id) === 'shared') {
    const manages = atLeast(levelOf(nodes, single.id, userId), 'manager');
    entries.push({ command: 'access', label: manages ? 'Manage access…' : 'View access…', dividerBefore: true });
    if (single.kind === 'data-source') entries.push(...securityEntries(nodes, single, userId));
  } else if (single?.kind === 'data-source' && !former) {
    const security = securityEntries(nodes, single, userId);
    entries.push({ ...security[0], dividerBefore: true }, ...security.slice(1));
  }

  // What is kept from a deleted user is only handed over, moved to Shared or deleted.
  const tools = single && !former ? toolEntries(nodes, single, userId) : [];
  if (!former && targets.every((node) => canExport(node.kind))) {
    tools.push({
      command: 'export',
      label: single?.kind === 'data-source' ? 'Export source' : single ? 'Export' : 'Export selected items',
      ...gate(checkExport(nodes, ids, userId)),
    });
  }
  if (tools.length > 0) entries.push({ ...tools[0], dividerBefore: true }, ...tools.slice(1));

  if (single) entries.push({ command: 'details', label: 'Details', dividerBefore: true });

  if (!anyRoot) {
    entries.push({
      command: 'delete',
      label: 'Delete',
      danger: true,
      dividerBefore: true,
      shortcut: 'Del',
      ...gate(checkDelete(nodes, ids, userId)),
    });
  }

  return entries;
}

/** The product's Row and Column icon columns, as menu entries. */
function securityEntries(nodes: LibraryNode[], node: LibraryNode, userId: string): LibraryMenuEntry[] {
  const verdict = gate(checkSecurity(nodes, node.id, userId));
  return [
    { command: 'row-security', label: 'Row security…', ...verdict },
    { command: 'field-security', label: 'Column security…', ...verdict },
  ];
}

/** What one kind keeps from its own list in the product: tags, schedule, embed and the data source tools. */
function toolEntries(nodes: LibraryNode[], node: LibraryNode, userId: string): LibraryMenuEntry[] {
  const entries: LibraryMenuEntry[] = [];
  if (hasTags(node.kind)) entries.push({ command: 'tags', label: 'Tags…', ...gate(checkTags(nodes, node.id, userId)) });
  if (canSchedule(node.kind)) {
    entries.push({ command: 'schedule', label: 'Schedule…', ...gate(checkSchedule(nodes, node.id, userId)) });
  }
  if (canEmbed(node.kind)) entries.push({ command: 'embed', label: 'Embed…', ...gate(checkEmbed(nodes, [node.id], userId)) });
  if (node.kind === 'data-source') {
    const tool = gate(checkSourceTool(nodes, node.id, userId));
    entries.push({ command: 'clear-cache', label: 'Clear cache', ...tool });
    entries.push({ command: 'visual-types', label: 'Available visual types…', ...gate(checkVisualTypes(nodes, node.id, userId)) });
    entries.push({ command: 'materialized-views', label: 'Materialized views', checked: node.materializedViews === true, ...tool });
  }
  return entries;
}
