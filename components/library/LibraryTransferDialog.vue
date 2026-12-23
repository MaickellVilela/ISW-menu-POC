<script setup lang="ts">
import { computed, ref } from 'vue';
import LibraryDialog from '~/components/library/LibraryDialog.vue';
import LibraryFolderTree from '~/components/library/LibraryFolderTree.vue';
import LibraryGrantsEditor from '~/components/library/LibraryGrantsEditor.vue';
import LibraryIcon from '~/components/library/LibraryIcon.vue';
import {
  LEVEL_LABEL,
  accessEntries,
  atLeast,
  levelOf,
  principalOf,
  privateRootId,
  sortedAccess,
  visibleNodes,
  type Grant,
} from '~/composables/libraryAccess';
import {
  KIND_LABEL,
  SHARED_ROOT_ID,
  checkTransfer,
  companionAction,
  findNode,
  isDataKind,
  isFormerSpace,
  isRoot,
  pathTo,
  privateDependencies,
  scopeOf,
  type LibraryNode,
  type TransferAction,
} from '~/composables/useLibrary';

/**
 * Destination picker for Move to…, Copy to… and Share….
 * Share is a move or a copy whose destination must be in Shared. Whenever
 * content arrives in Shared, the dialog says who will get access and what
 * comes along because the content is built on it.
 */
const props = withDefaults(
  defineProps<{
    mode: TransferAction | 'share';
    /** The whole tree: the rules need content the person cannot see too. */
    nodes: LibraryNode[];
    sourceIds: string[];
    userId: string;
    /** Folder to start on, e.g. the one a drag was dropped on. */
    initialTargetId?: string | null;
  }>(),
  { initialTargetId: null },
);

const emit = defineEmits<{
  confirm: [
    payload: {
      targetId: string;
      action: TransferAction;
      grants: Grant[] | null;
      /** Where the data sources and connections that come along go, when not the destination. */
      dataFolderId: string | null;
      /** Data sources that come along and that the folder's people may build on. */
      openSourceIds: string[];
    },
  ];
  cancel: [];
}>();

const visible = computed(() => visibleNodes(props.nodes, props.userId));

const sources = computed(() =>
  props.sourceIds
    .map((id) => findNode(props.nodes, id))
    .filter((node): node is LibraryNode => node != null),
);

/** Content kept from a deleted user: it can only be moved out, and whoever moves it becomes its owner. */
const fromFormer = computed(() => sources.value.some((node) => isFormerSpace(props.nodes, node.id)));

const shareAction = ref<TransferAction>('move');
const action = computed<TransferAction>(() =>
  props.mode === 'share' ? (fromFormer.value ? 'move' : shareAction.value) : props.mode,
);

const rootIds = computed(() =>
  props.mode === 'share' ? [SHARED_ROOT_ID] : [privateRootId(props.userId), SHARED_ROOT_ID],
);

const targetId = ref<string | null>(props.initialTargetId);

/** Opens the tree down to where the items are now and to the starting target. */
function startingExpanded(): string[] {
  const ids = new Set<string>([privateRootId(props.userId), SHARED_ROOT_ID]);
  const reveal = [sources.value[0]?.parentId, targetId.value];
  for (const id of reveal) {
    if (id) pathTo(props.nodes, id).forEach((node) => ids.add(node.id));
  }
  return [...ids];
}

const expandedIds = ref<string[]>(startingExpanded());

const many = computed(() => sources.value.length > 1);
const subject = computed(() => (many.value ? `${sources.value.length} items` : `"${sources.value[0]?.name ?? ''}"`));

const title = computed(() => {
  if (props.mode === 'share') return `Share ${subject.value}`;
  return `${props.mode === 'move' ? 'Move' : 'Copy'} ${subject.value}`;
});

const currentLocation = computed(() => {
  const parents = new Set(sources.value.map((node) => node.parentId));
  if (parents.size !== 1) return null;
  const [parentId] = [...parents];
  return parentId ? pathTo(props.nodes, parentId).map((node) => node.name).join(' / ') : null;
});

function disabledReason(id: string): string | undefined {
  const verdict = checkTransfer(props.nodes, props.sourceIds, id, action.value, props.userId);
  return verdict.ok ? undefined : (verdict.reason ?? 'Not available.');
}

const target = computed(() => findNode(props.nodes, targetId.value));
const canConfirm = computed(() => targetId.value != null && !disabledReason(targetId.value));

