import { describe, expect, it } from 'vitest';
import {
  ALL_CLIP_HOST_IDS,
  ALL_IMAGE_HOST_IDS,
  DEFAULT_NEW_EVENT_EVIDENCE_POLICY,
  describeEvidenceLinkPolicy,
  detectEvidencePolicyPreset,
  EVIDENCE_POLICY_PRESETS,
  getEffectiveAllowedDiscordGuildIds,
  getEvidenceUrlPlaceholder,
  parseCustomDomainList,
  parseDiscordGuildIdList,
  resolveEvidenceLinkPolicy,
  validateSingleEvidenceUrl,
} from '../src/domain/evidenceLinks';
import {
  createEventLifecycleService,
  createInMemoryEventLifecycleStore,
} from '../src/domain/eventLifecycle';
import {
  isPreviewableImageUrl,
  validateSubmissionEvidence,
} from '../src/domain/submission';
import { EventConfigSchema } from '../src/types';

const EVENT_GUILD = '1292097775319908364';
const ALT_GUILD = '2222222222222222222';
const OTHER_GUILD = '999999999999999999';
const CHANNEL_ID = '1292097775781285903';
const MESSAGE_ID = '1587069457761701991';

const DISCORD_EVENT_MSG = `https://discord.com/channels/${EVENT_GUILD}/${CHANNEL_ID}/${MESSAGE_ID}`;
const DISCORD_ALT_MSG = `https://ptb.discord.com/channels/${ALT_GUILD}/${CHANNEL_ID}/${MESSAGE_ID}`;
const DISCORD_OTHER_MSG = `https://canary.discord.com/channels/${OTHER_GUILD}/${CHANNEL_ID}/${MESSAGE_ID}`;
const DISCORD_CHANNEL_ONLY = `https://discord.com/channels/${EVENT_GUILD}/${CHANNEL_ID}`;

