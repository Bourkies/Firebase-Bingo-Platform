import { describe, it, expect } from 'vitest';
import {
  buildDiscordTimestampTag,
  formatDiscordTimestamp,
  fromLocalDateTimeInputValue,
  parseTileMarkdown,
  sanitizeMarkdownUrl,
  toLocalDateTimeInputValue,
} from '../src/utils/tileMarkdown';

describe('sanitizeMarkdownUrl', () => {
  it('allows http and https URLs and rejects unsafe schemes', () => {
    expect(sanitizeMarkdownUrl('https://oldschool.runescape.wiki/w/Imcando_hammer_(broken)')).toBe(
      'https://oldschool.runescape.wiki/w/Imcando_hammer_(broken)'
    );
    expect(sanitizeMarkdownUrl('  http://example.com/path  ')).toBe('http://example.com/path');
    expect(sanitizeMarkdownUrl('javascript:alert(1)')).toBeNull();
    expect(sanitizeMarkdownUrl('JAVASCRIPT:alert(1)')).toBeNull();
    expect(sanitizeMarkdownUrl('data:text/html,<script>alert(1)</script>')).toBeNull();
    expect(sanitizeMarkdownUrl('vbscript:msgbox(1)')).toBeNull();
    expect(sanitizeMarkdownUrl('not a url')).toBeNull();
    expect(sanitizeMarkdownUrl('')).toBeNull();
  });
});

