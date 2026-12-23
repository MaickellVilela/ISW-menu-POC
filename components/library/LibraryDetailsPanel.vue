<script setup lang="ts">
import { computed } from 'vue';
import LibraryIcon from '~/components/library/LibraryIcon.vue';
import {
  LEVEL_LABEL,
  accessSummary,
  atLeast,
  levelOf,
  userName,
} from '~/composables/libraryAccess';
import type { LibraryCommand } from '~/composables/libraryMenu';
import {
  KIND_LABEL,
  canSchedule,
  checkSchedule,
  checkSecurity,
  checkTags,
  childrenOf,
  dataGaps,
  dependentsOf,
  findNode,
  hasTags,
  pathTo,
  subtypeOf,
  type LibraryNode,
} from '~/composables/useLibrary';

/**
 * Everything the list has no room for: description, tags, what the item is
 * built on and used by, and what the product shows as icon columns (cache,
 * row and column security, schedules), each with the way into its dialog.
 */
const props = defineProps<{
  /** The whole tree: links to content the person cannot see are counted, not named. */
  nodes: LibraryNode[];
  nodeId: string;
  userId: string;
}>();

const emit = defineEmits<{
  close: [];
  /** Show this item in its folder. */
  reveal: [id: string];
  access: [id: string];
  /** Open one of the item's own dialogs: tags, data security, schedules. */
  command: [command: LibraryCommand, id: string];
}>();

const node = computed(() => findNode(props.nodes, props.nodeId));
const level = computed(() => levelOf(props.nodes, props.nodeId, props.userId));
const access = computed(() => accessSummary(props.nodes, props.nodeId, props.userId));

const typeLabel = computed(() => {
  if (!node.value) return '';
  const subtype = subtypeOf(node.value);
  return subtype ? `${KIND_LABEL[node.value.kind]} · ${subtype}` : KIND_LABEL[node.value.kind];
});

const location = computed(() =>
  pathTo(props.nodes, props.nodeId)
    .slice(0, -1)
    .map((entry) => entry.name)
    .join(' / '),
);

const ownerLabel = computed(() => (node.value?.owner === props.userId ? 'You' : userName(node.value?.owner)));

const dateFormat = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});

const modified = computed(() => (node.value ? dateFormat.format(new Date(node.value.modifiedAt)) : ''));

interface Related {
  shown: LibraryNode[];
  /** How many more exist that the person has no access to. */
  hidden: number;
}

function split(list: LibraryNode[]): Related {
  const shown = list.filter((entry) => levelOf(props.nodes, entry.id, props.userId) != null);
  return { shown, hidden: list.length - shown.length };
}

const builtOn = computed(() =>
  split(
    (node.value?.builtOn ?? [])
      .map((id) => findNode(props.nodes, id))
      .filter((entry): entry is LibraryNode => entry != null),
  ),
);

const usedBy = computed(() => split(dependentsOf(props.nodes, props.nodeId)));

const contentCount = computed(() =>
  childrenOf(props.nodes, props.nodeId).filter((entry) => levelOf(props.nodes, entry.id, props.userId) != null).length,
);

interface Fact {
  label: string;
  value: string;
  /** Opens the dialog behind the fact. */
  command?: LibraryCommand;
}

function count(amount: number, one: string, many: string, none: string): string {
  if (amount === 0) return none;
  return `${amount} ${amount === 1 ? one : many}`;
}

