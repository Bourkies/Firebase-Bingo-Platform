import React, { useEffect, useState } from 'react';

export interface CommitBufferedNumberOptions {
  min?: number;
  max?: number;
  integer?: boolean;
}

export interface CommitBufferedNumberResult {
  value: number;
  changed: boolean;
  display: string;
}

/**
 * Parses, optionally rounds, and clamps a buffered numeric text draft on commit (blur / Enter).
 * Empty or non-finite input reverts safely to fallbackValue without firing a change.
 */
export function commitBufferedNumber(
  raw: string,
  fallbackValue: number,
  options?: CommitBufferedNumberOptions
): CommitBufferedNumberResult {
  const trimmed = raw.trim();
  if (trimmed === '') {
    return {
      value: fallbackValue,
      changed: false,
      display: String(fallbackValue),
    };
  }

  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) {
    return {
      value: fallbackValue,
      changed: false,
      display: String(fallbackValue),
    };
  }

  let next = options?.integer === false ? parsed : Math.round(parsed);
  if (options?.min !== undefined && next < options.min) {
    next = options.min;
  }
  if (options?.max !== undefined && next > options.max) {
    next = options.max;
  }

  return {
    value: next,
    changed: next !== fallbackValue,
    display: String(next),
  };
}

export interface BufferedNumberInputProps {
  value: number;
  onCommit: (nextValue: number) => void;
  min?: number;
  max?: number;
  step?: number;
  integer?: boolean;
  id?: string;
  className?: string;
  style?: React.CSSProperties;
  disabled?: boolean;
  'aria-label'?: string;
  'aria-describedby'?: string;
  placeholder?: string;
  title?: string;
}

export const BufferedNumberInput: React.FC<BufferedNumberInputProps> = ({
  value,
  onCommit,
  min,
  max,
  step,
  integer = true,
  id,
  className,
  style,
  disabled,
  'aria-label': ariaLabel,
  'aria-describedby': ariaDescribedBy,
  placeholder,
  title,
}) => {
  const [draft, setDraft] = useState<string>(String(value));

  useEffect(() => {
    setDraft(String(value));
  }, [value]);

  const applyCommit = () => {
    const result = commitBufferedNumber(draft, value, { min, max, integer });
    setDraft(result.display);
    if (result.changed) {
      onCommit(result.value);
    }
  };

  return (
    <input
      id={id}
      type="number"
      inputMode={integer ? 'numeric' : 'decimal'}
      className={className}
      style={style}
      disabled={disabled}
      min={min}
      max={max}
      step={step}
      value={draft}
      aria-label={ariaLabel}
      aria-describedby={ariaDescribedBy}
      placeholder={placeholder}
      title={title}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={applyCommit}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
          applyCommit();
        } else if (e.key === 'Escape') {
          setDraft(String(value));
          e.currentTarget.blur();
        }
      }}
    />
  );
};
