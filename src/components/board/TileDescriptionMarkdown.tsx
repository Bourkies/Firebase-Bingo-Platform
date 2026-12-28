import React, { useEffect, useMemo, useState } from 'react';
import { ExternalLink, Image as ImageIcon, ZoomIn } from 'lucide-react';
import {
  formatDiscordTimestamp,
  parseTileMarkdown,
  type TileMarkdownInline,
} from '../../utils/tileMarkdown';

export interface TileDescriptionMarkdownProps {
  content: string;
  variant: 'tooltip' | 'modal' | 'preview';
  showImages?: boolean;
  allowImages?: boolean;
  onImageClick?: (url: string, alt: string) => void;
  onImageLoad?: () => void;
  className?: string;
}

interface MarkdownImageProps {
  url: string;
  alt: string;
  variant: 'tooltip' | 'modal' | 'preview';
  showImages: boolean;
  onImageClick?: (url: string, alt: string) => void;
  onImageLoad?: () => void;
}

const MarkdownImage: React.FC<MarkdownImageProps> = ({
  url,
  alt,
  variant,
  showImages,
  onImageClick,
  onImageLoad,
}) => {
  const [failed, setFailed] = useState(false);
  const label = alt.trim() || 'Image attached';

  if (variant === 'tooltip' && !showImages) {
    return (
      <span className="tile-md-image-chip">
        <ImageIcon size={12} aria-hidden="true" />
        <span>{alt.trim() ? `Image: ${alt.trim()} (click tile to view)` : 'Image attached — click tile to view'}</span>
      </span>
    );
  }

  if (failed) {
    return (
      <span className="tile-md-image-chip tile-md-image-chip--error">
        <ImageIcon size={12} aria-hidden="true" />
        <span>Image unavailable: {label}</span>
      </span>
    );
  }

  if (variant === 'tooltip') {
    return (
      <span className="tile-md-tooltip-image-wrap">
        <img
          src={url}
          alt={alt}
          loading="lazy"
          decoding="async"
          className="tile-md-tooltip-image"
          onLoad={() => onImageLoad?.()}
          onError={() => {
            setFailed(true);
            onImageLoad?.();
          }}
        />
      </span>
    );
  }

  return (
    <button
      type="button"
      className="tile-md-image-btn"
      onClick={() => onImageClick?.(url, alt)}
      title="Click to zoom image"
      aria-label={`Zoom image: ${label}`}
    >
      <img
        src={url}
        alt={alt}
        loading="lazy"
        decoding="async"
        className="tile-md-modal-image"
        onLoad={() => onImageLoad?.()}
        onError={() => {
          setFailed(true);
          onImageLoad?.();
        }}
      />
      <span className="tile-md-image-zoom-hint" aria-hidden="true">
        <ZoomIn size={12} />
        <span>Zoom</span>
      </span>
    </button>
  );
};

function hasCloseRelativeTimestamp(
  blocks: ReturnType<typeof parseTileMarkdown>['blocks'],
  nowMs: number
): boolean {
  const checkInlines = (nodes: TileMarkdownInline[]): boolean => {
    for (const node of nodes) {
      if (node.type === 'timestamp' && node.style === 'R') {
        if (Math.abs(node.unixSeconds * 1000 - nowMs) <= 120_000) return true;
      } else if (
        node.type === 'bold' ||
        node.type === 'italic' ||
        node.type === 'strike' ||
        node.type === 'link'
      ) {
        if (checkInlines(node.children)) return true;
      }
    }
    return false;
  };
  for (const b of blocks) {
    if (b.type === 'paragraph') {
      if (checkInlines(b.inlines)) return true;
    } else {
      for (const item of b.items) {
        if (checkInlines(item)) return true;
      }
    }
  }
  return false;
}

