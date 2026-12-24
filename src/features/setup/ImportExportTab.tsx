import React, { useState } from 'react';
import { Sparkles, Download, Upload, FileCode, AlertTriangle } from 'lucide-react';
import type { BoardImportWarning } from '../../domain/boardEditor';

interface ImportExportTabProps {
  isReadOnly: boolean;
  isImportingBoard: boolean;
  isImportingSubs: boolean;
  importWarnings: BoardImportWarning[];
  onLoadStarterTemplate: () => void;
  onExportBoard: () => void;
  onImportBoard: (rawInput: string) => Promise<boolean>;
  onImportLegacySubmissions: (rawInput: string) => Promise<boolean>;
  onFileLoaded: (fileName: string) => void;
  onFileError: (fileName: string) => void;
}

export const ImportExportTab: React.FC<ImportExportTabProps> = ({
  isReadOnly,
  isImportingBoard,
  isImportingSubs,
  importWarnings,
  onLoadStarterTemplate,
  onExportBoard,
  onImportBoard,
  onImportLegacySubmissions,
  onFileLoaded,
  onFileError,
}) => {
  const [boardInputText, setBoardInputText] = useState('');
  const [boardFileName, setBoardFileName] = useState('');
  const [legacySubsText, setLegacySubsText] = useState('');
  const [legacySubsFileName, setLegacySubsFileName] = useState('');

  const readFileIntoSetter = (
    e: React.ChangeEvent<HTMLInputElement>,
    setter: (v: string) => void,
    setFileName: (name: string) => void
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setter(String(reader.result || ''));
      setFileName(`${file.name} (${Math.max(1, Math.round(file.size / 1024))} KB)`);
      onFileLoaded(file.name);
    };
    reader.onerror = () => {
      onFileError(file.name);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleBoardImportClick = async () => {
    const ok = await onImportBoard(boardInputText);
    if (ok) {
      setBoardInputText('');
      setBoardFileName('');
    }
  };

  const handleSubsImportClick = async () => {
    const ok = await onImportLegacySubmissions(legacySubsText);
    if (ok) {
      setLegacySubsText('');
      setLegacySubsFileName('');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div className="card">
        <h2 style={{ fontSize: '1.05rem', marginBottom: '0.35rem' }}>
          Board & Config Import / Export
        </h2>
        <p style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', marginBottom: '0.75rem' }}>
          Auto-detects <strong>2.0 JSON</strong> (full or partial, Zod-validated),{' '}
          <strong>Legacy 1.0 Config JSON</strong>, and <strong>Legacy 1.0 Tiles CSV</strong>.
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
          disabled={isReadOnly}
          style={{ marginBottom: '6px', fontSize: '0.8rem' }}
          onChange={(e) => readFileIntoSetter(e, setBoardInputText, setBoardFileName)}
        />
        {boardFileName && (
          <div style={{ fontSize: '0.75rem', color: 'var(--success)', marginBottom: '6px' }}>
            Loaded: {boardFileName} — click &quot;Import &amp; Save Board / Config&quot; below to apply.
          </div>
        )}
        <textarea
          className="input"
          rows={4}
          disabled={isReadOnly}
          placeholder="Paste 2.0 JSON, Legacy 1.0 config JSON, or Legacy 1.0 tiles CSV..."
          value={boardInputText}
          onChange={(e) => setBoardInputText(e.target.value)}
          style={{ marginBottom: '8px', fontFamily: 'var(--font-mono)', fontSize: '0.75rem' }}
        />
        <button
          type="button"
          className="btn btn-primary"
          style={{ width: '100%' }}
          disabled={isReadOnly || isImportingBoard}
          onClick={() => void handleBoardImportClick()}
        >
          <Upload size={14} />
          <span>{isImportingBoard ? 'Importing & Saving...' : 'Import & Save Board / Config'}</span>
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

      <div className="card">
        <h2 style={{ fontSize: '1.05rem', marginBottom: '0.35rem', display: 'flex', alignItems: 'center', gap: '6px' }}>
          <FileCode size={16} color="#10b981" />
          <span>Legacy 1.0 Submissions CSV / JSON</span>
        </h2>
        <p style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', marginBottom: '0.5rem' }}>
          Imports submissions, creates teams, and generates unclaimable <code>legacy_*</code> player stubs.
        </p>
        <input
          type="file"
          accept=".csv,.json"
          disabled={isReadOnly}
          style={{ marginBottom: '6px', fontSize: '0.8rem' }}
          onChange={(e) => readFileIntoSetter(e, setLegacySubsText, setLegacySubsFileName)}
        />
        {legacySubsFileName && (
          <div style={{ fontSize: '0.75rem', color: 'var(--success)', marginBottom: '6px' }}>
            Loaded: {legacySubsFileName} — ready to import.
          </div>
        )}
        <textarea
          className="input"
          rows={3}
          disabled={isReadOnly}
          placeholder="Paste legacy submissions CSV or JSON..."
          value={legacySubsText}
          onChange={(e) => setLegacySubsText(e.target.value)}
          style={{ marginBottom: '8px', fontFamily: 'var(--font-mono)', fontSize: '0.75rem' }}
        />
        <button
          type="button"
          className="btn btn-primary"
          style={{ width: '100%' }}
          disabled={isReadOnly || isImportingSubs}
          onClick={() => void handleSubsImportClick()}
        >
          <Upload size={14} />
          <span>{isImportingSubs ? 'Importing...' : 'Import Legacy Submissions into Event'}</span>
        </button>
      </div>
    </div>
  );
};
