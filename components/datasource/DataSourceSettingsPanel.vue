<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import type { FieldOption } from '~/composables/useDataSourceCanvas';
import { readCanvasFieldOptions } from '~/composables/useDataSourceCache';
import {
  mergeFieldOption,
  type CanvasFilterShortcut,
  type DataSourceSettingsSection,
} from '~/composables/canvasFilterShortcuts';
import {
  useDataSourceGlobalSettings,
  type MapLocaleSettings,
  type TimeBarSettings,
} from '~/composables/useDataSourceGlobalSettings';
import CacheConfigPanel from './CacheConfigPanel.vue';
import FilterValuesSettingsPanel from './FilterValuesSettingsPanel.vue';
import GlobalFiltersSettingsPanel from './GlobalFiltersSettingsPanel.vue';
import MapLocaleSettingsPanel from './MapLocaleSettingsPanel.vue';
import TimeBarSettingsPanel from './TimeBarSettingsPanel.vue';

type SettingsSection = DataSourceSettingsSection;

interface SettingsNavigationItem {
  /** Section opened when the item is chosen. */
  id: SettingsSection;
  /** Every section the item covers (it stays active for all of them). */
  sections: SettingsSection[];
  label: string;
  description: string;
  icon: 'settings' | 'cache' | 'values';
}

/**
 * Global settings is one page, as in the current product: its blocks keep their own
 * section ids so canvas shortcuts and `?configure=` links land on the right block.
 */
const GLOBAL_BLOCKS: { id: SettingsSection; label: string }[] = [
  { id: 'time-bar', label: 'Time bar' },
  { id: 'map-locale', label: 'Map & locale' },
  { id: 'global-filters', label: 'Global filters' },
];

const NAVIGATION: SettingsNavigationItem[] = [
  {
    id: 'time-bar',
    sections: GLOBAL_BLOCKS.map((block) => block.id),
    label: 'Global settings',
    description: 'Time bar, map and global filters',
    icon: 'settings',
  },
  {
    id: 'filter-values',
    sections: ['filter-values'],
    label: 'Performance filters',
    description: 'Lookups for filter UIs, not this output',
    icon: 'values',
  },
  {
    id: 'cache',
    sections: ['cache'],
    label: 'Cache',
    description: 'Results and field statistics',
    icon: 'cache',
  },
];

const emit = defineEmits<{
  'go-to-canvas': [];
  'shortcut-consumed': [];
  'update:activeSection': [section: SettingsSection];
}>();

const props = withDefaults(
  defineProps<{
    sourceName?: string;
    activeSection: SettingsSection;
    shortcut?: CanvasFilterShortcut | null;
  }>(),
  { sourceName: 'Untitled data source', shortcut: null },
);

const autoOpenPerformanceSource = computed(() => props.shortcut?.destination === 'performance');
const initialPerformanceSourceId = computed(() =>
  props.shortcut?.destination === 'performance' ? props.shortcut.sourceId ?? '' : '',
);
const openPerformanceMapping = computed(() =>
  Boolean(props.shortcut?.destination === 'performance' && props.shortcut.openMapping),
);
const initialGlobalField = computed(() =>
  props.shortcut?.destination === 'global' ? props.shortcut.field ?? null : null,
);
const initialGlobalFilterId = computed(() =>
  props.shortcut?.destination === 'global' ? props.shortcut.filterId ?? '' : '',
);
const availableFields = ref<FieldOption[]>([]);
const {
  settings,
  load,
  addFilter,
  updateFilter,
  removeFilter,
  setFilterNestingEnabled,
  setNestedFilterOperator,
  moveFilterToNested,
  moveFilterToRoot,
} = useDataSourceGlobalSettings();

load();
availableFields.value = mergeFieldOption(readCanvasFieldOptions(), initialGlobalField.value);

/* ---------------------- Global settings: one page, three blocks ---------------------- */

const globalScroller = ref<HTMLElement | null>(null);
const isGlobalSection = computed(() => GLOBAL_BLOCKS.some((block) => block.id === props.activeSection));

function blockElementId(section: SettingsSection): string {
  return `settings-block-${section}`;
}

