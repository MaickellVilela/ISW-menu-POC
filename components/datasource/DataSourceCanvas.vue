<script setup lang="ts">
import { ref, computed, nextTick, onMounted, onBeforeUnmount, watch } from 'vue';
import {
  useDataSourceCanvas,
  outputAnchor,
  inputAnchor,
  collectSourceFields,
  usedFieldValues,
  outputCardFields,
  outputCardRowCount,
  outputListHeight,
  type OutputFieldRow,
  type ResizeAxis,
  canvasTableIdentities,
  parseSourceDragPayload,
  findSuggestedOutputSource,
  nodeWidth,
  nodeSize,
  resolvedTableSourceId,
  outputPreviewForNode,
  previewToCsv,
  canvasSourceDefinition,
  incompleteJoinNodeIds,
  revealIncompleteJoins,
  pruneJoinSaveErrorIds,
  SOURCE_DRAG_MIME,
  NODE_WIDTH,
  PORT_DY,
  type CanvasHighlight,
  type CanvasNode as CanvasNodeModel,
  type Point,
} from '~/composables/useDataSourceCanvas';
import CanvasNode from './CanvasNode.vue';
import ConnectionLines from './ConnectionLines.vue';
import CanvasHelp from './CanvasHelp.vue';
import OutputPreviewModal from './OutputPreviewModal.vue';
import SourceDefinitionModal from './SourceDefinitionModal.vue';
import { useSourceDefinition, type SourceDefinition } from '~/composables/sourceDefinition';
import { DEMO_PRESETS, type DemoPreset } from '~/composables/demoPresets';
import type { CanvasFilterShortcut } from '~/composables/canvasFilterShortcuts';
import {
  emptyCanvasFilterMarks,
  filteredFieldIdsForTable,
  outputHasGlobalFilters,
  readCanvasFilterMarks,
  tableHasPerformanceFilter,
  type CanvasFilterMarkSnapshot,
} from '~/composables/canvasFilterMarks';

const SURFACE_WIDTH = 3600;
const SURFACE_HEIGHT = 2400;
const MIN_ZOOM = 0.4;
const MAX_ZOOM = 1.6;

const props = withDefaults(
  defineProps<{
    /** localStorage key for the layout; `null` keeps it in memory. Defaults to the standalone key. */
    storageKey?: string | null;
    /** Nodes to start from (read once, on mount). */
    initialNodes?: CanvasNodeModel[];
    /** Configure, filter badges/shortcuts and Source Definition — tied to the standalone settings. */
    showSettings?: boolean;
    showDemo?: boolean;
    showSave?: boolean;
    /** The Output's "Add" pill; off when the host shows no side panel for it to open. */
    outputOptionsHint?: boolean;
    /** Card to highlight as just updated (read on mount and whenever its token changes). */
    highlight?: CanvasHighlight | null;
  }>(),
  {
    storageKey: undefined,
    initialNodes: undefined,
    highlight: null,
    outputOptionsHint: true,
    showSettings: true,
    showDemo: true,
    showSave: true,
  },
);

const {
  nodes,
  connections,
  findNode,
  addTable,
  moveNode,
  joinNodes,
  connectToOutput,
  setJoinType,
  swapInputs,
  addCondition,
  updateCondition,
  removeCondition,
  toggleCollapse,
  setAllCollapsed,
  setNodeName,
  replaceTable,
  setNodeWidth,
  setOutputListHeight,
  removeNode,
  addDerivedField,
  updateDerivedField,
  removeDerivedField,
  addHierarchyField,
  removeHierarchyField,
  addCustomMetric,
  updateCustomMetric,
  removeCustomMetric,
  setFieldLabel,
  updateOutputField,
  setFieldVisibility,
  setJoinDimension,
  setConditionEntity,
  setBulkFieldCapabilities,
  setOutputTranslationFile,
  clear,
  loadPreset,
  tidyLayout,
  commit,
  undo,
  redo,
  canUndo,
  canRedo,
} = useDataSourceCanvas({ storageKey: props.storageKey, initialNodes: props.initialNodes });

const emit = defineEmits<{
  'update:usedTableIdentities': [identities: string[]];
  'update:selectedTable': [node: CanvasNodeModel | null];
  'update:selectedOutput': [node: CanvasNodeModel | null];
  'update:canvasNodes': [nodes: CanvasNodeModel[]];
  'open-filter-shortcut': [shortcut: CanvasFilterShortcut];
  /** The Output's "Add" pill was pressed: the host should point at the Options in its inspector. */
  'focus-output-options': [];
  save: [];
  configure: [];
}>();

const usedTableIdentities = computed(() => canvasTableIdentities(nodes.value));
const selectedNodeId = ref<string | null>(null);
const selectedTable = computed(() => {
  const node = selectedNodeId.value ? findNode(selectedNodeId.value) : undefined;
  return node?.type === 'table' ? node : null;
});
const selectedOutput = computed(() => {
  const node = selectedNodeId.value ? findNode(selectedNodeId.value) : undefined;
  return node?.type === 'output' ? node : null;
});

watch(usedTableIdentities, (identities) => {
  emit('update:usedTableIdentities', identities);
}, { immediate: true });

