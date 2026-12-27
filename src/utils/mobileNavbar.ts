/**
 * Pure scroll-visibility rules for the collapsible mobile navigation bar.
 *
 * NOTE: Keep `NAVBAR_MOBILE_BREAKPOINT_PX` in sync with `@media (max-width: 1023px)`
 * inside `src/index.css` when tuning the collapse breakpoint.
 */

export const NAVBAR_MOBILE_BREAKPOINT_PX = 1024;
export const MOBILE_NAV_HIDE_TOP_THRESHOLD_PX = 48;
export const MOBILE_NAV_SCROLL_DELTA_PX = 6;

export interface MobileNavbarScrollParams {
  currentScrollY: number;
  lastScrollY: number;
  isCurrentlyHidden: boolean;
  isMobile: boolean;
  isLockedOpen: boolean;
}

export interface MobileNavbarScrollState {
  isHidden: boolean;
  nextLastScrollY: number;
}

/**
 * Headroom-style visibility transition for mobile scroll:
 * - Always visible on desktop, when locked open (drawer/popover), or near top of page.
 * - Hides when scrolling down beyond `MOBILE_NAV_SCROLL_DELTA_PX` past the top threshold.
 * - Reappears immediately when scrolling up beyond `MOBILE_NAV_SCROLL_DELTA_PX`.
 * - Ignores micro-jitter within `MOBILE_NAV_SCROLL_DELTA_PX`.
 */
export function computeMobileNavbarHidden(
  params: MobileNavbarScrollParams
): MobileNavbarScrollState {
  const safeScrollY = Math.max(0, params.currentScrollY);
  const safeLastScrollY = Math.max(0, params.lastScrollY);

  if (!params.isMobile || params.isLockedOpen) {
    return { isHidden: false, nextLastScrollY: safeScrollY };
  }

  if (safeScrollY <= MOBILE_NAV_HIDE_TOP_THRESHOLD_PX) {
    return { isHidden: false, nextLastScrollY: safeScrollY };
  }

  const delta = safeScrollY - safeLastScrollY;
  if (delta > MOBILE_NAV_SCROLL_DELTA_PX) {
    return { isHidden: true, nextLastScrollY: safeScrollY };
  }
  if (delta < -MOBILE_NAV_SCROLL_DELTA_PX) {
    return { isHidden: false, nextLastScrollY: safeScrollY };
  }

  return { isHidden: params.isCurrentlyHidden, nextLastScrollY: safeLastScrollY };
}

export interface ClampedPopoverCoords {
  top: number;
  left: number;
  width: number;
  maxHeight: number;
}

/**
 * Computes fixed-position popover coordinates anchored beneath a trigger button
 * and clamped strictly inside the viewport so it never clips off the left or right edge.
 */
export function computeClampedPopoverPosition(params: {
  anchorRect: { left: number; right: number; bottom: number };
  viewportWidth: number;
  viewportHeight: number;
  preferredWidth: number;
  gap?: number;
  edgePadding?: number;
}): ClampedPopoverCoords {
  const edgePadding = params.edgePadding ?? 12;
  const gap = params.gap ?? 8;
  const width = Math.min(
    params.preferredWidth,
    Math.max(200, params.viewportWidth - edgePadding * 2)
  );
  const idealLeft = params.anchorRect.right - width;
  const maxLeft = Math.max(edgePadding, params.viewportWidth - width - edgePadding);
  const left = Math.max(edgePadding, Math.min(idealLeft, maxLeft));
  const top = Math.max(edgePadding, Math.min(params.anchorRect.bottom + gap, params.viewportHeight - 120));
  const maxHeight = Math.max(160, params.viewportHeight - top - edgePadding);

  return {
    top: Math.round(top),
    left: Math.round(left),
    width: Math.round(width),
    maxHeight: Math.round(maxHeight),
  };
}

export const DESKTOP_NAV_HYSTERESIS_PX = 16;

export function computeDesktopNavbarNeededWidth(params: {
  brandWidth: number;
  navWidth: number;
  adminWidth: number;
  accountWidth: number;
  groupGapPx?: number;
  safetyBufferPx?: number;
}): number {
  const groupGapPx = params.groupGapPx ?? 12;
  const safetyBufferPx = params.safetyBufferPx ?? 24;
  const groupCount = 3 + (params.adminWidth > 0 ? 1 : 0);
  return (
    params.brandWidth +
    params.navWidth +
    params.adminWidth +
    params.accountWidth +
    (groupCount - 1) * groupGapPx +
    safetyBufferPx
  );
}

/**
 * Decides whether the desktop navbar should use the measured 1-row layout
 * or the semantic 2-row split (`B4`). Applies hysteresis to prevent resize oscillation.
 */
export function computeDesktopNavbarTwoRow(params: {
  neededWidth: number;
  availableWidth: number;
  isCurrentlyTwoRow: boolean;
  isMobile: boolean;
}): boolean {
  if (params.isMobile || params.availableWidth <= 0) {
    return false;
  }
  if (!params.isCurrentlyTwoRow) {
    return params.neededWidth > params.availableWidth;
  }
  return params.neededWidth > params.availableWidth - DESKTOP_NAV_HYSTERESIS_PX;
}