/** The product's icon columns, spelled out. */
const facts = computed<Fact[]>(() => {
  const item = node.value;
  if (!item) return [];
  if (item.kind === 'data-source') {
    const list: Fact[] = [{ label: 'Cache', value: item.cache ? 'On' : 'Off' }];
    // Data security is for those who manage the data source, as in the product.
    if (checkSecurity(props.nodes, item.id, props.userId).ok) {
      list.push(
        { label: 'Row security', value: count(item.rowFilters?.length ?? 0, 'filter', 'filters', 'None'), command: 'row-security' },
        { label: 'Column security', value: count(item.fieldRules?.length ?? 0, 'rule', 'rules', 'None'), command: 'field-security' },
      );
    }
    const off = item.hiddenVisualTypes?.length ?? 0;
    if (off > 0) list.push({ label: 'Visual types', value: `${off} switched off` });
    if (item.materializedViews) list.push({ label: 'Materialized views', value: 'On' });
    return list;
  }
  if (canSchedule(item.kind)) {
    const all = item.schedules ?? [];
    const active = all.filter((entry) => entry.active).length;
    return [
      {
        label: 'Schedules',
        value: all.length === 0 ? 'Not scheduled' : `${count(all.length, 'schedule', 'schedules', '')}, ${active} active`,
        command: checkSchedule(props.nodes, item.id, props.userId).ok ? 'schedule' : undefined,
      },
    ];
  }
  if (item.kind === 'folder') {
    return [{ label: 'Contents', value: `${contentCount.value} ${contentCount.value === 1 ? 'item' : 'items'}` }];
  }
  return [];
});

const canEditTags = computed(
  () => node.value != null && hasTags(node.value.kind) && checkTags(props.nodes, props.nodeId, props.userId).ok,
);

/** Data this content shows less of than its audience expects. */
const gapCount = computed(() => {
  if (!node.value || node.value.kind === 'folder' || access.value.isPrivate) return 0;
  return dataGaps(props.nodes, props.nodeId).length;
});

const accessAction = computed(() => {
  if (access.value.isFormer) return 'Move to Shared…';
  if (access.value.isPrivate) return 'Share…';
  return atLeast(level.value, 'manager') ? 'Manage access…' : 'View access…';
});
</script>