watch(selectedTable, (node) => {
  emit('update:selectedTable', node ?? null);
}, { immediate: true });

watch(selectedOutput, (node) => {
  emit('update:selectedOutput', node ?? null);
}, { immediate: true });

watch(nodes, (value) => {
  emit('update:canvasNodes', value);
}, { immediate: true, deep: true });

const route = useRoute();

/** Filter settings are not scoped per source yet, so hosts without settings show no marks. */
function currentFilterMarks(): CanvasFilterMarkSnapshot {
  return props.showSettings ? readCanvasFilterMarks() : emptyCanvasFilterMarks();
}

const filterMarks = ref<CanvasFilterMarkSnapshot>(currentFilterMarks());

function refreshFilterMarks(): void {
  filterMarks.value = currentFilterMarks();
}

watch(
  () => route.query.configure,
  (configure) => {
    if (!configure) refreshFilterMarks();
  },
  { immediate: true },
);

function hasPerformanceFilter(node: CanvasNodeModel): boolean {
  return tableHasPerformanceFilter(
    resolvedTableSourceId(node),
    filterMarks.value.performanceProviderIds,
  );
}

function filteredFieldIds(node: CanvasNodeModel): Record<string, string> {
  return filteredFieldIdsForTable(
    node.label,
    node.fields ?? [],
    filterMarks.value.globalFilters,
  );
}

const surface = ref<HTMLElement | null>(null);
const viewport = ref<HTMLElement | null>(null);
const isDragOver = ref(false);
const zoom = ref(1);
const showDemoMenu = ref(false);
const showActionsMenu = ref(false);
const showHelp = ref(false);
const showPreview = ref(false);
const showSourceDefinition = ref(false);
const { definition: sourceDefinition, load: loadSourceDefinition, save: saveSourceDefinition } = useSourceDefinition();
const previewNodeId = ref<string | undefined>();
const copyStatus = ref('');
const saveStatus = ref('');
const joinSaveErrorIds = ref<string[]>([]);
const joinShakeNonce = ref(0);
const showClearConfirm = ref(false);

watch(
  nodes,
  () => {
    if (joinSaveErrorIds.value.length === 0) return;
    joinSaveErrorIds.value = pruneJoinSaveErrorIds(joinSaveErrorIds.value, nodes.value);
  },
  { deep: true },
);
// Reflects the real cards: compact only when every card is collapsed, else
// expanded. Since cards are created expanded, this defaults to 'expanded'.
const viewMode = computed<'expanded' | 'compact'>(() => {
  const collapsible = nodes.value.filter((node) => node.type !== 'output');
  return collapsible.length > 0 && collapsible.every((node) => node.collapsed) ? 'compact' : 'expanded';
});

function setViewMode(mode: 'expanded' | 'compact'): void {
  setAllCollapsed(mode === 'compact');
}

function closeActionsMenu(): void {
  showActionsMenu.value = false;
}

function toggleActionsMenu(): void {
  showDemoMenu.value = false;
  showActionsMenu.value = !showActionsMenu.value;
}

function toggleDemoMenu(): void {
  showActionsMenu.value = false;
  showDemoMenu.value = !showDemoMenu.value;
}

function isInsideSelector(target: EventTarget | null, selector: string): boolean {
  const el = target as HTMLElement | null;
  return Boolean(el?.closest(selector));
}

function onDocumentPointerDown(event: PointerEvent): void {
  if (showActionsMenu.value && !isInsideSelector(event.target, '[data-actions-menu]')) {
    closeActionsMenu();
  }
  if (showDemoMenu.value && !isInsideSelector(event.target, '[data-demo-menu]')) {
    showDemoMenu.value = false;
  }
}

function applyPreset(preset: DemoPreset): void {
  loadPreset(preset.build());
  fitToView();
  showDemoMenu.value = false;
}

/** Tidies the layout, then frames everything so the full picture is visible. */
function onTidy(): void {
  tidyLayout();
  fitToView();
}

type Interaction =
  | { mode: 'move'; id: string; offsetX: number; offsetY: number }
  | { mode: 'connect'; fromId: string }
  | {
      mode: 'resize';
      id: string;
      /** Width only (every card), or the Output's field-list height as well. */
      axis: ResizeAxis;
      startX: number;
      startY: number;
      startWidth: number;
      startHeight: number;
    };

const interaction = ref<Interaction | null>(null);
const pointer = ref<Point>({ x: 0, y: 0 });
const connectTargetId = ref<string | null>(null);

const tempLine = computed(() => {
  if (interaction.value?.mode !== 'connect') return null;
  const source = findNode(interaction.value.fromId);
  if (!source) return null;
  return { from: outputAnchor(source), to: pointer.value };
});

const hasContent = computed(() => nodes.value.some((node) => node.type !== 'output'));
const usedValues = computed(() => usedFieldValues(nodes.value));

/* -------------------------- output suggestion ---------------------------- */

// While the Output is unconnected, propose wiring the terminal join into it
// with a dashed connector and a mid-line "Set as output" button.
const suggestedOutputId = computed(() => findSuggestedOutputSource(nodes.value));

