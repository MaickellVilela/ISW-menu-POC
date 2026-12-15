import { ref, computed, onMounted, watch, type Ref } from 'vue';
import { entityCatalogSelectionId } from './dataSourceCatalog';
import { isManagedEntityKey } from './dataSourceEntities';
import { createHistory } from './useHistory';

/** Connection used when a stored table has no catalog id (pre-id canvases / demos). */
const FALLBACK_TABLE_CONNECTION_ID = 'managed';

export type CanvasNodeType = 'table' | 'join' | 'output';
export type JoinType = 'inner' | 'left' | 'full';

export interface FieldDef {
  name: string;
  type: string;
}

export interface SourceItem {
  key: string;
  label: string;
  description: string;
  fields: FieldDef[];
}

/** A selectable field in a join condition dropdown, qualified by its source entity. */
export interface FieldOption {
  /** Stored value, e.g. "Transactions.location_id". */
  value: string;
  name: string;
  type: string;
  entity: string;
}

export interface JoinCondition {
  id: string;
  leftField: string;
  rightField: string;
}

export interface CanvasNode {
  id: string;
  type: CanvasNodeType;
  /** Stable technical name used to qualify fields in join conditions (never edited by the user). */
  label: string;
  /** User-facing display name. When unset, the UI falls back to `label` (or "Join"). */
  customName?: string;
  /** Per-card width in px. When unset, falls back to NODE_WIDTH. Clamped to [MIN,MAX]. */
  width?: number;
  x: number;
  y: number;
  /** Table nodes expose the columns that joins can match on. */
  fields?: FieldDef[];
  /** Join nodes: [leftId, rightId]. Output node: [sourceId]. */
  inputs?: string[];
  /** Join nodes only. */
  joinType?: JoinType;
  /** Join nodes only. */
  conditions?: JoinCondition[];
  /** Table nodes: when true the field list is hidden (header only). */
  collapsed?: boolean;
  /** Catalog key of the entity this table was created from, when known. */
  sourceKey?: string;
  /** Stable catalog id, e.g. `entity:managed:orders` or `file:orders-csv`. */
  sourceId?: string;
  /** When false, entity-level result cache is off. Unset means off. */
  entityCacheEnabled?: boolean;
  /** Output node only: user-added computed fields (name + expression). */
  derivedFields?: DerivedFieldDef[];
  /** Output node only: parent/child relationships between two existing fields. */
  hierarchyFields?: HierarchyFieldDef[];
  /** Output node only: expression-based aggregate metrics, listed separately from Fields. */
  customMetrics?: CustomMetricDef[];
  /** Output node only: capability overrides keyed by field row key (see `outputFieldRows`). */
  fieldCapabilities?: Record<string, FieldCapabilities>;
  /** Output node only: display-label overrides keyed by field row key. */
  fieldLabelOverrides?: Record<string, string>;
  /** Output node only: the simulated translation file currently attached, if any. */
  translationFile?: OutputTranslationFile;
  /** Output node only: field row keys (see `outputFieldRows`) switched off in the Visible column. */
  hiddenFieldKeys?: string[];
  /** Output node only: settings saved from the Fields window, keyed by field row key. */
  fieldSettings?: Record<string, OutputFieldSettings>;
  /** Output node only: height in px the card's field list may grow to. Unset means the default. */
  listHeight?: number;
  /** Join nodes only: sides flagged as a dimension entity (droppable from queries that don't reference it). */
  dimensionEntity?: JoinSideFlags;
  /** Join nodes only: the single entity a side's conditions match on, when that side is a join result. */
  conditionEntity?: { left?: string; right?: string };
}

export type JoinSide = 'left' | 'right';

export interface JoinSideFlags {
  left?: boolean;
  right?: boolean;
}

/** A user-defined computed field on the Output (e.g. "Full Name" = CONCAT(first_name, last_name)). */
export interface DerivedFieldDef {
  id: string;
  name: string;
  expression: string;
  /** Data type of the result; unset means Attribute. Set when a field is converted to another type. */
  dataType?: string;
}

/** A parent/child relationship between two existing fields (e.g. Country -> City) for drill-down. */
export interface HierarchyFieldDef {
  id: string;
  label: string;
  parentField: string;
  childField: string;
  labelField?: string;
}

/** A user-defined aggregate metric on the Output, listed separately from Fields (e.g. "Total Revenue"). */
export interface CustomMetricDef {
  id: string;
  name: string;
  expression: string;
}

/** The six capability toggles the real product exposes per field, edited in bulk. */
export interface FieldCapabilities {
  details?: boolean;
  filtering?: boolean;
  grouping?: boolean;
  metrics?: boolean;
  playing?: boolean;
  rawData?: boolean;
}

/** Sensible defaults for a freshly-seen field: everything on except Playing, and Metrics off for Time fields. */
export function defaultFieldCapabilities(type: string): FieldCapabilities {
  const isTime = type.toLowerCase() === 'time';
  return { details: true, filtering: true, grouping: true, metrics: !isTime, playing: false, rawData: true };
}

export interface OutputTranslationFile {
  fileName: string;
}

/** Turns a field's values into links or images. */
export interface FieldUrlFormat {
  type: 'hyperlink' | 'image';
  /** Image only. */
  width?: number;
  /** Image only. */
  height?: number;
  /** Interpolated expression, e.g. `https://www.website.com/${value}`. */
  source?: string;
}

export interface FieldNumberFormat {
  decimals: number;
  thousandsSeparator: boolean;
}

export interface FieldPartition {
  /** Row key of the field to partition by. */
  field: string;
  /** Hash function; unset for Time fields, which partition by time. */
  fn?: string;
}

export interface FieldMetadataEntry {
  property: string;
  value: string;
}

/**
 * What the Fields window's field editor saves for one field. Every key is
 * optional: unset means the field keeps the default for its data type.
 */
export interface OutputFieldSettings {
  defaultAggregation?: string;
  numberFormat?: FieldNumberFormat;
  granularity?: string;
  timeZone?: string;
  timeFormat?: string;
  urlFormat?: FieldUrlFormat;
  partition?: FieldPartition;
  facetOrder?: number;
  metadata?: FieldMetadataEntry[];
}

/** Row-key prefix of a hierarchy field in the Fields window (`hierarchy:<id>`). */
export const HIERARCHY_FIELD_KEY_PREFIX = 'hierarchy:';

export type OutputFieldOrigin = 'native' | 'derived';

/** A single row in the Output's Fields list: the join graph's native fields plus any Derived Fields. */
export interface OutputFieldRow {
  key: string;
  name: string;
  label: string;
  dataEntityLabel: string;
  type: string;
  origin: OutputFieldOrigin;
  /** Derived rows only. */
  expression?: string;
  /** Present only for a `'derived'` row, which can be edited/removed. */
  removeId?: string;
  capabilities: FieldCapabilities;
  /** False when the field is switched off in the Visible column. */
  visible: boolean;
}

/** A row in the Output's separate Custom Metrics list. */
export interface CustomMetricRow {
  key: string;
  name: string;
  expression: string;
  removeId: string;
}

/** A candidate field to reference when building an expression, a hierarchy, or a metric. */
export interface OutputFieldCandidate {
  value: string;
  name: string;
  type: string;
}

export interface Point {
  x: number;
  y: number;
}

export type ConnectionKind = 'left' | 'right' | 'output';

export interface Connection {
  id: string;
  from: Point;
  to: Point;
  kind: ConnectionKind;
}

