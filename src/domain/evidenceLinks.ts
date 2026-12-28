import type { EvidenceImageScope, EvidenceLinkPolicy } from '../types';

// ============================================================================
// Evidence Link Host Registries & Types
// ============================================================================

export interface EvidenceImageHostSpec {
  id: string;
  label: string;
  directDomains: readonly string[];
  galleryDomains: readonly string[];
}

export interface EvidenceClipHostSpec {
  id: string;
  label: string;
  domains: readonly string[];
}

export const EVIDENCE_IMAGE_HOSTS: readonly EvidenceImageHostSpec[] = [
  {
    id: 'discord_cdn',
    label: 'Discord CDN',
    directDomains: ['cdn.discordapp.com', 'media.discordapp.net'],
    galleryDomains: [],
  },
  {
    id: 'imgur',
    label: 'Imgur',
    directDomains: ['i.imgur.com'],
    galleryDomains: ['imgur.com'],
  },
  {
    id: 'postimg',
    label: 'Postimg',
    directDomains: ['i.postimg.cc'],
    galleryDomains: ['postimg.cc'],
  },
  {
    id: 'gyazo',
    label: 'Gyazo',
    directDomains: ['i.gyazo.com'],
    galleryDomains: ['gyazo.com'],
  },
  {
    id: 'imgbb',
    label: 'ImgBB',
    directDomains: ['i.ibb.co'],
    galleryDomains: ['ibb.co'],
  },
  {
    id: 'prntscr',
    label: 'Prntscr',
    directDomains: ['i.prntscr.com', 'image.prntscr.com'],
    galleryDomains: ['prnt.sc', 'prntscr.com'],
  },
];

export const EVIDENCE_CLIP_HOSTS: readonly EvidenceClipHostSpec[] = [
  { id: 'medal', label: 'Medal.tv', domains: ['medal.tv'] },
  { id: 'youtube', label: 'YouTube', domains: ['youtube.com', 'youtu.be'] },
  { id: 'twitch', label: 'Twitch', domains: ['twitch.tv', 'clips.twitch.tv'] },
  { id: 'kick', label: 'Kick', domains: ['kick.com'] },
  { id: 'streamable', label: 'Streamable', domains: ['streamable.com'] },
];

export const ALL_IMAGE_HOST_IDS: string[] = EVIDENCE_IMAGE_HOSTS.map((h) => h.id);
export const ALL_CLIP_HOST_IDS: string[] = EVIDENCE_CLIP_HOSTS.map((h) => h.id);

const DISCORD_LINK_HOSTS = new Set([
  'discord.com',
  'www.discord.com',
  'ptb.discord.com',
  'canary.discord.com',
  'discordapp.com',
  'www.discordapp.com',
]);

const DISCORD_MESSAGE_PATH_RE = /^\/channels\/(\d{15,22})\/(\d{15,22})\/(\d{15,22})\/?$/;
const DISCORD_SNOWFLAKE_RE = /^\d{15,22}$/;
const DIRECT_IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif)$/i;
const DOTTED_DOMAIN_RE = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/;

// ============================================================================
// Presets, Defaults & Resolution
// ============================================================================

export type EvidencePolicyPresetKey =
  | 'discord_only'
  | 'discord_images'
  | 'discord_images_clips'
  | 'any';

export interface EvidencePolicyPresetMeta {
  key: EvidencePolicyPresetKey;
  label: string;
  description: string;
  policy: EvidenceLinkPolicy;
}

function buildPolicy(partial: Partial<EvidenceLinkPolicy>): EvidenceLinkPolicy {
  return {
    allowAny: false,
    allowDiscord: true,
    discordRestrictGuilds: false,
    discordGuildIds: [],
    allowImages: true,
    imageScope: 'trusted',
    imageHosts: [...ALL_IMAGE_HOST_IDS],
    allowGalleries: false,
    allowClips: false,
    clipHosts: [...ALL_CLIP_HOST_IDS],
    allowCustomDomains: false,
    customDomains: [],
    ...partial,
    ...(partial.discordGuildIds ? { discordGuildIds: [...partial.discordGuildIds] } : {}),
    ...(partial.imageHosts ? { imageHosts: [...partial.imageHosts] } : {}),
    ...(partial.clipHosts ? { clipHosts: [...partial.clipHosts] } : {}),
    ...(partial.customDomains ? { customDomains: [...partial.customDomains] } : {}),
  };
}