const suggestionLine = computed(() => {
  const source = suggestedOutputId.value ? findNode(suggestedOutputId.value) : undefined;
  const output = nodes.value.find((node) => node.type === 'output');
  if (!source || !output) return null;
  return { from: outputAnchor(source), to: inputAnchor(output, 0) };
});

const suggestionMidpoint = computed(() => {
  const line = suggestionLine.value;
  if (!line) return null;
  return { x: (line.from.x + line.to.x) / 2, y: (line.from.y + line.to.y) / 2 };
});

function acceptSuggestion(): void {
  if (suggestedOutputId.value) connectToOutput(suggestedOutputId.value);
}

/* ---------------------------- derived props ------------------------------ */

function labelFor(id: string | undefined): string {
  if (!id) return '';
  const node = findNode(id);
  if (!node) return '';
  return node.type === 'join' ? 'Join result' : node.label;
}

function fieldsFor(id: string | undefined) {
  return collectSourceFields(nodes.value, id);
}

function activeFieldsFor(node: CanvasNodeModel): string[] {
  if (node.type !== 'table') return [];
  return (node.fields ?? [])
    .filter((field) => usedValues.value.has(`${node.label}.${field.name}`))
    .map((field) => field.name);
}

const NO_OUTPUT_FIELDS: OutputFieldRow[] = [];

/** Fields the Output card lists with their Visible switch (empty for every other card). */
function outputFieldsFor(node: CanvasNodeModel): OutputFieldRow[] {
  return node.type === 'output' ? outputCardFields(nodes.value, node) : NO_OUTPUT_FIELDS;
}

/** Rows a card lists beyond its header, as `nodeSize` expects them. */
function listedRowCount(node: CanvasNodeModel): number {
  if (node.type === 'output') return outputCardRowCount(outputFieldsFor(node));
  return node.type === 'table' && node.collapsed ? activeFieldsFor(node).length : 0;
}

/** The Output's "Add" pill: select the card so its inspector opens, then flag its Options. */
function onOpenOutputOptions(id: string): void {
  selectedNodeId.value = id;
  emit('focus-output-options');
}

/* ------------------------------- zoom ------------------------------------ */

function clampZoom(value: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, value));
}

function setZoom(value: number): void {
  zoom.value = Math.round(clampZoom(value) * 100) / 100;
}

function zoomIn(): void {
  setZoom(zoom.value + 0.1);
}

function zoomOut(): void {
  setZoom(zoom.value - 0.1);
}

function resetZoom(): void {
  setZoom(1);
}

function onWheel(event: WheelEvent): void {
  if (!event.ctrlKey && !event.metaKey) return;
  event.preventDefault();
  setZoom(zoom.value - event.deltaY * 0.002);
}

/* ------------------------------- fit to view ----------------------------- */

const FIT_PADDING = 80;

/** Bounding box of every card (in unscaled surface coordinates). */
function contentBounds(): { minX: number; minY: number; maxX: number; maxY: number } | null {
  if (!nodes.value.length) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const node of nodes.value) {
    const size = nodeSize(node, listedRowCount(node));
    minX = Math.min(minX, node.x);
    minY = Math.min(minY, node.y);
    maxX = Math.max(maxX, node.x + size.width);
    maxY = Math.max(maxY, node.y + size.height);
  }
  return { minX, minY, maxX, maxY };
}

/** Zooms and scrolls so the whole pipeline is visible and centred. */
async function fitToView(): Promise<void> {
  const vp = viewport.value;
  const bounds = contentBounds();
  if (!vp || !bounds) return;

  const contentWidth = Math.max(1, bounds.maxX - bounds.minX);
  const contentHeight = Math.max(1, bounds.maxY - bounds.minY);
  const scaleX = (vp.clientWidth - FIT_PADDING * 2) / contentWidth;
  const scaleY = (vp.clientHeight - FIT_PADDING * 2) / contentHeight;
  // Fit, but never enlarge cards beyond their natural size.
  setZoom(Math.min(1, scaleX, scaleY));

  await nextTick();
  const centerX = (bounds.minX + bounds.maxX) / 2;
  const centerY = (bounds.minY + bounds.maxY) / 2;
  vp.scrollLeft = centerX * zoom.value - vp.clientWidth / 2;
  vp.scrollTop = centerY * zoom.value - vp.clientHeight / 2;
}

function scrollNodeIntoView(node: CanvasNodeModel): void {
  const vp = viewport.value;
  if (!vp) return;
  const { width, height } = nodeSize(node);
  vp.scrollTo({
    left: Math.max(0, node.x * zoom.value - (vp.clientWidth - width * zoom.value) / 2),
    top: Math.max(0, node.y * zoom.value - (vp.clientHeight - height * zoom.value) / 2),
    behavior: 'smooth',
  });
}

/* ------------------------------- highlight ------------------------------- */

const highlightNodeId = ref<string | null>(null);
const highlightToken = ref(0);

/** True when the card is fully inside the visible part of the viewport. */
function isNodeInView(node: CanvasNodeModel): boolean {
  const vp = viewport.value;
  if (!vp) return true;
  const { width, height } = nodeSize(node);
  const left = node.x * zoom.value;
  const top = node.y * zoom.value;
  return (
    left >= vp.scrollLeft &&
    top >= vp.scrollTop &&
    left + width * zoom.value <= vp.scrollLeft + vp.clientWidth &&
    top + height * zoom.value <= vp.scrollTop + vp.clientHeight
  );
}

