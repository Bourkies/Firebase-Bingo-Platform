import React, { useEffect, useRef } from 'react';
import clsx from 'clsx';

export type AutoGrowTextareaProps = React.TextareaHTMLAttributes<HTMLTextAreaElement>;

const MAX_FALLBACK_HEIGHT_PX = 420;

/**
 * Textarea that automatically grows vertically with content using native CSS `field-sizing: content`
 * and falls back cleanly to scrollHeight resizing on browsers without `field-sizing` support.
 */
export const AutoGrowTextarea: React.FC<AutoGrowTextareaProps> = ({
  className,
  value,
  ...props
}) => {
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof CSS !== 'undefined' && typeof CSS.supports === 'function' && CSS.supports('field-sizing', 'content')) {
      return;
    }
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight + 2, MAX_FALLBACK_HEIGHT_PX)}px`;
  }, [value]);

  return (
    <textarea
      ref={ref}
      className={clsx('input auto-grow-textarea', className)}
      value={value}
      {...props}
    />
  );
};