export const EVIDENCE_POLICY_PRESETS: Record<EvidencePolicyPresetKey, EvidencePolicyPresetMeta> = {
  discord_only: {
    key: 'discord_only',
    label: 'Discord Only',
    description: 'Require Discord message jump links only.',
    policy: buildPolicy({
      allowAny: false,
      allowDiscord: true,
      allowImages: false,
      allowGalleries: false,
      allowClips: false,
      allowCustomDomains: false,
    }),
  },
  discord_images: {
    key: 'discord_images',
    label: 'Discord + Images',
    description: 'Discord message links or direct images from trusted hosts.',
    policy: buildPolicy({
      allowAny: false,
      allowDiscord: true,
      allowImages: true,
      imageScope: 'trusted',
      allowGalleries: false,
      allowClips: false,
      allowCustomDomains: false,
    }),
  },
  discord_images_clips: {
    key: 'discord_images_clips',
    label: 'Discord + Images + Clips',
    description: 'Discord message links, trusted images/galleries, and video clip sites.',
    policy: buildPolicy({
      allowAny: false,
      allowDiscord: true,
      allowImages: true,
      imageScope: 'trusted',
      allowGalleries: true,
      allowClips: true,
      allowCustomDomains: false,
    }),
  },
  any: {
    key: 'any',
    label: 'Any Valid Link',
    description: 'Accept any well-formed http(s):// link with a valid domain.',
    policy: buildPolicy({
      allowAny: true,
    }),
  },
};

export const EVIDENCE_POLICY_PRESET_ORDER: readonly EvidencePolicyPresetKey[] = [
  'discord_only',
  'discord_images',
  'discord_images_clips',
  'any',
];

export function cloneEvidenceLinkPolicy(policy: EvidenceLinkPolicy): EvidenceLinkPolicy {
  return {
    allowAny: Boolean(policy.allowAny),
    allowDiscord: Boolean(policy.allowDiscord),
    discordRestrictGuilds: Boolean(policy.discordRestrictGuilds),
    discordGuildIds: [...(policy.discordGuildIds ?? [])],
    allowImages: Boolean(policy.allowImages),
    imageScope: (policy.imageScope === 'any' ? 'any' : 'trusted') as EvidenceImageScope,
    imageHosts: [...(policy.imageHosts ?? ALL_IMAGE_HOST_IDS)],
    allowGalleries: Boolean(policy.allowGalleries),
    allowClips: Boolean(policy.allowClips),
    clipHosts: [...(policy.clipHosts ?? ALL_CLIP_HOST_IDS)],
    allowCustomDomains: Boolean(policy.allowCustomDomains),
    customDomains: [...(policy.customDomains ?? [])],
  };
}

/**
 * Default policy applied to brand-new events created via `createEvent`.
 */
export const DEFAULT_NEW_EVENT_EVIDENCE_POLICY: EvidenceLinkPolicy = cloneEvidenceLinkPolicy(
  EVIDENCE_POLICY_PRESETS.discord_images.policy
);

/**
 * Fallback policy used when an existing/legacy event has no `evidenceLinkPolicy` configured.
 * Still enforces valid http(s):// URLs with a real dotted hostname.
 */
export const FALLBACK_UNSET_EVIDENCE_POLICY: EvidenceLinkPolicy = cloneEvidenceLinkPolicy(
  EVIDENCE_POLICY_PRESETS.any.policy
);

export function resolveEvidenceLinkPolicy(
  policy?: Partial<EvidenceLinkPolicy> | null
): EvidenceLinkPolicy {
  if (!policy) {
    return cloneEvidenceLinkPolicy(FALLBACK_UNSET_EVIDENCE_POLICY);
  }
  return buildPolicy({
    allowAny: Boolean(policy.allowAny),
    allowDiscord: policy.allowDiscord ?? true,
    discordRestrictGuilds: Boolean(policy.discordRestrictGuilds),
    discordGuildIds: Array.isArray(policy.discordGuildIds)
      ? policy.discordGuildIds.filter((id): id is string => typeof id === 'string')
      : [],
    allowImages: policy.allowImages ?? true,
    imageScope: policy.imageScope === 'any' ? 'any' : 'trusted',
    imageHosts: Array.isArray(policy.imageHosts)
      ? policy.imageHosts.filter((id): id is string => typeof id === 'string')
      : [...ALL_IMAGE_HOST_IDS],
    allowGalleries: Boolean(policy.allowGalleries),
    allowClips: Boolean(policy.allowClips),
    clipHosts: Array.isArray(policy.clipHosts)
      ? policy.clipHosts.filter((id): id is string => typeof id === 'string')
      : [...ALL_CLIP_HOST_IDS],
    allowCustomDomains: Boolean(policy.allowCustomDomains),
    customDomains: Array.isArray(policy.customDomains)
      ? policy.customDomains.filter((d): d is string => typeof d === 'string')
      : [],
  });
}