function applyHighlight(): void {
  const node = props.highlight ? findNode(props.highlight.nodeId) : undefined;
  if (!node) return;
  if (!isNodeInView(node)) scrollNodeIntoView(node);
  highlightNodeId.value = node.id;
  highlightToken.value += 1;
}

watch(() => props.highlight?.token, (token) => {
  if (token) applyHighlight();
});

/* ------------------------------ coordinates ------------------------------ */

function toSurfaceCoords(event: { clientX: number; clientY: number }): Point {
  const rect = surface.value?.getBoundingClientRect();
  if (!rect) return { x: 0, y: 0 };
  return { x: (event.clientX - rect.left) / zoom.value, y: (event.clientY - rect.top) / zoom.value };
}

function nodeIdAtPoint(clientX: number, clientY: number): string | null {
  const el = document.elementFromPoint(clientX, clientY);
  const host = el?.closest('[data-node-id]') as HTMLElement | null;
  return host?.dataset.nodeId ?? null;
}

/* --------------------------- drop new tables ----------------------------- */

function onDragOver(event: DragEvent): void {
  event.preventDefault();
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
  isDragOver.value = true;
}

function onDragLeave(): void {
  isDragOver.value = false;
}

function onDrop(event: DragEvent): void {
  event.preventDefault();
  isDragOver.value = false;

  const raw = event.dataTransfer?.getData(SOURCE_DRAG_MIME);
  if (!raw) return;

  const payload = parseSourceDragPayload(raw);
  if (!payload) return;

  const { x, y } = toSurfaceCoords(event);
  addTable(payload.item, x - NODE_WIDTH / 2, y - PORT_DY, payload.sourceId);
}

/* --------------------- move nodes & connect handles ---------------------- */

function onStartMove({ id, event }: { id: string; event: PointerEvent }): void {
  const node = findNode(id);
  if (!node) return;
  selectedNodeId.value = node.type === 'table' || node.type === 'output' ? id : null;
  const { x, y } = toSurfaceCoords(event);
  interaction.value = { mode: 'move', id, offsetX: x - node.x, offsetY: y - node.y };
  attachWindowListeners();
}

function onSurfacePointerDown(event: PointerEvent): void {
  const target = event.target as HTMLElement | null;
  if (target?.closest('[data-node-id]')) return;
  selectedNodeId.value = null;
}

function onStartConnect({ id, event }: { id: string; event: PointerEvent }): void {
  interaction.value = { mode: 'connect', fromId: id };
  pointer.value = toSurfaceCoords(event);
  attachWindowListeners();
}

function onStartResize(
  { id, event, axis = 'x' }: { id: string; event: PointerEvent; axis?: ResizeAxis },
): void {
  const node = findNode(id);
  if (!node) return;
  const { x, y } = toSurfaceCoords(event);
  interaction.value = {
    mode: 'resize',
    id,
    axis,
    startX: x,
    startY: y,
    startWidth: nodeWidth(node),
    startHeight: outputListHeight(node, listedRowCount(node)),
  };
  attachWindowListeners();
}

function onPointerMove(event: PointerEvent): void {
  if (!interaction.value) return;
  pointer.value = toSurfaceCoords(event);

  if (interaction.value.mode === 'move') {
    moveNode(
      interaction.value.id,
      pointer.value.x - interaction.value.offsetX,
      pointer.value.y - interaction.value.offsetY,
    );
  } else if (interaction.value.mode === 'resize') {
    const { id, axis, startX, startY, startWidth, startHeight } = interaction.value;
    if (axis !== 'y') setNodeWidth(id, startWidth + (pointer.value.x - startX));
    if (axis !== 'x') setOutputListHeight(id, startHeight + (pointer.value.y - startY));
  } else if (interaction.value.mode === 'connect') {
    const targetId = nodeIdAtPoint(event.clientX, event.clientY);
    connectTargetId.value = targetId && targetId !== interaction.value.fromId ? targetId : null;
  }
}

function onPointerUp(event: PointerEvent): void {
  const current = interaction.value;
  if (current?.mode === 'connect') {
    const targetId = nodeIdAtPoint(event.clientX, event.clientY);
    const target = targetId ? findNode(targetId) : undefined;
    if (target && targetId && targetId !== current.fromId) {
      if (target.type === 'output') connectToOutput(current.fromId);
      else joinNodes(current.fromId, targetId);
    }
  } else if (current?.mode === 'move' || current?.mode === 'resize') {
    // Continuous gestures mutate live during the drag; record one undo step now.
    commit();
  }
  resetInteraction();
}

function resetInteraction(): void {
  interaction.value = null;
  connectTargetId.value = null;
  detachWindowListeners();
}

function attachWindowListeners(): void {
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
}

function detachWindowListeners(): void {
  window.removeEventListener('pointermove', onPointerMove);
  window.removeEventListener('pointerup', onPointerUp);
}