describe('parseTileMarkdown', () => {
  it('returns empty result for blank input', () => {
    expect(parseTileMarkdown('')).toEqual({
      blocks: [],
      hasLinks: false,
      hasImages: false,
      imageUrls: [],
      hasRelativeTimestamps: false,
    });
    expect(parseTileMarkdown('   \n\t  ')).toEqual({
      blocks: [],
      hasLinks: false,
      hasImages: false,
      imageUrls: [],
      hasRelativeTimestamps: false,
    });
  });

  it('parses the Camdozaal tile description with nested [broken] brackets inside italics and a multi-line list', () => {
    const input = [
      '*Screenshots required: Barronite deposits in bank, Imcando hammer [broken] in bank, Camdozaal collection log*',
      '',
      '- Barronite mace',
      '- Barronite head',
      '- Barronite handle',
      '- Barronite guard',
      '- Imcando hammer',
    ].join('\n');

    const res = parseTileMarkdown(input);
    expect(res.hasLinks).toBe(false);
    expect(res.hasImages).toBe(false);
    expect(res.blocks).toHaveLength(2);

    expect(res.blocks[0]).toEqual({
      type: 'paragraph',
      inlines: [
        {
          type: 'italic',
          children: [
            {
              type: 'text',
              value:
                'Screenshots required: Barronite deposits in bank, Imcando hammer [broken] in bank, Camdozaal collection log',
            },
          ],
        },
      ],
    });

    expect(res.blocks[1]).toEqual({
      type: 'unordered_list',
      items: [
        [{ type: 'text', value: 'Barronite mace' }],
        [{ type: 'text', value: 'Barronite head' }],
        [{ type: 'text', value: 'Barronite handle' }],
        [{ type: 'text', value: 'Barronite guard' }],
        [{ type: 'text', value: 'Imcando hammer' }],
      ],
    });
  });

  it('preserves single line breaks, blank-line paragraphs, and intentional spaces', () => {
    const input = 'Line one\n  indented line two\n\nSecond paragraph';
    const res = parseTileMarkdown(input);

    expect(res.blocks).toEqual([
      {
        type: 'paragraph',
        inlines: [
          { type: 'text', value: 'Line one' },
          { type: 'break' },
          { type: 'text', value: '  indented line two' },
        ],
      },
      {
        type: 'paragraph',
        inlines: [{ type: 'text', value: 'Second paragraph' }],
      },
    ]);
  });

  it('supports bold, italic, strikethrough, inline code, and avoids italicizing snake_case_words', () => {
    const input = '**bold** *italic* ~~old~~ `**literal** *code*` snake_case_word _em_';
    const res = parseTileMarkdown(input);

    expect(res.blocks).toEqual([
      {
        type: 'paragraph',
        inlines: [
          { type: 'bold', children: [{ type: 'text', value: 'bold' }] },
          { type: 'text', value: ' ' },
          { type: 'italic', children: [{ type: 'text', value: 'italic' }] },
          { type: 'text', value: ' ' },
          { type: 'strike', children: [{ type: 'text', value: 'old' }] },
          { type: 'text', value: ' ' },
          { type: 'code', value: '**literal** *code*' },
          { type: 'text', value: ' snake_case_word ' },
          { type: 'italic', children: [{ type: 'text', value: 'em' }] },
        ],
      },
    ]);
  });

  it('parses ordered lists and does not treat *italic* lines as bullets', () => {
    const input = '*italic line*\n\n1. First step\n2. Second step';
    const res = parseTileMarkdown(input);

    expect(res.blocks).toHaveLength(2);
    expect(res.blocks[0].type).toBe('paragraph');
    expect(res.blocks[1]).toEqual({
      type: 'ordered_list',
      items: [
        [{ type: 'text', value: 'First step' }],
        [{ type: 'text', value: 'Second step' }],
      ],
    });
  });

  it('parses Markdown links and images with balanced parentheses in URLs', () => {
    const input =
      'Check [Imcando hammer](https://oldschool.runescape.wiki/w/Imcando_hammer_(broken))\n![Ref chart](https://i.postimg.cc/abc123/drop_(table).png)';
    const res = parseTileMarkdown(input);

    expect(res.hasLinks).toBe(true);
    expect(res.hasImages).toBe(true);
    expect(res.imageUrls).toEqual(['https://i.postimg.cc/abc123/drop_(table).png']);
    expect(res.blocks).toEqual([
      {
        type: 'paragraph',
        inlines: [
          { type: 'text', value: 'Check ' },
          {
            type: 'link',
            label: 'Imcando hammer',
            url: 'https://oldschool.runescape.wiki/w/Imcando_hammer_(broken)',
            children: [{ type: 'text', value: 'Imcando hammer' }],
          },
          { type: 'break' },
          {
            type: 'image',
            alt: 'Ref chart',
            url: 'https://i.postimg.cc/abc123/drop_(table).png',
          },
        ],
      },
    ]);
  });

  it('auto-links bare URLs while stripping trailing punctuation and preserving balanced parens', () => {
    const input =
      'See https://oldschool.runescape.wiki/w/Imcando_hammer_(broken), or (https://example.com/guide).';
    const res = parseTileMarkdown(input);

    expect(res.hasLinks).toBe(true);
    expect(res.hasImages).toBe(false);
    expect(res.blocks).toEqual([
      {
        type: 'paragraph',
        inlines: [
          { type: 'text', value: 'See ' },
          {
            type: 'link',
            label: 'https://oldschool.runescape.wiki/w/Imcando_hammer_(broken)',
            url: 'https://oldschool.runescape.wiki/w/Imcando_hammer_(broken)',
            children: [
              {
                type: 'text',
                value: 'https://oldschool.runescape.wiki/w/Imcando_hammer_(broken)',
              },
            ],
          },
          { type: 'text', value: ', or (' },
          {
            type: 'link',
            label: 'https://example.com/guide',
            url: 'https://example.com/guide',
            children: [{ type: 'text', value: 'https://example.com/guide' }],
          },
          { type: 'text', value: ').' },
        ],
      },
    ]);
  });

  it('neutralizes javascript:, data:, and raw HTML tags as plain text', () => {
    const input =
      '[click me](javascript:alert(1)) ![bad](data:image/svg+xml,<svg/>) <script>alert(1)</script>';
    const res = parseTileMarkdown(input);

    expect(res.hasLinks).toBe(false);
    expect(res.hasImages).toBe(false);
    expect(res.imageUrls).toEqual([]);
    expect(res.blocks).toEqual([
      {
        type: 'paragraph',
        inlines: [
          {
            type: 'text',
            value:
              '[click me](javascript:alert(1)) ![bad](data:image/svg+xml,<svg/>) <script>alert(1)</script>',
          },
        ],
      },
    ]);
  });

  it('parses Discord timestamps with all 7 styles and defaults omitted style to f', () => {
    const input =
      '<t:1798467000:t> <t:1798467000:T> <t:1798467000:d> <t:1798467000:D> <t:1798467000:f> <t:1798467000:F> <t:1798467000:R> <t:1798467000>';
    const res = parseTileMarkdown(input);
    expect(res.hasRelativeTimestamps).toBe(true);
    const para = res.blocks[0];
    expect(para.type).toBe('paragraph');
    if (para.type !== 'paragraph') return;
    const timestamps = para.inlines.filter((n) => n.type === 'timestamp');
    expect(timestamps).toEqual([
      { type: 'timestamp', unixSeconds: 1798467000, style: 't' },
      { type: 'timestamp', unixSeconds: 1798467000, style: 'T' },
      { type: 'timestamp', unixSeconds: 1798467000, style: 'd' },
      { type: 'timestamp', unixSeconds: 1798467000, style: 'D' },
      { type: 'timestamp', unixSeconds: 1798467000, style: 'f' },
      { type: 'timestamp', unixSeconds: 1798467000, style: 'F' },
      { type: 'timestamp', unixSeconds: 1798467000, style: 'R' },
      { type: 'timestamp', unixSeconds: 1798467000, style: 'f' },
    ]);

    expect(parseTileMarkdown('Event starts <t:1798467000:f>').hasRelativeTimestamps).toBe(false);
  });

  it('keeps invalid/out-of-range tags and inline code timestamps as literal text', () => {
    const input = '<t:abc:R> <t:123:Z> <t:99999999999999:R> `<t:1798467000:R>` **<t:1798467000:R>**';
    const res = parseTileMarkdown(input);
    const para = res.blocks[0];
    expect(para.type).toBe('paragraph');
    if (para.type !== 'paragraph') return;
    expect(para.inlines).toEqual([
      { type: 'text', value: '<t:abc:R> <t:123:Z> <t:99999999999999:R> ' },
      { type: 'code', value: '<t:1798467000:R>' },
      { type: 'text', value: ' ' },
      { type: 'bold', children: [{ type: 'timestamp', unixSeconds: 1798467000, style: 'R' }] },
    ]);
  });

  it('formats Discord timestamps and round-trips local datetime-local values', () => {
    const baseMs = 1_798_467_000_000;
    const tag = buildDiscordTimestampTag(1_798_467_000, 'R');
    expect(tag).toBe('<t:1798467000:R>');

    const inTwoHours = formatDiscordTimestamp(1_798_467_000 + 7200, 'R', baseMs, 'en-US');
    expect(inTwoHours.text).toBe('in 2 hours');
    expect(inTwoHours.fullTitle.length).toBeGreaterThan(5);
    expect(inTwoHours.iso).toBe(new Date((1_798_467_000 + 7200) * 1000).toISOString());

    const threeDaysAgo = formatDiscordTimestamp(1_798_467_000 - 3 * 86_400, 'R', baseMs, 'en-US');
    expect(threeDaysAgo.text).toBe('3 days ago');

    const localDate = new Date(2026, 11, 29, 14, 30, 0);
    const inputVal = toLocalDateTimeInputValue(localDate);
    expect(inputVal).toBe('2026-12-29T14:30');
    expect(fromLocalDateTimeInputValue(inputVal)).toBe(Math.floor(localDate.getTime() / 1000));
    expect(fromLocalDateTimeInputValue('bad')).toBeNull();
  });
});