function sameStringSet(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  const setB = new Set(b);
  for (const item of a) {
    if (!setB.has(item)) return false;
  }
  return true;
}

export function detectEvidencePolicyPreset(
  policy: EvidenceLinkPolicy
): EvidencePolicyPresetKey | 'custom' {
  if (policy.allowAny) return 'any';

  for (const key of EVIDENCE_POLICY_PRESET_ORDER) {
    if (key === 'any') continue;
    const preset = EVIDENCE_POLICY_PRESETS[key].policy;
    if (
      policy.allowDiscord === preset.allowDiscord &&
      policy.discordRestrictGuilds === false &&
      policy.discordGuildIds.length === 0 &&
      policy.allowImages === preset.allowImages &&
      policy.imageScope === preset.imageScope &&
      policy.allowGalleries === preset.allowGalleries &&
      policy.allowClips === preset.allowClips &&
      policy.allowCustomDomains === preset.allowCustomDomains &&
      sameStringSet(policy.imageHosts, preset.imageHosts) &&
      sameStringSet(policy.clipHosts, preset.clipHosts)
    ) {
      return key;
    }
  }

  return 'custom';
}

// ============================================================================
// Normalization & Parsing Helpers
// ============================================================================

export function parseDiscordGuildIdList(raw: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const token of raw.split(/[\s,;]+/)) {
    const cleaned = token.trim();
    if (!cleaned || !DISCORD_SNOWFLAKE_RE.test(cleaned) || seen.has(cleaned)) continue;
    seen.add(cleaned);
    out.push(cleaned);
    if (out.length >= 10) break;
  }
  return out;
}

export function parseCustomDomainList(raw: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const token of raw.split(/[\s,;]+/)) {
    let domain = token.trim().toLowerCase();
    if (!domain) continue;
    domain = domain.replace(/^https?:\/\//, '');
    domain = domain.split('/')[0] ?? '';
    domain = domain.split('?')[0] ?? '';
    domain = domain.split('#')[0] ?? '';
    domain = domain.replace(/^www\./, '');
    domain = domain.replace(/\.+$/, '');
    if (!DOTTED_DOMAIN_RE.test(domain) || seen.has(domain)) continue;
    const tld = domain.split('.').pop() ?? '';
    if (tld.length < 2) continue;
    seen.add(domain);
    out.push(domain);
    if (out.length >= 20) break;
  }
  return out;
}

export function getEffectiveAllowedDiscordGuildIds(
  policy: EvidenceLinkPolicy,
  eventGuildId?: string | null
): { ids: string[]; source: 'override' | 'event' | 'none' } {
  const overrideIds = (policy.discordGuildIds ?? [])
    .map((id) => id.trim())
    .filter((id) => DISCORD_SNOWFLAKE_RE.test(id));
  if (overrideIds.length > 0) {
    return { ids: Array.from(new Set(overrideIds)), source: 'override' };
  }
  const cleanEventGuild = eventGuildId?.trim() ?? '';
  if (cleanEventGuild && DISCORD_SNOWFLAKE_RE.test(cleanEventGuild)) {
    return { ids: [cleanEventGuild], source: 'event' };
  }
  return { ids: [], source: 'none' };
}

// ============================================================================
// URL Validation Engine
// ============================================================================

export type EvidenceLinkKind = 'any' | 'discord' | 'image' | 'gallery' | 'clip' | 'custom';
export type EvidencePreviewKind = 'image' | 'discord' | 'clip' | 'link';

export type SingleEvidenceValidationResult =
  | { ok: true; empty: true }
  | {
      ok: true;
      empty?: false;
      kind: EvidenceLinkKind;
      tag: string;
      previewKind: EvidencePreviewKind;
    }
  | { ok: false; reason: string };