<template>
  <aside
    v-if="node"
    class="flex w-80 flex-shrink-0 flex-col border-l border-line bg-white"
    :aria-label="`Details of ${node.name}`"
  >
    <div class="flex flex-shrink-0 items-start gap-2.5 px-4 pb-3 pt-4">
      <LibraryIcon
        :kind="node.kind"
        class="mt-0.5 h-5 w-5 flex-shrink-0"
        :class="node.kind === 'folder' ? 'text-brand-accent' : 'text-muted'"
      />
      <div class="min-w-0 flex-1">
        <h2 class="break-words text-sm font-semibold leading-5 text-ink">{{ node.name }}</h2>
        <p class="mt-0.5 text-xs text-muted">{{ typeLabel }}</p>
      </div>
      <button
        type="button"
        class="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-md text-muted transition-colors hover:bg-canvas hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
        aria-label="Close details"
        @click="emit('close')"
      >
        <svg viewBox="0 0 24 24" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <path d="M6 6l12 12M18 6L6 18" stroke-linecap="round" />
        </svg>
      </button>
    </div>

    <div class="min-h-0 flex-1 overflow-y-auto px-4 pb-6">
      <p class="text-sm leading-6" :class="node.description ? 'text-ink' : 'text-subtle'">
        {{ node.description || 'No description' }}
      </p>

      <div v-if="node.tags?.length || canEditTags" class="mt-3 flex flex-wrap items-center gap-1.5">
        <span
          v-for="tag in node.tags ?? []"
          :key="tag"
          class="rounded-full bg-canvas px-2 py-0.5 text-xs text-muted"
        >
          {{ tag }}
        </span>
        <button
          v-if="canEditTags"
          type="button"
          class="rounded px-1 text-xs font-medium text-brand hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
          @click="emit('command', 'tags', node.id)"
        >
          {{ node.tags?.length ? 'Edit tags' : 'Add tags' }}
        </button>
      </div>

      <section class="mt-5 border-t border-line pt-4">
        <h3 class="text-[11px] font-medium uppercase tracking-wide text-muted">Access</h3>
        <p class="mt-2 flex items-center gap-1.5 text-sm text-ink">
          <LibraryIcon v-if="access.isPrivate || access.restricted" kind="private" class="h-3.5 w-3.5 text-muted" />
          <span class="min-w-0 truncate">{{ access.label }}</span>
        </p>
        <p class="mt-1 text-xs leading-5 text-muted">
          <template v-if="access.isFormer">{{ access.detail }}.</template>
          <template v-else-if="access.isPrivate">Private content is only visible to you.</template>
          <template v-else>
            Your access: {{ level ? LEVEL_LABEL[level] : 'None' }}.
            {{ access.restricted ? 'Restricted: it does not take the access of its folder.' : 'It takes the access of its folder.' }}
          </template>
        </p>
        <button
          type="button"
          class="mt-2 h-8 rounded-md border border-line px-3 text-xs font-medium text-brand transition-colors hover:bg-brand-tint focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-1"
          @click="emit('access', node.id)"
        >
          {{ accessAction }}
        </button>
        <p v-if="gapCount > 0" class="mt-2 flex gap-1.5 text-xs leading-5 text-muted">
          <LibraryIcon kind="info" class="mt-0.5 h-3.5 w-3.5 text-danger" />
          Some people who can open this won't see all of its data. Open the access to see who.
        </p>
      </section>

      <section class="mt-5 border-t border-line pt-4">
        <h3 class="text-[11px] font-medium uppercase tracking-wide text-muted">Details</h3>
        <dl class="mt-2 grid grid-cols-[7.5rem_minmax(0,1fr)] gap-x-2 gap-y-2 text-sm">
          <dt class="text-muted">Location</dt>
          <dd class="break-words text-ink">{{ location }}</dd>
          <dt class="text-muted">Owner</dt>
          <dd class="text-ink">{{ ownerLabel }}</dd>
          <dt class="text-muted">Modified</dt>
          <dd class="text-ink">{{ modified }}</dd>
          <template v-for="fact in facts" :key="fact.label">
            <dt class="text-muted">{{ fact.label }}</dt>
            <dd class="text-ink">
              <button
                v-if="fact.command"
                type="button"
                class="rounded text-left font-medium text-brand hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                @click="emit('command', fact.command, node.id)"
              >
                {{ fact.value }}
              </button>
              <template v-else>{{ fact.value }}</template>
            </dd>
          </template>
        </dl>
      </section>

      <section
        v-for="group in [
          { title: 'Built on', related: builtOn },
          { title: 'Used by', related: usedBy },
        ]"
        v-show="group.related.shown.length > 0 || group.related.hidden > 0"
        :key="group.title"
        class="mt-5 border-t border-line pt-4"
      >
        <h3 class="text-[11px] font-medium uppercase tracking-wide text-muted">{{ group.title }}</h3>
        <ul class="mt-1.5">
          <li v-for="entry in group.related.shown" :key="entry.id">
            <button
              type="button"
              class="-mx-1.5 flex min-h-[2rem] w-[calc(100%+0.75rem)] items-center gap-2 rounded px-1.5 text-left text-sm transition-colors hover:bg-brand-tint focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
              :title="`Show ${entry.name} in its folder`"
              @click="emit('reveal', entry.id)"
            >
              <LibraryIcon :kind="entry.kind" class="h-4 w-4 flex-shrink-0 text-muted" />
              <span class="min-w-0 flex-1 truncate text-ink">{{ entry.name }}</span>
              <span class="flex-shrink-0 text-xs text-muted">{{ KIND_LABEL[entry.kind] }}</span>
            </button>
          </li>
        </ul>
        <p v-if="group.related.hidden > 0" class="mt-1 text-xs leading-5 text-muted">
          {{ group.related.shown.length > 0 ? 'And ' : '' }}{{ group.related.hidden }}
          {{ group.related.hidden === 1 ? 'item' : 'items' }} you don't have access to.
        </p>
      </section>
    </div>
  </aside>
</template>
