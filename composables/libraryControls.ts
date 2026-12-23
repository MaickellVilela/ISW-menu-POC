/** Class strings the Library's dialogs share, so their buttons and fields look alike. */

export const BUTTON_TEXT =
  'h-9 rounded-md px-3 text-sm font-medium text-brand transition-colors hover:bg-brand-tint-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2';

export const BUTTON_PRIMARY =
  'h-9 rounded-md bg-brand px-4 text-sm font-medium text-white transition-colors hover:bg-brand-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-brand/40 disabled:hover:bg-brand/40';

export const BUTTON_OUTLINE =
  'h-8 rounded-md border border-line px-3 text-xs font-medium text-brand transition-colors hover:bg-brand-tint focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50';

export const FIELD =
  'h-9 w-full rounded-md border border-line bg-white px-2.5 text-sm text-ink placeholder:text-subtle focus:border-brand focus:outline-none focus-visible:ring-1 focus-visible:ring-brand disabled:bg-canvas disabled:text-muted';

/** A select drawn as a field. Its arrow is as far from the edge as the text is: see `select-arrow` in tailwind.css. */
export const SELECT = `${FIELD} select-arrow pr-8`;

export const FIELD_LABEL = 'mb-1 block text-xs text-muted';

export const ICON_BUTTON =
  'flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-md text-muted transition-colors hover:bg-canvas hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-brand';