function scrollToBlock(section: SettingsSection, smooth = true): void {
  const behavior = smooth ? 'smooth' : 'auto';
  // The first block starts under the page title, so going to it means going to the top.
  if (section === GLOBAL_BLOCKS[0].id) globalScroller.value?.scrollTo({ top: 0, behavior });
  else document.getElementById(blockElementId(section))?.scrollIntoView({ block: 'start', behavior });
}

/** Jump link: scrolls even when the block is already the active section, and keeps the URL in step. */
function goToBlock(section: SettingsSection): void {
  scrollToBlock(section);
  emit('update:activeSection', section);
}

watch(
  () => props.activeSection,
  async (section) => {
    if (!isGlobalSection.value) return;
    await nextTick();
    scrollToBlock(section);
  },
);

onMounted(async () => {
  await nextTick();
  if (isGlobalSection.value) scrollToBlock(props.activeSection, false);
  if (props.shortcut) emit('shortcut-consumed');
});

function updateTimeBar(value: TimeBarSettings): void {
  settings.value = { ...settings.value, timeBar: value };
}

function updateMapLocale(value: MapLocaleSettings): void {
  settings.value = { ...settings.value, mapLocale: value };
}
</script>

<template>
  <div class="flex h-full min-h-0 bg-[#FAFAFA]">
    <aside class="flex w-56 flex-shrink-0 flex-col border-r border-[#E2E2E2] bg-white" aria-label="Configuration sections">
      <div class="border-b border-[#EAEAEA] px-4 py-4">
        <button
          type="button"
          class="mb-3 inline-flex items-center gap-1 rounded px-1 py-1 text-xs font-medium text-[#667085] transition-colors hover:bg-[#F5F1FC] hover:text-[#3B1770]"
          @click="emit('go-to-canvas')"
        >
          <svg viewBox="0 0 24 24" class="h-3.5 w-3.5" fill="none" stroke="currentColor" stroke-width="2">
            <path d="m14.5 6-6 6 6 6" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
          Back to canvas
        </button>
        <h1 class="text-base font-semibold text-[#25262E]">Data source configuration</h1>
      </div>

      <nav class="flex-1 space-y-1 overflow-y-auto p-2.5">
        <button
          v-for="item in NAVIGATION"
          :key="item.id"
          type="button"
          class="group relative flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors"
          :class="
            item.sections.includes(activeSection)
              ? 'bg-[#F1ECFA] text-[#3B1770]'
              : 'text-[#52525B] hover:bg-[#F7F7F8] hover:text-[#25262E]'
          "
          :aria-current="item.sections.includes(activeSection) ? 'page' : undefined"
          @click="emit('update:activeSection', item.id)"
        >
          <span
            class="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-md"
            :class="item.sections.includes(activeSection) ? 'bg-white/80' : 'bg-[#F7F7F8] group-hover:bg-white'"
          >
            <svg
              v-if="item.icon === 'settings'"
              viewBox="0 0 24 24"
              class="h-4 w-4"
              fill="none"
              stroke="currentColor"
              stroke-width="1.8"
            >
              <path d="M4 7h9M17 7h3M4 12h3M11 12h9M4 17h11M19 17h1" stroke-linecap="round" />
              <circle cx="15" cy="7" r="2" />
              <circle cx="9" cy="12" r="2" />
              <circle cx="17" cy="17" r="2" />
            </svg>
            <svg
              v-else-if="item.icon === 'cache'"
              viewBox="0 0 24 24"
              class="h-4 w-4"
              fill="none"
              stroke="currentColor"
              stroke-width="1.8"
            >
              <ellipse cx="12" cy="6" rx="7.5" ry="3" />
              <path d="M4.5 6v6c0 1.7 3.4 3 7.5 3 1.4 0 2.8-.2 3.9-.5M4.5 12v6c0 1.7 3.4 3 7.5 3 1.1 0 2.2-.1 3.1-.3" />
              <path d="M20.5 15.5a4 4 0 1 0 .1 4M20.5 15.5v3h-3" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
            <svg
              v-else
              viewBox="0 0 24 24"
              class="h-4 w-4"
              fill="none"
              stroke="currentColor"
              stroke-width="1.8"
            >
              <path d="M4 5h16M4 12h9M4 19h7" stroke-linecap="round" />
              <circle cx="17.5" cy="15" r="2.5" />
              <path d="M17.5 11.5v1M17.5 17.5v1M14 15h1M20 15h1" stroke-linecap="round" />
            </svg>
          </span>
          <span class="min-w-0">
            <span class="block text-sm font-medium">{{ item.label }}</span>
            <span
              class="mt-0.5 block truncate text-[10px]"
              :class="activeSection === item.id ? 'text-[#72549B]' : 'text-[#9A9A9A]'"
            >
              {{ item.description }}
            </span>
          </span>
        </button>
      </nav>

      <div class="border-t border-[#EAEAEA] px-4 py-3">
        <p class="flex items-center gap-1.5 text-[11px] text-[#6B6B6B]">
          <svg viewBox="0 0 24 24" class="h-3.5 w-3.5 text-[#33805D]" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="12" cy="12" r="9" />
            <path d="m8 12 2.5 2.5L16 9" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
          Changes save automatically
        </p>
      </div>
    </aside>

    <main class="min-w-0 flex-1 overflow-hidden">
      <!-- Global settings: time bar, map & locale and global filters on one page -->
      <div v-if="isGlobalSection" ref="globalScroller" class="h-full overflow-y-auto">
        <header class="mx-auto max-w-4xl px-6 pt-7 lg:px-10 lg:pt-9">
          <h1 class="text-xl font-semibold text-[#25262E]">Global settings</h1>
          <p class="mt-1 max-w-2xl text-sm leading-relaxed text-[#6B6B6B]">
            Defaults and filters that apply to every visual created from this source.
          </p>
        </header>

        <nav
          class="sticky top-0 z-20 border-b border-[#EAEAEA] bg-[#FAFAFA]"
          aria-label="Global settings blocks"
        >
          <div class="mx-auto flex max-w-4xl flex-wrap items-center gap-1.5 px-6 py-3 lg:px-10">
            <span class="mr-1 text-xs text-[#7A7A7A]">Jump to</span>
            <button
              v-for="block in GLOBAL_BLOCKS"
              :key="block.id"
              type="button"
              class="rounded-full border border-[#D8D8D8] bg-white px-3 py-1 text-xs font-medium text-[#52525B] transition-colors hover:border-[#6F42A5] hover:text-[#3B1770]"
              @click="goToBlock(block.id)"
            >
              {{ block.label }}
            </button>
          </div>
        </nav>

        <section :id="blockElementId('time-bar')" class="scroll-mt-14">
          <TimeBarSettingsPanel :model-value="settings.timeBar" @update:model-value="updateTimeBar" />
        </section>

        <section :id="blockElementId('map-locale')" class="scroll-mt-14 border-t border-[#EAEAEA]">
          <MapLocaleSettingsPanel :model-value="settings.mapLocale" @update:model-value="updateMapLocale" />
        </section>

        <!-- Full height, so a jump can always bring this last block to the top -->
        <section :id="blockElementId('global-filters')" class="min-h-full scroll-mt-14 border-t border-[#EAEAEA] pb-10">
          <GlobalFiltersSettingsPanel
            :model-value="settings.filters"
            :filter-nesting="settings.filterNesting"
            :available-fields="availableFields"
            :source-name="props.sourceName"
            :initial-field="initialGlobalField"
            :initial-filter-id="initialGlobalFilterId"
            @add="addFilter"
            @update="updateFilter"
            @remove="removeFilter"
            @update-nesting-enabled="setFilterNestingEnabled"
            @update-nesting-operator="setNestedFilterOperator"
            @move-to-nested="moveFilterToNested"
            @move-to-root="moveFilterToRoot"
          />
        </section>
      </div>

      <CacheConfigPanel
        v-else-if="activeSection === 'cache'"
        class="h-full"
        @go-to-canvas="emit('go-to-canvas')"
      />

      <FilterValuesSettingsPanel
        v-else-if="activeSection === 'filter-values'"
        :target-fields="availableFields"
        :source-name="props.sourceName"
        :auto-open-source="autoOpenPerformanceSource"
        :initial-source-id="initialPerformanceSourceId"
        :open-mapping="openPerformanceMapping"
        class="h-full overflow-y-auto"
      />
    </main>
  </div>
</template>
