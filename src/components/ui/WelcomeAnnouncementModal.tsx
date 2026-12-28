import React, { useState } from 'react';
import { Megaphone } from 'lucide-react';
import { ModalDialog } from './ModalDialog';
import { ImageLightboxModal } from './ImageLightboxModal';
import { TileDescriptionMarkdown } from '../board/TileDescriptionMarkdown';

export interface WelcomeAnnouncementModalProps {
  isOpen: boolean;
  onClose: () => void;
  eventTitle: string;
  message: string;
}

/**
 * Full-Markdown Welcome Announcement modal shown on first visit to an active event
 * (and automatically re-shown when an admin updates the announcement mid-event).
 */
export const WelcomeAnnouncementModal: React.FC<WelcomeAnnouncementModalProps> = ({
  isOpen,
  onClose,
  eventTitle,
  message,
}) => {
  const [lightbox, setLightbox] = useState<{ url: string; alt: string } | null>(null);

  return (
    <>
      <ModalDialog
        isOpen={isOpen}
        onClose={onClose}
        maxWidth="620px"
        title={
          <>
            <Megaphone size={20} color="var(--accent-primary)" />
            <span>{eventTitle} — Announcement</span>
          </>
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
          <TileDescriptionMarkdown
            content={message}
            variant="modal"
            allowImages
            onImageClick={(url, alt) => setLightbox({ url, alt })}
          />

          <div
            style={{
              display: 'flex',
              justifyContent: 'flex-end',
              paddingTop: '0.65rem',
              borderTop: '1px solid var(--border-subtle)',
            }}
          >
            <button type="button" className="btn btn-primary" onClick={onClose}>
              Got it
            </button>
          </div>
        </div>
      </ModalDialog>

      <ImageLightboxModal
        imageUrl={lightbox?.url ?? null}
        alt={lightbox?.alt}
        maxWidth="920px"
        onClose={() => setLightbox(null)}
      />
    </>
  );
};
