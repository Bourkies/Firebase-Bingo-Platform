import React, { useCallback, useEffect, useLayoutEffect } from 'react';

export interface TooltipCoords {
  left: number;
  top: number;
}

const TOOLTIP_OFFSET = 16;
const VIEWPORT_PADDING = 12;

/**
 * Computes fixed viewport coordinates next to the pointer, flipping left/up near edges
 * and clamping within viewport padding so the tooltip never clips off-screen.
 */
export function computeTooltipCoords(
  clientX: number,
  clientY: number,
  tipWidth: number,
  tipHeight: number,
  viewportWidth: number,
  viewportHeight: number
): TooltipCoords {
  let left = clientX + TOOLTIP_OFFSET;
  let top = clientY + TOOLTIP_OFFSET;

  if (left + tipWidth > viewportWidth - VIEWPORT_PADDING) {
    left = clientX - tipWidth - TOOLTIP_OFFSET;
  }
  if (top + tipHeight > viewportHeight - VIEWPORT_PADDING) {
    top = clientY - tipHeight - TOOLTIP_OFFSET;
  }

  const maxLeft = Math.max(VIEWPORT_PADDING, viewportWidth - tipWidth - VIEWPORT_PADDING);
  const maxTop = Math.max(VIEWPORT_PADDING, viewportHeight - tipHeight - VIEWPORT_PADDING);

  left = Math.min(maxLeft, Math.max(VIEWPORT_PADDING, left));
  top = Math.min(maxTop, Math.max(VIEWPORT_PADDING, top));

  return { left, top };
}

function supportsNativePopover(): boolean {
  return (
    typeof HTMLElement !== 'undefined' &&
    Object.hasOwn(HTMLElement.prototype, 'popover')
  );
}

export interface FloatingPopoverTooltipProps {
  isVisible: boolean;
  identityKey?: string | number;
  tooltipRef: React.MutableRefObject<HTMLDivElement | null>;
  initialPointerRef: React.MutableRefObject<{ x: number; y: number }>;
  onDismiss: () => void;
  onReposition?: () => void;
  className?: string;
  style?: React.CSSProperties;
  children:
    | React.ReactNode
    | ((ctx: { reposition: () => void }) => React.ReactNode);
}

/**
 * Shared floating tooltip shell backed by `popover="manual"` (when natively supported),
 * `ResizeObserver` viewport re-clamping, and Escape key dismissal.
 */
export const FloatingPopoverTooltip: React.FC<FloatingPopoverTooltipProps> = ({
  isVisible,
  identityKey,
  tooltipRef,
  initialPointerRef,
  onDismiss,
  onReposition,
  className = 'board-tile-tooltip',
  style,
  children,
}) => {
  const reposition = useCallback(() => {
    const el = tooltipRef.current;
    if (!el) return;
    const pointer = initialPointerRef.current;
    const coords = computeTooltipCoords(
      pointer.x,
      pointer.y,
      el.offsetWidth,
      el.offsetHeight,
      window.innerWidth,
      window.innerHeight
    );
    el.style.left = `${coords.left}px`;
    el.style.top = `${coords.top}px`;
    onReposition?.();
  }, [tooltipRef, initialPointerRef, onReposition]);

  useLayoutEffect(() => {
    const el = tooltipRef.current;
    if (!isVisible || !el) return;

    const hasPopover = supportsNativePopover();
    if (hasPopover) {
      el.setAttribute('popover', 'manual');
      try {
        if (!el.matches(':popover-open')) {
          el.showPopover();
        }
      } catch {
        // Ignore if top-layer promotion is unavailable in this environment
      }
    }

    reposition();

    const observer =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => reposition())
        : null;
    observer?.observe(el);

    return () => {
      observer?.disconnect();
      if (hasPopover) {
        try {
          if (el.matches(':popover-open')) {
            el.hidePopover();
          }
        } catch {
          // Ignore teardown errors when element is already detached
        }
      }
    };
  }, [isVisible, identityKey, reposition, tooltipRef]);

  useEffect(() => {
    if (!isVisible) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onDismiss();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isVisible, onDismiss]);

  if (!isVisible) return null;

  return (
    <div
      ref={tooltipRef}
      role="tooltip"
      className={className}
      style={style}
    >
      {typeof children === 'function' ? children({ reposition }) : children}
    </div>
  );
};
