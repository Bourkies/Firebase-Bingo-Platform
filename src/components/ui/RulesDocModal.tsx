import React from 'react';
import { BookOpen, ExternalLink, AlertCircle } from 'lucide-react';
import { ModalDialog } from './ModalDialog';
import { resolveRulesEmbed } from '../../utils/rulesEmbed';

export interface RulesDocModalProps {
  isOpen: boolean;
  onClose: () => void;
  rulesUrl: string | null | undefined;
  title?: string;
}

/**
 * Large read-only embedded rules document viewer modal.
 * Auto-normalizes Google Docs, Sheets, Slides, and Drive file links into clean `/preview` embeds.
 */
export const RulesDocModal: React.FC<RulesDocModalProps> = ({
  isOpen,
  onClose,
  rulesUrl,
  title = 'Event Rules',
}) => {
  const embed = resolveRulesEmbed(rulesUrl);

  return (
    <ModalDialog
      isOpen={isOpen}
      onClose={onClose}
      maxWidth="1100px"
      title={
        <>
          <BookOpen size={20} color="var(--accent-primary)" />
          <span>{title}</span>
        </>
      }
      subtitle={
        embed ? (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.75rem',
              flexWrap: 'wrap',
              marginTop: '0.2rem',
            }}
          >
            <span>
              Not loading? Ensure the document is shared as &lsquo;Anyone with the link can view&rsquo; or use Open in New Tab.
            </span>
            <a
              href={embed.openUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-secondary"
              style={{ padding: '4px 10px', fontSize: '0.78rem' }}
            >
              <ExternalLink size={14} />
              <span>Open in New Tab</span>
            </a>
          </div>
        ) : undefined
      }
    >
      {embed ? (
        <iframe
          src={embed.embedUrl}
          title={title}
          referrerPolicy="no-referrer"
          style={{
            width: '100%',
            height: 'min(74dvh, 760px)',
            border: '1px solid var(--border-subtle)',
            borderRadius: 'var(--radius-sm)',
            backgroundColor: '#ffffff',
            display: 'block',
          }}
        />
      ) : (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            padding: '1rem',
            borderRadius: 'var(--radius-sm)',
            backgroundColor: 'rgba(239, 68, 68, 0.12)',
            border: '1px solid rgba(239, 68, 68, 0.35)',
            color: '#fca5a5',
            fontSize: '0.88rem',
          }}
        >
          <AlertCircle size={18} />
          <span>The configured rules URL is invalid or must start with http:// or https://.</span>
        </div>
      )}
    </ModalDialog>
  );
};