describe('Evidence Link Validation Policy & Host Engine', () => {
  describe('Defaults, schema compatibility, and presets', () => {
    it('keeps unset/null evidenceLinkPolicy on legacy docs resolving to Any Valid Link', () => {
      const parsedMissing = EventConfigSchema.parse({ id: 'legacy_evt' });
      expect(parsedMissing.evidenceLinkPolicy).toBeUndefined();
      expect(resolveEvidenceLinkPolicy(parsedMissing.evidenceLinkPolicy).allowAny).toBe(true);

      const parsedNull = EventConfigSchema.parse({ id: 'legacy_evt', evidenceLinkPolicy: null });
      expect(parsedNull.evidenceLinkPolicy).toBeNull();
      expect(resolveEvidenceLinkPolicy(parsedNull.evidenceLinkPolicy).allowAny).toBe(true);
    });

    it('defaults brand-new events created via createEvent to Discord + Images', async () => {
      const store = createInMemoryEventLifecycleStore();
      const service = createEventLifecycleService(store);
      await service.createEvent({ id: 'new_bingo', title: 'New Bingo' });
      const createdConfig = store.state.configs.get('new_bingo');
      expect(createdConfig?.evidenceLinkPolicy).toEqual(DEFAULT_NEW_EVENT_EVIDENCE_POLICY);
      expect(createdConfig?.evidenceLinkPolicy?.allowAny).toBe(false);
      expect(createdConfig?.evidenceLinkPolicy?.allowDiscord).toBe(true);
      expect(createdConfig?.evidenceLinkPolicy?.allowImages).toBe(true);
      expect(createdConfig?.evidenceLinkPolicy?.allowClips).toBe(false);
    });

    it('detects all 4 built-in presets and falls back to custom when tweaked', () => {
      expect(detectEvidencePolicyPreset(EVIDENCE_POLICY_PRESETS.discord_only.policy)).toBe(
        'discord_only'
      );
      expect(detectEvidencePolicyPreset(EVIDENCE_POLICY_PRESETS.discord_images.policy)).toBe(
        'discord_images'
      );
      expect(
        detectEvidencePolicyPreset(EVIDENCE_POLICY_PRESETS.discord_images_clips.policy)
      ).toBe('discord_images_clips');
      expect(detectEvidencePolicyPreset(EVIDENCE_POLICY_PRESETS.any.policy)).toBe('any');

      expect(
        detectEvidencePolicyPreset({
          ...EVIDENCE_POLICY_PRESETS.discord_images.policy,
          discordRestrictGuilds: true,
        })
      ).toBe('custom');

      expect(
        detectEvidencePolicyPreset({
          ...EVIDENCE_POLICY_PRESETS.discord_images_clips.policy,
          clipHosts: ['kick'],
        })
      ).toBe('custom');
    });
  });

  describe('Strict URL syntax checks', () => {
    it('rejects malformed and dotless URLs even when allowAny is true', () => {
      const anyPolicy = EVIDENCE_POLICY_PRESETS.any.policy;
      expect(validateSingleEvidenceUrl('https://sgfsdg', anyPolicy).ok).toBe(false);
      expect(validateSingleEvidenceUrl('http://localhost/proof.png', anyPolicy).ok).toBe(false);
      expect(validateSingleEvidenceUrl('ftp://imgur.com/proof.png', anyPolicy).ok).toBe(false);
      expect(validateSingleEvidenceUrl('javascript:alert(1)', anyPolicy).ok).toBe(false);
      expect(validateSingleEvidenceUrl('not a url', anyPolicy).ok).toBe(false);

      const ok = validateSingleEvidenceUrl('https://example.com/proof', anyPolicy);
      expect(ok.ok).toBe(true);
      if (ok.ok && !ok.empty) {
        expect(ok.kind).toBe('any');
      }
    });
  });

  describe('Discord message link validation & guild overrides', () => {
    it('accepts message jump links on discord.com, ptb, canary, and discordapp.com', () => {
      const policy = EVIDENCE_POLICY_PRESETS.discord_only.policy;
      expect(validateSingleEvidenceUrl(DISCORD_EVENT_MSG, policy).ok).toBe(true);
      expect(validateSingleEvidenceUrl(DISCORD_ALT_MSG, policy).ok).toBe(true);
      expect(validateSingleEvidenceUrl(DISCORD_OTHER_MSG, policy).ok).toBe(true);
      expect(
        validateSingleEvidenceUrl(
          `https://discordapp.com/channels/${EVENT_GUILD}/${CHANNEL_ID}/${MESSAGE_ID}`,
          policy
        ).ok
      ).toBe(true);
    });

    it('rejects channel-only links with a clear Copy Message Link hint', () => {
      const res = validateSingleEvidenceUrl(
        DISCORD_CHANNEL_ONLY,
        EVIDENCE_POLICY_PRESETS.discord_only.policy
      );
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.reason).toContain('Copy Message Link');
      }
    });

    it('restricts to Event Rules discordGuildId by default, or overrides with comma-separated IDs', () => {
      const restricted = {
        ...EVIDENCE_POLICY_PRESETS.discord_only.policy,
        discordRestrictGuilds: true,
        discordGuildIds: [] as string[],
      };

      expect(getEffectiveAllowedDiscordGuildIds(restricted, EVENT_GUILD)).toEqual({
        ids: [EVENT_GUILD],
        source: 'event',
      });
      expect(validateSingleEvidenceUrl(DISCORD_EVENT_MSG, restricted, EVENT_GUILD).ok).toBe(true);
      expect(validateSingleEvidenceUrl(DISCORD_OTHER_MSG, restricted, EVENT_GUILD).ok).toBe(false);

      const overrideIds = parseDiscordGuildIdList(`${ALT_GUILD}, ${OTHER_GUILD}, bad, ${ALT_GUILD}`);
      expect(overrideIds).toEqual([ALT_GUILD, OTHER_GUILD]);

      const overridden = { ...restricted, discordGuildIds: overrideIds };
      expect(getEffectiveAllowedDiscordGuildIds(overridden, EVENT_GUILD)).toEqual({
        ids: [ALT_GUILD, OTHER_GUILD],
        source: 'override',
      });
      // Override replaces the event guild ID without mutating Event Rules
      expect(validateSingleEvidenceUrl(DISCORD_EVENT_MSG, overridden, EVENT_GUILD).ok).toBe(false);
      expect(validateSingleEvidenceUrl(DISCORD_ALT_MSG, overridden, EVENT_GUILD).ok).toBe(true);
      expect(validateSingleEvidenceUrl(DISCORD_OTHER_MSG, overridden, EVENT_GUILD).ok).toBe(true);
    });

    it('does not treat Discord message jump links as previewable <img> URLs', () => {
      expect(isPreviewableImageUrl(DISCORD_EVENT_MSG)).toBe(false);
      expect(
        isPreviewableImageUrl(
          `https://discordapp.com/channels/${EVENT_GUILD}/${CHANNEL_ID}/${MESSAGE_ID}`
        )
      ).toBe(false);
      expect(isPreviewableImageUrl('https://cdn.discordapp.com/attachments/1/2/drop.png')).toBe(true);
      expect(isPreviewableImageUrl('https://i.postimg.cc/vg5LktNp/drop.png')).toBe(true);
    });
  });

  describe('Image hosts, galleries, video clips (incl. Kick), and custom domains', () => {
    it('validates trusted image hosts and respects the gallery toggle', () => {
      const noGallery = EVIDENCE_POLICY_PRESETS.discord_images.policy;
      expect(validateSingleEvidenceUrl('https://i.postimg.cc/vg5LktNp/drop.png', noGallery).ok).toBe(true);
      expect(validateSingleEvidenceUrl('https://i.imgur.com/abc123.png', noGallery).ok).toBe(true);
      expect(validateSingleEvidenceUrl('https://i.gyazo.com/abc123.png', noGallery).ok).toBe(true);
      expect(validateSingleEvidenceUrl('https://i.ibb.co/abc123/drop.png', noGallery).ok).toBe(true);
      expect(validateSingleEvidenceUrl('https://i.prntscr.com/abc123.png', noGallery).ok).toBe(true);
      expect(
        validateSingleEvidenceUrl('https://cdn.discordapp.com/attachments/1/2/drop.png', noGallery).ok
      ).toBe(true);
      expect(
        validateSingleEvidenceUrl('https://media.discordapp.net/attachments/1/2/drop.webp', noGallery).ok
      ).toBe(true);

      const blockedGallery = validateSingleEvidenceUrl('https://postimg.cc/vg5LktNp', noGallery);
      expect(blockedGallery.ok).toBe(false);
      if (!blockedGallery.ok) {
        expect(blockedGallery.reason).toContain('gallery/page links');
      }

      const withGallery = { ...noGallery, allowGalleries: true };
      expect(validateSingleEvidenceUrl('https://postimg.cc/vg5LktNp', withGallery).ok).toBe(true);
      expect(validateSingleEvidenceUrl('https://imgur.com/a/abc123', withGallery).ok).toBe(true);
      expect(validateSingleEvidenceUrl('https://gyazo.com/abc123', withGallery).ok).toBe(true);
      expect(validateSingleEvidenceUrl('https://random-blog.net/drop.png', withGallery).ok).toBe(false);
    });

    it('supports any domain for direct image files when imageScope is any', () => {
      const anyImg = {
        ...EVIDENCE_POLICY_PRESETS.discord_images.policy,
        allowDiscord: false,
        imageScope: 'any' as const,
      };
      expect(validateSingleEvidenceUrl('https://my-clan-cdn.example.org/drop.webp', anyImg).ok).toBe(
        true
      );
      expect(validateSingleEvidenceUrl('https://my-clan-cdn.example.org/page', anyImg).ok).toBe(
        false
      );
    });

    it('validates all video clip hosts including Kick and respects individual toggles', () => {
      const withClips = EVIDENCE_POLICY_PRESETS.discord_images_clips.policy;
      const samples = [
        'https://medal.tv/games/osrs/clips/abc123',
        'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
        'https://youtu.be/dQw4w9WgXcQ',
        'https://clips.twitch.tv/ExampleClipName',
        'https://kick.com/streamer/clips/clip_01ABC',
        'https://streamable.com/xyz789',
      ];
      for (const url of samples) {
        const res = validateSingleEvidenceUrl(url, withClips);
        expect(res.ok).toBe(true);
        if (res.ok && !res.empty) {
          expect(res.previewKind).toBe('clip');
        }
      }

      const withoutKick = {
        ...withClips,
        clipHosts: ALL_CLIP_HOST_IDS.filter((id) => id !== 'kick'),
      };
      expect(
        validateSingleEvidenceUrl('https://kick.com/streamer/clips/clip_01ABC', withoutKick).ok
      ).toBe(false);
    });

    it('normalizes and matches custom allowed domains without matching lookalikes', () => {
      const domains = parseCustomDomainList(
        'https://www.wiseoldman.net/players/test, TempleOSRS.com, bad, wiseoldman.net'
      );
      expect(domains).toEqual(['wiseoldman.net', 'templeosrs.com']);

      const customOnly = {
        allowAny: false,
        allowDiscord: false,
        discordRestrictGuilds: false,
        discordGuildIds: [],
        allowImages: false,
        imageScope: 'trusted' as const,
        imageHosts: [...ALL_IMAGE_HOST_IDS],
        allowGalleries: false,
        allowClips: false,
        clipHosts: [...ALL_CLIP_HOST_IDS],
        allowCustomDomains: true,
        customDomains: domains,
      };

      expect(
        validateSingleEvidenceUrl('https://www.wiseoldman.net/players/zezima', customOnly).ok
      ).toBe(true);
      expect(validateSingleEvidenceUrl('https://templeosrs.com/player/stats.php', customOnly).ok).toBe(
        true
      );
      expect(validateSingleEvidenceUrl('https://evilwiseoldman.net/fake', customOnly).ok).toBe(
        false
      );
    });
  });

  describe('validateSubmissionEvidence & UI summary helpers', () => {
    it('allows invalid URLs when saving a Draft but blocks them on Submit', () => {
      const items = [{ id: 'ev_1', label: 'Bad', url: 'https://sgfsdg' }];
      const policy = EVIDENCE_POLICY_PRESETS.discord_images.policy;

      const draft = validateSubmissionEvidence(items, 'partially_complete', {
        policy,
        eventGuildId: EVENT_GUILD,
      });
      expect(draft.ok).toBe(true);

      const submit = validateSubmissionEvidence(items, 'submitted', {
        policy,
        eventGuildId: EVENT_GUILD,
      });
      expect(submit.ok).toBe(false);
    });

    it('generates plain-English policy summaries and dynamic placeholders', () => {
      const summary = describeEvidenceLinkPolicy(
        {
          ...EVIDENCE_POLICY_PRESETS.discord_images_clips.policy,
          discordRestrictGuilds: true,
        },
        EVENT_GUILD
      );
      expect(summary.discordTip).toBe(true);
      expect(summary.bullets.some((b) => b.includes("this event's Discord server"))).toBe(true);
      expect(summary.bullets.some((b) => b.includes('Kick'))).toBe(true);

      expect(getEvidenceUrlPlaceholder(EVIDENCE_POLICY_PRESETS.discord_only.policy)).toBe(
        'https://discord.com/channels/...'
      );
      expect(getEvidenceUrlPlaceholder(EVIDENCE_POLICY_PRESETS.any.policy)).toBe('https://...');
    });
  });
});
