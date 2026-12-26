export type TileMarkdownInline =
  | { type: 'text'; value: string }
  | { type: 'bold'; children: TileMarkdownInline[] }
  | { type: 'italic'; children: TileMarkdownInline[] }
  | { type: 'strike'; children: TileMarkdownInline[] }
  | { type: 'code'; value: string }
  | { type: 'link'; label: string; url: string; children: TileMarkdownInline[] }
  | { type: 'image'; alt: string; url: string }
  | { type: 'break' };

export type TileMarkdownBlock =
  | { type: 'paragraph'; inlines: TileMarkdownInline[] }
  | { type: 'unordered_list'; items: TileMarkdownInline[][] }
  | { type: 'ordered_list'; items: TileMarkdownInline[][] };

export interface ParsedTileMarkdown {
  blocks: TileMarkdownBlock[];
  hasLinks: boolean;
  hasImages: boolean;
  imageUrls: string[];
}

const UNORDERED_LIST_RE = /^\s*[-*]\s+(.+)$/;
const ORDERED_LIST_RE = /^\s*\d+\.\s+(.+)$/;
const BLANK_LINE_RE = /^\s*$/;
const WORD_CHAR_RE = /[A-Za-z0-9_]/;
const TRAILING_URL_PUNCT = new Set(['.', ',', ';', ':', '!', '?']);

/**
 * Validates and normalizes an external Markdown URL.
 * Allows strictly `http:` and `https:` URLs to prevent `javascript:`, `data:`, and other XSS vectors.
 */
export function sanitizeMarkdownUrl(raw: string): string | null {
  const trimmed = raw.trim();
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

  return parsed.href;
}

interface ParseContext {
  hasLinks: boolean;
  hasImages: boolean;
  imageUrls: string[];
}

function appendText(out: TileMarkdownInline[], value: string): void {
  if (!value) return;
  const last = out[out.length - 1];
  if (last && last.type === 'text') {
    last.value += value;
  } else {
    out.push({ type: 'text', value });
  }
}

/**
 * Reads a balanced-parenthesis URL inside `(...)` starting immediately after `(`.
 * Returns the raw URL and index of the closing `)`, or `null` if unclosed.
 */
function readBalancedParenUrl(
  src: string,
  startIdx: number
): { rawUrl: string; endIdx: number } | null {
  let depth = 0;
  let i = startIdx;

  while (i < src.length) {
    const ch = src[i];
    if (ch === '\n') {
      return null;
    }
    if (ch === '(') {
      depth += 1;
    } else if (ch === ')') {
      if (depth === 0) {
        return { rawUrl: src.slice(startIdx, i), endIdx: i };
      }
      depth -= 1;
    }
    i += 1;
  }

  return null;
}

/**
 * Finds the matching `]` for an opening `[` at `openIdx`, tracking nested brackets.
 */
function findMatchingBracket(src: string, openIdx: number): number {
  let depth = 0;
  for (let i = openIdx; i < src.length; i += 1) {
    const ch = src[i];
    if (ch === '`') {
      const closeTick = src.indexOf('`', i + 1);
      if (closeTick !== -1) {
        i = closeTick;
        continue;
      }
    }
    if (ch === '[') {
      depth += 1;
    } else if (ch === ']') {
      depth -= 1;
      if (depth === 0) {
        return i;
      }
    }
  }
  return -1;
}

function findClosingDelimiter(
  src: string,
  startIdx: number,
  delim: '**' | '~~' | '*' | '_',
  requireWordBoundary: boolean
): number {
  let i = startIdx;
  while (i < src.length) {
    const ch = src[i];

    // Skip inline code spans so delimiters inside `code` don't close outer formatting
    if (ch === '`') {
      const closeTick = src.indexOf('`', i + 1);
      if (closeTick !== -1) {
        i = closeTick + 1;
        continue;
      }
    }

    if (src.startsWith(delim, i)) {
      const prevChar = i > startIdx ? src[i - 1] : '';
      const nextChar = i + delim.length < src.length ? src[i + delim.length] : '';

      // Avoid matching `**` when searching for single `*`
      if (delim === '*') {
        if (src[i + 1] === '*') {
          i += 2;
          continue;
        }
      }

      if (i > startIdx && prevChar && !/\s/.test(prevChar)) {
        if (!requireWordBoundary || !nextChar || !WORD_CHAR_RE.test(nextChar)) {
          return i;
        }
      }
    }

    i += 1;
  }

  return -1;
}

