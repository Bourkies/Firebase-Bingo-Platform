import React, { useEffect, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { HelpTip } from '../../components/ui/HelpTip';
import { normalizeHexColor } from '../../domain/eventTheme';

interface BackdropColorFieldProps {
  id: string;
  label: string;
  helpText: string;
  value: string | null;
  placeholder: string;
  fallbackSwatchColor?: string;
  disabled?: boolean;
  onChange: (nextColor: string | null) => void;
}

/**
 * Reusable hex colour picker with buffered text input and reset-to-auto button
 * for board canvas backdrops (event default & per-board overrides).
 */
export const BackdropColorField: React.FC<BackdropColorFieldProps> = ({
  id,
  label,
  helpText,
  value,
  placeholder,
  fallbackSwatchColor = '#0f172a',
  disabled = false,
  onChange,
}) => {
  const normalizedValue = normalizeHexColor(value);
  const [textDraft, setTextDraft] = useState<string>(normalizedValue ?? '');

  useEffect(() => {
    setTextDraft(normalizedValue ?? '');
  }, [normalizedValue]);

  const commitDraft = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) {
      if (normalizedValue !== null) onChange(null);
      setTextDraft('');
      return;
    }
    const parsed = normalizeHexColor(trimmed);
    if (parsed) {
      if (parsed !== normalizedValue) onChange(parsed);
      setTextDraft(parsed);
    } else {
      // Revert invalid manual hex input on blur/Enter
      setTextDraft(normalizedValue ?? '');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
      <label
        htmlFor={id}
        style={{
          display: 'flex',
          alignItems: 'center',
          fontSize: '0.76rem',
          color: 'var(--text-secondary)',
        }}
      >
        <span>{label}</span>
        <HelpTip label={`About ${label}`} text={helpText} />
      </label>

      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
        <input
          type="color"
          aria-label={`${label} colour swatch`}
          disabled={disabled}
          value={normalizedValue ?? normalizeHexColor(fallbackSwatchColor) ?? '#0f172a'}
          onChange={(e) => {
            const next = normalizeHexColor(e.target.value);
            if (next) {
              setTextDraft(next);
              onChange(next);
            }
          }}
          style={{
            width: '36px',
            height: '34px',
            padding: '2px',
            borderRadius: 'var(--radius-sm)',
            border: '1px solid var(--border-subtle)',
            backgroundColor: 'var(--bg-surface)',
            cursor: disabled ? 'not-allowed' : 'pointer',
            flexShrink: 0,
          }}
        />
        <input
          id={id}
          type="text"
          className="input"
          disabled={disabled}
          placeholder={placeholder}
          value={textDraft}
          onChange={(e) => {
            const next = e.target.value;
            setTextDraft(next);
            const trimmed = next.trim();
            if (!trimmed) {
              if (normalizedValue !== null) onChange(null);
            } else if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) {
              onChange(trimmed.toLowerCase());
            }
          }}
          onBlur={(e) => commitDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              commitDraft(textDraft);
            } else if (e.key === 'Escape') {
              setTextDraft(normalizedValue ?? '');
            }
          }}
        />
        {normalizedValue && (
          <button
            type="button"
            className="btn btn-secondary"
            disabled={disabled}
            onClick={() => {
              setTextDraft('');
              onChange(null);
            }}
            title="Reset to automatic theme default"
            style={{ padding: '0.45rem 0.65rem', fontSize: '0.74rem', flexShrink: 0 }}
          >
            <RotateCcw size={13} />
            <span>Reset</span>
          </button>
        )}
      </div>
    </div>
  );
};