const targetScope = computed(() => (target.value ? scopeOf(props.nodes, target.value.id) : null));
const fromPrivate = computed(() => sources.value.some((node) => scopeOf(props.nodes, node.id) === 'private'));
const fromShared = computed(() => sources.value.some((node) => scopeOf(props.nodes, node.id) === 'shared'));
const toTopLevel = computed(() => target.value != null && isRoot(target.value) && targetScope.value === 'shared');

/** True when content arrives in Shared from Private, or as a new copy. */
const arrivesInShared = computed(
  () => canConfirm.value && targetScope.value === 'shared' && (fromPrivate.value || action.value === 'copy'),
);

// --- Who gets access ---

const audience = ref<'folder' | 'people'>('folder');
const chosenGrants = ref<Grant[]>([]);

const folderAccess = computed(() => {
  if (!target.value) return [];
  return sortedAccess(accessEntries(props.nodes, target.value.id)).map((entry) => {
    const name = entry.principalId === props.userId ? 'You' : principalOf(entry.principalId).name;
    return `${name} (${LEVEL_LABEL[entry.level]})`;
  });
});

// --- What comes along ---

const comingAlong = computed(() =>
  arrivesInShared.value && fromPrivate.value ? privateDependencies(props.nodes, props.sourceIds) : [],
);

const dataAlong = computed(() => comingAlong.value.filter((node) => isDataKind(node.kind)));

/** Data sources the folder's people may also build on. Left out, a data source lands with its owner only. */
const openSourceIds = ref<string[]>([]);
/** Another Shared folder for the data that comes along; empty for the destination itself. */
const dataFolderId = ref('');

function toggleOpen(id: string): void {
  openSourceIds.value = openSourceIds.value.includes(id)
    ? openSourceIds.value.filter((entry) => entry !== id)
    : [...openSourceIds.value, id];
}

/** Shared folders the person can add to, as a home for the data that comes along. */
const dataFolderOptions = computed(() =>
  visible.value
    .filter(
      (node) =>
        node.kind === 'folder' &&
        !isRoot(node) &&
        node.id !== targetId.value &&
        scopeOf(props.nodes, node.id) === 'shared' &&
        atLeast(levelOf(props.nodes, node.id, props.userId), 'editor'),
    )
    .map((node) => ({
      id: node.id,
      label: pathTo(props.nodes, node.id)
        .slice(1)
        .map((entry) => entry.name)
        .join(' / '),
    }))
    .sort((a, b) => a.label.localeCompare(b.label)),
);

/** Data is moved even when the rest is copied: see `companionAction`. */
function companionVerb(node: LibraryNode): string {
  return companionAction(node, action.value) === 'move' ? 'Moved' : 'Copied';
}

function companionNote(node: LibraryNode): string {
  if (node.kind === 'connection') return 'Only you. Its credentials are not shared.';
  if (node.kind === 'data-source') {
    return openSourceIds.value.includes(node.id)
      ? 'The folder\'s people can view it and build on it.'
      : 'Only you. Others see its data through what you share.';
  }
  return 'Same people as what you share.';
}

/** Says what the choice means for who can see the content. */
const consequence = computed(() => {
  if (!target.value || !canConfirm.value) return null;
  const it = many.value ? 'these items' : 'it';
  const name = `"${target.value.name}"`;

  if (targetScope.value === 'shared' && toTopLevel.value) {
    return 'A top-level shared folder starts with only you. Add people from "Manage access" afterwards.';
  }
  if (targetScope.value === 'shared' && fromFormer.value) {
    const who = audience.value === 'people' ? 'Only the people you choose' : `Everyone with access to ${name}`;
    return `${who} will see ${it}. You become the owner.`;
  }
  if (targetScope.value === 'shared' && fromPrivate.value) {
    const who = audience.value === 'people' ? 'Only the people you choose' : `Everyone with access to ${name}`;
    return action.value === 'move'
      ? `${who} will see ${it}. ${many.value ? 'They leave' : 'It leaves'} Private.`
      : `${who} will see the ${many.value ? 'copies' : 'copy'}. Your private ${many.value ? 'originals stay' : 'original stays'} as ${many.value ? 'they are' : 'it is'}.`;
  }
  if (targetScope.value === 'private' && fromShared.value) {
    return action.value === 'move'
      ? `Only you will see ${it}. Everyone else loses access.`
      : `The ${many.value ? 'copies are' : 'copy is'} only visible to you. The shared ${many.value ? 'originals stay' : 'original stays'} in place.`;
  }
  if (targetScope.value === 'shared') {
    return action.value === 'move'
      ? `${many.value ? 'They take' : 'It takes'} the access of ${name}. Access added on the item itself stays.`
      : `The ${many.value ? 'copies are' : 'copy is'} yours and ${many.value ? 'take' : 'takes'} the access you choose below.`;
  }
  return null;
});