export const NODE_WIDTH = 232;
/** Cards can be resized between 60% and 200% of the default width. */
export const MIN_NODE_WIDTH = Math.round(NODE_WIDTH * 0.6);
export const MAX_NODE_WIDTH = NODE_WIDTH * 2;

export function clampNodeWidth(width: number): number {
  return Math.min(MAX_NODE_WIDTH, Math.max(MIN_NODE_WIDTH, Math.round(width)));
}

/** Vertical offsets (from a node's top) where connection ports are anchored. */
export const PORT_DY = 46;
export const JOIN_RIGHT_PORT_DY = 74;
/** The output (right-edge) port always sits on the header's vertical centre (h-9 = 36px). */
export const OUTPUT_PORT_DY = 18;
/** Collapsed join: the two input ports are stacked inside the header band. */
export const JOIN_COLLAPSED_LEFT_DY = 13;
export const JOIN_COLLAPSED_RIGHT_DY = 27;

/** MIME type used to carry a SourceItem across the native drag-and-drop boundary. */
export const SOURCE_DRAG_MIME = 'application/x-datasource-item';

/** How long a card shows the "updated" highlight. */
export const CARD_HIGHLIGHT_MS = 2600;

/** Asks the canvas to highlight a card; a new token replays it on the same card. */
export interface CanvasHighlight {
  nodeId: string;
  token: number;
}

export interface SourceDragPayload {
  item: SourceItem;
  /** Catalog id of the dragged source, e.g. `entity:managed:orders`. */
  sourceId: string;
}

export function parseSourceDragPayload(raw: string): SourceDragPayload | null {
  try {
    const parsed = JSON.parse(raw) as SourceDragPayload | SourceItem;
    if (
      parsed
      && typeof parsed === 'object'
      && 'item' in parsed
      && 'sourceId' in parsed
      && parsed.item
    ) {
      return { item: parsed.item, sourceId: String(parsed.sourceId ?? '') };
    }
    if (parsed && typeof parsed === 'object' && 'key' in parsed && 'label' in parsed) {
      return { item: parsed as SourceItem, sourceId: '' };
    }
    return null;
  } catch {
    return null;
  }
}

export const JOIN_TYPE_LABELS: Record<JoinType, string> = {
  inner: 'Inner',
  left: 'Left',
  full: 'Full Outer',
};

export const CANVAS_LAYOUT_STORAGE_KEY = 'datasource-canvas-layout-v2';
const OUTPUT_NODE_ID = 'output-root';

/* -------------------------------------------------------------------------- */
/* Pure helpers (kept free of Vue state so they are easy to unit test)        */
/* -------------------------------------------------------------------------- */

let idSequence = 0;

export function createId(prefix: string): string {
  idSequence += 1;
  return `${prefix}-${Date.now().toString(36)}-${idSequence}`;
}

export function createTableNode(
  item: SourceItem,
  x: number,
  y: number,
  sourceId?: string,
): CanvasNode {
  return {
    id: createId('table'),
    type: 'table',
    label: item.label,
    sourceKey: item.key,
    sourceId,
    x,
    y,
    fields: item.fields.map((field) => ({ ...field })),
  };
}

export function createJoinNode(
  leftId: string,
  rightId: string,
  x: number,
  y: number,
  joinType: JoinType = 'inner',
): CanvasNode {
  return {
    id: createId('join'),
    type: 'join',
    label: 'Join',
    x,
    y,
    inputs: [leftId, rightId],
    joinType,
    conditions: [{ id: createId('cond'), leftField: '', rightField: '' }],
  };
}

export function isJoinConditionComplete(condition: JoinCondition): boolean {
  return Boolean(condition.leftField.trim() && condition.rightField.trim());
}

/** True when a join still needs matching columns. Highlight immediately — not an error, not delayed until output. */
export function isJoinIncomplete(node: CanvasNode): boolean {
  if (node.type !== 'join') return false;
  const conditions = node.conditions ?? [];
  if (conditions.length === 0) return true;
  return conditions.some((condition) => !isJoinConditionComplete(condition));
}

export function isJoinFieldBlank(value: string | undefined): boolean {
  return !value?.trim();
}

export function incompleteJoinNodeIds(nodes: CanvasNode[]): string[] {
  return nodes.filter(isJoinIncomplete).map((node) => node.id);
}

/** Expands incomplete joins so matching columns are visible after a failed save. */
export function revealIncompleteJoins(nodes: CanvasNode[]): void {
  for (const node of nodes) {
    if (isJoinIncomplete(node)) node.collapsed = false;
  }
}

/** Drops save-error ids once those joins have matching columns. */
export function pruneJoinSaveErrorIds(errorIds: readonly string[], nodes: CanvasNode[]): string[] {
  const incomplete = new Set(incompleteJoinNodeIds(nodes));
  return errorIds.filter((id) => incomplete.has(id));
}

export function createOutputNode(x: number, y: number): CanvasNode {
  return { id: OUTPUT_NODE_ID, type: 'output', label: 'Output', x, y, inputs: [] };
}

export function isOutputNode(node: CanvasNode): boolean {
  return node.type === 'output';
}

/** Effective, clamped width for a node (falls back to the default). */
export function nodeWidth(node: CanvasNode): number {
  return clampNodeWidth(node.width ?? NODE_WIDTH);
}

/** Output port (right edge) for any node that can feed downstream. Always centred on the header. */
export function outputAnchor(node: CanvasNode): Point {
  return { x: node.x + nodeWidth(node), y: node.y + OUTPUT_PORT_DY };
}

/** Input port (left edge). Slot 1 is the Right input of a join; everything else uses slot 0. */
export function inputAnchor(node: CanvasNode, slot = 0): Point {
  let dy = PORT_DY;
  if (node.type === 'output') {
    // The Output has a single input, anchored on its header centre.
    dy = OUTPUT_PORT_DY;
  } else if (node.type === 'join') {
    if (node.collapsed) dy = slot === 1 ? JOIN_COLLAPSED_RIGHT_DY : JOIN_COLLAPSED_LEFT_DY;
    else dy = slot === 1 ? JOIN_RIGHT_PORT_DY : PORT_DY;
  }
  return { x: node.x, y: node.y + dy };
}

/** Suggested spot for a new join node: to the right of, and between, its inputs. */
export function computeJoinPosition(a: CanvasNode, b: CanvasNode): Point {
  return {
    x: Math.max(a.x + nodeWidth(a), b.x + nodeWidth(b)) + 96,
    y: (a.y + b.y) / 2,
  };
}

/* -------------------------------------------------------------------------- */
/* Card sizing                                                                */
/*                                                                            */
/* Heights are derived from the model (collapsed flag + field/condition       */
/* counts), so nodeSize stays a pure function usable for layout math and unit  */
/* tests. The metrics below mirror CanvasNode.vue and are kept in one place so */
/* they can be tuned together if the card markup changes.                     */
/* -------------------------------------------------------------------------- */

