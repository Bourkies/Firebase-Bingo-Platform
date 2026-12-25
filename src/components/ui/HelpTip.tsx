import React, { useEffect, useId, useRef, useState } from 'react';

export interface HelpTipProps {
  text: string;
  label?: string;
}

let cachedSupportsPopoverHint: boolean | null = null;

function supportsPopoverHint(): boolean {
  if (cachedSupportsPopoverHint !== null) return cachedSupportsPopoverHint;
  if (typeof document === 'undefined') {
    cachedSupportsPopoverHint = false;
    return false;
  }
  const probe = document.createElement('div');
  probe.setAttribute('popover', 'hint');
  cachedSupportsPopoverHint = (probe as HTMLElement & { popover?: string }).popover === 'hint';
  return cachedSupportsPopoverHint;
}

/**
 * Concise self-documenting "?" toggletip using the native Popover API (`popover="hint"`),
 * with progressive enhancement for browsers lacking `popover="hint"` or CSS Anchor Positioning.
 */
export const HelpTip: React.FC<HelpTipProps> = ({ text, label = 'More information' }) => {
  const rawId = useId();
  const popoverId = `help-tip-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    const el = popoverRef.current;
    if (!el) return;

    const handleBeforeToggle = (event: Event) => {
      const toggleEvent = event as Event & { newState?: string };
      if (!supportsPopoverHint() && toggleEvent.newState === 'open') {
        el.setAttribute('popover', 'auto');
      }
    };

    const handleToggle = (event: Event) => {
      const toggleEvent = event as Event & { newState?: string };
      setIsOpen(toggleEvent.newState === 'open');
    };

    el.addEventListener('beforetoggle', handleBeforeToggle);
    el.addEventListener('toggle', handleToggle);
    return () => {
      el.removeEventListener('beforetoggle', handleBeforeToggle);
      el.removeEventListener('toggle', handleToggle);
    };
  }, []);

  const triggerAttrs = {
    interestfor: popoverId,
    popovertarget: popoverId,
    popovertargetaction: 'show',
  } as Record<string, string>;

  const popoverAttrs = {
    popover: 'hint',
  } as Record<string, string>;

  return (
    <span className="help-tip-wrap">
      <button
        type="button"
        className="help-tip-trigger"
        aria-label={label}
        aria-expanded={isOpen}
        {...triggerAttrs}
      >
        ?
      </button>
      <div
        ref={popoverRef}
        id={popoverId}
        role="tooltip"
        className="help-tip-popover"
        {...popoverAttrs}
      >
        {text}
      </div>
    </span>
  );
};
