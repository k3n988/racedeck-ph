export function getUnsavedNavigationTarget(currentHref: string, destinationHref: string, options: {
  isDirty: boolean;
  isSaving: boolean;
  button: number;
  metaKey?: boolean;
  ctrlKey?: boolean;
  shiftKey?: boolean;
  altKey?: boolean;
  target?: string;
  download?: boolean;
}): string | null {
  if (!options.isDirty || options.button !== 0 || options.metaKey || options.ctrlKey || options.shiftKey || options.altKey || options.target === '_blank' || options.download) return null;
  try {
    const current = new URL(currentHref);
    const destination = new URL(destinationHref, current);
    if (destination.origin !== current.origin) return null;
    if (destination.pathname === current.pathname && destination.search === current.search) return null;
    return `${destination.pathname}${destination.search}${destination.hash}`;
  } catch {
    return null;
  }
}

/** Returns a same-origin history destination that would leave the dirty page. */
export function getUnsavedHistoryNavigationTarget(
  currentHref: string,
  destinationHref: string,
  isDirty: boolean,
): string | null {
  return getUnsavedNavigationTarget(currentHref, destinationHref, {
    isDirty,
    isSaving: false,
    button: 0,
  });
}