/** Card header is `h-9` (36px) for every node type. */
export const HEADER_HEIGHT = 36;
const CARD_BORDER = 2;
/** Output field rows are `h-5`. */
const FIELD_ROW_HEIGHT = 20;
/** Table field rows are taller: `py-0.5` around the `h-5` filter-shortcut slot. */
const TABLE_FIELD_ROW_HEIGHT = 24;
const FIELD_LIST_PADDING = 12;
const FIELD_LIST_MAX_HEIGHT = 176;
const JOIN_INPUTS_HEIGHT = 48;
const JOIN_CONDITIONS_CHROME = 56;
const JOIN_INCOMPLETE_BANNER_HEIGHT = 28;
const CONDITION_ROW_HEIGHT = 34;
const OUTPUT_BODY_HEIGHT = 48;
/** The Output's field list sits under a 1px divider. */
const OUTPUT_LIST_BORDER = 1;
/** The Output's field list can be dragged between three rows and this height. */
const OUTPUT_LIST_MIN_HEIGHT = 3 * FIELD_ROW_HEIGHT + FIELD_LIST_PADDING + OUTPUT_LIST_BORDER;
const OUTPUT_LIST_MAX_HEIGHT = 640;

export type ResizeAxis = 'x' | 'y' | 'both';

/** Height the Output's field list needs to show every row without scrolling. */
function outputListContentHeight(rowCount: number): number {
  return rowCount * FIELD_ROW_HEIGHT + FIELD_LIST_PADDING + OUTPUT_LIST_BORDER;
}

/** Rendered height of the Output card's field list: its content, capped by the card's setting. */
export function outputListHeight(node: CanvasNode, rowCount: number): number {
  if (rowCount <= 0) return 0;
  return Math.min(outputListContentHeight(rowCount), node.listHeight ?? FIELD_LIST_MAX_HEIGHT);
}

/** Keeps a dragged list height between three rows and the full list (or the hard cap). */
export function clampOutputListHeight(height: number, rowCount: number): number {
  const max = Math.min(outputListContentHeight(rowCount), OUTPUT_LIST_MAX_HEIGHT);
  const min = Math.min(OUTPUT_LIST_MIN_HEIGHT, max);
  return Math.round(Math.min(max, Math.max(min, height)));
}

export interface NodeSize {
  width: number;
  height: number;
}

/**
 * Estimates a card's rendered bounding box from the model alone.
 *
 * `activeFieldCount` covers the collapsed-table case that surfaces only the
 * fields referenced by joins; it defaults to 0 for callers that only have the
 * node (e.g. layout math that treats collapsed tables as header-only). For the
 * Output it is the number of fields listed on the card.
 */
export function nodeSize(node: CanvasNode, activeFieldCount = 0): NodeSize {
  const width = nodeWidth(node);

  if (node.type === 'output') {
    const listHeight = node.collapsed ? 0 : outputListHeight(node, activeFieldCount);
    return { width, height: HEADER_HEIGHT + OUTPUT_BODY_HEIGHT + listHeight };
  }

  if (node.type === 'table') {
    if (node.collapsed) {
      const body = activeFieldCount > 0 ? activeFieldCount * TABLE_FIELD_ROW_HEIGHT + FIELD_LIST_PADDING : 0;
      return { width, height: HEADER_HEIGHT + body };
    }
    const fieldCount = node.fields?.length ?? 0;
    const listHeight =
      fieldCount > 0 ? Math.min(fieldCount * TABLE_FIELD_ROW_HEIGHT + FIELD_LIST_PADDING, FIELD_LIST_MAX_HEIGHT) : 0;
    return { width, height: HEADER_HEIGHT + CARD_BORDER + listHeight };
  }

  // Join
  if (node.collapsed) {
    return { width, height: HEADER_HEIGHT };
  }
  const conditionCount = node.conditions?.length ?? 0;
  const incompleteBanner = isJoinIncomplete(node) ? JOIN_INCOMPLETE_BANNER_HEIGHT : 0;
  const height =
    HEADER_HEIGHT
    + CARD_BORDER
    + JOIN_INPUTS_HEIGHT
    + JOIN_CONDITIONS_CHROME
    + incompleteBanner
    + conditionCount * CONDITION_ROW_HEIGHT;
  return { width, height };
}

/* -------------------------------------------------------------------------- */
/* Auto layout (cascade)                                                      */
/*                                                                            */
/* Every join combines exactly two inputs, so the tidy layout stacks each     */
/* join's two inputs in the same column (left-aligned, one above the other)   */
/* and drops the join one column to the right, centred between them. Because   */
/* the running result feeds the next join, this naturally cascades down and to */
/* the right (see the reference mock): each new table sits below its sibling   */
/* result and its join steps right again.                                     */
/*                                                                            */
/* Columns come from the longest distance to the Output (so both inputs of a  */
/* join always share a column); vertical order comes from a left-first walk of */
/* the graph, giving source tables sequential rows in join order. Pure +      */
/* deterministic, so it stays easy to unit test.                              */
/* -------------------------------------------------------------------------- */

export interface LayoutOptions {
  originX?: number;
  originY?: number;
  /** Horizontal gap between columns. */
  columnGap?: number;
  /** Vertical gap between cards stacked in the same column. */
  rowGap?: number;
  /** Height source; defaults to nodeSize. Callers can inject collapsed-table sizes. */
  sizeOf?: (node: CanvasNode) => NodeSize;
}