function isValidDottedHostname(hostname: string): boolean {
  if (!hostname || !hostname.includes('.')) return false;
  if (hostname.startsWith('.') || hostname.endsWith('.') || hostname.includes('..')) return false;
  const parts = hostname.split('.');
  const tld = parts[parts.length - 1] ?? '';
  if (tld.length < 2) return false;
  return /^[a-z0-9.-]+$/i.test(hostname);
}

function hostMatchesDomain(hostname: string, domain: string): boolean {
  const cleanDomain = domain.toLowerCase().replace(/^www\./, '');
  return hostname === cleanDomain || hostname.endsWith(`.${cleanDomain}`);
}

function listAcceptedCategoryLabels(policy: EvidenceLinkPolicy): string[] {
  const labels: string[] = [];
  if (policy.allowDiscord) labels.push('Discord message links');
  if (policy.allowImages) {
    labels.push(
      policy.imageScope === 'any'
        ? 'direct image links (.png/.jpg/.webp/.gif)'
        : policy.allowGalleries
          ? 'trusted image & gallery links'
          : 'direct images from trusted hosts'
    );
  }
  if (policy.allowClips) labels.push('video clip sites');
  if (policy.allowCustomDomains && policy.customDomains.length > 0) {
    labels.push('approved custom domains');
  }
  return labels;
}

