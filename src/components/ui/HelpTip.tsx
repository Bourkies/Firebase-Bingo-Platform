import React, { useEffect, useId, useRef, useState } from 'react';

export interface HelpTipProps {
  text?: string;
  content?: React.ReactNode;
  label?: string;
  size?: 'default' | 'wide';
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
 * with click-to-toggle `popover="auto"` support for rich formatted reference guides
 * and progressive enhancement for browsers lacking `popover="hint"`.
 */
export const HelpTip: React.FC<HelpTipProps> = ({
  text,
  content,
  label = 'More information',
  size = 'default',
}) => {
  const rawId = useId();
  const popoverId = `help-tip-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const [isOpen, setIsOpen] = useState(false);

  const isRich = content !== undefined || size === 'wide';

  useEffect(() => {
    const el = popoverRef.current;
    if (!el) return;

    const handleBeforeToggle = (event: Event) => {
      const toggleEvent = event as Event & { newState?: string };
      if (!isRich && !supportsPopoverHint() && toggleEvent.newState === 'open') {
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
  }, [isRich]);

  const triggerAttrs = isRich
    ? ({
        popovertarget: popoverId,
        popovertargetaction: 'toggle',
      } as Record<string, string>)
    : ({
        interestfor: popoverId,
        popovertarget: popoverId,
        popovertargetaction: 'show',
      } as Record<string, string>);

  const popoverAttrs = {
    popover: isRich ? 'auto' : 'hint',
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
        role={isRich ? 'region' : 'tooltip'}
        aria-label={isRich ? label : undefined}
        className={`help-tip-popover${size === 'wide' ? ' help-tip-popover--wide' : ''}`}
        {...popoverAttrs}
      >
        {content ?? text}
      </div>
    </span>
  );
};