/** Computes tidy cascade positions for every node without mutating them. */
export function computeLayout(nodes: CanvasNode[], options: LayoutOptions = {}): Map<string, Point> {
  const originX = options.originX ?? 80;
  const originY = options.originY ?? 60;
  const columnGap = options.columnGap ?? 48;
  const rowGap = options.rowGap ?? 16;
  const sizeOf = options.sizeOf ?? ((node: CanvasNode) => nodeSize(node));

  const byId = new Map(nodes.map((node) => [node.id, node]));
  const heightOf = (id: string): number => sizeOf(byId.get(id)!).height;
  const inputsOf = (node: CanvasNode | undefined): string[] =>
    (node?.inputs ?? []).filter((inputId) => byId.has(inputId));

  // Who consumes each node (reverse of the inputs edges).
  const consumers = new Map<string, string[]>();
  for (const node of nodes) {
    for (const inputId of inputsOf(node)) {
      const list = consumers.get(inputId);
      if (list) list.push(node.id);
      else consumers.set(inputId, [node.id]);
    }
  }

  /* ------------------------------ columns -------------------------------- */

  // Distance to the Output along the longest downstream path. Undefined when a
  // node cannot reach the Output (orphan tables / partially-built chains).
  const output = nodes.find(isOutputNode);
  const outLevel = new Map<string, number>();
  if (output) outLevel.set(output.id, 0);

  function computeOutLevel(id: string, visiting: Set<string>): number | undefined {
    const cached = outLevel.get(id);
    if (cached !== undefined) return cached;
    let best: number | undefined;
    for (const consumerId of consumers.get(id) ?? []) {
      if (visiting.has(consumerId)) continue;
      visiting.add(consumerId);
      const level = computeOutLevel(consumerId, visiting);
      visiting.delete(consumerId);
      if (level !== undefined) best = best === undefined ? level + 1 : Math.max(best, level + 1);
    }
    if (best !== undefined) outLevel.set(id, best);
    return best;
  }
  for (const node of nodes) computeOutLevel(node.id, new Set([node.id]));

  const maxOutLevel = Math.max(0, ...outLevel.values());

  // Fallback for unreachable nodes: their longest distance from a source.
  const forwardDepth = new Map<string, number>();
  function computeForward(id: string, visiting: Set<string>): number {
    const cached = forwardDepth.get(id);
    if (cached !== undefined) return cached;
    let depth = 0;
    for (const inputId of inputsOf(byId.get(id))) {
      if (visiting.has(inputId)) continue;
      visiting.add(inputId);
      depth = Math.max(depth, computeForward(inputId, visiting) + 1);
      visiting.delete(inputId);
    }
    forwardDepth.set(id, depth);
    return depth;
  }

  const columnOf = new Map<string, number>();
  for (const node of nodes) {
    const level = outLevel.get(node.id);
    columnOf.set(node.id, level !== undefined ? maxOutLevel - level : computeForward(node.id, new Set([node.id])));
  }

  // Resolve each column's x from the widest card it holds.
  const maxColumn = Math.max(0, ...columnOf.values());
  const columnMembers: string[][] = Array.from({ length: maxColumn + 1 }, () => []);
  for (const node of nodes) columnMembers[columnOf.get(node.id) ?? 0].push(node.id);

  const columnX: number[] = [];
  let x = originX;
  for (let col = 0; col <= maxColumn; col++) {
    columnX[col] = x;
    const widths = columnMembers[col].map((id) => sizeOf(byId.get(id)!).width);
    x += (widths.length ? Math.max(...widths) : NODE_WIDTH) + columnGap;
  }

  /* -------------------------------- rows --------------------------------- */

  // Vertical order inside a column follows a left-first, post-order walk: each
  // join's inputs are emitted before the join, so the running result stays on
  // top and each newly joined table lands directly beneath it.
  const order: string[] = [];
  const seen = new Set<string>();
  function walk(id: string): void {
    if (seen.has(id)) return;
    seen.add(id);
    for (const inputId of inputsOf(byId.get(id))) walk(inputId);
    order.push(id);
  }
  const roots = nodes.filter((node) => !(consumers.get(node.id)?.length));
  roots.sort((a, b) => {
    const rank = (node: CanvasNode) => (inputsOf(node).length > 0 ? 0 : 1);
    return rank(a) - rank(b) || nodes.indexOf(a) - nodes.indexOf(b);
  });
  for (const root of roots) walk(root.id);
  for (const node of nodes) walk(node.id); // any leftovers (e.g. cycles)
  const orderIndex = new Map(order.map((id, index) => [id, index]));

  // Pack each column top-to-bottom with a fixed gap, so a joined pair always
  // sits `rowGap` apart. A join is nudged down to centre on its inputs (which
  // live in an earlier column, already placed), but never past the packing
  // cursor, which keeps same-column cards from overlapping.
  const yTop = new Map<string, number>();
  for (let col = 0; col <= maxColumn; col++) {
    const members = columnMembers[col]
      .slice()
      .sort((a, b) => (orderIndex.get(a) ?? 0) - (orderIndex.get(b) ?? 0));

    let cursor = originY;
    for (const id of members) {
      const inputs = inputsOf(byId.get(id));
      let desiredTop: number | null = null;
      if (inputs.length) {
        let minTop = Infinity;
        let maxBottom = -Infinity;
        for (const inputId of inputs) {
          const top = yTop.get(inputId);
          if (top === undefined) continue;
          minTop = Math.min(minTop, top);
          maxBottom = Math.max(maxBottom, top + heightOf(inputId));
        }
        if (Number.isFinite(minTop)) desiredTop = (minTop + maxBottom) / 2 - heightOf(id) / 2;
      }
      const top = desiredTop !== null ? Math.max(desiredTop, cursor) : cursor;
      yTop.set(id, top);
      cursor = top + heightOf(id) + rowGap;
    }
  }

  const positions = new Map<string, Point>();
  for (const node of nodes) {
    positions.set(node.id, { x: columnX[columnOf.get(node.id) ?? 0], y: yTop.get(node.id) ?? originY });
  }
  return positions;
}

/** Collects the leaf table columns flowing out of a node as qualified field options. */
export function collectSourceFields(nodes: CanvasNode[], id: string | undefined): FieldOption[] {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const seen = new Set<string>();
  const fields: FieldOption[] = [];

  function walk(currentId: string | undefined): void {
    if (!currentId || seen.has(currentId)) return;
    seen.add(currentId);
    const node = byId.get(currentId);
    if (!node) return;

    if (node.type === 'table') {
      for (const field of node.fields ?? []) {
        fields.push({ value: `${node.label}.${field.name}`, name: field.name, type: field.type, entity: node.label });
      }
      return;
    }
    for (const inputId of node.inputs ?? []) walk(inputId);
  }

  walk(id);
  return fields;
}

/**
 * Fields that represent the data source output.
 * Prefers the graph wired into Output; otherwise every table currently on the canvas.
 */
export function fieldsFromCanvasNodes(nodes: CanvasNode[]): FieldOption[] {
  const output = nodes.find(isOutputNode);
  const outputSourceId = output?.inputs?.[0];
  if (outputSourceId) return collectSourceFields(nodes, outputSourceId);

  return nodes
    .filter((node) => node.type === 'table')
    .flatMap((node) => collectSourceFields(nodes, node.id));
}

/** Every field available to reference from an expression, a hierarchy, or a metric. */
export function outputFieldCandidates(nodes: CanvasNode[], output: CanvasNode): OutputFieldCandidate[] {
  const native = fieldsFromCanvasNodes(nodes).map((field) => ({
    value: field.value,
    name: field.name,
    type: field.type,
  }));
  const derived = (output.derivedFields ?? []).map((def) => ({
    value: `derived:${def.id}`,
    name: def.name,
    type: def.dataType ?? 'Attribute',
  }));
  return [...native, ...derived];
}

/** Resolves the Output's Fields list: the join graph's native fields plus any Derived Fields. */
export function outputFieldRows(nodes: CanvasNode[], output: CanvasNode): OutputFieldRow[] {
  const capabilities = output.fieldCapabilities ?? {};
  const labelOverrides = output.fieldLabelOverrides ?? {};
  const hidden = new Set(output.hiddenFieldKeys ?? []);

  const native: OutputFieldRow[] = fieldsFromCanvasNodes(nodes).map((field) => ({
    key: field.value,
    name: field.name,
    label: labelOverrides[field.value] ?? field.name,
    dataEntityLabel: field.entity,
    type: field.type,
    origin: 'native',
    capabilities: capabilities[field.value] ?? defaultFieldCapabilities(field.type),
    visible: !hidden.has(field.value),
  }));

  const derived: OutputFieldRow[] = (output.derivedFields ?? []).map((def) => {
    const key = `derived:${def.id}`;
    const type = def.dataType ?? 'Attribute';
    return {
      key,
      name: def.name,
      label: labelOverrides[key] ?? def.name,
      dataEntityLabel: '—',
      type,
      origin: 'derived',
      expression: def.expression,
      removeId: def.id,
      capabilities: capabilities[key] ?? defaultFieldCapabilities(type),
      visible: !hidden.has(key),
    };
  });

  return [...native, ...derived];
}

/** Fields listed on the Output card: nothing until a table or join is wired into it. */
export function outputCardFields(nodes: CanvasNode[], output: CanvasNode): OutputFieldRow[] {
  return output.inputs?.[0] ? outputFieldRows(nodes, output) : [];
}

/** Output fields that come from one entity, listed together under its name. */
export interface OutputFieldGroup {
  entity: string;
  rows: OutputFieldRow[];
  visibleCount: number;
}

const DERIVED_FIELDS_GROUP = 'Derived fields';

/** Groups the Output's fields by source entity, in first-appearance order; Derived Fields go last. */
export function groupOutputFields(rows: readonly OutputFieldRow[]): OutputFieldGroup[] {
  const groups = new Map<string, OutputFieldRow[]>();
  const derived: OutputFieldRow[] = [];

  for (const row of rows) {
    if (row.origin === 'derived') {
      derived.push(row);
      continue;
    }
    const group = groups.get(row.dataEntityLabel);
    if (group) group.push(row);
    else groups.set(row.dataEntityLabel, [row]);
  }

  const entries = [...groups];
  if (derived.length) entries.push([DERIVED_FIELDS_GROUP, derived]);

  return entries.map(([entity, groupRows]) => ({
    entity,
    rows: groupRows,
    visibleCount: groupRows.filter((row) => row.visible).length,
  }));
}