export function validateSingleEvidenceUrl(
  rawUrl: string,
  policyInput: EvidenceLinkPolicy | null | undefined,
  eventGuildId?: string | null
): SingleEvidenceValidationResult {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { ok: true, empty: true };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      ok: false,
      reason: 'Enter a valid URL starting with https:// or http://.',
    };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return {
      ok: false,
      reason: 'URL must start with https:// or http://.',
    };
  }

  const hostname = parsed.hostname.toLowerCase();
  if (!isValidDottedHostname(hostname)) {
    return {
      ok: false,
      reason: `"${parsed.hostname || trimmed}" is not a valid web address (needs a domain like .com or .cc).`,
    };
  }

  const displayHost = hostname.replace(/^www\./, '');
  const pathname = parsed.pathname || '/';
  const hasNonRootPath = pathname.length > 1;
  const isDirectImagePath = DIRECT_IMAGE_EXT_RE.test(pathname);
  const isDiscordMsg =
    DISCORD_LINK_HOSTS.has(hostname) && DISCORD_MESSAGE_PATH_RE.test(pathname);

  const policy = resolveEvidenceLinkPolicy(policyInput);

  // Master toggle: Any valid http(s):// URL with a dotted hostname
  if (policy.allowAny) {
    return {
      ok: true,
      kind: 'any',
      tag: `Valid link (${displayHost})`,
      previewKind: isDirectImagePath ? 'image' : isDiscordMsg ? 'discord' : 'link',
    };
  }

  // 1. Discord message jump links
  if (policy.allowDiscord && DISCORD_LINK_HOSTS.has(hostname)) {
    const match = pathname.match(DISCORD_MESSAGE_PATH_RE);
    if (!match) {
      if (pathname.startsWith('/channels/')) {
        return {
          ok: false,
          reason:
            'Paste a Discord message link (right-click message → Copy Message Link), not a channel link.',
        };
      }
      return {
        ok: false,
        reason:
          'Paste a Discord message link (right-click message → Copy Message Link).',
      };
    }

    const msgGuildId = match[1];
    if (policy.discordRestrictGuilds) {
      const { ids } = getEffectiveAllowedDiscordGuildIds(policy, eventGuildId);
      if (ids.length > 0 && !ids.includes(msgGuildId)) {
        return {
          ok: false,
          reason:
            ids.length === 1
              ? "Discord link must be from this event's allowed server."
              : 'Discord link must be from one of the allowed Discord servers.',
        };
      }
    }

    return {
      ok: true,
      kind: 'discord',
      tag: 'Discord message',
      previewKind: 'discord',
    };
  }

  // 2. Image links
  if (policy.allowImages) {
    const enabledImageHostIds = new Set(policy.imageHosts);

    if (policy.imageScope === 'any') {
      if (isDirectImagePath) {
        return {
          ok: true,
          kind: 'image',
          tag: `Direct image (${displayHost})`,
          previewKind: 'image',
        };
      }
      // Also allow Discord CDN attachment links without strict extension match
      if (
        enabledImageHostIds.has('discord_cdn') &&
        (hostname === 'cdn.discordapp.com' || hostname === 'media.discordapp.net') &&
        hasNonRootPath
      ) {
        return {
          ok: true,
          kind: 'image',
          tag: 'Direct image (Discord CDN)',
          previewKind: 'image',
        };
      }
      if (policy.allowGalleries && hasNonRootPath) {
        for (const spec of EVIDENCE_IMAGE_HOSTS) {
          if (!enabledImageHostIds.has(spec.id)) continue;
          if (spec.galleryDomains.some((d) => hostname === d || hostname === `www.${d}`)) {
            return {
              ok: true,
              kind: 'gallery',
              tag: `Image page (${spec.label})`,
              previewKind: 'link',
            };
          }
        }
      }
    } else {
      // Trusted hosts only
      for (const spec of EVIDENCE_IMAGE_HOSTS) {
        if (!enabledImageHostIds.has(spec.id)) continue;

        if (spec.directDomains.some((d) => hostname === d || hostname === `www.${d}`)) {
          if (!hasNonRootPath) {
            return {
              ok: false,
              reason: `Paste a full ${spec.label} image link, not just the homepage.`,
            };
          }
          return {
            ok: true,
            kind: 'image',
            tag: `Direct image (${spec.label})`,
            previewKind: 'image',
          };
        }

        if (spec.galleryDomains.some((d) => hostname === d || hostname === `www.${d}`)) {
          if (!hasNonRootPath) {
            return {
              ok: false,
              reason: `Paste a specific ${spec.label} link, not the homepage.`,
            };
          }
          if (policy.allowGalleries) {
            return {
              ok: true,
              kind: 'gallery',
              tag: isDirectImagePath
                ? `Direct image (${spec.label})`
                : `Image page (${spec.label})`,
              previewKind: isDirectImagePath ? 'image' : 'link',
            };
          }
          return {
            ok: false,
            reason: `Direct image link required (gallery/page links on ${spec.label} are disabled for this event).`,
          };
        }
      }
    }
  }

  // 3. Video & clip sites
  if (policy.allowClips) {
    const enabledClipIds = new Set(policy.clipHosts);
    for (const spec of EVIDENCE_CLIP_HOSTS) {
      if (!enabledClipIds.has(spec.id)) continue;
      if (spec.domains.some((d) => hostMatchesDomain(hostname, d))) {
        if (!hasNonRootPath) {
          return {
            ok: false,
            reason: `Paste a specific ${spec.label} clip or video link, not the homepage.`,
          };
        }
        return {
          ok: true,
          kind: 'clip',
          tag: `Video clip (${spec.label})`,
          previewKind: 'clip',
        };
      }
    }
  }

  // 4. Custom allowed domains
  if (policy.allowCustomDomains && policy.customDomains.length > 0) {
    for (const rawDomain of policy.customDomains) {
      const cleanDomain = rawDomain.trim().toLowerCase().replace(/^www\./, '');
      if (!cleanDomain) continue;
      if (hostMatchesDomain(hostname, cleanDomain)) {
        return {
          ok: true,
          kind: 'custom',
          tag: `Allowed site (${cleanDomain})`,
          previewKind: isDirectImagePath ? 'image' : 'link',
        };
      }
    }
  }

  // Specific hint when someone pastes a Discord link while Discord links are disabled
  if (!policy.allowDiscord && DISCORD_LINK_HOSTS.has(hostname)) {
    const accepted = listAcceptedCategoryLabels(policy);
    return {
      ok: false,
      reason:
        accepted.length > 0
          ? `Discord message links are disabled. Accepted: ${accepted.join(', ')}.`
          : "No evidence link types are currently allowed by this event's settings.",
    };
  }

  const accepted = listAcceptedCategoryLabels(policy);
  if (accepted.length === 0) {
    return {
      ok: false,
      reason: "No evidence link types are currently allowed by this event's settings.",
    };
  }

  return {
    ok: false,
    reason: `Link host "${displayHost}" is not allowed. Accepted: ${accepted.join(', ')}.`,
  };
}

// ============================================================================
// UI Summary & Placeholder Helpers
// ============================================================================

export interface EvidencePolicyDescription {
  headline: string;
  bullets: string[];
  discordTip: boolean;
}

