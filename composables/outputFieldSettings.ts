/**
 * Pure helpers behind the Output's Fields window: the rows it lists and the
 * per-field settings its field editor reads, validates and saves. Kept apart
 * from the canvas model so the window's rules can be read in one place.
 */
import {
  HIERARCHY_FIELD_KEY_PREFIX,
  outputFieldRows,
  type CanvasNode,
  type FieldMetadataEntry,
  type FieldNumberFormat,
  type HierarchyFieldDef,
  type OutputFieldSettings,
} from './useDataSourceCanvas';
import type { FilterValueConfiguration } from './useFilterValueConfiguration';

export type FieldsWindowOrigin = 'native' | 'derived' | 'hierarchy';

/** A row of the Fields window: an Output field or a hierarchy field. */
export interface FieldsWindowRow {
  key: string;
  name: string;
  label: string;
  origin: FieldsWindowOrigin;
  /** Attribute, Number, Time or Hierarchy. */
  dataType: string;
  dataEntityLabel: string;
  visible: boolean;
  /** Derived rows only. */
  expression?: string;
  /** Derived and hierarchy rows only: the id to delete the field by. */
  removeId?: string;
  /** Hierarchy rows only. */
  hierarchy?: HierarchyFieldDef;
  settings: OutputFieldSettings;
}

export const ORIGIN_LABELS: Record<FieldsWindowOrigin, string> = {
  native: 'Native',
  derived: 'Derived',
  hierarchy: 'Hierarchy',
};

/** Every row the Fields window lists: Output fields first, hierarchy fields last. */
export function fieldsWindowRows(nodes: CanvasNode[], output: CanvasNode): FieldsWindowRow[] {
  const settings = output.fieldSettings ?? {};
  const hidden = new Set(output.hiddenFieldKeys ?? []);

  const fields: FieldsWindowRow[] = outputFieldRows(nodes, output).map((row) => ({
    key: row.key,
    name: row.name,
    label: row.label,
    origin: row.origin,
    dataType: row.type,
    dataEntityLabel: row.dataEntityLabel,
    visible: row.visible,
    expression: row.expression,
    removeId: row.removeId,
    settings: settings[row.key] ?? {},
  }));

  const hierarchies: FieldsWindowRow[] = (output.hierarchyFields ?? []).map((def) => {
    const key = `${HIERARCHY_FIELD_KEY_PREFIX}${def.id}`;
    return {
      key,
      name: def.label,
      label: def.label,
      origin: 'hierarchy',
      dataType: 'Hierarchy',
      dataEntityLabel: '—',
      visible: !hidden.has(key),
      removeId: def.id,
      hierarchy: def,
      settings: settings[key] ?? {},
    };
  });

  return [...fields, ...hierarchies];
}

export interface FieldsWindowGroup {
  name: string;
  rows: FieldsWindowRow[];
}

const DERIVED_GROUP = 'Derived fields';
const HIERARCHY_GROUP = 'Hierarchy fields';

/**
 * Rows under the entity they come from (first-appearance order), then derived
 * and hierarchy fields. Inside a group rows sort by label, ignoring case.
 */
export function groupFieldsWindowRows(
  rows: readonly FieldsWindowRow[],
  direction: 'asc' | 'desc' = 'asc',
): FieldsWindowGroup[] {
  const entities = new Map<string, FieldsWindowRow[]>();
  const derived: FieldsWindowRow[] = [];
  const hierarchies: FieldsWindowRow[] = [];

  for (const row of rows) {
    if (row.origin === 'derived') derived.push(row);
    else if (row.origin === 'hierarchy') hierarchies.push(row);
    else {
      const group = entities.get(row.dataEntityLabel);
      if (group) group.push(row);
      else entities.set(row.dataEntityLabel, [row]);
    }
  }

  const groups: FieldsWindowGroup[] = [...entities].map(([name, groupRows]) => ({ name, rows: groupRows }));
  if (derived.length) groups.push({ name: DERIVED_GROUP, rows: derived });
  if (hierarchies.length) groups.push({ name: HIERARCHY_GROUP, rows: hierarchies });

  const sign = direction === 'asc' ? 1 : -1;
  return groups.map((group) => ({
    name: group.name,
    rows: [...group.rows].sort(
      (a, b) => sign * a.label.localeCompare(b.label, undefined, { sensitivity: 'base' }),
    ),
  }));
}

/* -------------------------------------------------------------------------- */
/* Settings panel                                                             */
/* -------------------------------------------------------------------------- */

export type FieldSettingsSection =
  | 'expression'
  | 'data-details'
  | 'default-aggregation'
  | 'number-format'
  | 'time-format'
  | 'url-formatting'
  | 'partition'
  | 'facet-filtering'
  | 'hierarchy-details';

