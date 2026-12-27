import { useCallback, useEffect, useRef, useState } from 'react';
import {
  NAVBAR_MOBILE_BREAKPOINT_PX,
  computeDesktopNavbarNeededWidth,
  computeDesktopNavbarTwoRow,
  computeMobileNavbarHidden,
} from '@/utils/mobileNavbar';

function getInitialIsMobile(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia(`(max-width: ${NAVBAR_MOBILE_BREAKPOINT_PX - 1}px)`).matches;
}

function measureRowChildrenWidth(container: HTMLElement | null, gapPx: number): number {
  if (!container) return 0;
  const children = Array.from(container.children).filter(
    (el): el is HTMLElement => el instanceof HTMLElement
  );
  if (children.length === 0) return 0;
  const totalWidth = children.reduce(
    (sum, child) => sum + child.getBoundingClientRect().width,
    0
  );
  return totalWidth + Math.max(0, children.length - 1) * gapPx;
}

export interface UseNavbarLayoutParams {
  routeKey: string;
  eventId: string;
  inEventView: boolean;
  isModalOpen: boolean;
  desktopFitSignature: string;
}

export function useNavbarLayout(params: UseNavbarLayoutParams) {
  const { routeKey, eventId, inEventView, isModalOpen, desktopFitSignature } = params;

  const headerRef = useRef<HTMLElement | null>(null);
  const desktopShellRef = useRef<HTMLDivElement | null>(null);
  const brandGroupRef = useRef<HTMLDivElement | null>(null);
  const navLinksRef = useRef<HTMLElement | null>(null);
  const adminClusterRef = useRef<HTMLDivElement | null>(null);
  const accountClusterRef = useRef<HTMLDivElement | null>(null);
  const drawerRef = useRef<HTMLDialogElement | null>(null);
  const desktopProfileRef = useRef<HTMLDivElement | null>(null);
  const mobileProfileRef = useRef<HTMLDivElement | null>(null);
  const lastScrollYRef = useRef(0);

  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(getInitialIsMobile);
  const [isDesktopTwoRow, setIsDesktopTwoRow] = useState<boolean>(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isNavHidden, setIsNavHidden] = useState(false);
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);

  // Close transient menus & reveal bar on route or event switch
  useEffect(() => {
    setIsMobileMenuOpen(false);
    setIsProfileMenuOpen(false);
    setIsNavHidden(false);
  }, [eventId, inEventView, routeKey]);

  // Sync CSS --navbar-height with the rendered header height (1-row, 2-row medium desktop, or 54px mobile)
  useEffect(() => {
    const header = headerRef.current;
    if (!header || typeof document === 'undefined') return;

    const updateHeight = () => {
      const h = Math.round(header.getBoundingClientRect().height);
      if (h > 0) {
        document.documentElement.style.setProperty('--navbar-height', `${h}px`);
      }
    };

    updateHeight();

    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', updateHeight);
      return () => {
        window.removeEventListener('resize', updateHeight);
        document.documentElement.style.removeProperty('--navbar-height');
      };
    }

    const observer = new ResizeObserver(updateHeight);
    observer.observe(header);
    return () => {
      observer.disconnect();
      document.documentElement.style.removeProperty('--navbar-height');
    };
  }, []);

  // Track responsive breakpoint synced with src/index.css (@media max-width: 1023px)
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia(`(max-width: ${NAVBAR_MOBILE_BREAKPOINT_PX - 1}px)`);
    const syncViewport = () => {
      const mobile = mq.matches;
      setIsMobileViewport(mobile);
      if (!mobile) {
        setIsMobileMenuOpen(false);
        setIsNavHidden(false);
      }
    };
    syncViewport();
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', syncViewport);
      return () => mq.removeEventListener('change', syncViewport);
    }
    mq.addListener(syncViewport);
    return () => mq.removeListener(syncViewport);
  }, []);

  // Headroom-style auto-hide scroll behavior on mobile (< 1024px)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    lastScrollYRef.current = window.scrollY;
    if (!isMobileViewport) {
      setIsNavHidden(false);
      return;
    }

    const isLockedOpen = isMobileMenuOpen || isProfileMenuOpen || isModalOpen;
    if (isLockedOpen) {
      setIsNavHidden(false);
    }

    const handleScroll = () => {
      setIsNavHidden((prevHidden) => {
        const next = computeMobileNavbarHidden({
          currentScrollY: window.scrollY,
          lastScrollY: lastScrollYRef.current,
          isCurrentlyHidden: prevHidden,
          isMobile: isMobileViewport,
          isLockedOpen,
        });
        lastScrollYRef.current = next.nextLastScrollY;
        return next.isHidden;
      });
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [isMobileViewport, isMobileMenuOpen, isProfileMenuOpen, isModalOpen]);

  // Sync native <dialog> top-layer modal drawer with React state
  useEffect(() => {
    const dialog = drawerRef.current;
    if (!dialog) return;

    const shouldOpen = isMobileMenuOpen && isMobileViewport;
    if (shouldOpen) {
      if (!dialog.open && typeof dialog.showModal === 'function') {
        dialog.showModal();
      }
    } else if (dialog.open && typeof dialog.close === 'function') {
      dialog.close();
    }
  }, [isMobileMenuOpen, isMobileViewport]);

  // Click-outside & Escape dismissal for the compact Profile popover (touch & desktop friendly)
  useEffect(() => {
    if (!isProfileMenuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      const inDesktop = desktopProfileRef.current?.contains(target) ?? false;
      const inMobile = mobileProfileRef.current?.contains(target) ?? false;
      if (!inDesktop && !inMobile) {
        setIsProfileMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsProfileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isProfileMenuOpen]);

  // Measure whether all 4 desktop groups fit on 1 row; otherwise use semantic B4 2-row split.
  useEffect(() => {
    if (isMobileViewport || typeof window === 'undefined') {
      setIsDesktopTwoRow(false);
      return;
    }

    const shell = desktopShellRef.current;
    if (!shell) return;

    let rafId: number | null = null;
    const measureFit = () => {
      const availableWidth = shell.clientWidth;
      if (availableWidth <= 0) return;

      const brandWidth = measureRowChildrenWidth(brandGroupRef.current, 10);
      const navWidth = measureRowChildrenWidth(navLinksRef.current, 4);
      const adminWidth = adminClusterRef.current
        ? adminClusterRef.current.getBoundingClientRect().width
        : 0;
      const accountWidth = accountClusterRef.current
        ? accountClusterRef.current.getBoundingClientRect().width
        : 0;
      const neededWidth = computeDesktopNavbarNeededWidth({
        brandWidth,
        navWidth,
        adminWidth,
        accountWidth,
      });

      setIsDesktopTwoRow((prev) =>
        computeDesktopNavbarTwoRow({
          neededWidth,
          availableWidth,
          isCurrentlyTwoRow: prev,
          isMobile: isMobileViewport,
        })
      );
    };

    const scheduleMeasure = () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        measureFit();
      });
    };

    scheduleMeasure();

    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', scheduleMeasure);
      return () => {
        if (rafId !== null) window.cancelAnimationFrame(rafId);
        window.removeEventListener('resize', scheduleMeasure);
      };
    }

    const observer = new ResizeObserver(scheduleMeasure);
    observer.observe(shell);
    if (brandGroupRef.current) observer.observe(brandGroupRef.current);
    if (navLinksRef.current) observer.observe(navLinksRef.current);
    if (adminClusterRef.current) observer.observe(adminClusterRef.current);
    if (accountClusterRef.current) observer.observe(accountClusterRef.current);
    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, [isMobileViewport, desktopFitSignature]);

  const toggleProfileMenu = useCallback(() => {
    setIsProfileMenuOpen((prev) => {
      const next = !prev;
      if (next) {
        setIsMobileMenuOpen(false);
        setIsNavHidden(false);
      }
      return next;
    });
  }, []);

  const toggleMobileMenu = useCallback(() => {
    setIsMobileMenuOpen((prev) => {
      const next = !prev;
      if (next) {
        setIsProfileMenuOpen(false);
        setIsNavHidden(false);
      }
      return next;
    });
  }, []);

  const isHeaderHidden =
    isMobileViewport &&
    isNavHidden &&
    !isMobileMenuOpen &&
    !isProfileMenuOpen &&
    !isModalOpen;

  return {
    refs: {
      headerRef,
      desktopShellRef,
      brandGroupRef,
      navLinksRef,
      adminClusterRef,
      accountClusterRef,
      drawerRef,
      desktopProfileRef,
      mobileProfileRef,
    },
    isMobileViewport,
    isDesktopTwoRow,
    isMobileMenuOpen,
    setIsMobileMenuOpen,
    isProfileMenuOpen,
    setIsProfileMenuOpen,
    isHeaderHidden,
    toggleProfileMenu,
    toggleMobileMenu,
  };
}
