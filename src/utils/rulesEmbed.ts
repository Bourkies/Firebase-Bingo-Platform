export type RulesEmbedProvider =
  | 'google_docs'
  | 'google_sheets'
  | 'google_slides'
  | 'google_drive'
  | 'external';

export interface RulesEmbedInfo {
  rawUrl: string;
  embedUrl: string;
  openUrl: string;
  provider: RulesEmbedProvider;
}

const GOOGLE_DOC_PUB_RE = /^\/document\/(?:u\/\d+\/)?d\/e\/([A-Za-z0-9_-]+)\/pub\/?$/;
const GOOGLE_DOC_RE = /^\/document\/(?:u\/\d+\/)?d\/([A-Za-z0-9_-]+)(?:\/.*)?$/;
const GOOGLE_SHEET_PUB_RE = /^\/spreadsheets\/(?:u\/\d+\/)?d\/e\/([A-Za-z0-9_-]+)\/pubhtml\/?$/;
const GOOGLE_SHEET_RE = /^\/spreadsheets\/(?:u\/\d+\/)?d\/([A-Za-z0-9_-]+)(?:\/.*)?$/;
const GOOGLE_SLIDE_PUB_RE = /^\/presentation\/(?:u\/\d+\/)?d\/e\/([A-Za-z0-9_-]+)\/pub\/?$/;
const GOOGLE_SLIDE_RE = /^\/presentation\/(?:u\/\d+\/)?d\/([A-Za-z0-9_-]+)(?:\/.*)?$/;
const GOOGLE_DRIVE_FILE_RE = /^\/file\/(?:u\/\d+\/)?d\/([A-Za-z0-9_-]+)(?:\/.*)?$/;

/**
 * Validates an event rules URL (`http:` / `https:` only) and normalizes Google Docs,
 * Sheets, Slides, and Drive file URLs into clean read-only iframe preview URLs.
 */
export function resolveRulesEmbed(
  rawUrl: string | null | undefined
): RulesEmbedInfo | null {
  const trimmed = rawUrl?.trim() || '';
  if (!trimmed) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  const openUrl = parsed.href;

  if (host === 'docs.google.com') {
    const docPub = GOOGLE_DOC_PUB_RE.exec(parsed.pathname);
    if (docPub) {
      const embed = new URL(`https://docs.google.com/document/d/e/${docPub[1]}/pub`);
      parsed.searchParams.forEach((v, k) => embed.searchParams.set(k, v));
      embed.searchParams.set('embedded', 'true');
      return {
        rawUrl: trimmed,
        embedUrl: embed.href,
        openUrl,
        provider: 'google_docs',
      };
    }

    const docMatch = GOOGLE_DOC_RE.exec(parsed.pathname);
    if (docMatch && docMatch[1] !== 'e') {
      const embed = new URL(`https://docs.google.com/document/d/${docMatch[1]}/preview`);
      const tab = parsed.searchParams.get('tab');
      if (tab) {
        embed.searchParams.set('tab', tab);
      }
      return {
        rawUrl: trimmed,
        embedUrl: embed.href,
        openUrl,
        provider: 'google_docs',
      };
    }

    const sheetPub = GOOGLE_SHEET_PUB_RE.exec(parsed.pathname);
    if (sheetPub) {
      const embed = new URL(`https://docs.google.com/spreadsheets/d/e/${sheetPub[1]}/pubhtml`);
      parsed.searchParams.forEach((v, k) => embed.searchParams.set(k, v));
      if (!embed.searchParams.has('widget')) {
        embed.searchParams.set('widget', 'true');
      }
      if (!embed.searchParams.has('headers')) {
        embed.searchParams.set('headers', 'false');
      }
      if (parsed.hash) {
        embed.hash = parsed.hash;
      }
      return {
        rawUrl: trimmed,
        embedUrl: embed.href,
        openUrl,
        provider: 'google_sheets',
      };
    }

    const sheetMatch = GOOGLE_SHEET_RE.exec(parsed.pathname);
    if (sheetMatch && sheetMatch[1] !== 'e') {
      const embed = new URL(`https://docs.google.com/spreadsheets/d/${sheetMatch[1]}/preview`);
      if (parsed.hash) {
        embed.hash = parsed.hash;
      }
      return {
        rawUrl: trimmed,
        embedUrl: embed.href,
        openUrl,
        provider: 'google_sheets',
      };
    }

    const slidePub = GOOGLE_SLIDE_PUB_RE.exec(parsed.pathname);
    if (slidePub) {
      const embed = new URL(`https://docs.google.com/presentation/d/e/${slidePub[1]}/embed`);
      parsed.searchParams.forEach((v, k) => embed.searchParams.set(k, v));
      return {
        rawUrl: trimmed,
        embedUrl: embed.href,
        openUrl,
        provider: 'google_slides',
      };
    }

    const slideMatch = GOOGLE_SLIDE_RE.exec(parsed.pathname);
    if (slideMatch && slideMatch[1] !== 'e') {
      const embed = new URL(`https://docs.google.com/presentation/d/${slideMatch[1]}/preview`);
      return {
        rawUrl: trimmed,
        embedUrl: embed.href,
        openUrl,
        provider: 'google_slides',
      };
    }
  }

  if (host === 'drive.google.com') {
    const driveFile = GOOGLE_DRIVE_FILE_RE.exec(parsed.pathname);
    if (driveFile) {
      return {
        rawUrl: trimmed,
        embedUrl: `https://drive.google.com/file/d/${driveFile[1]}/preview`,
        openUrl,
        provider: 'google_drive',
      };
    }
  }

  return {
    rawUrl: trimmed,
    embedUrl: parsed.href,
    openUrl,
    provider: 'external',
  };
}

/**
 * Resolves the Navbar button label for the event rules document.
 */
export function resolveRulesButtonLabel(label: string | null | undefined): string {
  return label?.trim() || 'Rules';
}

/**
 * Resolves the Navbar button label for the optional event presentation / recap document.
 */
export function resolveRecapButtonLabel(label: string | null | undefined): string {
  return label?.trim() || 'Presentation';
}

export function getRulesProviderLabel(provider: RulesEmbedProvider): string {
  switch (provider) {
    case 'google_docs':
      return 'Google Doc detected — embeds as read-only preview';
    case 'google_sheets':
      return 'Google Sheet detected — embeds as read-only preview';
    case 'google_slides':
      return 'Google Slides detected — embeds as read-only preview';
    case 'google_drive':
      return 'Google Drive file detected — embeds as read-only preview';
    case 'external':
    default:
      return 'External URL — embeds if the site allows iframes (Open in New Tab always available)';
  }
}