function readBareUrl(src: string, startIdx: number): { url: string; endIdx: number } | null {
  if (!src.startsWith('https://', startIdx) && !src.startsWith('http://', startIdx)) {
    return null;
  }

  if (startIdx > 0) {
    const prev = src[startIdx - 1];
    if (WORD_CHAR_RE.test(prev)) {
      return null;
    }
  }

  let i = startIdx;
  while (i < src.length) {
    const ch = src[i];
    if (/\s/.test(ch) || ch === '<' || ch === '>' || ch === '"' || ch === "'") {
      break;
    }
    i += 1;
  }

  let candidate = src.slice(startIdx, i);
  while (candidate.length > 0) {
    const last = candidate[candidate.length - 1];
    if (TRAILING_URL_PUNCT.has(last)) {
      candidate = candidate.slice(0, -1);
      continue;
    }
    if (last === ')') {
      const opens = (candidate.match(/\(/g) || []).length;
      const closes = (candidate.match(/\)/g) || []).length;
      if (closes > opens) {
        candidate = candidate.slice(0, -1);
        continue;
      }
    }
    break;
  }

  const sanitized = sanitizeMarkdownUrl(candidate);
  if (!sanitized) return null;

  return {
    url: sanitized,
    endIdx: startIdx + candidate.length,
  };
}

function parseInline(
  src: string,
  ctx: ParseContext,
  insideLink = false
): TileMarkdownInline[] {
  const out: TileMarkdownInline[] = [];
  let i = 0;

  while (i < src.length) {
    const ch = src[i];

    // Preserved single line break
    if (ch === '\n') {
      out.push({ type: 'break' });
      i += 1;
      continue;
    }

    // Inline code span: `...` (verbatim, no nested formatting)
    if (ch === '`') {
      const closeIdx = src.indexOf('`', i + 1);
      if (closeIdx > i + 1) {
        out.push({ type: 'code', value: src.slice(i + 1, closeIdx) });
        i = closeIdx + 1;
        continue;
      }
      appendText(out, ch);
      i += 1;
      continue;
    }

    // Image syntax: ![alt](url)
    if (ch === '!' && src[i + 1] === '[') {
      const closeBracket = findMatchingBracket(src, i + 1);
      if (closeBracket !== -1 && src[closeBracket + 1] === '(') {
        const parenResult = readBalancedParenUrl(src, closeBracket + 2);
        if (parenResult) {
          const sanitized = sanitizeMarkdownUrl(parenResult.rawUrl);
          if (sanitized) {
            const alt = src.slice(i + 2, closeBracket);
            out.push({ type: 'image', alt, url: sanitized });
            ctx.hasImages = true;
            ctx.imageUrls.push(sanitized);
            i = parenResult.endIdx + 1;
            continue;
          }
          // Invalid URL scheme: emit literal text instead of unsafe image
          appendText(out, src.slice(i, parenResult.endIdx + 1));
          i = parenResult.endIdx + 1;
          continue;
        }
      }
      appendText(out, ch);
      i += 1;
      continue;
    }

    // Link syntax: [label](url)
    if (!insideLink && ch === '[') {
      const closeBracket = findMatchingBracket(src, i);
      if (closeBracket !== -1 && src[closeBracket + 1] === '(') {
        const parenResult = readBalancedParenUrl(src, closeBracket + 2);
        if (parenResult) {
          const sanitized = sanitizeMarkdownUrl(parenResult.rawUrl);
          if (sanitized) {
            const label = src.slice(i + 1, closeBracket);
            const children = parseInline(label, ctx, true);
            out.push({
              type: 'link',
              label,
              url: sanitized,
              children: children.length > 0 ? children : [{ type: 'text', value: sanitized }],
            });
            ctx.hasLinks = true;
            i = parenResult.endIdx + 1;
            continue;
          }
          // Invalid URL scheme: emit literal label text safely
          appendText(out, src.slice(i, parenResult.endIdx + 1));
          i = parenResult.endIdx + 1;
          continue;
        }
      }
      appendText(out, ch);
      i += 1;
      continue;
    }

    // Bold: **text**
    if (ch === '*' && src[i + 1] === '*') {
      const next = src[i + 2];
      if (next && !/\s/.test(next)) {
        const closeIdx = findClosingDelimiter(src, i + 2, '**', false);
        if (closeIdx !== -1) {
          out.push({
            type: 'bold',
            children: parseInline(src.slice(i + 2, closeIdx), ctx, insideLink),
          });
          i = closeIdx + 2;
          continue;
        }
      }
      appendText(out, '**');
      i += 2;
      continue;
    }

    // Strikethrough: ~~text~~
    if (ch === '~' && src[i + 1] === '~') {
      const next = src[i + 2];
      if (next && !/\s/.test(next)) {
        const closeIdx = findClosingDelimiter(src, i + 2, '~~', false);
        if (closeIdx !== -1) {
          out.push({
            type: 'strike',
            children: parseInline(src.slice(i + 2, closeIdx), ctx, insideLink),
          });
          i = closeIdx + 2;
          continue;
        }
      }
      appendText(out, '~~');
      i += 2;
      continue;
    }

    // Italic: *text*
    if (ch === '*') {
      const next = src[i + 1];
      if (next && !/\s/.test(next) && next !== '*') {
        const closeIdx = findClosingDelimiter(src, i + 1, '*', false);
        if (closeIdx !== -1) {
          out.push({
            type: 'italic',
            children: parseInline(src.slice(i + 1, closeIdx), ctx, insideLink),
          });
          i = closeIdx + 1;
          continue;
        }
      }
      appendText(out, ch);
      i += 1;
      continue;
    }

    // Italic: _text_ strictly at non-word boundaries (safe for snake_case_words)
    if (ch === '_') {
      const prev = i > 0 ? src[i - 1] : '';
      const next = src[i + 1];
      if ((!prev || !WORD_CHAR_RE.test(prev)) && next && !/\s/.test(next) && next !== '_') {
        const closeIdx = findClosingDelimiter(src, i + 1, '_', true);
        if (closeIdx !== -1) {
          out.push({
            type: 'italic',
            children: parseInline(src.slice(i + 1, closeIdx), ctx, insideLink),
          });
          i = closeIdx + 1;
          continue;
        }
      }
      appendText(out, ch);
      i += 1;
      continue;
    }

    // Bare https:// or http:// auto-link
    if (!insideLink && ch === 'h') {
      const bare = readBareUrl(src, i);
      if (bare) {
        const display = src.slice(i, bare.endIdx);
        out.push({
          type: 'link',
          label: display,
          url: bare.url,
          children: [{ type: 'text', value: display }],
        });
        ctx.hasLinks = true;
        i = bare.endIdx;
        continue;
      }
    }

    appendText(out, ch);
    i += 1;
  }

  return out;
}

