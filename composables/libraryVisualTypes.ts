/**
 * The visual types a data source can offer. The create-visual dialog lists
 * them in step 2, and "Available Visual Types" switches them on and off per
 * data source, as in the product.
 */
export interface VisualType {
  name: string;
  /** Path of a 24x24 outline icon. */
  path: string;
  /** Added by the customer, not shipped with the product. */
  custom?: boolean;
}

export const VISUAL_TYPES: VisualType[] = [
  { name: 'Bars', path: 'M5 20V11M10 20V5M15 20v-7M20 20V8' },
  { name: 'Stacked bars', path: 'M6 20v-5M6 12V8M12 20v-9M12 8V4M18 20v-4M18 13v-3' },
  { name: 'Line', path: 'M4 17l5-6 4 3 7-9' },
  { name: 'Bars and line', path: 'M6 20v-6M12 20v-9M18 20v-4M4 9l6-4 5 3 5-4' },
  { name: 'Pie', path: 'M12 4a8 8 0 1 0 8 8h-8V4ZM15 3.6A8 8 0 0 1 20.4 9H15V3.6Z' },
  { name: 'KPI', path: 'M5 9l2-1.5V17M10.5 9.5a2 2 0 1 1 3.5 1.3L10.5 17h4M17.5 8h3l-2 3.2a2.4 2.4 0 1 1-1.6 4.2' },
  { name: 'Table', path: 'M4 6h16v12H4zM4 10h16M4 14h16M10 6v12' },
  { name: 'Funnel', path: 'M4 5h16l-6 7v6l-4 2v-8L4 5Z' },
  { name: 'Sankey', path: 'M4 6c7 0 9 5 16 5M4 12c7 0 9 6 16 6M4 18c6 0 10-12 16-12', custom: true },
  { name: 'Org chart', path: 'M9 4h6v4H9zM4 16h6v4H4zM14 16h6v4h-6zM12 8v4M7 16v-4h10v4', custom: true },
];
