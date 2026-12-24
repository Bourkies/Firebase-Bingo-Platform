import React, { useMemo, useState } from 'react';
import { Sparkles, Download, Upload, AlertTriangle, X, CheckCircle2 } from 'lucide-react';
import {
  classifyImportPayload,
  orderImportItems,
  type BoardImportWarning,
  type ClassifiedImportItem,
} from '../../domain/boardEditor';

interface ImportExportTabProps {
  isReadOnly: boolean;
  isImporting: boolean;
  importWarnings: BoardImportWarning[];
  onLoadStarterTemplate: () => void;
  onExportBoard: () => void;
  onImportUnified: (items: Array<{ name: string; rawInput: string }>) => Promise<boolean>;
  onFileError: (fileName: string) => void;
}

const readFileAsText = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('File read error'));
    reader.readAsText(file);
  });

export const ImportExportTab: React.FC<ImportExportTabProps> = ({
  isReadOnly,
  isImporting,
  importWarnings,
  onLoadStarterTemplate,
  onExportBoard,
  onImportUnified,
  onFileError,
}) => {
  const [queuedFiles, setQueuedFiles] = useState<ClassifiedImportItem[]>([]);
  const [pasteText, setPasteText] = useState('');

  const pastePreview = useMemo(() => {
    if (!pasteText.trim()) return null;
    return classifyImportPayload(pasteText, 'Pasted Input');
  }, [pasteText]);

  const orderedQueue = useMemo(() => orderImportItems(queuedFiles), [queuedFiles]);

  const allPending = useMemo(() => {
    const items = [...orderedQueue];
    if (pastePreview) items.push(pastePreview);
    return orderImportItems(items);
  }, [orderedQueue, pastePreview]);

  const hasInvalidItem = allPending.some((item) => item.kind === 'unknown');

  const handleFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    const loaded: ClassifiedImportItem[] = [];
    for (const file of files) {
      try {
        const text = await readFileAsText(file);
        loaded.push(classifyImportPayload(text, file.name));
      } catch {
        onFileError(file.name);
      }
    }

    if (loaded.length === 0) return;
    setQueuedFiles((prev) => {
      const byName = new Map(prev.map((item) => [item.name, item]));
      for (const item of loaded) {
        byName.set(item.name, item);
      }
      return Array.from(byName.values());
    });
  };

  const handleRemoveQueuedFile = (name: string) => {
    setQueuedFiles((prev) => prev.filter((item) => item.name !== name));
  };

  const handleImportClick = async () => {
    const payload = allPending.map((item) => ({
      name: item.name,
      rawInput: item.rawInput,
    }));
    const ok = await onImportUnified(payload);
    if (ok) {
      setQueuedFiles([]);
      setPasteText('');
    }
  };

  const buttonLabel = isImporting
    ? 'Importing & Saving...'
    : allPending.length > 1
      ? `Import & Save (${allPending.length} items)`
      : 'Import & Save';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div className="card">
        <h2 style={{ fontSize: '1.05rem', marginBottom: '0.35rem' }}>
          Unified Import / Export
        </h2>
        <p style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', marginBottom: '0.75rem' }}>
          Drop or paste any combination of <strong>2.0 Board JSON</strong>,{' '}
          <strong>Legacy 1.0 Config JSON</strong>, <strong>Legacy 1.0 Tiles CSV</strong>, and{' '}
          <strong>Legacy 1.0 Submissions CSV / JSON</strong>. Files are auto-detected and always
          applied in order: <strong>Config → Tiles → Submissions</strong>. Importing tiles after
          existing submissions automatically recalculates team scores.
        </p>

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '0.75rem' }}>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={isReadOnly}
            onClick={onLoadStarterTemplate}
          >
            <Sparkles size={14} />
            <span>Load 6-Tile Starter</span>
          </button>
          <button type="button" className="btn btn-primary" onClick={onExportBoard}>
            <Download size={14} />
            <span>Export 2.0 JSON</span>
          </button>
        </div>

        <input
          type="file"
          accept=".json,.csv"
          multiple
          disabled={isReadOnly || isImporting}
          style={{ marginBottom: '8px', fontSize: '0.8rem' }}
          onChange={(e) => void handleFilesSelected(e)}
        />

        {allPending.length > 0 && (
          <div
            style={{
              marginBottom: '8px',
              display: 'flex',
              flexDirection: 'column',
              gap: '5px',
            }}
          >
            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 600 }}>
              Execution Order ({allPending.length}):
            </div>
            {allPending.map((item, idx) => {
              const isError = item.kind === 'unknown';
              const isPasted = item.name === 'Pasted Input';
              return (
                <div
                  key={`${item.name}_${idx}`}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '8px',
                    padding: '6px 8px',
                    borderRadius: '6px',
                    fontSize: '0.75rem',
                    border: `1px solid ${
                      isError ? 'rgba(239, 68, 68, 0.5)' : 'rgba(16, 185, 129, 0.35)'
                    }`,
                    backgroundColor: isError
                      ? 'rgba(239, 68, 68, 0.1)'
                      : 'rgba(16, 185, 129, 0.08)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0 }}>
                    <span
                      style={{
                        fontWeight: 700,
                        fontSize: '0.7rem',
                        width: '18px',
                        height: '18px',
                        borderRadius: '50%',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                        backgroundColor: isError ? '#ef4444' : '#10b981',
                        color: '#fff',
                      }}
                    >
                      {idx + 1}
                    </span>
                    {isError ? (
                      <AlertTriangle size={13} color="#ef4444" style={{ flexShrink: 0 }} />
                    ) : (
                      <CheckCircle2 size={13} color="#10b981" style={{ flexShrink: 0 }} />
                    )}
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 600, color: isError ? '#f87171' : 'var(--text-primary)' }}>
                        {item.label}{' '}
                        {item.detail && (
                          <span style={{ fontWeight: 400, color: 'var(--text-muted)' }}>
                            ({item.detail})
                          </span>
                        )}
                      </div>
                      <div
                        style={{
                          fontSize: '0.7rem',
                          color: isError ? '#fca5a5' : 'var(--text-secondary)',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {isError ? item.error : item.name}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label={`Remove ${item.name}`}
                    className="btn btn-ghost"
                    style={{ padding: '2px 4px', flexShrink: 0 }}
                    disabled={isImporting}
                    onClick={() =>
                      isPasted ? setPasteText('') : handleRemoveQueuedFile(item.name)
                    }
                  >
                    <X size={13} />
                  </button>
                </div>
              );
            })}
          </div>
        )}

        <textarea
          className="input"
          rows={4}
          disabled={isReadOnly || isImporting}
          placeholder="Or paste any 2.0 JSON, Legacy 1.0 config JSON, tiles CSV, or submissions CSV / JSON..."
          value={pasteText}
          onChange={(e) => setPasteText(e.target.value)}
          style={{ marginBottom: '8px', fontFamily: 'var(--font-mono)', fontSize: '0.75rem' }}
        />

        <button
          type="button"
          className="btn btn-primary"
          style={{ width: '100%' }}
          disabled={isReadOnly || isImporting || allPending.length === 0 || hasInvalidItem}
          onClick={() => void handleImportClick()}
        >
          <Upload size={14} />
          <span>{buttonLabel}</span>
        </button>

        {importWarnings.length > 0 && (
          <div
            style={{
              marginTop: '0.75rem',
              padding: '8px 10px',
              borderRadius: '6px',
              border: '1px solid rgba(245, 158, 11, 0.5)',
              backgroundColor: 'rgba(245, 158, 11, 0.1)',
              display: 'flex',
              flexDirection: 'column',
              gap: '4px',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                fontSize: '0.78rem',
                fontWeight: 600,
                color: '#f59e0b',
              }}
            >
              <AlertTriangle size={14} />
              <span>Import Prerequisite Warnings ({importWarnings.length})</span>
            </div>
            <ul style={{ margin: 0, paddingLeft: '1.15rem', fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
              {importWarnings.slice(0, 12).map((w, idx) => (
                <li key={`${w.code}_${w.tileId}_${idx}`}>{w.message}</li>
              ))}
              {importWarnings.length > 12 && (
                <li>…and {importWarnings.length - 12} more warning(s).</li>
              )}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
};