/** Sections the Settings panel shows for a field; they follow its origin and data type. */
export function fieldSettingsSections(row: FieldsWindowRow): FieldSettingsSection[] {
  if (row.origin === 'hierarchy') return ['hierarchy-details'];

  const derived = row.origin === 'derived';
  const sections: FieldSettingsSection[] = derived ? ['expression', 'data-details'] : ['data-details'];

  if (row.dataType === 'Time') {
    sections.push('time-format');
  } else {
    sections.push('default-aggregation');
    if (row.dataType === 'Number') sections.push('number-format');
    sections.push('url-formatting');
  }

  if (!derived) sections.push('partition');
  if (!derived && row.dataType === 'Attribute') sections.push('facet-filtering');
  return sections;
}

export function aggregationOptions(dataType: string): string[] {
  return dataType === 'Number' ? ['Sum', 'Avg', 'Min', 'Max'] : ['Distinct Count'];
}

export const DEFAULT_NUMBER_FORMAT: FieldNumberFormat = { decimals: 2, thousandsSeparator: true };
export const MAX_NUMBER_DECIMALS = 6;

/** The sample shown next to "Number Format - ", e.g. `1,234.01`. */
export function numberFormatExample(format: FieldNumberFormat = DEFAULT_NUMBER_FORMAT): string {
  return (1234.012345).toLocaleString('en-US', {
    minimumFractionDigits: format.decimals,
    maximumFractionDigits: format.decimals,
    useGrouping: format.thousandsSeparator,
  });
}

export const TIME_GRANULARITIES = [
  'Year',
  'Quarter',
  'Month',
  'Week',
  'Day',
  'Hour',
  'Minute',
  'Second',
  'Millisecond',
];
export const DEFAULT_TIME_GRANULARITY = 'Day';

export const TIME_ZONE_NOT_SPECIFIED = 'Not Specified';
export const TIME_ZONES = [
  TIME_ZONE_NOT_SPECIFIED,
  'UTC',
  'America/New_York',
  'America/Chicago',
  'America/Los_Angeles',
  'America/Sao_Paulo',
  'Europe/London',
  'Europe/Berlin',
  'Asia/Kolkata',
  'Asia/Tokyo',
];

export const DEFAULT_TIME_FORMAT = 'YYYY-MM-DD HH24:MI:SS';
const TIME_FORMAT_PARTS = /YYYY|HH24|MM|DD|MI|SS|MS/g;

/** A time format is time parts (YYYY, MM, DD, HH24, MI, SS, MS) joined by `- : . /` or spaces. */
export function isTimeFormatValid(format: string): boolean {
  if (!format.trim()) return false;
  return /^[-:./ ]*$/.test(format.replace(TIME_FORMAT_PARTS, ''));
}

function pad(value: number, length = 2): string {
  return String(value).padStart(length, '0');
}

/** `date` written in a field's time format, for the Format preview. */
export function timeFormatPreview(format: string, date: Date = new Date()): string {
  const parts: Record<string, string> = {
    YYYY: String(date.getFullYear()),
    MM: pad(date.getMonth() + 1),
    DD: pad(date.getDate()),
    HH24: pad(date.getHours()),
    MI: pad(date.getMinutes()),
    SS: pad(date.getSeconds()),
    MS: pad(date.getMilliseconds(), 3),
  };
  return format.replace(TIME_FORMAT_PARTS, (part) => parts[part] ?? part);
}

export const MAX_URL_IMAGE_SIZE = 1500;

export const PARTITION_FUNCTIONS = ['MURMUR3_HASH_128', 'MURMUR3_HASH_1024'];

/** Fields a field can be partitioned by: every other native or derived field. */
export function partitionFieldOptions(rows: readonly FieldsWindowRow[], key: string): FieldsWindowRow[] {
  return rows.filter((row) => row.key !== key && row.origin !== 'hierarchy');
}

export const MIN_FACET_ORDER = 1;
export const MAX_FACET_ORDER = 9999;

/** Lowest facet order no other field uses yet. */
export function nextFacetOrder(rows: readonly FieldsWindowRow[], key: string): number {
  const used = new Set(
    rows.filter((row) => row.key !== key).map((row) => row.settings.facetOrder).filter(Boolean),
  );
  let order = MIN_FACET_ORDER;
  while (used.has(order)) order += 1;
  return order;
}

/** True when another field already has this facet order. */
export function facetOrderTaken(rows: readonly FieldsWindowRow[], key: string, order: number | undefined): boolean {
  if (!order) return false;
  return rows.some((row) => row.key !== key && row.settings.facetOrder === order);
}

/* -------------------------------------------------------------------------- */
/* Data type conversion                                                       */
/* -------------------------------------------------------------------------- */

const CONVERSION_FUNCTIONS: Record<string, string> = {
  Attribute: 'TO_STRING',
  Number: 'TO_NUMBER',
  Time: 'TO_TIME',
};

/** Data types a field can be converted to. A conversion creates a new derived field. */
export function conversionTargets(dataType: string): string[] {
  return Object.keys(CONVERSION_FUNCTIONS).filter((target) => target !== dataType);
}

