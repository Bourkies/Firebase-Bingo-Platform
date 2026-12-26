import { describe, it, expect } from 'vitest';
import {
  resolveRulesButtonLabel,
  resolveRulesEmbed,
} from '../src/utils/rulesEmbed';

describe('resolveRulesEmbed', () => {
  it('returns null for empty, malformed, or unsafe URLs', () => {
    expect(resolveRulesEmbed('')).toBeNull();
    expect(resolveRulesEmbed('   ')).toBeNull();
    expect(resolveRulesEmbed(null)).toBeNull();
    expect(resolveRulesEmbed(undefined)).toBeNull();
    expect(resolveRulesEmbed('not a url')).toBeNull();
    expect(resolveRulesEmbed('javascript:alert(1)')).toBeNull();
    expect(resolveRulesEmbed('data:text/html,<p>hi</p>')).toBeNull();
  });

  it('normalizes Google Docs standard and published URLs into read-only embeds', () => {
    expect(
      resolveRulesEmbed('https://docs.google.com/document/d/1AbCdEfGhIj/edit?usp=sharing')
    ).toEqual({
      rawUrl: 'https://docs.google.com/document/d/1AbCdEfGhIj/edit?usp=sharing',
      embedUrl: 'https://docs.google.com/document/d/1AbCdEfGhIj/preview',
      openUrl: 'https://docs.google.com/document/d/1AbCdEfGhIj/edit?usp=sharing',
      provider: 'google_docs',
    });

    expect(
      resolveRulesEmbed('https://docs.google.com/document/u/0/d/1AbCdEfGhIj/view?tab=t.0')
    ).toMatchObject({
      embedUrl: 'https://docs.google.com/document/d/1AbCdEfGhIj/preview?tab=t.0',
      provider: 'google_docs',
    });

    expect(
      resolveRulesEmbed('https://docs.google.com/document/d/e/2PACX-123/pub')
    ).toMatchObject({
      embedUrl: 'https://docs.google.com/document/d/e/2PACX-123/pub?embedded=true',
      provider: 'google_docs',
    });
  });

  it('normalizes Google Sheets, Slides, and Drive file URLs', () => {
    expect(
      resolveRulesEmbed('https://docs.google.com/spreadsheets/d/sheet123/edit#gid=456')
    ).toMatchObject({
      embedUrl: 'https://docs.google.com/spreadsheets/d/sheet123/preview#gid=456',
      provider: 'google_sheets',
    });

    expect(
      resolveRulesEmbed('https://docs.google.com/spreadsheets/d/e/2PACX-sheet/pubhtml')
    ).toMatchObject({
      embedUrl: 'https://docs.google.com/spreadsheets/d/e/2PACX-sheet/pubhtml?widget=true&headers=false',
      provider: 'google_sheets',
    });

    expect(
      resolveRulesEmbed('https://docs.google.com/presentation/d/slide123/edit')
    ).toMatchObject({
      embedUrl: 'https://docs.google.com/presentation/d/slide123/preview',
      provider: 'google_slides',
    });

    expect(
      resolveRulesEmbed('https://docs.google.com/presentation/d/e/2PACX-slide/pub?start=false')
    ).toMatchObject({
      embedUrl: 'https://docs.google.com/presentation/d/e/2PACX-slide/embed?start=false',
      provider: 'google_slides',
    });

    expect(
      resolveRulesEmbed('https://drive.google.com/file/d/driveFile99/view?usp=sharing')
    ).toMatchObject({
      embedUrl: 'https://drive.google.com/file/d/driveFile99/preview',
      provider: 'google_drive',
    });
  });

  it('passes through valid external http/https URLs', () => {
    expect(resolveRulesEmbed('https://example.com/bingo-rules')).toEqual({
      rawUrl: 'https://example.com/bingo-rules',
      embedUrl: 'https://example.com/bingo-rules',
      openUrl: 'https://example.com/bingo-rules',
      provider: 'external',
    });
  });
});

describe('resolveRulesButtonLabel', () => {
  it('defaults to Rules and trims custom labels', () => {
    expect(resolveRulesButtonLabel(null)).toBe('Rules');
    expect(resolveRulesButtonLabel(undefined)).toBe('Rules');
    expect(resolveRulesButtonLabel('   ')).toBe('Rules');
    expect(resolveRulesButtonLabel('  Rules & FAQ  ')).toBe('Rules & FAQ');
  });
});