/** Rows the Output card lists: one per field plus one header per entity group. */
export function outputCardRowCount(rows: readonly OutputFieldRow[]): number {
  return rows.length ? rows.length + groupOutputFields(rows).length : 0;
}

/** The Output's native fields minus the ones switched off in the Visible column. */
export function visibleOutputFields(nodes: CanvasNode[]): FieldOption[] {
  const hidden = new Set(nodes.find(isOutputNode)?.hiddenFieldKeys ?? []);
  return fieldsFromCanvasNodes(nodes).filter((field) => !hidden.has(field.value));
}

/** Distinct source entities among a join side's fields, in first-seen order. */
export function fieldEntities(fields: readonly FieldOption[]): string[] {
  return [...new Set(fields.map((field) => field.entity))];
}

/**
 * The entity a join side's conditions match on. A side fed by a join result
 * spans several entities, but every condition must use the same one: the
 * explicit choice, else the entity already used by a condition, else the first.
 */
export function joinSideEntity(node: CanvasNode, side: JoinSide, fields: readonly FieldOption[]): string {
  const entities = fieldEntities(fields);
  const chosen = node.conditionEntity?.[side];
  if (chosen && entities.includes(chosen)) return chosen;
  const key = side === 'left' ? 'leftField' : 'rightField';
  for (const condition of node.conditions ?? []) {
    const used = fields.find((field) => field.value === condition[key]);
    if (used) return used.entity;
  }
  return entities[0] ?? '';
}

/** Resolves the Output's separate Custom Metrics list. */
export function outputCustomMetricRows(output: CanvasNode): CustomMetricRow[] {
  return (output.customMetrics ?? []).map((metric) => ({
    key: `metric:${metric.id}`,
    name: metric.name,
    expression: metric.expression,
    removeId: metric.id,
  }));
}

export interface OutputPreview {
  columns: string[];
  rows: Record<string, string>[];
  sourceLabel: string;
}

function sampleOutputCell(field: FieldOption, index: number): string {
  const type = field.type.toLowerCase();
  if (type === 'number') return String((index + 1) * 12);
  if (type === 'time' || type === 'date') return `2026-01-${String(index + 1).padStart(2, '0')}`;
  return `${field.name}-${index + 1}`;
}

export function previewFields(fields: FieldOption[], sourceLabel: string, limit = 10): OutputPreview {
  const columns = fields.map((field) => field.value);
  const rows = Array.from({ length: Math.min(20, Math.max(1, limit)) }, (_, index) =>
    Object.fromEntries(fields.map((field) => [field.value, sampleOutputCell(field, index)])),
  );
  return { columns, rows, sourceLabel };
}

export function outputPreviewForNode(nodes: CanvasNode[], nodeId?: string, limit = 10): OutputPreview {
  if (nodeId) {
    const node = nodes.find((item) => item.id === nodeId);
    const fields = node?.type === 'output'
      ? visibleOutputFields(nodes)
      : collectSourceFields(nodes, nodeId);
    const label = node?.type === 'output'
      ? 'Output'
      : (node?.customName?.trim() || node?.label || 'Preview');
    return previewFields(fields, label, limit);
  }
  const output = nodes.find(isOutputNode);
  const source = output?.inputs?.[0]
    ? nodes.find((item) => item.id === output.inputs?.[0])
    : undefined;
  const label = source ? (source.customName?.trim() || source.label) : 'Canvas tables';
  return previewFields(visibleOutputFields(nodes), `Output · ${label}`, limit);
}

