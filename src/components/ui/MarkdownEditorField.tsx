import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Check, Clock, Copy, Edit3, Eye, ImagePlus, Link2, Loader2 } from 'lucide-react';
import { AutoGrowTextarea } from './AutoGrowTextarea';
import { ImageLightboxModal } from './ImageLightboxModal';
import { MarkdownHelpTip } from './MarkdownHelpTip';
import { TileDescriptionMarkdown } from '../board/TileDescriptionMarkdown';
import {
  DISCORD_TIMESTAMP_STYLES,
  buildDiscordTimestampTag,
  formatDiscordTimestamp,
  fromLocalDateTimeInputValue,
  sanitizeMarkdownUrl,
  toLocalDateTimeInputValue,
  type DiscordTimestampStyle,
} from '../../utils/tileMarkdown';
import { usePostimgResolver } from '../../features/setup/usePostimgResolver';

export interface MarkdownEditorFieldProps {
  id?: string;
  label: React.ReactNode;
  value: string;
  onChange: (nextValue: string) => void;
  disabled?: boolean;
  placeholder?: string;
  rows?: number;
  maxLength?: number;
  showCharCount?: boolean;
  allowImages?: boolean;
  resolverKey?: string;
  extraToolbarAction?: React.ReactNode;
  emptyPreviewText?: string;
}

/**
 * Reusable Markdown text field with Edit/Preview tabs, Link & optional Image
 * insertion (with Postimg auto-resolution), lightbox preview, and shared help tip.
 */
