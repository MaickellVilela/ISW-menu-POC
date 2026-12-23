<script setup lang="ts">
import { computed, ref } from 'vue';
import LibraryLevelMenu, { type LevelMenuOption } from '~/components/library/LibraryLevelMenu.vue';
import LibraryPeoplePicker from '~/components/library/LibraryPeoplePicker.vue';
import LibraryPrincipalAvatar from '~/components/library/LibraryPrincipalAvatar.vue';
import {
  LEVEL_LABEL,
  grantLevelsFor,
  levelHint,
  memberNames,
  principalDetail,
  principalOf,
  type Grant,
  type GrantLevel,
} from '~/composables/libraryAccess';
import type { LibraryNodeKind } from '~/composables/useLibrary';

/**
 * A list of people, groups or the whole tenant, each with a level: search to
 * add, then set the level on the row. Used for "Only specific people" when
 * sharing.
 */
const props = withDefaults(
  defineProps<{
    modelValue: Grant[];
    /** Names the list for assistive technology, e.g. "People with access". */
    label: string;
    /** Principals that cannot be added, with the reason shown beside them, e.g. the owner. */
    unavailable?: Record<string, string>;
    emptyText?: string;
    /** Marks the row of the person looking at it with "(you)". */
    userId?: string | null;
    /** The kind of content, so each level says what it allows on it. */
    kind?: LibraryNodeKind | null;
  }>(),
  { unavailable: () => ({}), emptyText: 'Nobody yet.', userId: null, kind: null },
);

const emit = defineEmits<{ 'update:modelValue': [grants: Grant[]] }>();

const addLevel = ref<GrantLevel>('viewer');

const rows = computed(() =>
  props.modelValue.map((grant) => ({ grant, principal: principalOf(grant.principalId) })),
);

const levelOptions = computed<LevelMenuOption[]>(() =>
  grantLevelsFor(props.kind).map((level) => ({ value: level, label: LEVEL_LABEL[level], hint: levelHint(level, props.kind) })),
);

/** Whoever is on the list already stays in the search results, greyed out. */
const taken = computed(() => ({
  ...props.unavailable,
  ...Object.fromEntries(props.modelValue.map((grant) => [grant.principalId, LEVEL_LABEL[grant.level]])),
}));

function add(principalId: string): void {
  emit('update:modelValue', [{ principalId, level: addLevel.value }, ...props.modelValue]);
}

function setLevel(principalId: string, level: string): void {
  emit(
    'update:modelValue',
    props.modelValue.map((grant) =>
      grant.principalId === principalId ? { ...grant, level: level as GrantLevel } : grant,
    ),
  );
}

function remove(principalId: string): void {
  emit('update:modelValue', props.modelValue.filter((grant) => grant.principalId !== principalId));
}
</script>

<template>
  <div>
    <div class="flex items-center gap-2">
      <LibraryPeoplePicker :unavailable="taken" label="Add people or groups" :viewer-id="userId" manages @pick="add" />
      <LibraryLevelMenu
        outlined
        :text="LEVEL_LABEL[addLevel]"
        :value="addLevel"
        :options="levelOptions"
        label="Access for the people you add"
        @select="addLevel = $event as GrantLevel"
      />
    </div>

    <ul v-if="rows.length > 0" class="mt-2" :aria-label="label">
      <li v-for="row in rows" :key="row.grant.principalId" class="flex min-h-[44px] items-center gap-2.5 py-1">
        <LibraryPrincipalAvatar :principal="row.principal" />
        <span class="min-w-0 flex-1">
          <span class="block truncate text-sm text-ink">
            {{ row.principal.name }}
            <span v-if="row.principal.id === userId" class="text-muted">(you)</span>
          </span>
          <span
            v-if="principalDetail(row.principal)"
            class="block truncate text-xs text-muted"
            :title="memberNames(row.principal.id, userId).join(', ') || undefined"
          >
            {{ principalDetail(row.principal) }}
          </span>
        </span>
        <LibraryLevelMenu
          :text="LEVEL_LABEL[row.grant.level]"
          :value="row.grant.level"
          :options="levelOptions"
          :actions="[{ id: 'remove', label: 'Remove', danger: true }]"
          :label="`Access for ${row.principal.name}`"
          @select="setLevel(row.grant.principalId, $event)"
          @action="remove(row.grant.principalId)"
        />
      </li>
    </ul>
    <p v-else class="mt-2 py-1.5 text-sm text-muted">{{ emptyText }}</p>
  </div>
</template>