const confirmLabel = computed(() => {
  if (props.mode === 'share') return 'Share';
  return props.mode === 'move' ? 'Move here' : 'Copy here';
});

/** The reason shown after clicking a folder that cannot be the destination. */
const blockedReason = ref<string | null>(null);

function onSelect(id: string): void {
  targetId.value = id;
  blockedReason.value = null;
}

function onBlocked(_id: string, reason: string): void {
  blockedReason.value = reason;
}

const hint = computed(() => {
  if (blockedReason.value) return blockedReason.value;
  if (consequence.value) return consequence.value;
  return targetId.value && !canConfirm.value ? disabledReason(targetId.value) : '';
});

function onConfirm(): void {
  if (!canConfirm.value || !targetId.value) return;
  const chosen = arrivesInShared.value && !toTopLevel.value && audience.value === 'people';
  const data = dataAlong.value.length > 0 && dataFolderId.value !== targetId.value ? dataFolderId.value : '';
  emit('confirm', {
    targetId: targetId.value,
    action: action.value,
    grants: chosen ? chosenGrants.value : null,
    dataFolderId: data || null,
    openSourceIds: openSourceIds.value.filter((id) => dataAlong.value.some((node) => node.id === id)),
  });
}
</script>

<template>
  <LibraryDialog :title="title" width-class="max-w-[520px]" @close="emit('cancel')">
    <p v-if="mode === 'share' && fromFormer" class="mt-2 text-sm leading-6 text-muted">
      This was Private content of a deleted user. Place it in a Shared folder to put it back in use.
    </p>
    <p v-else-if="mode === 'share'" class="mt-2 text-sm leading-6 text-muted">
      Private content is only visible to you. To share it, place it in a Shared folder.
    </p>
    <p v-else-if="currentLocation" class="mt-1 text-xs text-muted">
      Current location: {{ currentLocation }}
    </p>

    <template #body>
      <div class="min-h-0 flex-1 overflow-y-auto">
        <fieldset v-if="mode === 'share' && !fromFormer" class="border-t border-line px-6 py-3">
          <legend class="sr-only">How to share</legend>
          <label class="flex cursor-pointer items-start gap-2.5 py-1.5">
            <input
              v-model="shareAction"
              type="radio"
              value="move"
              class="mt-0.5 h-4 w-4 accent-brand"
            />
            <span>
              <span class="block text-sm font-medium text-ink">Move to Shared</span>
              <span class="block text-xs text-muted">It leaves Private and lives in the shared folder.</span>
            </span>
          </label>
          <label class="flex cursor-pointer items-start gap-2.5 py-1.5">
            <input
              v-model="shareAction"
              type="radio"
              value="copy"
              class="mt-0.5 h-4 w-4 accent-brand"
            />
            <span>
              <span class="block text-sm font-medium text-ink">Copy to Shared</span>
              <span class="block text-xs text-muted">Share a copy and keep your private original.</span>
            </span>
          </label>
        </fieldset>

        <div class="border-t border-line px-6 py-3">
          <p class="mb-1.5 text-[11px] font-medium text-subtle">
            {{ mode === 'share' ? 'Shared folder' : 'Destination' }}
          </p>
          <div class="max-h-[min(16rem,36vh)] overflow-y-auto rounded-md border border-line p-1">
            <LibraryFolderTree
              v-model:expanded-ids="expandedIds"
              :nodes="visible"
              :root-ids="rootIds"
              :selected-id="targetId"
              :disabled-reason="disabledReason"
              label="Destination folder"
              @select="onSelect"
              @blocked="onBlocked"
            />
          </div>
          <p class="mt-2 min-h-[2.5rem] text-xs leading-5 text-muted" aria-live="polite">
            {{ hint }}
          </p>
        </div>

        <div
          v-if="arrivesInShared && !toTopLevel && target"
          class="border-t border-line px-6 py-3"
          role="radiogroup"
          aria-labelledby="library-transfer-audience"
        >
          <p id="library-transfer-audience" class="mb-1 text-[11px] font-medium text-subtle">Who gets access</p>
          <label class="flex cursor-pointer items-start gap-2.5 py-1.5">
            <input v-model="audience" type="radio" value="folder" class="mt-0.5 h-4 w-4 accent-brand" />
            <span class="min-w-0">
              <span class="block text-sm font-medium text-ink">Everyone with access to "{{ target.name }}"</span>
              <span class="block text-xs leading-5 text-muted">{{ folderAccess.join(', ') }}</span>
            </span>
          </label>
          <label class="flex cursor-pointer items-start gap-2.5 py-1.5">
            <input v-model="audience" type="radio" value="people" class="mt-0.5 h-4 w-4 accent-brand" />
            <span>
              <span class="block text-sm font-medium text-ink">Only specific people</span>
              <span class="block text-xs text-muted">It is placed in the folder as Restricted.</span>
            </span>
          </label>
          <div v-if="audience === 'people'" class="pb-1 pl-[26px] pt-1">
            <LibraryGrantsEditor
              v-model="chosenGrants"
              label="People who get access"
              :unavailable="{ [userId]: 'Owner' }"
              :user-id="userId"
              empty-text="Nobody else yet. Add the people or groups who should get access."
            />
          </div>
        </div>

        <div v-if="comingAlong.length > 0" class="border-t border-line px-6 py-3">
          <p class="text-[11px] font-medium text-subtle">Comes along to Shared</p>
          <p class="mt-1 text-xs leading-5 text-muted">
            Shared content can't be built on Private content, so what {{ many ? 'these are' : 'it is' }} built on comes
            along.
            <template v-if="action === 'copy' && dataAlong.length > 0">
              Data sources and connections are moved, not copied: your private original keeps working on them.
            </template>
          </p>
          <ul class="mt-2 divide-y divide-line rounded-md border border-line">
            <li v-for="node in comingAlong" :key="node.id" class="flex items-start gap-2.5 px-3 py-2">
              <LibraryIcon :kind="node.kind" class="mt-0.5 h-4 w-4 text-muted" />
              <span class="min-w-0 flex-1">
                <span class="flex items-center gap-2">
                  <span class="truncate text-sm text-ink">{{ node.name }}</span>
                  <span class="flex-shrink-0 text-xs text-muted">{{ KIND_LABEL[node.kind] }}</span>
                </span>
                <span class="flex items-center gap-1 text-xs leading-5 text-muted">
                  <LibraryIcon
                    v-if="isDataKind(node.kind) && !openSourceIds.includes(node.id)"
                    kind="private"
                    class="h-3 w-3"
                  />
                  {{ companionNote(node) }}
                </span>
                <label
                  v-if="node.kind === 'data-source' && !toTopLevel"
                  class="mt-1 flex cursor-pointer items-center gap-2 text-xs text-ink"
                >
                  <input
                    type="checkbox"
                    class="h-3.5 w-3.5 accent-brand"
                    :checked="openSourceIds.includes(node.id)"
                    @change="toggleOpen(node.id)"
                  />
                  Let the folder's people build on it
                </label>
              </span>
              <span class="flex-shrink-0 rounded bg-canvas px-1.5 py-0.5 text-[11px] font-medium text-muted">
                {{ companionVerb(node) }}
              </span>
            </li>
          </ul>
          <label v-if="dataAlong.length > 0 && !toTopLevel && dataFolderOptions.length > 0" class="mt-2.5 block">
            <span class="mb-1 block text-xs text-muted">
              Folder for the {{ dataAlong.length === 1 ? KIND_LABEL[dataAlong[0].kind].toLowerCase() : 'data sources and connections' }}
            </span>
            <select
              v-model="dataFolderId"
              class="select-arrow h-9 w-full rounded-md border border-line bg-white pl-2.5 pr-8 text-sm text-ink focus:border-brand focus:outline-none focus-visible:ring-1 focus-visible:ring-brand"
            >
              <option value="">Same folder{{ target ? `: ${target.name}` : '' }}</option>
              <option v-for="option in dataFolderOptions" :key="option.id" :value="option.id">{{ option.label }}</option>
            </select>
          </label>
        </div>
      </div>
    </template>

    <template #footer>
      <button
        type="button"
        class="h-9 rounded-md px-3 text-sm font-medium text-brand transition-colors hover:bg-brand-tint-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2"
        @click="emit('cancel')"
      >
        Cancel
      </button>
      <button
        type="button"
        class="h-9 rounded-md bg-brand px-4 text-sm font-medium text-white transition-colors hover:bg-brand-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-brand/40 disabled:hover:bg-brand/40"
        :disabled="!canConfirm"
        @click="onConfirm"
      >
        {{ confirmLabel }}
      </button>
    </template>
  </LibraryDialog>
</template>