function renderInlines(
  nodes: TileMarkdownInline[],
  opts: {
    variant: 'tooltip' | 'modal' | 'preview';
    showImages: boolean;
    allowImages: boolean;
    nowMs: number;
    onImageClick?: (url: string, alt: string) => void;
    onImageLoad?: () => void;
  },
  keyPrefix: string
): React.ReactNode[] {
  return nodes.map((node, idx) => {
    const key = `${keyPrefix}-${idx}`;
    switch (node.type) {
      case 'text':
        return <React.Fragment key={key}>{node.value}</React.Fragment>;
      case 'break':
        return <br key={key} />;
      case 'bold':
        return (
          <strong key={key}>
            {renderInlines(node.children, opts, key)}
          </strong>
        );
      case 'italic':
        return (
          <em key={key}>
            {renderInlines(node.children, opts, key)}
          </em>
        );
      case 'strike':
        return (
          <del key={key}>
            {renderInlines(node.children, opts, key)}
          </del>
        );
      case 'code':
        return (
          <code key={key} className="tile-md-code">
            {node.value}
          </code>
        );
      case 'timestamp': {
        const formatted = formatDiscordTimestamp(node.unixSeconds, node.style, opts.nowMs);
        return (
          <time
            key={key}
            dateTime={formatted.iso}
            title={formatted.fullTitle}
            className="tile-md-timestamp"
          >
            {formatted.text}
          </time>
        );
      }
      case 'link':
        if (opts.variant === 'tooltip') {
          return (
            <span key={key} className="tile-md-link-preview">
              {renderInlines(node.children, opts, key)}
            </span>
          );
        }
        return (
          <a
            key={key}
            href={node.url}
            target="_blank"
            rel="noopener noreferrer"
            className="tile-md-link"
          >
            {renderInlines(node.children, opts, key)}
            <ExternalLink size={12} className="tile-md-link-icon" aria-hidden="true" />
          </a>
        );
      case 'image':
        if (!opts.allowImages) {
          const fallbackText = node.alt.trim() || 'View image';
          if (opts.variant === 'tooltip') {
            return (
              <span key={key} className="tile-md-link-preview">
                {fallbackText}
              </span>
            );
          }
          return (
            <a
              key={key}
              href={node.url}
              target="_blank"
              rel="noopener noreferrer"
              className="tile-md-link"
            >
              <span>{fallbackText}</span>
              <ExternalLink size={12} className="tile-md-link-icon" aria-hidden="true" />
            </a>
          );
        }
        return (
          <MarkdownImage
            key={`${key}-${node.url}`}
            url={node.url}
            alt={node.alt}
            variant={opts.variant}
            showImages={opts.showImages}
            onImageClick={opts.onImageClick}
            onImageLoad={opts.onImageLoad}
          />
        );
    }
  });
}

/**
 * Safely renders Markdown tile descriptions strictly as React elements (never dangerouslySetInnerHTML).
 */
export const TileDescriptionMarkdown: React.FC<TileDescriptionMarkdownProps> = ({
  content,
  variant,
  showImages = true,
  allowImages = true,
  onImageClick,
  onImageLoad,
  className,
}) => {
  const parsed = useMemo(() => parseTileMarkdown(content), [content]);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const hasCloseRelative = useMemo(
    () =>
      parsed.hasRelativeTimestamps
        ? hasCloseRelativeTimestamp(parsed.blocks, nowMs)
        : false,
    [parsed, nowMs]
  );

  useEffect(() => {
    if (!parsed.hasRelativeTimestamps) return;
    const intervalMs = hasCloseRelative ? 1000 : 15_000;
    const timer = window.setInterval(() => setNowMs(Date.now()), intervalMs);
    return () => window.clearInterval(timer);
  }, [parsed.hasRelativeTimestamps, hasCloseRelative]);

  if (parsed.blocks.length === 0) {
    return null;
  }

  const inlineOpts = { variant, showImages, allowImages, nowMs, onImageClick, onImageLoad };

  return (
    <div className={`tile-md tile-md--${variant}${className ? ` ${className}` : ''}`}>
      {parsed.blocks.map((block, bIdx) => {
        const key = `b-${bIdx}`;
        if (block.type === 'paragraph') {
          return (
            <p key={key} className="tile-md-p">
              {renderInlines(block.inlines, inlineOpts, key)}
            </p>
          );
        }
        if (block.type === 'unordered_list') {
          return (
            <ul key={key} className="tile-md-list">
              {block.items.map((item, iIdx) => (
                <li key={`${key}-i-${iIdx}`}>
                  {renderInlines(item, inlineOpts, `${key}-i-${iIdx}`)}
                </li>
              ))}
            </ul>
          );
        }
        return (
          <ol key={key} className="tile-md-list tile-md-list--ordered">
            {block.items.map((item, iIdx) => (
              <li key={`${key}-i-${iIdx}`}>
                {renderInlines(item, inlineOpts, `${key}-i-${iIdx}`)}
              </li>
            ))}
          </ol>
        );
      })}
    </div>
  );
};