function onPreview(id?: string): void {
  previewNodeId.value = id;
  showPreview.value = true;
}

const currentPreview = computed(() => outputPreviewForNode(nodes.value, previewNodeId.value));

function downloadTextFile(filename: string, text: string, mimeType: string): void {
  const blob = new Blob([text], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function exportOutput(): void {
  const preview = outputPreviewForNode(nodes.value, previewNodeId.value);
  if (preview.columns.length === 0) return;
  downloadTextFile('data-source-output.csv', previewToCsv(preview), 'text/csv;charset=utf-8');
}

async function copySource(): Promise<void> {
  await navigator.clipboard.writeText(canvasSourceDefinition(nodes.value));
  copyStatus.value = 'Copied';
  window.setTimeout(() => {
    copyStatus.value = '';
  }, 1600);
}

function previewFromMenu(): void {
  closeActionsMenu();
  onPreview();
}

function exportFromMenu(): void {
  closeActionsMenu();
  exportOutput();
}

function openSourceDefinition(): void {
  closeActionsMenu();
  showSourceDefinition.value = true;
}

function applySourceDefinition(next: SourceDefinition): void {
  saveSourceDefinition(next);
  showSourceDefinition.value = false;
}

function saveSource(): void {
  const incompleteIds = incompleteJoinNodeIds(nodes.value);
  if (incompleteIds.length > 0) {
    revealIncompleteJoins(nodes.value);
    joinSaveErrorIds.value = incompleteIds;
    joinShakeNonce.value += 1;
    const first = findNode(incompleteIds[0] ?? '');
    if (first) void nextTick(() => scrollNodeIntoView(first));
    return;
  }

  joinSaveErrorIds.value = [];
  emit('save');
  saveStatus.value = 'Saved';
  window.setTimeout(() => {
    saveStatus.value = '';
  }, 1600);
}

function confirmClear(): void {
  showClearConfirm.value = false;
  selectedNodeId.value = null;
  clear();
}

/* ------------------------------ shortcuts -------------------------------- */

/** True while the user is typing in a form field, so shortcuts stay dormant. */
function isEditingText(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape' && showSourceDefinition.value) {
    showSourceDefinition.value = false;
    return;
  }
  if (event.key === 'Escape' && showHelp.value) {
    showHelp.value = false;
    return;
  }
  if (event.key === 'Escape' && showActionsMenu.value) {
    closeActionsMenu();
    return;
  }
  if (event.key === 'Escape' && showDemoMenu.value) {
    showDemoMenu.value = false;
    return;
  }
  if (!(event.metaKey || event.ctrlKey) || isEditingText(event.target)) return;
  if (event.key.toLowerCase() !== 'z') return;
  event.preventDefault();
  if (event.shiftKey) redo();
  else undo();
}

onMounted(async () => {
  if (props.showSettings) loadSourceDefinition();
  window.addEventListener('keydown', onKeydown);
  document.addEventListener('pointerdown', onDocumentPointerDown);
  await nextTick();
  await fitToView();
  // A highlight requested together with opening this canvas plays once it is framed.
  applyHighlight();
});
onBeforeUnmount(() => {
  detachWindowListeners();
  window.removeEventListener('keydown', onKeydown);
  document.removeEventListener('pointerdown', onDocumentPointerDown);
});

function clearTableSelection(): void {
  selectedNodeId.value = null;
}

defineExpose({
  clearTableSelection,
  saveSource,
  replaceTable,
  addDerivedField,
  updateDerivedField,
  removeDerivedField,
  addHierarchyField,
  removeHierarchyField,
  addCustomMetric,
  updateCustomMetric,
  removeCustomMetric,
  setFieldLabel,
  updateOutputField,
  setFieldVisibility,
  setBulkFieldCapabilities,
  setOutputTranslationFile,
});
</script>

<template>
  <div class="relative flex h-full w-full flex-col">
    <!-- Toolbar -->
    <div class="z-20 flex flex-shrink-0 items-center justify-between gap-3 border-b border-[#E2E2E2] bg-white px-4 py-2">
      <div class="flex items-center gap-2">
        <button
          v-if="showSettings"
          type="button"
          class="rounded-md border border-[#E2E2E2] px-3 py-1 text-xs font-medium text-[#6B6B6B] hover:border-[#3B1770] hover:text-[#3B1770]"
          title="Configure this data source"
          @click="emit('configure')"
        >
          Configure
        </button>
      </div>
      <div class="flex items-center gap-2">
        <div class="flex items-center rounded-md border border-[#E2E2E2] text-xs">
          <button
            type="button"
            class="rounded-l-md px-2.5 py-1 font-medium transition-colors"
            :class="viewMode === 'expanded' ? 'bg-[#F1ECFA] text-[#3B1770]' : 'text-[#6B6B6B] hover:text-[#3B1770]'"
            title="Show full card details"
            @click="setViewMode('expanded')"
          >
            Expand
          </button>
          <button
            type="button"
            class="rounded-r-md border-l border-[#E2E2E2] px-2.5 py-1 font-medium transition-colors"
            :class="viewMode === 'compact' ? 'bg-[#F1ECFA] text-[#3B1770]' : 'text-[#6B6B6B] hover:text-[#3B1770]'"
            title="Collapse cards to headers"
            @click="setViewMode('compact')"
          >
            Compact
          </button>
        </div>
        <div class="flex h-6 items-center rounded-md border border-[#E2E2E2] text-xs">
          <button type="button" class="flex h-full items-center px-2 text-[#6B6B6B] hover:text-[#3B1770]" title="Zoom out" @click="zoomOut">−</button>
          <button type="button" class="flex h-full w-12 items-center justify-center border-x border-[#E2E2E2] text-[#6B6B6B] hover:text-[#3B1770]" title="Reset zoom" @click="resetZoom">{{ Math.round(zoom * 100) }}%</button>
          <button type="button" class="flex h-full items-center px-2 text-[#6B6B6B] hover:text-[#3B1770]" title="Zoom in" @click="zoomIn">+</button>
        </div>
        <button
          type="button"
          class="rounded-md border border-[#E2E2E2] px-2 py-1 text-[#6B6B6B] hover:border-[#3B1770] hover:text-[#3B1770] disabled:opacity-40"
          :disabled="!hasContent"
          title="Fit to view"
          @click="fitToView"
        >
          <svg viewBox="0 0 24 24" class="h-3.5 w-3.5" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M4 9V5a1 1 0 0 1 1-1h4M20 9V5a1 1 0 0 0-1-1h-4M4 15v4a1 1 0 0 0 1 1h4m11-5v4a1 1 0 0 1-1 1h-4" />
          </svg>
        </button>
        <div class="flex items-center rounded-md border border-[#E2E2E2]">
          <button
            type="button"
            class="px-2 py-1 text-[#6B6B6B] hover:text-[#3B1770] disabled:opacity-40 disabled:hover:text-[#6B6B6B]"
            :disabled="!canUndo"
            title="Undo (⌘Z)"
            @click="undo"
          >
            <svg viewBox="0 0 24 24" class="h-3.5 w-3.5" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M9 14 4 9l5-5" />
              <path d="M4 9h11a5 5 0 0 1 0 10h-1" />
            </svg>
          </button>
          <button
            type="button"
            class="border-l border-[#E2E2E2] px-2 py-1 text-[#6B6B6B] hover:text-[#3B1770] disabled:opacity-40 disabled:hover:text-[#6B6B6B]"
            :disabled="!canRedo"
            title="Redo (⌘⇧Z)"
            @click="redo"
          >
            <svg viewBox="0 0 24 24" class="h-3.5 w-3.5" fill="none" stroke="currentColor" stroke-width="2">
              <path d="m15 14 5-5-5-5" />
              <path d="M20 9H9a5 5 0 0 0 0 10h1" />
            </svg>
          </button>
        </div>
        <button
          type="button"
          class="flex items-center gap-1.5 rounded-md border border-[#E2E2E2] px-3 py-1 text-xs font-medium text-[#6B6B6B] hover:border-[#3B1770] hover:text-[#3B1770] disabled:opacity-40"
          :disabled="!hasContent"
          title="Auto-align and reorganize the cards"
          @click="onTidy"
        >
          <svg viewBox="0 0 24 24" class="h-3.5 w-3.5" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M4 6h16M4 12h10M4 18h7" />
          </svg>
          Tidy up
        </button>
        <span class="mx-1 h-5 w-px flex-shrink-0 bg-[#E2E2E2]" aria-hidden="true" />
        <div class="relative" data-actions-menu>
          <button
            type="button"
            class="flex items-center gap-1 rounded-md border border-[#E2E2E2] px-3 py-1 text-xs font-medium text-[#6B6B6B] hover:border-[#3B1770] hover:text-[#3B1770]"
            :aria-expanded="showActionsMenu"
            title="Source definition, preview, export, or copy"
            @click="toggleActionsMenu"
          >
            Actions
            <svg viewBox="0 0 24 24" class="h-3.5 w-3.5" fill="none" stroke="currentColor" stroke-width="2">
              <path d="m6 9 6 6 6-6" />
            </svg>
          </button>
          <div
            v-if="showActionsMenu"
            class="absolute right-0 top-full z-40 mt-1 w-48 overflow-hidden rounded-lg border border-[#E2E2E2] bg-white py-1 shadow-xl"
          >
            <button
              v-if="showSettings"
              type="button"
              class="flex w-full px-3 py-2 text-left text-sm text-[#25262E] hover:bg-[#F5F1FC]"
              @click="openSourceDefinition"
            >
              Source Definition
            </button>
            <button
              type="button"
              class="flex w-full px-3 py-2 text-left text-sm text-[#25262E] hover:bg-[#F5F1FC] disabled:opacity-40"
              :disabled="!hasContent"
              @click="previewFromMenu"
            >
              Preview
            </button>
            <button
              type="button"
              class="flex w-full px-3 py-2 text-left text-sm text-[#25262E] hover:bg-[#F5F1FC] disabled:opacity-40"
              :disabled="!hasContent"
              @click="exportFromMenu"
            >
              Export
            </button>
            <button
              type="button"
              class="flex w-full px-3 py-2 text-left text-sm text-[#25262E] hover:bg-[#F5F1FC] disabled:opacity-40"
              :disabled="!hasContent"
              @click="copySource"
            >
              {{ copyStatus || 'Copy source' }}
            </button>
          </div>
        </div>
        <template v-if="showSave">
          <span class="mx-1 h-5 w-px flex-shrink-0 bg-[#E2E2E2]" aria-hidden="true" />
          <button
            type="button"
            class="rounded-md bg-[#3B1770] px-3 py-1 text-xs font-medium text-white hover:bg-[#4B1E8C] disabled:bg-[#C9CED6]"
            :disabled="!hasContent"
            :title="saveStatus || 'Save this data source'"
            @click="saveSource"
          >
            {{ saveStatus || 'Save' }}
          </button>
        </template>
      </div>
    </div>

    <!-- Scroll viewport -->
    <div ref="viewport" class="relative flex-1 overflow-auto bg-[#FAFAFA]" @wheel="onWheel">
      <!-- Sizer drives the scrollable area to match the zoomed surface -->
      <div :style="{ width: `${SURFACE_WIDTH * zoom}px`, height: `${SURFACE_HEIGHT * zoom}px` }" />

      <!-- Positioning surface (scaled) -->
      <div
        ref="surface"
        class="absolute left-0 top-0 origin-top-left"
        :class="{ 'ring-2 ring-inset ring-[#3B1770]/40': isDragOver }"
        :style="{
          width: `${SURFACE_WIDTH}px`,
          height: `${SURFACE_HEIGHT}px`,
          transform: `scale(${zoom})`,
          backgroundImage: 'radial-gradient(#D8D8D8 1px, transparent 1px)',
          backgroundSize: '24px 24px',
        }"
        @dragover="onDragOver"
        @dragleave="onDragLeave"
        @drop="onDrop"
        @pointerdown="onSurfacePointerDown"
      >
        <ConnectionLines
          :connections="connections"
          :temp-line="tempLine"
          :suggestion="interaction ? null : suggestionLine"
          :width="SURFACE_WIDTH"
          :height="SURFACE_HEIGHT"
        />

        <!-- Suggest wiring the terminal join into the Output -->
        <button
          v-if="suggestionMidpoint && !interaction"
          type="button"
          class="absolute z-10 flex -translate-x-1/2 -translate-y-1/2 items-center gap-1 rounded-full border border-[#C9B8EC] bg-white px-2.5 py-1 text-xs font-medium text-[#3B1770] shadow-sm hover:bg-[#F5F1FC]"
          :style="{ left: `${suggestionMidpoint.x}px`, top: `${suggestionMidpoint.y}px` }"
          title="Connect this join to the Output"
          @pointerdown.stop
          @click.stop="acceptSuggestion"
        >
          <svg viewBox="0 0 24 24" class="h-3.5 w-3.5" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12h14m0 0-5-5m5 5-5 5" /></svg>
          Set as output
        </button>

        <CanvasNode
          v-for="node in nodes"
          :key="node.id"
          :node="node"
          :is-connect-target="connectTargetId === node.id"
          :left-label="labelFor(node.inputs?.[0])"
          :right-label="labelFor(node.inputs?.[1])"
          :left-fields="fieldsFor(node.inputs?.[0])"
          :right-fields="fieldsFor(node.inputs?.[1])"
          :active-fields="activeFieldsFor(node)"
          :output-fields="outputFieldsFor(node)"
          :options-hint="outputOptionsHint"
          :inflow-count="node.type === 'output' ? fieldsFor(node.inputs?.[0]).length : 0"
          :has-performance-filter="hasPerformanceFilter(node)"
          :filtered-field-ids="filteredFieldIds(node)"
          :has-output-filter="outputHasGlobalFilters(filterMarks.globalFilters)"
          :filter-shortcuts="showSettings"
          :selected="selectedNodeId === node.id"
          :save-error="joinSaveErrorIds.includes(node.id)"
          :shake-token="joinShakeNonce"
          :highlight-token="highlightNodeId === node.id ? highlightToken : 0"
          @start-move="onStartMove"
          @start-connect="onStartConnect"
          @start-resize="onStartResize"
          @remove="removeNode"
          @rename="setNodeName($event.id, $event.name)"
          @toggle-collapse="toggleCollapse"
          @preview="onPreview"
          @set-join-type="setJoinType($event.id, $event.joinType)"
          @swap-inputs="swapInputs"
          @add-condition="addCondition"
          @update-condition="updateCondition($event.id, $event.conditionId, $event.side, $event.value)"
          @remove-condition="removeCondition($event.id, $event.conditionId)"
          @set-dimension="setJoinDimension($event.id, $event.side, $event.enabled)"
          @set-condition-entity="setConditionEntity($event.id, $event.side, $event.entity)"
          @set-field-visibility="setFieldVisibility($event.keys, $event.visible)"
          @open-options="onOpenOutputOptions"
          @filter-shortcut="emit('open-filter-shortcut', $event)"
        />
      </div>

      <!-- Visual empty state -->
      <div
        v-if="!hasContent"
        class="pointer-events-none absolute left-1/2 top-1/2 z-10 w-[26rem] max-w-[80%] -translate-x-1/2 -translate-y-1/2"
      >
        <div class="rounded-xl border border-dashed border-[#C9B8EC] bg-white/80 p-6 text-center backdrop-blur">
          <CanvasHelp />
        </div>
      </div>
    </div>

    <!-- Floating demo presets (pinned to the canvas, above the scroll viewport) -->
    <div v-if="showDemo" class="absolute bottom-4 right-4 z-30 flex flex-col items-end gap-2" data-demo-menu>
      <div
        v-if="showDemoMenu"
        class="w-64 overflow-hidden rounded-lg border border-[#E2E2E2] bg-white shadow-xl"
      >
        <div class="border-b border-[#F0F0F0] px-3 py-2">
          <p class="text-xs font-semibold text-[#25262E]">Demo scenarios</p>
          <p class="mt-0.5 text-[11px] text-[#9A9A9A]">Loads a ready-made pipeline</p>
        </div>
        <button
          v-for="preset in DEMO_PRESETS"
          :key="preset.id"
          type="button"
          class="flex w-full flex-col items-start gap-0.5 px-3 py-2.5 text-left hover:bg-[#F5F1FC]"
          @click="applyPreset(preset)"
        >
          <span class="text-sm font-medium text-[#25262E]">{{ preset.name }}</span>
          <span class="text-xs text-[#6B6B6B]">{{ preset.description }}</span>
        </button>
      </div>

      <button
        type="button"
        class="flex items-center gap-2 rounded-full bg-[#3B1770] px-4 py-2.5 text-sm font-medium text-white shadow-lg hover:bg-[#4B1E8C]"
        :aria-expanded="showDemoMenu"
        @click="toggleDemoMenu"
      >
        <svg viewBox="0 0 24 24" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M8 5v14l11-7z" />
        </svg>
        Demo
      </button>
    </div>

    <!-- Persistent help and clear (bottom-left) -->
    <div class="absolute bottom-4 left-4 z-30 flex items-center gap-2">
      <button
        type="button"
        class="flex h-10 w-10 items-center justify-center rounded-full border border-[#E2E2E2] bg-white text-[#6B6B6B] shadow-lg hover:border-[#3B1770] hover:text-[#3B1770]"
        title="How to build a data source"
        aria-label="Help"
        @click="showHelp = true"
      >
        <svg viewBox="0 0 24 24" class="h-5 w-5" fill="none" stroke="currentColor" stroke-width="2">
          <circle cx="12" cy="12" r="9" />
          <path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .8-1 1.7" />
          <path d="M12 17h.01" />
        </svg>
      </button>
      <button
        type="button"
        class="rounded-full border border-[#E2E2E2] bg-white px-4 py-2 text-sm font-medium text-[#6B6B6B] shadow-lg hover:border-[#3B1770] hover:text-[#3B1770] disabled:opacity-40"
        :disabled="!hasContent"
        title="Remove every table and join from the canvas"
        @click="showClearConfirm = true"
      >
        Clear canvas
      </button>
    </div>

    <!-- Help modal -->
    <div
      v-if="showHelp"
      class="absolute inset-0 z-40 flex items-center justify-center bg-black/30 p-4"
      @click.self="showHelp = false"
    >
      <div class="relative w-[28rem] max-w-full rounded-xl border border-[#E2E2E2] bg-white p-6 text-center shadow-xl">
        <button
          type="button"
          class="absolute right-3 top-3 flex h-7 w-7 items-center justify-center rounded-md text-[#9A9A9A] hover:bg-[#F0F0F0] hover:text-[#25262E]"
          aria-label="Close help"
          @click="showHelp = false"
        >
          <svg viewBox="0 0 24 24" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 6l12 12M18 6 6 18" /></svg>
        </button>
        <CanvasHelp />
      </div>
    </div>

    <OutputPreviewModal
      :open="showPreview"
      :preview="currentPreview"
      @close="showPreview = false"
      @export="exportOutput"
    />

    <SourceDefinitionModal
      :open="showSourceDefinition"
      :definition="sourceDefinition"
      @cancel="showSourceDefinition = false"
      @save="applySourceDefinition"
    />

    <div
      v-if="showClearConfirm"
      class="absolute inset-0 z-40 flex items-center justify-center bg-black/30 p-4"
      @click.self="showClearConfirm = false"
    >
      <div class="w-[24rem] max-w-full rounded-xl border border-[#E2E2E2] bg-white p-5 shadow-xl">
        <h2 class="text-base font-semibold text-[#25262E]">Clear the canvas?</h2>
        <p class="mt-2 text-sm leading-relaxed text-[#667085]">
          This removes every table and join from the canvas.
        </p>
        <div class="mt-4 flex justify-end gap-2">
          <button
            type="button"
            class="rounded-md border border-[#C9CED6] bg-white px-3 py-1.5 text-sm font-medium text-[#25262E] hover:border-[#6F42A5] hover:text-[#6F42A5]"
            @click="showClearConfirm = false"
          >
            Cancel
          </button>
          <button
            type="button"
            class="rounded-md bg-[#3B1770] px-3 py-1.5 text-sm font-medium text-white hover:bg-[#4B1E8C]"
            @click="confirmClear"
          >
            Clear canvas
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