/**
 * Parses a tile description string into a safe, XSS-free Markdown AST.
 * Supports preserved line breaks, spaces, bold, italic, strikethrough, inline code,
 * unordered/ordered lists, `[label](url)` links, bare `https://` URLs, and `![alt](url)` images.
 */
export function parseTileMarkdown(raw: string): ParsedTileMarkdown {
  const ctx: ParseContext = {
    hasLinks: false,
    hasImages: false,
    imageUrls: [],
  };

  if (!raw || BLANK_LINE_RE.test(raw)) {
    return { blocks: [], ...ctx };
  }

  const normalized = raw.replace(/\r\n?/g, '\n');
  const lines = normalized.split('\n');
  const blocks: TileMarkdownBlock[] = [];

  let paragraphLines: string[] = [];
  let listType: 'unordered_list' | 'ordered_list' | null = null;
  let listItems: TileMarkdownInline[][] = [];

  const flushParagraph = () => {
    if (paragraphLines.length === 0) return;
    blocks.push({
      type: 'paragraph',
      inlines: parseInline(paragraphLines.join('\n'), ctx),
    });
    paragraphLines = [];
  };

  const flushList = () => {
    if (!listType || listItems.length === 0) {
      listType = null;
      listItems = [];
      return;
    }
    blocks.push({ type: listType, items: listItems });
    listType = null;
    listItems = [];
  };

  for (const line of lines) {
    if (BLANK_LINE_RE.test(line)) {
      flushParagraph();
      flushList();
      continue;
    }

    const unorderedMatch = UNORDERED_LIST_RE.exec(line);
    if (unorderedMatch) {
      flushParagraph();
      if (listType !== 'unordered_list') {
        flushList();
        listType = 'unordered_list';
      }
      listItems.push(parseInline(unorderedMatch[1], ctx));
      continue;
    }

    const orderedMatch = ORDERED_LIST_RE.exec(line);
    if (orderedMatch) {
      flushParagraph();
      if (listType !== 'ordered_list') {
        flushList();
        listType = 'ordered_list';
      }
      listItems.push(parseInline(orderedMatch[1], ctx));
      continue;
    }

    flushList();
    paragraphLines.push(line);
  }

  flushParagraph();
  flushList();

  return { blocks, ...ctx };
}
