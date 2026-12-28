import React from 'react';
import { HelpTip } from './HelpTip';

export interface MarkdownHelpTipProps {
  allowImages?: boolean;
  label?: string;
}

/**
 * Rich click-to-toggle Markdown syntax reference tooltip shared across
 * Tile Descriptions, Event Descriptions, and Welcome Announcements.
 */
export const MarkdownHelpTip: React.FC<MarkdownHelpTipProps> = ({
  allowImages = true,
  label = 'Markdown formatting guide',
}) => {
  return (
    <HelpTip
      size="wide"
      label={label}
      content={
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '0.76rem', lineHeight: 1.4 }}>
          <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>
            Supported Markdown
          </div>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'auto 1fr',
              gap: '3px 10px',
              alignItems: 'baseline',
            }}
          >
            <code>**bold**</code>
            <span>
              <strong>bold</strong>
            </span>
            <code>*italic*</code>
            <span>
              <em>italic</em>
            </span>
            <code>~~strike~~</code>
            <span>
              <del>strikethrough</del>
            </span>
            <code>`code`</code>
            <span>inline code</span>
            <code>- item</code>
            <span>bullet list (or <code>1. item</code>)</span>
            <code>[text](url)</code>
            <span>clickable link</span>
            <code>{'<t:unix:R>'}</code>
            <span>Discord timestamp (auto local time — use the Time button)</span>
            {allowImages && (
              <>
                <code>![alt](url)</code>
                <span>inline zoomable image</span>
              </>
            )}
            <code>Enter</code>
            <span>line break (blank line = new paragraph)</span>
          </div>
          {allowImages && (
            <div
              style={{
                borderTop: '1px solid var(--border-subtle)',
                paddingTop: '5px',
                color: 'var(--text-secondary)',
                fontSize: '0.72rem',
              }}
            >
              <strong>Tip:</strong> Direct image URLs work best (e.g. <code>i.postimg.cc/...</code>). Use the{' '}
              <strong>Image</strong> button to paste a Postimg gallery link (<code>postimg.cc/...</code>) — it
              auto-converts to the direct image URL.
            </div>
          )}
        </div>
      }
    />
  );
};