export function describeEvidenceLinkPolicy(
  policyInput: EvidenceLinkPolicy | null | undefined,
  eventGuildId?: string | null
): EvidencePolicyDescription {
  const policy = resolveEvidenceLinkPolicy(policyInput);

  if (policy.allowAny) {
    return {
      headline: 'Any valid http(s):// link accepted',
      bullets: [
        'Any valid website URL starting with https:// or http:// (must include a real domain like .com or .cc).',
      ],
      discordTip: false,
    };
  }

  const bullets: string[] = [];
  const headlineParts: string[] = [];

  if (policy.allowDiscord) {
    const guildInfo = policy.discordRestrictGuilds
      ? getEffectiveAllowedDiscordGuildIds(policy, eventGuildId)
      : { ids: [] as string[], source: 'none' as const };
    if (policy.discordRestrictGuilds && guildInfo.ids.length > 0) {
      const serverText =
        guildInfo.ids.length === 1
          ? guildInfo.source === 'override'
            ? `server ${guildInfo.ids[0]}`
            : "this event's Discord server"
          : `${guildInfo.ids.length} allowed Discord servers`;
      bullets.push(`Discord message links from ${serverText}.`);
      headlineParts.push('Discord messages (restricted server)');
    } else {
      bullets.push('Discord message links (discord.com/channels/...).');
      headlineParts.push('Discord messages');
    }
  }

  if (policy.allowImages) {
    if (policy.imageScope === 'any') {
      bullets.push(
        policy.allowGalleries
          ? 'Direct image links (.png, .jpg, .webp, .gif) from any site, plus trusted gallery pages.'
          : 'Direct image links (.png, .jpg, .webp, .gif) from any site.'
      );
      headlineParts.push('any direct image');
    } else {
      const labels = EVIDENCE_IMAGE_HOSTS.filter((h) => policy.imageHosts.includes(h.id)).map(
        (h) => h.label
      );
      if (labels.length > 0) {
        bullets.push(
          `${policy.allowGalleries ? 'Direct images & gallery pages' : 'Direct images only'} from ${labels.join(', ')}.`
        );
        headlineParts.push(
          policy.allowGalleries
            ? `trusted images & galleries (${labels.length})`
            : `trusted images (${labels.length})`
        );
      }
    }
  }

  if (policy.allowClips) {
    const labels = EVIDENCE_CLIP_HOSTS.filter((h) => policy.clipHosts.includes(h.id)).map(
      (h) => h.label
    );
    if (labels.length > 0) {
      bullets.push(`Video & clip links from ${labels.join(', ')}.`);
      headlineParts.push(`clips (${labels.join(', ')})`);
    }
  }

  if (policy.allowCustomDomains && policy.customDomains.length > 0) {
    bullets.push(`Custom allowed domains: ${policy.customDomains.join(', ')}.`);
    headlineParts.push(`custom (${policy.customDomains.length})`);
  }

  if (bullets.length === 0) {
    return {
      headline: 'No link types enabled',
      bullets: ['Enable at least one link category in Submissions settings.'],
      discordTip: false,
    };
  }

  return {
    headline: headlineParts.join(' · '),
    bullets,
    discordTip: policy.allowDiscord,
  };
}

export function getEvidenceUrlPlaceholder(
  policyInput: EvidenceLinkPolicy | null | undefined
): string {
  const policy = resolveEvidenceLinkPolicy(policyInput);
  if (policy.allowAny) return 'https://...';

  const parts: string[] = [];
  if (policy.allowDiscord) parts.push('https://discord.com/channels/...');
  if (policy.allowImages) {
    parts.push(
      policy.imageScope === 'any' || policy.imageHosts.includes('imgur')
        ? 'https://i.imgur.com/...'
        : 'https://i.postimg.cc/...'
    );
  }
  if (parts.length < 2 && policy.allowClips) {
    const firstClip = EVIDENCE_CLIP_HOSTS.find((h) => policy.clipHosts.includes(h.id));
    if (firstClip) parts.push(`https://${firstClip.domains[0]}/...`);
  }
  if (parts.length === 0 && policy.allowCustomDomains && policy.customDomains[0]) {
    parts.push(`https://${policy.customDomains[0]}/...`);
  }
  return parts.length > 0 ? parts.slice(0, 2).join(' or ') : 'https://...';
}