export function csvCell(value: string): string {
  if (/[",\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

export function previewToCsv(preview: OutputPreview): string {
  const header = preview.columns.map(csvCell).join(',');
  const lines = preview.rows.map((row) =>
    preview.columns.map((column) => csvCell(row[column] ?? '')).join(','),
  );
  return [header, ...lines].join('\n');
}

export function canvasSourceDefinition(nodes: CanvasNode[]): string {
  const definition = nodes.map((node) => ({
    id: node.id,
    type: node.type,
    name: node.customName?.trim() || node.label,
    fields: (node.fields ?? []).map((field) => field.name),
    inputs: node.inputs ?? [],
    joinType: node.joinType,
    conditions: (node.conditions ?? []).map((condition) => ({
      left: condition.leftField,
      right: condition.rightField,
    })),
    sourceId: node.sourceId ?? null,
  }));
  return JSON.stringify(definition, null, 2);
}

/** Rewrites a join field value when its source table is renamed. */
export function replaceQualifiedFieldPrefix(value: string, fromLabel: string, toLabel: string): string {
  if (!fromLabel || fromLabel === toLabel || !value.startsWith(`${fromLabel}.`)) return value;
  return `${toLabel}.${value.slice(fromLabel.length + 1)}`;
}

export interface TableRebindPatch {
  label: string;
  sourceKey: string;
  sourceId: string;
  customName?: string;
  fields: FieldDef[];
  entityCacheEnabled: boolean;
}

/** Rebinds a table to another catalog entity and keeps join conditions aligned. */
export function rebindTableNode(nodes: CanvasNode[], nodeId: string, patch: TableRebindPatch): void {
  const node = nodes.find((candidate) => candidate.id === nodeId);
  if (!node || node.type !== 'table') return;

  const previousLabel = node.label;
  node.label = patch.label;
  node.sourceKey = patch.sourceKey;
  node.sourceId = patch.sourceId;
  node.customName = patch.customName?.trim() && patch.customName.trim() !== patch.label
    ? patch.customName.trim()
    : undefined;
  node.fields = patch.fields.map((field) => ({ ...field }));
  node.entityCacheEnabled = patch.entityCacheEnabled;

  if (previousLabel !== patch.label) {
    for (const join of nodes) {
      if (join.type !== 'join') continue;
      for (const condition of join.conditions ?? []) {
        condition.leftField = replaceQualifiedFieldPrefix(condition.leftField, previousLabel, patch.label);
        condition.rightField = replaceQualifiedFieldPrefix(condition.rightField, previousLabel, patch.label);
      }
    }
  }

  const allowed = new Set((node.fields ?? []).map((field) => `${node.label}.${field.name}`));
  for (const join of nodes) {
    if (join.type !== 'join' || !join.inputs?.includes(nodeId)) continue;
    const isLeft = join.inputs[0] === nodeId;
    for (const condition of join.conditions ?? []) {
      const side = isLeft ? 'leftField' : 'rightField';
      if (condition[side] && !allowed.has(condition[side])) condition[side] = '';
    }
  }
}

/** Catalog id for a canvas table, inferring Managed when older layouts omitted `sourceId`. */
export function resolvedTableSourceId(node: CanvasNode): string {
  if (node.type !== 'table') return '';
  if (node.sourceId) return node.sourceId;
  if (!node.sourceKey || !isManagedEntityKey(node.sourceKey)) return '';
  return entityCatalogSelectionId(FALLBACK_TABLE_CONNECTION_ID, node.sourceKey);
}

/** Stamps missing catalog ids so in-use highlighting survives older saved canvases. */
export function stampMissingTableSourceIds(nodes: CanvasNode[]): CanvasNode[] {
  return nodes.map((node) => {
    const sourceId = resolvedTableSourceId(node);
    if (node.type !== 'table' || !sourceId || node.sourceId === sourceId) return node;
    return { ...node, sourceId };
  });
}

/** Catalog ids of tables currently on the canvas (`entity:connection:key` or `file:id`). */
export function canvasTableIdentities(nodes: CanvasNode[]): string[] {
  const identities = new Set<string>();
  for (const node of nodes) {
    const sourceId = resolvedTableSourceId(node);
    if (sourceId) identities.add(sourceId);
  }
  return [...identities];
}

export function isCatalogSourceOnCanvas(identities: Iterable<string>, sourceId: string): boolean {
  if (!sourceId) return false;
  const used = identities instanceof Set ? identities : new Set(identities);
  return used.has(sourceId);
}

/** All field values currently referenced by any join condition (e.g. "Locations.id"). */
export function usedFieldValues(nodes: CanvasNode[]): Set<string> {
  const used = new Set<string>();
  for (const node of nodes) {
    if (node.type !== 'join') continue;
    for (const condition of node.conditions ?? []) {
      if (condition.leftField) used.add(condition.leftField);
      if (condition.rightField) used.add(condition.rightField);
    }
  }
  return used;
}

/** Derives the edges to draw, tagged by which port (left/right/output) they feed. */
export function buildConnections(nodes: CanvasNode[]): Connection[] {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const connections: Connection[] = [];

  for (const node of nodes) {
    if (node.type === 'join' && node.inputs) {
      const [leftId, rightId] = node.inputs;
      const left = leftId ? byId.get(leftId) : undefined;
      const right = rightId ? byId.get(rightId) : undefined;
      if (left) connections.push({ id: `${left.id}->${node.id}:l`, from: outputAnchor(left), to: inputAnchor(node, 0), kind: 'left' });
      if (right) connections.push({ id: `${right.id}->${node.id}:r`, from: outputAnchor(right), to: inputAnchor(node, 1), kind: 'right' });
    } else if (node.type === 'output' && node.inputs?.[0]) {
      const source = byId.get(node.inputs[0]);
      if (source) connections.push({ id: `${source.id}->${node.id}`, from: outputAnchor(source), to: inputAnchor(node, 0), kind: 'output' });
    }
  }

  return connections;
}

/** Returns a new list with the node removed plus every join that (transitively) depends on it. */
export function removeNodeAndDependents(nodes: CanvasNode[], id: string): CanvasNode[] {
  const target = nodes.find((node) => node.id === id);
  if (!target || target.type === 'output') return nodes;

  const condemned = new Set<string>([id]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const node of nodes) {
      if (condemned.has(node.id) || node.type === 'output') continue;
      if (node.type === 'join' && node.inputs?.some((input) => condemned.has(input))) {
        condemned.add(node.id);
        changed = true;
      }
    }
  }

  const survivors = nodes.filter((node) => !condemned.has(node.id));
  // Clear dangling references (e.g. the output node pointing at a removed source).
  for (const node of survivors) {
    if (node.inputs) node.inputs = node.inputs.filter((input) => !condemned.has(input));
  }
  return survivors;
}

/** The node (join or output) that a given node currently feeds, if any — a node has at most one. */
export function findOutgoingConsumer(nodes: CanvasNode[], id: string): CanvasNode | undefined {
  return nodes.find((node) => node.id !== id && node.inputs?.includes(id));
}

/**
 * Detaches `id` from whatever it currently feeds, so it can be reconnected elsewhere
 * (a node may only have one outgoing connection at a time). Reconnecting the output's
 * own single input is a cheap in-place clear; a join can't survive with one side missing,
 * so it — and anything that depends on it — is cascade-removed via `removeNodeAndDependents`.
 */
export function detachOutgoingConnection(nodes: CanvasNode[], id: string): CanvasNode[] {
  const consumer = findOutgoingConsumer(nodes, id);
  if (!consumer) return nodes;
  if (consumer.type === 'output') {
    consumer.inputs = [];
    return nodes;
  }
  return removeNodeAndDependents(nodes, consumer.id);
}

/** True when joining these two ids would be valid (distinct, real, not the output, not already joined). */
export function canJoin(nodes: CanvasNode[], leftId: string, rightId: string): boolean {
  if (leftId === rightId) return false;
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const left = byId.get(leftId);
  const right = byId.get(rightId);
  if (!left || !right) return false;
  if (left.type === 'output' || right.type === 'output') return false;

  const alreadyJoined = nodes.some(
    (node) =>
      node.type === 'join' &&
      node.inputs?.includes(leftId) &&
      node.inputs?.includes(rightId),
  );
  return !alreadyJoined;
}

/**
 * Suggests which node should feed the Output while it is still unconnected.
 *
 * Picks the terminal join (a join no other node consumes); with several, the
 * one with the deepest chain wins, since that is most likely the final result.
 * Returns undefined when the Output is already wired or there is no join yet.
 */
export function findSuggestedOutputSource(nodes: CanvasNode[]): string | undefined {
  const output = nodes.find(isOutputNode);
  if (!output || (output.inputs?.length ?? 0) > 0) return undefined;

  const consumed = new Set<string>();
  for (const node of nodes) {
    for (const input of node.inputs ?? []) consumed.add(input);
  }

  const terminalJoins = nodes.filter((node) => node.type === 'join' && !consumed.has(node.id));
  if (terminalJoins.length <= 1) return terminalJoins[0]?.id;

  const byId = new Map(nodes.map((node) => [node.id, node]));
  const depthCache = new Map<string, number>();
  function depthOf(id: string, visiting: Set<string>): number {
    const cached = depthCache.get(id);
    if (cached !== undefined) return cached;
    let depth = 0;
    for (const inputId of byId.get(id)?.inputs ?? []) {
      if (visiting.has(inputId)) continue;
      visiting.add(inputId);
      depth = Math.max(depth, depthOf(inputId, visiting) + 1);
      visiting.delete(inputId);
    }
    depthCache.set(id, depth);
    return depth;
  }

  return [...terminalJoins].sort(
    (a, b) => depthOf(b.id, new Set([b.id])) - depthOf(a.id, new Set([a.id])),
  )[0].id;
}

/** Deep, reference-free copy of a node list (safe to store in history). */
export function cloneNodes(nodes: CanvasNode[]): CanvasNode[] {
  return JSON.parse(JSON.stringify(nodes)) as CanvasNode[];
}

export function parseCanvasNodes(raw: string | null): CanvasNode[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CanvasNode[]) : [];
  } catch {
    return [];
  }
}

/* -------------------------------------------------------------------------- */
/* Composable: reactive state + persistence wired around the pure helpers     */
/* -------------------------------------------------------------------------- */

export interface UseDataSourceCanvasOptions {
  /** localStorage key for the layout; `null` keeps the canvas in memory only. */
  storageKey?: string | null;
  /** Starting nodes (copied), used when storage is off or holds nothing. */
  initialNodes?: CanvasNode[];
}