export const MarkdownEditorField: React.FC<MarkdownEditorFieldProps> = ({
  id,
  label,
  value,
  onChange,
  disabled = false,
  placeholder = 'Supports Markdown formatting and line breaks...',
  rows = 3,
  maxLength,
  showCharCount = false,
  allowImages = true,
  resolverKey = 'markdown_editor',
  extraToolbarAction,
  emptyPreviewText = 'Nothing entered yet.',
}) => {
  const [mode, setMode] = useState<'edit' | 'preview'>('edit');
  const [insertPanel, setInsertPanel] = useState<'none' | 'link' | 'image' | 'timestamp'>('none');
  const [linkTextInput, setLinkTextInput] = useState('');
  const [linkUrlInput, setLinkUrlInput] = useState('');
  const [imageAltInput, setImageAltInput] = useState('');
  const [imageUrlInput, setImageUrlInput] = useState('');
  const [tsDateTimeInput, setTsDateTimeInput] = useState<string>(() => {
    const d = new Date();
    d.setMinutes(0, 0, 0);
    d.setHours(d.getHours() + 1);
    return toLocalDateTimeInputValue(d);
  });
  const [tsStyle, setTsStyle] = useState<DiscordTimestampStyle>('R');
  const [tsCopied, setTsCopied] = useState(false);
  const [insertError, setInsertError] = useState<string | null>(null);
  const [isResolvingImage, setIsResolvingImage] = useState(false);
  const [previewLightbox, setPreviewLightbox] = useState<{ url: string; alt: string } | null>(null);
  const tsInputId = useId();
  const tsStyleId = useId();

  const tsUnixSeconds = useMemo(
    () => fromLocalDateTimeInputValue(tsDateTimeInput),
    [tsDateTimeInput]
  );
  const tsNowMs = useMemo(() => Date.now(), [insertPanel, tsDateTimeInput, tsStyle]);
  const tsPreview = useMemo(
    () =>
      tsUnixSeconds !== null
        ? formatDiscordTimestamp(tsUnixSeconds, tsStyle, tsNowMs)
        : null,
    [tsUnixSeconds, tsStyle, tsNowMs]
  );
  const tsTag = useMemo(
    () => (tsUnixSeconds !== null ? buildDiscordTimestampTag(tsUnixSeconds, tsStyle) : null),
    [tsUnixSeconds, tsStyle]
  );

  const selectionRef = useRef<{ start: number; end: number } | null>(null);
  const valueRef = useRef(value);
  valueRef.current = value;
  const disabledRef = useRef(disabled);
  disabledRef.current = disabled;
  const insertPanelRef = useRef(insertPanel);
  insertPanelRef.current = insertPanel;
  const resolverKeyRef = useRef(resolverKey);
  resolverKeyRef.current = resolverKey;

  const insertImageResolver = usePostimgResolver(resolverKey);

  useEffect(() => {
    setInsertPanel('none');
    setInsertError(null);
    setIsResolvingImage(false);
    insertImageResolver.cancelField('mdImage');
    selectionRef.current = null;
  }, [resolverKey, insertImageResolver.cancelField]);

  const insertSnippet = (snippet: string, prependNewline = false) => {
    if (disabledRef.current) return;
    const current = valueRef.current || '';
    const sel = selectionRef.current;
    let next: string;
    if (sel && sel.start >= 0 && sel.end <= current.length) {
      const before = current.slice(0, sel.start);
      const after = current.slice(sel.end);
      const prefix = prependNewline && before.length > 0 && !before.endsWith('\n') ? '\n' : '';
      const suffix = prependNewline && after.length > 0 && !after.startsWith('\n') ? '\n' : '';
      next = `${before}${prefix}${snippet}${suffix}${after}`;
    } else {
      const sep =
        current.length === 0 ? '' : prependNewline ? (current.endsWith('\n') ? '' : '\n') : ' ';
      next = `${current}${sep}${snippet}`;
    }
    if (maxLength !== undefined && next.length > maxLength) {
      setInsertError(`Cannot insert: exceeds ${maxLength.toLocaleString()} character limit.`);
      return;
    }
    onChange(next);
    selectionRef.current = null;
  };

  const handleInsertLink = () => {
    setInsertError(null);
    const sanitized = sanitizeMarkdownUrl(linkUrlInput);
    if (!sanitized) {
      setInsertError('Enter a valid http:// or https:// URL.');
      return;
    }
    const labelText = linkTextInput.trim() || sanitized;
    insertSnippet(`[${labelText}](${sanitized})`);
    setLinkTextInput('');
    setLinkUrlInput('');
    setInsertPanel('none');
    setMode('edit');
  };

  const handleInsertImage = () => {
    setInsertError(null);
    if (disabledRef.current) return;

    const rawUrl = imageUrlInput.trim();
    const initialSanitized = sanitizeMarkdownUrl(rawUrl);
    if (!initialSanitized) {
      setInsertError('Enter a valid http:// or https:// image URL.');
      return;
    }

    const activeKey = resolverKeyRef.current;
    const alt = imageAltInput.trim() || 'Reference image';

    insertImageResolver.resolveOneShot('mdImage', initialSanitized, {
      onStart: () => setIsResolvingImage(true),
      onResolved: (res) => {
        if (
          resolverKeyRef.current !== activeKey ||
          disabledRef.current ||
          insertPanelRef.current !== 'image'
        ) {
          return;
        }
        let finalUrl = initialSanitized;
        if (res.resolvedUrl) {
          finalUrl = sanitizeMarkdownUrl(res.resolvedUrl) ?? initialSanitized;
        } else if (res.error) {
          setInsertError(res.error);
          return;
        }
        insertSnippet(`![${alt}](${finalUrl})`, true);
        setImageAltInput('');
        setImageUrlInput('');
        setInsertPanel('none');
        setMode('edit');
      },
      onSettled: () => setIsResolvingImage(false),
    });
  };

  const handleInsertTimestamp = () => {
    setInsertError(null);
    if (!tsTag) {
      setInsertError('Pick a valid date and time.');
      return;
    }
    insertSnippet(tsTag);
    setInsertPanel('none');
    setMode('edit');
  };

  const handleCopyTimestampTag = async () => {
    if (!tsTag) return;
    try {
      await navigator.clipboard.writeText(tsTag);
      setTsCopied(true);
      window.setTimeout(() => setTsCopied(false), 1800);
    } catch {
      // Ignore clipboard failure in unsupported contexts
    }
  };

  const applyTimestampPreset = (offsetHours: number) => {
    const d = new Date(Date.now() + offsetHours * 3_600_000);
    setTsDateTimeInput(toLocalDateTimeInputValue(d));
    setInsertError(null);
  };

  const countId = id && showCharCount && maxLength !== undefined ? `${id}-count` : undefined;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', minWidth: 0 }}>
          <label
            htmlFor={id}
            style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', fontWeight: 500 }}
          >
            {label}
          </label>
          <MarkdownHelpTip allowImages={allowImages} />
        </div>

        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap' }}>
          {extraToolbarAction}
          <button
            type="button"
            className={`btn ${mode === 'edit' ? 'btn-primary' : 'btn-secondary'}`}
            style={{ padding: '2px 7px', fontSize: '0.7rem' }}
            onClick={() => setMode('edit')}
          >
            <Edit3 size={11} />
            <span>Edit</span>
          </button>
          <button
            type="button"
            className={`btn ${mode === 'preview' ? 'btn-primary' : 'btn-secondary'}`}
            style={{ padding: '2px 7px', fontSize: '0.7rem' }}
            onClick={() => setMode('preview')}
          >
            <Eye size={11} />
            <span>Preview</span>
          </button>
          {!disabled && (
            <>
              <button
                type="button"
                className={`btn ${insertPanel === 'link' ? 'btn-primary' : 'btn-secondary'}`}
                style={{ padding: '2px 7px', fontSize: '0.7rem' }}
                onClick={() => {
                  setInsertError(null);
                  setIsResolvingImage(false);
                  insertImageResolver.cancelField('mdImage');
                  setInsertPanel((p) => (p === 'link' ? 'none' : 'link'));
                }}
              >
                <Link2 size={11} />
                <span>Link</span>
              </button>
              {allowImages && (
                <button
                  type="button"
                  className={`btn ${insertPanel === 'image' ? 'btn-primary' : 'btn-secondary'}`}
                  style={{ padding: '2px 7px', fontSize: '0.7rem' }}
                  onClick={() => {
                    setInsertError(null);
                    setIsResolvingImage(false);
                    insertImageResolver.cancelField('mdImage');
                    setInsertPanel((p) => (p === 'image' ? 'none' : 'image'));
                  }}
                >
                  <ImagePlus size={11} />
                  <span>Image</span>
                </button>
              )}
              <button
                type="button"
                className={`btn ${insertPanel === 'timestamp' ? 'btn-primary' : 'btn-secondary'}`}
                style={{ padding: '2px 7px', fontSize: '0.7rem' }}
                title="Insert a Discord timestamp (<t:unix:R>) that auto-converts to each viewer's local time"
                onClick={() => {
                  setInsertError(null);
                  setIsResolvingImage(false);
                  setTsCopied(false);
                  insertImageResolver.cancelField('mdImage');
                  setInsertPanel((p) => (p === 'timestamp' ? 'none' : 'timestamp'));
                }}
              >
                <Clock size={11} />
                <span>Time</span>
              </button>
            </>
          )}
        </div>
      </div>

      {!disabled && insertPanel === 'link' && (
        <div
          style={{
            padding: '8px',
            borderRadius: '6px',
            backgroundColor: 'var(--bg-surface-elevated)',
            border: '1px solid var(--border-subtle)',
            display: 'flex',
            flexDirection: 'column',
            gap: '6px',
          }}
        >
          <input
            type="text"
            className="input"
            placeholder="Link text (e.g. OSRS Wiki guide)"
            value={linkTextInput}
            onChange={(e) => setLinkTextInput(e.target.value)}
          />
          <input
            type="url"
            className="input"
            placeholder="https://..."
            value={linkUrlInput}
            onChange={(e) => setLinkUrlInput(e.target.value)}
          />
          {insertError && (
            <div style={{ fontSize: '0.72rem', color: 'var(--danger)' }}>{insertError}</div>
          )}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '6px' }}>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ padding: '3px 8px', fontSize: '0.72rem' }}
              onClick={() => {
                setInsertPanel('none');
                setInsertError(null);
              }}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary"
              style={{ padding: '3px 8px', fontSize: '0.72rem' }}
              onClick={handleInsertLink}
            >
              Insert Link
            </button>
          </div>
        </div>
      )}

      {!disabled && allowImages && insertPanel === 'image' && (
        <div
          style={{
            padding: '8px',
            borderRadius: '6px',
            backgroundColor: 'var(--bg-surface-elevated)',
            border: '1px solid var(--border-subtle)',
            display: 'flex',
            flexDirection: 'column',
            gap: '6px',
          }}
        >
          <input
            type="text"
            className="input"
            placeholder="Alt label (e.g. Drop table reference)"
            value={imageAltInput}
            onChange={(e) => setImageAltInput(e.target.value)}
          />
          <input
            type="url"
            className="input"
            placeholder="https://... (Postimg links auto-resolve)"
            value={imageUrlInput}
            onChange={(e) => {
              const nextVal = e.target.value;
              setImageUrlInput(nextVal);
              setIsResolvingImage(false);
              insertImageResolver.markFieldInput('mdImage', nextVal);
            }}
          />
          {insertError && (
            <div style={{ fontSize: '0.72rem', color: 'var(--danger)' }}>{insertError}</div>
          )}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '6px' }}>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ padding: '3px 8px', fontSize: '0.72rem' }}
              onClick={() => {
                setIsResolvingImage(false);
                insertImageResolver.cancelField('mdImage');
                setInsertPanel('none');
                setInsertError(null);
              }}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={isResolvingImage}
              style={{ padding: '3px 8px', fontSize: '0.72rem' }}
              onClick={handleInsertImage}
            >
              {isResolvingImage && <Loader2 size={12} className="spin-icon" />}
              <span>{isResolvingImage ? 'Resolving...' : 'Insert Image'}</span>
            </button>
          </div>
        </div>
      )}

      {!disabled && insertPanel === 'timestamp' && (
        <div
          style={{
            padding: '10px',
            borderRadius: '6px',
            backgroundColor: 'var(--bg-surface-elevated)',
            border: '1px solid var(--border-subtle)',
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px', flexWrap: 'wrap' }}>
              <label htmlFor={tsInputId} style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
                Date &amp; Time (your local time)
              </label>
              <div style={{ display: 'inline-flex', gap: '4px' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ padding: '1px 6px', fontSize: '0.68rem' }}
                  onClick={() => applyTimestampPreset(0)}
                >
                  Now
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ padding: '1px 6px', fontSize: '0.68rem' }}
                  onClick={() => applyTimestampPreset(1)}
                >
                  +1h
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ padding: '1px 6px', fontSize: '0.68rem' }}
                  onClick={() => applyTimestampPreset(24)}
                >
                  +24h
                </button>
              </div>
            </div>
            <input
              id={tsInputId}
              type="datetime-local"
              className="input"
              value={tsDateTimeInput}
              onChange={(e) => {
                setTsDateTimeInput(e.target.value);
                setInsertError(null);
              }}
            />
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <label htmlFor={tsStyleId} style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
              Display Format
            </label>
            <select
              id={tsStyleId}
              className="input"
              value={tsStyle}
              onChange={(e) => setTsStyle(e.target.value as DiscordTimestampStyle)}
            >
              {DISCORD_TIMESTAMP_STYLES.map((opt) => {
                const sample =
                  tsUnixSeconds !== null
                    ? formatDiscordTimestamp(tsUnixSeconds, opt.code, tsNowMs).text
                    : '';
                return (
                  <option key={opt.code} value={opt.code}>
                    {opt.label}
                    {sample ? ` — ${sample}` : ''}
                  </option>
                );
              })}
            </select>
          </div>

          {tsPreview && tsTag && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '6px',
                padding: '6px 8px',
                borderRadius: '6px',
                backgroundColor: 'var(--bg-surface)',
                border: '1px solid var(--border-subtle)',
                fontSize: '0.75rem',
              }}
            >
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                <time dateTime={tsPreview.iso} title={tsPreview.fullTitle} className="tile-md-timestamp">
                  {tsPreview.text}
                </time>
                <code style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>{tsTag}</code>
              </div>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ padding: '2px 7px', fontSize: '0.68rem' }}
                onClick={() => void handleCopyTimestampTag()}
              >
                {tsCopied ? <Check size={11} /> : <Copy size={11} />}
                <span>{tsCopied ? 'Copied' : 'Copy Tag'}</span>
              </button>
            </div>
          )}

          {insertError && (
            <div style={{ fontSize: '0.72rem', color: 'var(--danger)' }}>{insertError}</div>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '6px' }}>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ padding: '3px 8px', fontSize: '0.72rem' }}
              onClick={() => {
                setInsertPanel('none');
                setInsertError(null);
              }}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={!tsTag}
              style={{ padding: '3px 8px', fontSize: '0.72rem' }}
              onClick={handleInsertTimestamp}
            >
              Insert Timestamp
            </button>
          </div>
        </div>
      )}

      {mode === 'edit' ? (
        <AutoGrowTextarea
          id={id}
          rows={rows}
          maxLength={maxLength}
          disabled={disabled}
          aria-describedby={countId}
          placeholder={placeholder}
          value={value}
          onSelect={(e) => {
            const target = e.currentTarget;
            selectionRef.current = {
              start: target.selectionStart,
              end: target.selectionEnd,
            };
          }}
          onChange={(e) => {
            selectionRef.current = {
              start: e.target.selectionStart,
              end: e.target.selectionEnd,
            };
            onChange(e.target.value);
          }}
        />
      ) : (
        <div
          style={{
            minHeight: '76px',
            padding: '8px 10px',
            borderRadius: 'var(--radius-sm)',
            border: '1px solid var(--border-subtle)',
            backgroundColor: 'var(--bg-surface-elevated)',
          }}
        >
          {value.trim() ? (
            <TileDescriptionMarkdown
              content={value}
              variant="preview"
              allowImages={allowImages}
              onImageClick={(url, alt) => setPreviewLightbox({ url, alt })}
            />
          ) : (
            <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
              {emptyPreviewText}
            </span>
          )}
        </div>
      )}

      {showCharCount && maxLength !== undefined && (
        <div
          id={countId}
          style={{
            fontSize: '0.72rem',
            color: 'var(--text-muted)',
            textAlign: 'right',
          }}
        >
          {value.length.toLocaleString()} / {maxLength.toLocaleString()}
        </div>
      )}

      {allowImages && (
        <ImageLightboxModal
          imageUrl={previewLightbox?.url ?? null}
          alt={previewLightbox?.alt}
          onClose={() => setPreviewLightbox(null)}
        />
      )}
    </div>
  );
};
