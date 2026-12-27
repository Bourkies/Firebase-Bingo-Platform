import React, { useEffect, useState } from 'react';
import { ExternalLink, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import { ModalDialog } from './ModalDialog';

export interface ImageLightboxModalProps {
  imageUrl: string | null;
  alt?: string;
  title?: string;
  maxWidth?: string;
  onClose: () => void;
}

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 3;
const ZOOM_STEP = 0.25;

/**
 * Shared zoomable image lightbox built on the native `<dialog>`-backed `ModalDialog`.
 * Resets zoom back to 100% whenever a new image is opened.
 */
export const ImageLightboxModal: React.FC<ImageLightboxModalProps> = ({
  imageUrl,
  alt,
  title,
  maxWidth = '900px',
  onClose,
}) => {
  const [zoom, setZoom] = useState(1);

  useEffect(() => {
    setZoom(1);
  }, [imageUrl]);

  const resolvedTitle = title?.trim() || alt?.trim() || 'Image Preview';
  const resolvedAlt = alt?.trim() || resolvedTitle;

  return (
    <ModalDialog
      isOpen={Boolean(imageUrl)}
      onClose={onClose}
      maxWidth={maxWidth}
      title={resolvedTitle}
    >
      {imageUrl && (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '0.75rem',
            alignItems: 'center',
          }}
        >
          <div
            style={{
              display: 'flex',
              gap: '8px',
              alignItems: 'center',
              flexWrap: 'wrap',
              justifyContent: 'center',
            }}
          >
            <button
              type="button"
              className="btn btn-secondary"
              aria-label="Zoom in"
              onClick={() => setZoom((z) => Math.min(MAX_ZOOM, z + ZOOM_STEP))}
            >
              <ZoomIn size={15} />
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              aria-label="Zoom out"
              onClick={() => setZoom((z) => Math.max(MIN_ZOOM, z - ZOOM_STEP))}
            >
              <ZoomOut size={15} />
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              aria-label="Reset zoom"
              onClick={() => setZoom(1)}
            >
              <RotateCcw size={15} />
            </button>
            <span
              style={{
                fontSize: '0.85rem',
                minWidth: '46px',
                textAlign: 'center',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {Math.round(zoom * 100)}%
            </span>
            <a
              href={imageUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-secondary"
            >
              <ExternalLink size={14} />
              <span>Open Original</span>
            </a>
          </div>
          <div style={{ overflow: 'auto', maxHeight: '70vh', maxWidth: '100%' }}>
            <img
              src={imageUrl}
              alt={resolvedAlt}
              style={{
                transform: `scale(${zoom})`,
                transformOrigin: 'top center',
                maxWidth: '100%',
                maxHeight: '65vh',
                borderRadius: '8px',
                display: 'block',
              }}
            />
          </div>
        </div>
      )}
    </ModalDialog>
  );
};
