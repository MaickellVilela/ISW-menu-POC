import { atLeast, levelOf } from '~/composables/libraryAccess';
import {
  ITEM_KINDS,
  KIND_LABEL,
  checkCreate,
  checkDelete,
  checkMovable,
  checkRename,
  findNode,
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
  | `create:${LibraryItemKind}`;

export interface LibraryMenuEntry {
  command: LibraryCommand;
  label: string;
  danger?: boolean;
  dividerBefore?: boolean;
  shortcut?: string;
  /** Shown but not available; `reason` says why, so nothing just goes missing. */
  disabled?: boolean;
  reason?: string;
}

function gate(verdict: TransferVerdict): Pick<LibraryMenuEntry, 'disabled' | 'reason'> {
  return verdict.ok ? {} : { disabled: true, reason: verdict.reason };
}

/** The Create button: a folder first, then one entry per kind of library item. */
export function createMenuEntries(nodes: LibraryNode[], folderId: string, userId: string): LibraryMenuEntry[] {
  return [
    { command: 'new-folder', label: 'Folder', ...gate(checkCreate(nodes, folderId, 'folder', userId)) },
    ...ITEM_KINDS.map(
      (kind, index): LibraryMenuEntry => ({
        command: `create:${kind}`,
        label: KIND_LABEL[kind],
        dividerBefore: index === 0,
        ...gate(checkCreate(nodes, folderId, kind, userId)),
      }),
    ),
  ];
}

/**
 * The menu for a selection. `Share…` is offered only for Private content,
 * because that is how it gets shared; Shared content offers its access
 * instead. What the person's level does not allow stays listed, disabled,
 * with the reason.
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
  const entries: LibraryMenuEntry[] = [];

  if (single) entries.push({ command: 'open', label: 'Open', shortcut: 'Enter' });
  if (single?.kind === 'folder' && options.newFolderInside) {
    entries.push({ command: 'new-folder', label: 'New folder', ...gate(checkCreate(nodes, single.id, 'folder', userId)) });
  }
  if (single && !anyRoot) {
    entries.push({ command: 'rename', label: 'Rename', shortcut: 'F2', ...gate(checkRename(nodes, single.id, userId)) });
  }

  if (!anyRoot) {
    const allPrivate = targets.every((node) => scopeOf(nodes, node.id) === 'private');
    if (allPrivate) entries.push({ command: 'share', label: 'Share…', dividerBefore: true });
    entries.push({ command: 'move', label: 'Move to…', dividerBefore: !allPrivate, ...gate(checkMovable(nodes, ids, userId)) });
    entries.push({ command: 'copy', label: 'Copy to…' });
  }

  if (single) {
    if (!anyRoot && scopeOf(nodes, single.id) === 'shared') {
      const manages = atLeast(levelOf(nodes, single.id, userId), 'manager');
      entries.push({ command: 'access', label: manages ? 'Manage access…' : 'View access…', dividerBefore: true });
      entries.push({ command: 'details', label: 'Details' });
    } else {
      entries.push({ command: 'details', label: 'Details', dividerBefore: true });
    }
  }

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
