import { describe, expect, it } from 'vitest';
import {
  DESKTOP_NAV_HYSTERESIS_PX,
  MOBILE_NAV_HIDE_TOP_THRESHOLD_PX,
  MOBILE_NAV_SCROLL_DELTA_PX,
  NAVBAR_MOBILE_BREAKPOINT_PX,
  computeClampedPopoverPosition,
  computeDesktopNavbarNeededWidth,
  computeDesktopNavbarTwoRow,
  computeMobileNavbarHidden,
} from '../src/utils/mobileNavbar';

describe('computeMobileNavbarHidden', () => {
  it('exposes the centralized 1024px collapse breakpoint', () => {
    expect(NAVBAR_MOBILE_BREAKPOINT_PX).toBe(1024);
  });

  it('never hides on desktop viewports', () => {
    const res = computeMobileNavbarHidden({
      currentScrollY: 500,
      lastScrollY: 100,
      isCurrentlyHidden: true,
      isMobile: false,
      isLockedOpen: false,
    });
    expect(res).toEqual({ isHidden: false, nextLastScrollY: 500 });
  });

  it('always stays visible when drawer or profile popover is open', () => {
    const res = computeMobileNavbarHidden({
      currentScrollY: 600,
      lastScrollY: 200,
      isCurrentlyHidden: true,
      isMobile: true,
      isLockedOpen: true,
    });
    expect(res).toEqual({ isHidden: false, nextLastScrollY: 600 });
  });

  it('stays visible within the top threshold', () => {
    const res = computeMobileNavbarHidden({
      currentScrollY: MOBILE_NAV_HIDE_TOP_THRESHOLD_PX,
      lastScrollY: 0,
      isCurrentlyHidden: true,
      isMobile: true,
      isLockedOpen: false,
    });
    expect(res.isHidden).toBe(false);
  });

  it('hides on scroll down past threshold + delta and reappears immediately on slight scroll up', () => {
    const down = computeMobileNavbarHidden({
      currentScrollY: MOBILE_NAV_HIDE_TOP_THRESHOLD_PX + 80,
      lastScrollY: MOBILE_NAV_HIDE_TOP_THRESHOLD_PX + 20,
      isCurrentlyHidden: false,
      isMobile: true,
      isLockedOpen: false,
    });
    expect(down.isHidden).toBe(true);
    expect(down.nextLastScrollY).toBe(MOBILE_NAV_HIDE_TOP_THRESHOLD_PX + 80);

    // Slight scroll up (> delta) brings navbar right back without scrolling to top
    const up = computeMobileNavbarHidden({
      currentScrollY: down.nextLastScrollY - (MOBILE_NAV_SCROLL_DELTA_PX + 4),
      lastScrollY: down.nextLastScrollY,
      isCurrentlyHidden: down.isHidden,
      isMobile: true,
      isLockedOpen: false,
    });
    expect(up.isHidden).toBe(false);
  });

  it('ignores micro-jitter within the scroll delta threshold', () => {
    const jitterDown = computeMobileNavbarHidden({
      currentScrollY: 200 + MOBILE_NAV_SCROLL_DELTA_PX,
      lastScrollY: 200,
      isCurrentlyHidden: false,
      isMobile: true,
      isLockedOpen: false,
    });
    expect(jitterDown).toEqual({ isHidden: false, nextLastScrollY: 200 });

    const jitterUp = computeMobileNavbarHidden({
      currentScrollY: 200 - MOBILE_NAV_SCROLL_DELTA_PX,
      lastScrollY: 200,
      isCurrentlyHidden: true,
      isMobile: true,
      isLockedOpen: false,
    });
    expect(jitterUp).toEqual({ isHidden: true, nextLastScrollY: 200 });
  });
});

describe('computeClampedPopoverPosition', () => {
  it('right-aligns under the trigger when space is available on the left', () => {
    const pos = computeClampedPopoverPosition({
      anchorRect: { left: 1000, right: 1100, bottom: 50 },
      viewportWidth: 1440,
      viewportHeight: 900,
      preferredWidth: 300,
    });
    expect(pos.left).toBe(800);
    expect(pos.top).toBe(58);
    expect(pos.width).toBe(300);
  });

  it('clamps left edge so popover never clips off the left side of the screen', () => {
    const pos = computeClampedPopoverPosition({
      anchorRect: { left: 20, right: 110, bottom: 100 },
      viewportWidth: 1280,
      viewportHeight: 800,
      preferredWidth: 300,
    });
    expect(pos.left).toBe(12);
    expect(pos.top).toBe(108);
    expect(pos.width).toBe(300);
  });

  it('shrinks width cleanly on narrow viewports within horizontal margins', () => {
    const pos = computeClampedPopoverPosition({
      anchorRect: { left: 220, right: 340, bottom: 48 },
      viewportWidth: 300,
      viewportHeight: 600,
      preferredWidth: 300,
    });
    expect(pos.width).toBe(276);
    expect(pos.left).toBe(12);
    expect(pos.left + pos.width).toBeLessThanOrEqual(288);
  });
});

describe('computeDesktopNavbarTwoRow', () => {
  it('stays 1-row on mobile or when content fits inside available width', () => {
    expect(
      computeDesktopNavbarTwoRow({
        neededWidth: 1500,
        availableWidth: 900,
        isCurrentlyTwoRow: true,
        isMobile: true,
      })
    ).toBe(false);

    expect(
      computeDesktopNavbarTwoRow({
        neededWidth: 1200,
        availableWidth: 1400,
        isCurrentlyTwoRow: false,
        isMobile: false,
      })
    ).toBe(false);
  });

  it('switches to 2-row on overflow and applies hysteresis to prevent oscillation', () => {
    expect(
      computeDesktopNavbarTwoRow({
        neededWidth: 1301,
        availableWidth: 1300,
        isCurrentlyTwoRow: false,
        isMobile: false,
      })
    ).toBe(true);

    // Within hysteresis band -> stays 2-row until enough breathing room opens up
    expect(
      computeDesktopNavbarTwoRow({
        neededWidth: 1295,
        availableWidth: 1300,
        isCurrentlyTwoRow: true,
        isMobile: false,
      })
    ).toBe(true);

    expect(
      computeDesktopNavbarTwoRow({
        neededWidth: 1300 - DESKTOP_NAV_HYSTERESIS_PX,
        availableWidth: 1300,
        isCurrentlyTwoRow: true,
        isMobile: false,
      })
    ).toBe(false);
  });
});

describe('computeDesktopNavbarNeededWidth', () => {
  it('sums 3 groups with 2 gaps plus safety buffer when admin cluster is absent', () => {
    expect(
      computeDesktopNavbarNeededWidth({
        brandWidth: 300,
        navWidth: 400,
        adminWidth: 0,
        accountWidth: 250,
      })
    ).toBe(300 + 400 + 0 + 250 + 2 * 12 + 24);
  });

  it('sums 4 groups with 3 gaps plus safety buffer when admin cluster is present', () => {
    expect(
      computeDesktopNavbarNeededWidth({
        brandWidth: 300,
        navWidth: 400,
        adminWidth: 180,
        accountWidth: 250,
      })
    ).toBe(300 + 400 + 180 + 250 + 3 * 12 + 24);
  });

  it('supports custom groupGapPx and safetyBufferPx overrides and handles zero widths', () => {
    expect(
      computeDesktopNavbarNeededWidth({
        brandWidth: 0,
        navWidth: 0,
        adminWidth: 0,
        accountWidth: 0,
        groupGapPx: 10,
        safetyBufferPx: 16,
      })
    ).toBe(2 * 10 + 16);
  });
});