export function useDataSourceCanvas(options: UseDataSourceCanvasOptions = {}) {
  const storageKey = options.storageKey === undefined ? CANVAS_LAYOUT_STORAGE_KEY : options.storageKey;
  // Seeded synchronously so the first emitted snapshot is already the real canvas.
  const nodes: Ref<CanvasNode[]> = ref(
    options.initialNodes?.length ? cloneNodes(options.initialNodes) : [createOutputNode(900, 220)],
  );
  const connections = computed(() => buildConnections(nodes.value));

  function findNode(id: string): CanvasNode | undefined {
    return nodes.value.find((node) => node.id === id);
  }

  function ensureOutput(): void {
    if (!nodes.value.some(isOutputNode)) {
      nodes.value.push(createOutputNode(900, 220));
    }
  }

  function loadFromStorage(): void {
    if (typeof window === 'undefined') return;
    if (storageKey) {
      const stored = parseCanvasNodes(window.localStorage.getItem(storageKey));
      if (stored.length) nodes.value = stampMissingTableSourceIds(stored);
    }
    ensureOutput();
  }

  function saveToStorage(): void {
    if (typeof window === 'undefined' || !storageKey) return;
    window.localStorage.setItem(storageKey, JSON.stringify(nodes.value));
  }

  /* ----------------------------- undo / redo ----------------------------- */

  const history = createHistory<CanvasNode[]>({ limit: 50 });
  const canUndo = ref(false);
  const canRedo = ref(false);
  // Snapshot of the last committed state; guards against pushing no-op commits
  // (e.g. a rejected join) and against re-recording undo/redo restorations.
  let lastSnapshot = '';

  function syncHistoryFlags(): void {
    canUndo.value = history.canUndo();
    canRedo.value = history.canRedo();
  }

  /** Records the current canvas as a distinct undo step (skips no-op changes). */
  function commit(): void {
    const snapshot = JSON.stringify(nodes.value);
    if (snapshot === lastSnapshot) return;
    lastSnapshot = snapshot;
    history.push(JSON.parse(snapshot) as CanvasNode[]);
    syncHistoryFlags();
  }

  function applySnapshot(state: CanvasNode[] | undefined): void {
    if (!state) return;
    nodes.value = cloneNodes(state);
    ensureOutput();
    lastSnapshot = JSON.stringify(nodes.value);
    syncHistoryFlags();
  }

  function undo(): void {
    applySnapshot(history.undo());
  }

  function redo(): void {
    applySnapshot(history.redo());
  }

  function resetHistory(): void {
    lastSnapshot = JSON.stringify(nodes.value);
    history.reset(JSON.parse(lastSnapshot) as CanvasNode[]);
    syncHistoryFlags();
  }

  /** Wraps a discrete mutation so it records an undo step once it completes. */
  function committing<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
    return (...args: A): R => {
      const result = fn(...args);
      commit();
      return result;
    };
  }

  function addTable(item: SourceItem, x: number, y: number, sourceId?: string): CanvasNode {
    const node = createTableNode(item, x, y, sourceId);
    nodes.value.push(node);
    return node;
  }

  function moveNode(id: string, x: number, y: number): void {
    const node = findNode(id);
    if (!node) return;
    node.x = x;
    node.y = y;
  }

  function joinNodes(leftId: string, rightId: string): CanvasNode | undefined {
    if (!canJoin(nodes.value, leftId, rightId)) return undefined;
    nodes.value = detachOutgoingConnection(nodes.value, leftId);
    nodes.value = detachOutgoingConnection(nodes.value, rightId);
    const left = findNode(leftId);
    const right = findNode(rightId);
    if (!left || !right) return undefined;

    const position = computeJoinPosition(left, right);
    const join = createJoinNode(leftId, rightId, position.x, position.y);
    nodes.value.push(join);
    return join;
  }

  function connectToOutput(sourceId: string): void {
    const output = nodes.value.find(isOutputNode);
    const source = findNode(sourceId);
    if (!output || !source || source.type === 'output') return;
    if (output.inputs?.[0] === sourceId) return;
    nodes.value = detachOutgoingConnection(nodes.value, sourceId);
    const nextOutput = nodes.value.find(isOutputNode);
    if (nextOutput) nextOutput.inputs = [sourceId];
  }

  function setJoinType(id: string, joinType: JoinType): void {
    const node = findNode(id);
    if (node?.type === 'join') node.joinType = joinType;
  }

  function swapInputs(id: string): void {
    const node = findNode(id);
    if (node?.type === 'join' && node.inputs?.length === 2) {
      node.inputs = [node.inputs[1], node.inputs[0]];
      for (const condition of node.conditions ?? []) {
        [condition.leftField, condition.rightField] = [condition.rightField, condition.leftField];
      }
      // Per-side settings travel with the entity, not with the slot.
      if (node.dimensionEntity) {
        node.dimensionEntity = { left: node.dimensionEntity.right, right: node.dimensionEntity.left };
      }
      if (node.conditionEntity) {
        node.conditionEntity = { left: node.conditionEntity.right, right: node.conditionEntity.left };
      }
    }
  }

  /** Flags one side of a join as a dimension entity (or clears the flag). */
  function setJoinDimension(id: string, side: JoinSide, enabled: boolean): void {
    const node = findNode(id);
    if (node?.type !== 'join') return;
    node.dimensionEntity = { ...(node.dimensionEntity ?? {}), [side]: enabled };
  }

  /**
   * Picks the entity one side of a join matches on, clearing any condition
   * field on that side that belongs to a different entity.
   */
  function setConditionEntity(id: string, side: JoinSide, entity: string): void {
    const node = findNode(id);
    if (node?.type !== 'join') return;
    node.conditionEntity = { ...(node.conditionEntity ?? {}), [side]: entity };
    const key = side === 'left' ? 'leftField' : 'rightField';
    for (const condition of node.conditions ?? []) {
      if (condition[key] && !condition[key].startsWith(`${entity}.`)) condition[key] = '';
    }
  }

  function addCondition(id: string): void {
    const node = findNode(id);
    if (node?.type !== 'join') return;
    node.conditions = [...(node.conditions ?? []), { id: createId('cond'), leftField: '', rightField: '' }];
  }

  function updateCondition(id: string, conditionId: string, side: 'leftField' | 'rightField', value: string): void {
    const node = findNode(id);
    const condition = node?.conditions?.find((item) => item.id === conditionId);
    if (condition) condition[side] = value;
  }

  function removeCondition(id: string, conditionId: string): void {
    const node = findNode(id);
    if (node?.type === 'join' && node.conditions) {
      node.conditions = node.conditions.filter((item) => item.id !== conditionId);
    }
  }

  function toggleCollapse(id: string): void {
    const node = findNode(id);
    if (node) node.collapsed = !node.collapsed;
  }

  /** Sets a card's display name. A blank name clears it, reverting to the default. */
  function setNodeName(id: string, name: string): void {
    const node = findNode(id);
    if (!node) return;
    const trimmed = name.trim();
    node.customName = trimmed ? trimmed : undefined;
  }

  function replaceTable(id: string, patch: TableRebindPatch): void {
    rebindTableNode(nodes.value, id, patch);
  }

  /** Sets a card's width, clamped to the allowed range. */
  function setNodeWidth(id: string, width: number): void {
    const node = findNode(id);
    if (node) node.width = clampNodeWidth(width);
  }

  /** Sets how tall the Output card's field list may grow, clamped to what the list can use. */
  function setOutputListHeight(id: string, height: number): void {
    const node = findNode(id);
    if (node?.type !== 'output') return;
    node.listHeight = clampOutputListHeight(height, outputCardRowCount(outputCardFields(nodes.value, node)));
  }

  /** Collapses or expands every collapsible card at once (the Output keeps its own state). */
  function setAllCollapsed(collapsed: boolean): void {
    for (const node of nodes.value) {
      if (node.type === 'output') continue;
      node.collapsed = collapsed;
    }
  }

  function removeNode(id: string): void {
    nodes.value = removeNodeAndDependents(nodes.value, id);
  }

  function addDerivedField(name: string, expression: string, dataType?: string): void {
    const output = nodes.value.find(isOutputNode);
    if (!output) return;
    output.derivedFields = [
      ...(output.derivedFields ?? []),
      { id: createId('derived'), name, expression, ...(dataType ? { dataType } : {}) },
    ];
  }

  function updateDerivedField(id: string, name: string, expression: string): void {
    const output = nodes.value.find(isOutputNode);
    if (!output?.derivedFields) return;
    output.derivedFields = output.derivedFields.map((def) =>
      def.id === id ? { ...def, name, expression } : def,
    );
  }

  function removeDerivedField(id: string): void {
    const output = nodes.value.find(isOutputNode);
    if (!output?.derivedFields) return;
    output.derivedFields = output.derivedFields.filter((def) => def.id !== id);
  }

  function addHierarchyField(label: string, parentField: string, childField: string, labelField?: string): void {
    const output = nodes.value.find(isOutputNode);
    if (!output) return;
    output.hierarchyFields = [
      ...(output.hierarchyFields ?? []),
      { id: createId('hierarchy'), label, parentField, childField, labelField },
    ];
  }

  function removeHierarchyField(id: string): void {
    const output = nodes.value.find(isOutputNode);
    if (!output?.hierarchyFields) return;
    output.hierarchyFields = output.hierarchyFields.filter((def) => def.id !== id);
  }

  function addCustomMetric(name: string, expression: string): void {
    const output = nodes.value.find(isOutputNode);
    if (!output) return;
    output.customMetrics = [
      ...(output.customMetrics ?? []),
      { id: createId('metric'), name, expression },
    ];
  }

  function updateCustomMetric(id: string, name: string, expression: string): void {
    const output = nodes.value.find(isOutputNode);
    if (!output?.customMetrics) return;
    output.customMetrics = output.customMetrics.map((metric) =>
      metric.id === id ? { ...metric, name, expression } : metric,
    );
  }

  function removeCustomMetric(id: string): void {
    const output = nodes.value.find(isOutputNode);
    if (!output?.customMetrics) return;
    output.customMetrics = output.customMetrics.filter((metric) => metric.id !== id);
  }

  function setFieldLabel(key: string, label: string): void {
    const output = nodes.value.find(isOutputNode);
    if (!output) return;
    output.fieldLabelOverrides = { ...(output.fieldLabelOverrides ?? {}), [key]: label };
  }

  /** Saves a field's label and settings from the Fields window as one undo step. */
  function updateOutputField(key: string, patch: { label?: string; settings?: OutputFieldSettings }): void {
    const output = nodes.value.find(isOutputNode);
    if (!output) return;
    if (patch.label !== undefined) {
      if (key.startsWith(HIERARCHY_FIELD_KEY_PREFIX)) {
        const id = key.slice(HIERARCHY_FIELD_KEY_PREFIX.length);
        output.hierarchyFields = (output.hierarchyFields ?? []).map((def) =>
          def.id === id ? { ...def, label: patch.label as string } : def,
        );
      } else {
        output.fieldLabelOverrides = { ...(output.fieldLabelOverrides ?? {}), [key]: patch.label };
      }
    }
    if (patch.settings) {
      output.fieldSettings = { ...(output.fieldSettings ?? {}), [key]: patch.settings };
    }
  }

  /** Shows or hides output fields (the Visible column), by field row key. */
  function setFieldVisibility(keys: string[], visible: boolean): void {
    const output = nodes.value.find(isOutputNode);
    if (!output) return;
    const hidden = new Set(output.hiddenFieldKeys ?? []);
    for (const key of keys) {
      if (visible) hidden.delete(key);
      else hidden.add(key);
    }
    output.hiddenFieldKeys = [...hidden];
  }

  function setBulkFieldCapabilities(patch: Record<string, FieldCapabilities>): void {
    const output = nodes.value.find(isOutputNode);
    if (!output) return;
    output.fieldCapabilities = { ...(output.fieldCapabilities ?? {}), ...patch };
  }

  function setOutputTranslationFile(file: OutputTranslationFile | undefined): void {
    const output = nodes.value.find(isOutputNode);
    if (!output) return;
    output.translationFile = file;
  }

  function clear(): void {
    nodes.value = nodes.value.filter(isOutputNode);
    ensureOutput();
    const output = nodes.value.find(isOutputNode);
    if (output) output.inputs = [];
  }

  /** Replaces the whole canvas with a prebuilt set of nodes (e.g. a demo preset). */
  function loadPreset(preset: CanvasNode[]): void {
    nodes.value = preset;
    ensureOutput();
  }

  /** Re-flows every card into a tidy left-to-right layered layout (on demand). */
  function tidyLayout(): void {
    const used = usedFieldValues(nodes.value);
    const activeFieldCount = (node: CanvasNode): number =>
      (node.fields ?? []).filter((field) => used.has(`${node.label}.${field.name}`)).length;

    const listedCount = (node: CanvasNode): number => {
      if (node.type === 'output') return outputCardRowCount(outputCardFields(nodes.value, node));
      return node.type === 'table' && node.collapsed ? activeFieldCount(node) : 0;
    };

    const positions = computeLayout(nodes.value, {
      sizeOf: (node) => nodeSize(node, listedCount(node)),
    });

    for (const node of nodes.value) {
      const point = positions.get(node.id);
      if (point) {
        node.x = point.x;
        node.y = point.y;
      }
    }
  }

  onMounted(() => {
    loadFromStorage();
    resetHistory();
  });
  watch(nodes, saveToStorage, { deep: true });

  return {
    nodes,
    connections,
    findNode,
    // Continuous gestures: the UI commits once when the drag/resize ends.
    moveNode,
    setNodeWidth,
    setOutputListHeight,
    commit,
    // Undo / redo
    undo,
    redo,
    canUndo,
    canRedo,
    // Discrete mutations: each records its own undo step.
    addTable: committing(addTable),
    joinNodes: committing(joinNodes),
    connectToOutput: committing(connectToOutput),
    setJoinType: committing(setJoinType),
    swapInputs: committing(swapInputs),
    addCondition: committing(addCondition),
    updateCondition: committing(updateCondition),
    removeCondition: committing(removeCondition),
    toggleCollapse: committing(toggleCollapse),
    setAllCollapsed: committing(setAllCollapsed),
    setNodeName: committing(setNodeName),
    replaceTable: committing(replaceTable),
    removeNode: committing(removeNode),
    addDerivedField: committing(addDerivedField),
    updateDerivedField: committing(updateDerivedField),
    removeDerivedField: committing(removeDerivedField),
    addHierarchyField: committing(addHierarchyField),
    removeHierarchyField: committing(removeHierarchyField),
    addCustomMetric: committing(addCustomMetric),
    updateCustomMetric: committing(updateCustomMetric),
    removeCustomMetric: committing(removeCustomMetric),
    setFieldLabel: committing(setFieldLabel),
    updateOutputField: committing(updateOutputField),
    setFieldVisibility: committing(setFieldVisibility),
    setJoinDimension: committing(setJoinDimension),
    setConditionEntity: committing(setConditionEntity),
    setBulkFieldCapabilities: committing(setBulkFieldCapabilities),
    setOutputTranslationFile: committing(setOutputTranslationFile),
    clear: committing(clear),
    loadPreset: committing(loadPreset),
    tidyLayout: committing(tidyLayout),
  };
}