export function conversionExpression(target: string, fieldName: string): string {
  return `${CONVERSION_FUNCTIONS[target] ?? 'TO_STRING'}(${fieldName})`;
}

/* -------------------------------------------------------------------------- */
/* Info and Field Metadata panels                                             */
/* -------------------------------------------------------------------------- */

export const MAX_LABEL_LENGTH = 255;

/** Message for an unusable label, or an empty string when the label is fine. */
export function labelError(label: string): string {
  const trimmed = label.trim();
  if (!trimmed) return 'Please specify the label';
  if (trimmed.length > MAX_LABEL_LENGTH) return 'The label must be less than 256 characters';
  return '';
}

export const MAX_METADATA_ROWS = 5;

/** Metadata as it is stored: trimmed, without rows that have no property. */
export function cleanMetadata(rows: readonly FieldMetadataEntry[]): FieldMetadataEntry[] {
  return rows
    .map((row) => ({ property: row.property.trim(), value: row.value.trim() }))
    .filter((row) => row.property);
}

export interface MetadataIssues {
  /** Row indexes whose property repeats another row's. */
  duplicates: Set<number>;
  /** Row indexes that name a property but give no value. */
  missingValues: Set<number>;
}

export function metadataIssues(rows: readonly FieldMetadataEntry[]): MetadataIssues {
  const seen = new Map<string, number[]>();
  const missingValues = new Set<number>();

  rows.forEach((row, index) => {
    const property = row.property.trim();
    if (!property) return;
    seen.set(property, [...(seen.get(property) ?? []), index]);
    if (!row.value.trim()) missingValues.add(index);
  });

  const duplicates = new Set<number>();
  for (const indexes of seen.values()) {
    if (indexes.length > 1) indexes.forEach((index) => duplicates.add(index));
  }
  return { duplicates, missingValues };
}

/* -------------------------------------------------------------------------- */
/* Saving                                                                     */
/* -------------------------------------------------------------------------- */

/**
 * Settings as they are stored and compared: values equal to the data type's
 * default are dropped and keys come in a fixed order, so two settings that
 * mean the same thing serialise to the same string.
 */
export function normalizeFieldSettings(settings: OutputFieldSettings, dataType: string): OutputFieldSettings {
  const next: OutputFieldSettings = {};

  if (settings.defaultAggregation && settings.defaultAggregation !== aggregationOptions(dataType)[0]) {
    next.defaultAggregation = settings.defaultAggregation;
  }

  const numberFormat = settings.numberFormat;
  if (
    numberFormat
    && (numberFormat.decimals !== DEFAULT_NUMBER_FORMAT.decimals
      || numberFormat.thousandsSeparator !== DEFAULT_NUMBER_FORMAT.thousandsSeparator)
  ) {
    next.numberFormat = { decimals: numberFormat.decimals, thousandsSeparator: numberFormat.thousandsSeparator };
  }

  if (settings.granularity && settings.granularity !== DEFAULT_TIME_GRANULARITY) next.granularity = settings.granularity;
  if (settings.timeZone && settings.timeZone !== TIME_ZONE_NOT_SPECIFIED) next.timeZone = settings.timeZone;
  if (settings.timeFormat && settings.timeFormat !== DEFAULT_TIME_FORMAT) next.timeFormat = settings.timeFormat;

  const url = settings.urlFormat;
  if (url) {
    next.urlFormat = { type: url.type };
    if (url.type === 'image') {
      if (url.width) next.urlFormat.width = url.width;
      if (url.height) next.urlFormat.height = url.height;
    }
    if (url.source !== undefined && url.source.trim()) next.urlFormat.source = url.source.trim();
  }

  if (settings.partition?.field) {
    next.partition = { field: settings.partition.field };
    if (settings.partition.fn) next.partition.fn = settings.partition.fn;
  }

  if (settings.facetOrder) next.facetOrder = settings.facetOrder;

  const metadata = cleanMetadata(settings.metadata ?? []);
  if (metadata.length) next.metadata = metadata;

  return next;
}

/* -------------------------------------------------------------------------- */
/* Filter Values panel                                                        */
/* -------------------------------------------------------------------------- */

/** Where a field's selectable filter values come from, as set under Performance filters. */
export interface FieldValueSource {
  sourceName: string;
  valueColumn: string;
  labelColumn: string;
}

/** Value sources by the field they supply, read from the Performance filters configuration. */
export function fieldValueSources(configuration: FilterValueConfiguration): Record<string, FieldValueSource> {
  const byField: Record<string, FieldValueSource> = {};
  for (const source of configuration.sources) {
    for (const mapping of source.mappings) {
      if (!mapping.targetField) continue;
      byField[mapping.targetField] = {
        sourceName: source.provider.name,
        valueColumn: mapping.valueField,
        labelColumn: mapping.labelField,
      };
    }
  }
  return byField;
}
