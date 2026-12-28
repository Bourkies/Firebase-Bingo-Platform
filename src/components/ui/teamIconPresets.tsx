import React from 'react';
import type { TeamIconExpression } from '@/types/team';

export type TeamIconCategory = 'face' | 'shape' | 'osrs' | 'rpg' | 'nature' | 'badge';

export const TEAM_ICON_CATEGORIES: ReadonlyArray<{
  id: TeamIconCategory;
  label: string;
}> = [
  { id: 'face', label: 'Faces' },
  { id: 'shape', label: 'Shapes' },
  { id: 'osrs', label: 'RuneScape' },
  { id: 'rpg', label: 'Combat & RPG' },
  { id: 'nature', label: 'Nature & Beasts' },
  { id: 'badge', label: 'Badges & Fun' },
];

export interface TeamIconPresetMeta {
  id: TeamIconExpression;
  label: string;
  category: TeamIconCategory;
  keywords: readonly string[];
}

export const TEAM_ICON_EXPRESSION_META: ReadonlyArray<TeamIconPresetMeta> = [
  // Faces (12)
  { id: 'classic', label: 'Classic', category: 'face', keywords: ['smiley', 'simple', 'dots', 'mascot'] },
  { id: 'happy', label: 'Happy', category: 'face', keywords: ['smile', 'cheerful', 'friendly'] },
  { id: 'grin', label: 'Grin', category: 'face', keywords: ['big smile', 'teeth', 'hype', 'cheese'] },
  { id: 'wink', label: 'Wink', category: 'face', keywords: ['playful', 'cheeky', 'flirt'] },
  { id: 'cool', label: 'Cool', category: 'face', keywords: ['sunglasses', 'shades', 'chill', 'swag'] },
  { id: 'determined', label: 'Focused', category: 'face', keywords: ['serious', 'angry', 'battle', 'lock in', 'tryhard'] },
  { id: 'surprised', label: 'Surprised', category: 'face', keywords: ['shock', 'wow', 'pog', 'omg'] },
  { id: 'sleepy', label: 'Chill', category: 'face', keywords: ['relaxed', 'calm', 'zen', 'afk', 'snooze'] },
  { id: 'laugh', label: 'Laugh', category: 'face', keywords: ['lol', 'xd', 'haha', 'rofl', 'giggle'] },
  { id: 'blush', label: 'Blush', category: 'face', keywords: ['shy', 'cute', 'kawaii', 'uwu', 'rosy'] },
  { id: 'smirk', label: 'Smirk', category: 'face', keywords: ['sly', 'confident', 'smug', 'ez'] },
  { id: 'star_eyes', label: 'Star Eyes', category: 'face', keywords: ['hype', 'excited', 'drop', 'spoon', 'amazed'] },

  // Shapes (12)
  { id: 'star', label: 'Star', category: 'shape', keywords: ['rating', 'gold', 'spark', 'favorite'] },
  { id: 'diamond', label: 'Diamond', category: 'shape', keywords: ['rhombus', 'gem', 'crystal', 'facet'] },
  { id: 'shield', label: 'Shield', category: 'shape', keywords: ['crest', 'guard', 'tank', 'defense'] },
  { id: 'crown', label: 'Crown', category: 'shape', keywords: ['king', 'queen', 'royal', 'winner', 'champ'] },
  { id: 'heart', label: 'Heart', category: 'shape', keywords: ['hp', 'love', 'life', 'health', 'hitpoints'] },
  { id: 'bolt', label: 'Bolt', category: 'shape', keywords: ['lightning', 'thunder', 'flash', 'speed', 'energy'] },
  { id: 'hexagon', label: 'Hex', category: 'shape', keywords: ['tile', 'polygon', 'grid', 'hive'] },
  { id: 'triangle', label: 'Triangle', category: 'shape', keywords: ['delta', 'pyramid', 'peak', 'triforce'] },
  { id: 'pentagon', label: 'Pentagon', category: 'shape', keywords: ['polygon', 'five', 'badge', 'crest'] },
  { id: 'crescent_star', label: 'Crescent', category: 'shape', keywords: ['lunar', 'emblem', 'moon', 'star', 'mystic'] },
  { id: 'spiral', label: 'Spiral', category: 'shape', keywords: ['swirl', 'vortex', 'hypno', 'portal', 'spin'] },
  { id: 'infinity', label: 'Infinity', category: 'shape', keywords: ['loop', 'forever', 'grind', 'endless', 'eight'] },

  // RuneScape (24)
  { id: 'rune', label: 'Rune', category: 'osrs', keywords: ['runecraft', 'rc', 'stone', 'essence', 'nature', 'law', 'air'] },
  { id: 'dragon', label: 'Dragon', category: 'osrs', keywords: ['drake', 'wyrm', 'vorkath', 'kbd', 'hydra', 'galvek', 'd'] },
  { id: 'potion', label: 'Potion', category: 'osrs', keywords: ['brew', 'herblore', 'flask', 'vial', 'elixir', 'sara brew'] },
  { id: 'fish', label: 'Fish', category: 'osrs', keywords: ['fishing', 'karambwan', 'salmon', 'trout', 'tuna', 'angler'] },
  { id: 'skull', label: 'Skull', category: 'osrs', keywords: ['pk', 'wildy', 'death', 'skulled', 'reaper', 'wilderness'] },
  { id: 'partyhat', label: 'Partyhat', category: 'osrs', keywords: ['phat', 'rare', 'paper', 'hat', 'rich', 'crown'] },
  { id: 'santa_hat', label: 'Santa Hat', category: 'osrs', keywords: ['christmas', 'holiday', 'rare', 'festive', 'xmas'] },
  { id: 'fire_cape', label: 'Fire Cape', category: 'osrs', keywords: ['jad', 'tzhaar', 'fight caves', 'inferno', 'cheese cape', 'lava'] },
  { id: 'scimitar', label: 'Scimitar', category: 'osrs', keywords: ['dscim', 'scimmy', 'dragon', 'slash', 'melee', 'monkey madness'] },
  { id: 'whip', label: 'Whip', category: 'osrs', keywords: ['abyssal', 'abby', 'slayer', 'tentacle', 'melee'] },
  { id: 'dds', label: 'DDS', category: 'osrs', keywords: ['dragon dagger', 'poison', 'p++', 'spec', 'pk', 'ko'] },
  { id: 'godsword', label: 'Godsword', category: 'osrs', keywords: ['ags', 'bgs', 'sgs', 'zgs', 'gwd', 'spec', 'blade'] },
  { id: 'trident', label: 'Trident', category: 'osrs', keywords: ['seas', 'swamp', 'kraken', 'magic', 'mage', 'zulrah'] },
  { id: 'spellbook', label: 'Spellbook', category: 'osrs', keywords: ['magic', 'mage', 'ancients', 'lunar', 'arceuus', 'tome', 'book'] },
  { id: 'clue_scroll', label: 'Clue Scroll', category: 'osrs', keywords: ['clue', 'treasure', 'casket', 'master', 'elite', 'hard', 'map'] },
  { id: 'coins', label: 'Coins', category: 'osrs', keywords: ['gp', 'gold', 'cash', 'stack', 'money', 'loot', 'bank'] },
  { id: 'pickaxe', label: 'Pickaxe', category: 'osrs', keywords: ['mining', 'ore', 'dpick', 'motherlode', 'mlm', 'rock'] },
  { id: 'anvil', label: 'Anvil', category: 'osrs', keywords: ['smithing', 'forge', 'bar', 'metal', 'craft', 'varrock'] },
  { id: 'herbs', label: 'Herbs', category: 'osrs', keywords: ['herblore', 'ranarr', 'snapdragon', 'weed', 'farming', 'grimy'] },
  { id: 'prayer', label: 'Prayer', category: 'osrs', keywords: ['pray', 'piety', 'rigour', 'overhead', 'protect', 'bones', 'flick'] },
  { id: 'slayer_helm', label: 'Slayer Helm', category: 'osrs', keywords: ['slayer', 'task', 'mask', 'helmet', 'imbued', 'duradel'] },
  { id: 'cannon', label: 'Cannon', category: 'osrs', keywords: ['dwarf', 'multicannon', 'cball', 'slayer', 'boom'] },
  { id: 'chest', label: 'Chest', category: 'osrs', keywords: ['loot', 'cox', 'tob', 'toa', 'purple', 'barrows', 'treasure'] },
  { id: 'campfire', label: 'Campfire', category: 'osrs', keywords: ['firemaking', 'fm', 'bonfire', 'logs', 'wintertodt', 'cook'] },

  // Combat & RPG (18)
  { id: 'sword', label: 'Sword', category: 'rpg', keywords: ['blade', 'melee', 'weapon', 'longsword', 'knight'] },
  { id: 'swords', label: 'Swords', category: 'rpg', keywords: ['crossed', 'duel', 'pvp', 'combat', 'arena', 'clash'] },
  { id: 'axe', label: 'Axe', category: 'rpg', keywords: ['battleaxe', 'hatchet', 'woodcut', 'wc', 'chop'] },
  { id: 'bow', label: 'Bow', category: 'rpg', keywords: ['ranged', 'arrow', 'archery', 'tbow', 'longbow', 'bowfa'] },
  { id: 'staff', label: 'Staff', category: 'rpg', keywords: ['mage', 'magic', 'wizard', 'wand', 'orb', 'shadow'] },
  { id: 'helm', label: 'Helm', category: 'rpg', keywords: ['helmet', 'armor', 'knight', 'ironman', 'med', 'full'] },
  { id: 'dagger', label: 'Dagger', category: 'rpg', keywords: ['dirk', 'knife', 'stab', 'rogue', 'thieving', 'assassin'] },
  { id: 'hammer', label: 'Hammer', category: 'rpg', keywords: ['warhammer', 'dwh', 'maul', 'crush', 'smash', 'elder'] },
  { id: 'spear', label: 'Spear', category: 'rpg', keywords: ['hasta', 'lance', 'pike', 'jab', 'corp', 'zspear'] },
  { id: 'mace', label: 'Mace', category: 'rpg', keywords: ['flail', 'morningstar', 'crush', 'cleric', 'spiked'] },
  { id: 'crossbow', label: 'Crossbow', category: 'rpg', keywords: ['acb', 'zcb', 'rcb', 'bolt', 'ranged', 'xbow'] },
  { id: 'quiver', label: 'Quiver', category: 'rpg', keywords: ['arrows', 'colosseum', 'dizana', 'ranged', 'ammo', 'cape'] },
  { id: 'buckler', label: 'Buckler', category: 'rpg', keywords: ['round shield', 'defender', 'ward', 'tank', 'block'] },
  { id: 'gauntlet', label: 'Gauntlet', category: 'rpg', keywords: ['glove', 'fist', 'punch', 'barrows gloves', 'corrupted', 'cg'] },
  { id: 'boots', label: 'Boots', category: 'rpg', keywords: ['prims', 'pegs', 'dragon boots', 'agility', 'speed', 'shoes'] },
  { id: 'cloak', label: 'Cloak', category: 'rpg', keywords: ['hood', 'cape', 'rogue', 'mage', 'mantle', 'max'] },
  { id: 'ring', label: 'Ring', category: 'rpg', keywords: ['berserker', 'ultor', 'lightbearer', 'jewel', 'band', 'loot'] },
  { id: 'amulet', label: 'Amulet', category: 'rpg', keywords: ['glory', 'fury', 'torture', 'anguish', 'neck', 'pendant', 'zenyte'] },

  // Nature & Beasts (22)
  { id: 'flame', label: 'Flame', category: 'nature', keywords: ['fire', 'blaze', 'heat', 'burn', 'ember'] },
  { id: 'droplet', label: 'Droplet', category: 'nature', keywords: ['water', 'tear', 'rain', 'ocean', 'aqua'] },
  { id: 'leaf', label: 'Leaf', category: 'nature', keywords: ['farming', 'nature', 'plant', 'forest', 'green'] },
  { id: 'moon', label: 'Moon', category: 'nature', keywords: ['night', 'crescent', 'astral', 'lunar', 'sleep'] },
  { id: 'sun', label: 'Sun', category: 'nature', keywords: ['day', 'solar', 'light', 'dawn', 'bright'] },
  { id: 'snowflake', label: 'Snowflake', category: 'nature', keywords: ['ice', 'frost', 'winter', 'barrage', 'cold'] },
  { id: 'paw', label: 'Paw', category: 'nature', keywords: ['pet', 'hunter', 'beast', 'dog', 'cat', 'wolf'] },
  { id: 'crab', label: 'Crab', category: 'nature', keywords: ['sand crab', 'rock crab', 'afk', 'claw', 'shell', 'beach'] },
  { id: 'shrimp', label: 'Shrimp', category: 'nature', keywords: ['prawn', 'fishing', 'noob', 'level 1', 'seafood', 'lobster'] },
  { id: 'octopus', label: 'Octopus', category: 'nature', keywords: ['kraken', 'squid', 'tentacle', 'ocean', 'sea'] },
  { id: 'shark', label: 'Shark', category: 'nature', keywords: ['food', 'heal', 'ocean', 'jaws', 'fin', 'fishing'] },
  { id: 'wolf', label: 'Wolf', category: 'nature', keywords: ['pack', 'doggo', 'hound', 'dire', 'alpha', 'beast'] },
  { id: 'owl', label: 'Owl', category: 'nature', keywords: ['bird', 'wise', 'night', 'hoot', 'hunter'] },
  { id: 'phoenix', label: 'Phoenix', category: 'nature', keywords: ['bird', 'pet', 'wt', 'wintertodt', 'rebirth', 'fire'] },
  { id: 'butterfly', label: 'Butterfly', category: 'nature', keywords: ['hunter', 'impling', 'wings', 'moth', 'bug'] },
  { id: 'mushroom', label: 'Mushroom', category: 'nature', keywords: ['shroom', 'fungus', 'fairy ring', 'mort myre', 'toadstool'] },
  { id: 'tree', label: 'Tree', category: 'nature', keywords: ['woodcut', 'wc', 'oak', 'yew', 'magic', 'redwood', 'forest'] },
  { id: 'cactus', label: 'Cactus', category: 'nature', keywords: ['desert', 'kharid', 'spike', 'farming', 'plant'] },
  { id: 'mountain', label: 'Mountain', category: 'nature', keywords: ['peak', 'summit', 'alpine', 'climb', 'snow', 'rock'] },
  { id: 'wave', label: 'Wave', category: 'nature', keywords: ['ocean', 'surf', 'water', 'tsunami', 'tide', 'sailing'] },
  { id: 'tornado', label: 'Tornado', category: 'nature', keywords: ['wind', 'storm', 'cyclone', 'twister', 'air', 'hunllef'] },
  { id: 'comet', label: 'Comet', category: 'nature', keywords: ['shooting star', 'meteor', 'space', 'falling', 'astral'] },

  // Badges & Fun (20)
  { id: 'trophy', label: 'Trophy', category: 'badge', keywords: ['cup', 'win', 'champion', 'award', 'first'] },
  { id: 'gem', label: 'Gem', category: 'badge', keywords: ['ruby', 'emerald', 'crafting', 'jewel', 'sapphire', 'onyx'] },
  { id: 'dice', label: 'Dice', category: 'badge', keywords: ['rng', 'luck', 'roll', 'spoon', 'drop', 'gamble'] },
  { id: 'anchor', label: 'Anchor', category: 'badge', keywords: ['sailing', 'sea', 'ship', 'pirate', 'barrelchest'] },
  { id: 'compass', label: 'Compass', category: 'badge', keywords: ['explore', 'quest', 'map', 'north', 'clue'] },
  { id: 'flag', label: 'Flag', category: 'badge', keywords: ['banner', 'clan', 'pennant', 'capture', 'cw'] },
  { id: 'medal', label: 'Medal', category: 'badge', keywords: ['award', 'ribbon', 'gold', 'rank', 'badge', 'winner'] },
  { id: 'key', label: 'Key', category: 'badge', keywords: ['crystal key', 'muddy', 'unlock', 'chest', 'brimstone', 'larran'] },
  { id: 'hourglass', label: 'Hourglass', category: 'badge', keywords: ['time', 'timer', 'race', 'speedrun', 'clock', 'sand'] },
  { id: 'bell', label: 'Bell', category: 'badge', keywords: ['ring', 'alert', 'ping', 'notification', 'chime'] },
  { id: 'lantern', label: 'Lantern', category: 'badge', keywords: ['light', 'lamp', 'abyssal', 'gotr', 'cave', 'dark'] },
  { id: 'candle', label: 'Candle', category: 'badge', keywords: ['wax', 'light', 'flame', 'cave', 'glow'] },
  { id: 'book', label: 'Book', category: 'badge', keywords: ['tome', 'lore', 'quest', 'guide', 'diary', 'read'] },
  { id: 'feather', label: 'Feather', category: 'badge', keywords: ['quill', 'light', 'fletching', 'bird', 'write'] },
  { id: 'music_note', label: 'Music', category: 'badge', keywords: ['song', 'sea shanty', 'audio', 'melody', 'sound', 'cape'] },
  { id: 'gamepad', label: 'Gamepad', category: 'badge', keywords: ['controller', 'gaming', 'play', 'retro', 'console'] },
  { id: 'target', label: 'Target', category: 'badge', keywords: ['bullseye', 'aim', 'goal', 'objective', 'dart', 'snipe'] },
  { id: 'rocket', label: 'Rocket', category: 'badge', keywords: ['moon', 'boost', 'fast', 'launch', 'space', 'speed'] },
  { id: 'magnet', label: 'Magnet', category: 'badge', keywords: ['avas', 'attract', 'pull', 'rng', 'spoon'] },
  { id: 'ghost', label: 'Ghost', category: 'badge', keywords: ['spooky', 'ectophial', 'boo', 'spirit', 'dead', 'halloween'] },
];

const TEAM_ICON_META_BY_ID = new Map<TeamIconExpression, TeamIconPresetMeta>(
  TEAM_ICON_EXPRESSION_META.map((m) => [m.id, m])
);

export const FACE_PRESET_SET: ReadonlySet<TeamIconExpression> = new Set<TeamIconExpression>(
  TEAM_ICON_EXPRESSION_META.filter((m) => m.category === 'face').map((m) => m.id)
);

export function getTeamIconPresetMeta(
  expression: TeamIconExpression | null | undefined
): TeamIconPresetMeta {
  return (
    TEAM_ICON_META_BY_ID.get(expression ?? 'classic') ?? TEAM_ICON_EXPRESSION_META[0]
  );
}

export function renderMascotFace(
  expression: TeamIconExpression,
  ink: string,
  accent: string
): React.ReactNode {
  switch (expression) {
    case 'happy':
      return (
        <>
          <circle cx="13.2" cy="14.2" r="1.35" fill={ink} />
          <circle cx="18.8" cy="14.2" r="1.35" fill={ink} />
          <path
            d="M12.6 17.6c.9 1.65 2.15 2.4 3.4 2.4s2.5-.75 3.4-2.4"
            fill="none"
            stroke={ink}
            strokeWidth="1.55"
            strokeLinecap="round"
          />
        </>
      );
    case 'grin':
      return (
        <>
          <circle cx="13.2" cy="13.8" r="1.3" fill={ink} />
          <circle cx="18.8" cy="13.8" r="1.3" fill={ink} />
          <path d="M11.9 17h8.2c-.3 2.55-1.95 4.1-4.1 4.1s-3.8-1.55-4.1-4.1Z" fill={ink} />
          <path d="M13 17.9h6" stroke="#ffffff" strokeWidth="1.15" strokeLinecap="round" opacity="0.88" />
        </>
      );
    case 'wink':
      return (
        <>
          <circle cx="13.1" cy="14.2" r="1.35" fill={ink} />
          <path
            d="M17.3 14.3c.6-.95 1.9-.95 2.6 0"
            fill="none"
            stroke={ink}
            strokeWidth="1.55"
            strokeLinecap="round"
          />
          <path
            d="M12.8 17.7c.95 1.55 2.1 2.25 3.3 2.25s2.25-.65 3.1-1.95"
            fill="none"
            stroke={ink}
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </>
      );
    case 'cool':
      return (
        <>
          <rect x="10.1" y="12.2" width="5.2" height="3.6" rx="1.2" fill={ink} />
          <rect x="16.7" y="12.2" width="5.2" height="3.6" rx="1.2" fill={ink} />
          <path d="M15.1 13.7h1.8" stroke={ink} strokeWidth="1.4" />
          <path d="M11.3 13.4l1.5-.2" stroke="#ffffff" strokeWidth="0.8" strokeLinecap="round" opacity="0.45" />
          <path d="M17.9 13.4l1.5-.2" stroke="#ffffff" strokeWidth="0.8" strokeLinecap="round" opacity="0.45" />
          <path
            d="M13.2 18.6c1.25.85 3.15.85 5.2-.45"
            fill="none"
            stroke={ink}
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </>
      );
    case 'determined':
      return (
        <>
          <path d="M11.4 12.6l3.3 1.2" stroke={ink} strokeWidth="1.4" strokeLinecap="round" />
          <path d="M20.6 12.6l-3.3 1.2" stroke={ink} strokeWidth="1.4" strokeLinecap="round" />
          <circle cx="13.3" cy="15.1" r="1.25" fill={ink} />
          <circle cx="18.7" cy="15.1" r="1.25" fill={ink} />
          <path d="M13.3 18.9h5.4" stroke={ink} strokeWidth="1.55" strokeLinecap="round" />
        </>
      );
    case 'surprised':
      return (
        <>
          <circle cx="13.1" cy="13.7" r="1.65" fill={ink} />
          <circle cx="18.9" cy="13.7" r="1.65" fill={ink} />
          <circle cx="13.5" cy="13.2" r="0.45" fill="#ffffff" opacity="0.7" />
          <circle cx="19.3" cy="13.2" r="0.45" fill="#ffffff" opacity="0.7" />
          <ellipse cx="16" cy="18.6" rx="1.65" ry="2.05" fill={ink} />
        </>
      );
    case 'sleepy':
      return (
        <>
          <path
            d="M11.7 14.5c.75.85 2.05.85 2.8 0"
            fill="none"
            stroke={ink}
            strokeWidth="1.45"
            strokeLinecap="round"
          />
          <path
            d="M17.5 14.5c.75.85 2.05.85 2.8 0"
            fill="none"
            stroke={ink}
            strokeWidth="1.45"
            strokeLinecap="round"
          />
          <path
            d="M13.6 18.3c.7.6 1.65.8 2.4.8s1.7-.2 2.4-.8"
            fill="none"
            stroke={ink}
            strokeWidth="1.45"
            strokeLinecap="round"
          />
        </>
      );
    case 'laugh':
      return (
        <>
          <path
            d="M11.5 13l2.4 1.2-2.4 1.2"
            fill="none"
            stroke={ink}
            strokeWidth="1.45"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M20.5 13l-2.4 1.2 2.4 1.2"
            fill="none"
            stroke={ink}
            strokeWidth="1.45"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path d="M11.6 16.9h8.8c-.35 2.75-2 4.35-4.4 4.35s-4.05-1.6-4.4-4.35Z" fill={ink} />
          <path d="M12.9 17.8h6.2" stroke="#ffffff" strokeWidth="1.1" strokeLinecap="round" opacity="0.9" />
          <path
            d="M10.4 15.8l-1.2 1.8"
            stroke={accent}
            strokeWidth="1.2"
            strokeLinecap="round"
            opacity="0.85"
          />
          <path
            d="M21.6 15.8l1.2 1.8"
            stroke={accent}
            strokeWidth="1.2"
            strokeLinecap="round"
            opacity="0.85"
          />
        </>
      );
    case 'blush':
      return (
        <>
          <circle cx="13.1" cy="14.1" r="1.3" fill={ink} />
          <circle cx="18.9" cy="14.1" r="1.3" fill={ink} />
          <circle cx="13.5" cy="13.6" r="0.4" fill="#ffffff" opacity="0.75" />
          <circle cx="19.3" cy="13.6" r="0.4" fill="#ffffff" opacity="0.75" />
          <g stroke={accent} strokeWidth="1" strokeLinecap="round" opacity="0.72">
            <line x1="10.2" y1="16.9" x2="11" y2="15.8" />
            <line x1="11.6" y1="17.1" x2="12.4" y2="16" />
            <line x1="19.6" y1="17.1" x2="20.4" y2="16" />
            <line x1="21" y1="16.9" x2="21.8" y2="15.8" />
          </g>
          <path
            d="M14.1 18.4c.55.8 1.2 1.15 1.9 1.15s1.35-.35 1.9-1.15"
            fill="none"
            stroke={ink}
            strokeWidth="1.4"
            strokeLinecap="round"
          />
        </>
      );
    case 'smirk':
      return (
        <>
          <path d="M11.6 12.8l2.9.6" stroke={ink} strokeWidth="1.25" strokeLinecap="round" />
          <path d="M17.4 12.7c.9-.7 2-.7 2.9 0" fill="none" stroke={ink} strokeWidth="1.25" strokeLinecap="round" />
          <circle cx="13.2" cy="14.7" r="1.25" fill={ink} />
          <circle cx="18.8" cy="14.5" r="1.35" fill={ink} />
          <path
            d="M12.6 18.5c2 .6 4.4.35 6.4-1.35"
            fill="none"
            stroke={ink}
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          <circle cx="19.8" cy="16.5" r="0.65" fill={accent} opacity="0.85" />
        </>
      );
    case 'star_eyes':
      return (
        <>
          <polygon
            points="12.6,11.6 13.4,13.4 15.3,13.6 13.9,14.9 14.3,16.8 12.6,15.8 10.9,16.8 11.3,14.9 9.9,13.6 11.8,13.4"
            fill={accent}
            stroke={ink}
            strokeWidth="0.9"
            strokeLinejoin="round"
          />
          <polygon
            points="19.4,11.6 20.2,13.4 22.1,13.6 20.7,14.9 21.1,16.8 19.4,15.8 17.7,16.8 18.1,14.9 16.7,13.6 18.6,13.4"
            fill={accent}
            stroke={ink}
            strokeWidth="0.9"
            strokeLinejoin="round"
          />
          <path
            d="M13 18.1c.85 1.75 2 2.45 3 2.45s2.15-.7 3-2.45"
            fill="none"
            stroke={ink}
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </>
      );
    case 'classic':
    default:
      return (
        <>
          <circle cx="13.5" cy="14.5" r="1.45" fill={ink} />
          <circle cx="18.5" cy="14.5" r="1.45" fill={ink} />
        </>
      );
  }
}

export function renderTeamIconEmblem(
  shape: TeamIconExpression,
  primary: string,
  secondary: string,
  ink: string
): React.ReactNode {
  const isSolid = primary.toLowerCase() === secondary.toLowerCase();
  const accent = isSolid ? ink : secondary;

  switch (shape) {
    // ── Shapes (12) ──────────────────────────────────────────────────────────
    case 'star':
      return (
        <>
          <polygon
            points="16,7.2 18.6,12.6 24.5,13.4 20.2,17.5 21.3,23.3 16,20.5 10.7,23.3 11.8,17.5 7.5,13.4 13.4,12.6"
            fill={primary}
            stroke={ink}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <circle cx="16" cy="15.8" r="2" fill={accent} opacity="0.82" />
        </>
      );
    case 'diamond':
      return (
        <>
          <polygon
            points="16,6.8 24.4,16 16,25.2 7.6,16"
            fill={primary}
            stroke={ink}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <polygon
            points="16,10.6 20.6,16 16,21.4 11.4,16"
            fill={accent}
            opacity="0.78"
          />
          <polygon points="16,10.6 20.6,16 16,16" fill="#ffffff" opacity="0.28" />
        </>
      );
    case 'shield':
      return (
        <>
          <path
            d="M16 7.4L23.2 10.2V15.5C23.2 20.1 19.9 23.1 16 24.8C12.1 23.1 8.8 20.1 8.8 15.5V10.2L16 7.4Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <path
            d="M16 10.6V21.5"
            stroke={accent}
            strokeWidth="1.8"
            strokeLinecap="round"
            opacity="0.85"
          />
          <path
            d="M12.2 14.5H19.8"
            stroke={accent}
            strokeWidth="1.8"
            strokeLinecap="round"
            opacity="0.85"
          />
        </>
      );
    case 'crown':
      return (
        <>
          <path
            d="M8.5 22L7.5 11.8L12.4 15.5L16 9.5L19.6 15.5L24.5 11.8L23.5 22H8.5Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <rect x="8.6" y="20.4" width="14.8" height="2.6" rx="1" fill={accent} opacity="0.9" />
          <circle cx="16" cy="9.2" r="1.4" fill={accent} />
        </>
      );
    case 'heart':
      return (
        <>
          <path
            d="M16 24C16 24 7.6 18.8 7.6 13.1C7.6 10.1 9.9 8.1 12.6 8.1C14.3 8.1 15.4 9 16 10.2C16.6 9 17.7 8.1 19.4 8.1C22.1 8.1 24.4 10.1 24.4 13.1C24.4 18.8 16 24 16 24Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <path
            d="M16 12.3C14.9 10.8 12.6 10.8 11.5 12.1C10.8 13 10.8 14.3 11.5 15.2"
            fill="none"
            stroke={accent}
            strokeWidth="1.7"
            strokeLinecap="round"
            opacity="0.82"
          />
        </>
      );
    case 'bolt':
      return (
        <>
          <polygon
            points="17.8,6.8 9.2,17.2 15.2,17.2 14.2,25.2 22.8,14.8 16.8,14.8"
            fill={primary}
            stroke={ink}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <polyline
            points="17.1,9.7 13,15.4 16.6,15.4 15.8,21"
            fill="none"
            stroke={accent}
            strokeWidth="1.45"
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity="0.85"
          />
        </>
      );
    case 'hexagon':
      return (
        <>
          <polygon
            points="16,7.4 23.6,11.7 23.6,20.3 16,24.6 8.4,20.3 8.4,11.7"
            fill={primary}
            stroke={ink}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <polygon
            points="16,11.3 20.1,13.6 20.1,18.4 16,20.7 11.9,18.4 11.9,13.6"
            fill="none"
            stroke={accent}
            strokeWidth="1.7"
            opacity="0.85"
          />
        </>
      );
    case 'triangle':
      return (
        <>
          <polygon
            points="16,7.8 24.4,22.8 7.6,22.8"
            fill={primary}
            stroke={ink}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <polygon
            points="16,13 20.4,20.8 11.6,20.8"
            fill={accent}
            opacity="0.82"
          />
        </>
      );
    case 'pentagon':
      return (
        <>
          <polygon
            points="16,7.2 24.4,13.3 21.2,23.2 10.8,23.2 7.6,13.3"
            fill={primary}
            stroke={ink}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <polygon
            points="16,11.3 20.4,14.5 18.7,19.7 13.3,19.7 11.6,14.5"
            fill="none"
            stroke={accent}
            strokeWidth="1.65"
            strokeLinejoin="round"
            opacity="0.88"
          />
          <circle cx="16" cy="15.8" r="1.35" fill={accent} />
        </>
      );
    case 'crescent_star':
      return (
        <>
          <path
            d="M19.8 20.8C15.1 21.8 10.8 18.6 10.6 13.8C10.5 11.5 11.4 9.4 12.9 7.8C9 8.9 6.6 12.8 7.4 17C8.2 21.4 12.4 24.5 16.9 23.8C19.8 23.3 22.1 21.6 23.5 19.3C22.4 20 21.1 20.5 19.8 20.8Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.15"
            strokeLinejoin="round"
          />
          <polygon
            points="19.6,7.6 20.9,11 24.3,12.3 20.9,13.6 19.6,17 18.3,13.6 14.9,12.3 18.3,11"
            fill={accent}
            stroke={ink}
            strokeWidth="0.9"
            strokeLinejoin="round"
          />
        </>
      );
    case 'spiral':
      return (
        <>
          <path
            d="M16 15.8C16 14.8 16.9 14.1 17.9 14.3C19.3 14.6 20 16.1 19.5 17.5C18.8 19.4 16.4 20.2 14.4 19.4C11.7 18.2 10.7 14.8 12.1 12.1C13.8 8.9 18 8 21 10.1C22.9 11.4 23.6 13.8 23.1 16.2"
            fill="none"
            stroke={ink}
            strokeWidth="3.6"
            strokeLinecap="round"
          />
          <path
            d="M16 15.8C16 14.8 16.9 14.1 17.9 14.3C19.3 14.6 20 16.1 19.5 17.5C18.8 19.4 16.4 20.2 14.4 19.4C11.7 18.2 10.7 14.8 12.1 12.1C13.8 8.9 18 8 21 10.1C22.9 11.4 23.6 13.8 23.1 16.2"
            fill="none"
            stroke={primary}
            strokeWidth="2.1"
            strokeLinecap="round"
          />
          <path
            d="M16 15.8C16 14.8 16.9 14.1 17.9 14.3C19.3 14.6 20 16.1 19.5 17.5C18.8 19.4 16.4 20.2 14.4 19.4"
            fill="none"
            stroke={accent}
            strokeWidth="1.4"
            strokeLinecap="round"
          />
          <circle cx="16" cy="15.8" r="1.35" fill={accent} />
        </>
      );
    case 'infinity':
      return (
        <>
          <path
            d="M16 16C14.1 12.7 12.2 11.7 10.6 12.4C8.8 13.3 8.5 15.6 9.3 17.6C10.1 19.5 12.4 20.3 14.2 18.5L17.8 13.5C19.6 11.7 21.9 12.5 22.7 14.4C23.5 16.4 23.2 18.7 21.4 19.6C19.8 20.3 17.9 19.3 16 16Z"
            fill="none"
            stroke={ink}
            strokeWidth="4.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M16 16C14.1 12.7 12.2 11.7 10.6 12.4C8.8 13.3 8.5 15.6 9.3 17.6C10.1 19.5 12.4 20.3 14.2 18.5L17.8 13.5C19.6 11.7 21.9 12.5 22.7 14.4C23.5 16.4 23.2 18.7 21.4 19.6C19.8 20.3 17.9 19.3 16 16Z"
            fill="none"
            stroke={primary}
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M17.8 13.5C19.6 11.7 21.9 12.5 22.7 14.4C23.5 16.4 23.2 18.7 21.4 19.6"
            fill="none"
            stroke={accent}
            strokeWidth="1.7"
            strokeLinecap="round"
          />
          <circle cx="11.6" cy="16" r="1.15" fill={accent} />
        </>
      );

    // ── RuneScape (24) ───────────────────────────────────────────────────────
    case 'rune':
      return (
        <>
          <path
            d="M10.2 10.2C12 8.1 14.4 7.3 16.7 7.6C19.8 8 22.7 10.5 23.4 14.5C24.1 18.8 22 23.2 17.8 24.2C14.1 25 9.8 23.2 8.6 19.1C7.6 15.8 8.4 12.3 10.2 10.2Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.25"
            strokeLinejoin="round"
          />
          <path
            d="M10.9 11.4C12.3 9.7 14.3 9.1 16.2 9.2C18.1 9.3 19.8 10.2 20.8 11.6"
            fill="none"
            stroke="#ffffff"
            strokeWidth="1.2"
            strokeLinecap="round"
            opacity="0.34"
          />
          <path
            d="M11 21.3C12.8 22.7 15.2 23.2 17.5 22.8C19.5 22.4 21 21.2 21.8 19.6"
            fill="none"
            stroke={ink}
            strokeWidth="1.2"
            strokeLinecap="round"
            opacity="0.28"
          />
          <g
            transform="translate(0.55 0.55)"
            fill="none"
            stroke={ink}
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity="0.35"
          >
            <path d="M16 10.6L19.6 14.2L12.8 20.8" />
            <path d="M16 10.6L12.4 14.2L19.2 20.8" />
          </g>
          <g
            fill="none"
            stroke={accent}
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M16 10.6L19.6 14.2L12.8 20.8" />
            <path d="M16 10.6L12.4 14.2L19.2 20.8" />
          </g>
        </>
      );
    case 'dragon':
      return (
        <>
          <polygon
            points="14.2,11.8 8.4,7.6 11.2,13.6"
            fill={accent}
            stroke={ink}
            strokeWidth="1"
            strokeLinejoin="round"
          />
          <polygon
            points="12.2,15 7.4,13.2 10.6,17.6"
            fill={accent}
            stroke={ink}
            strokeWidth="1"
            strokeLinejoin="round"
          />
          <polygon
            points="21.8,14.4 23.8,11.8 23.6,15.4"
            fill={accent}
            stroke={ink}
            strokeWidth="0.9"
            strokeLinejoin="round"
          />
          <path
            d="M10.4 23.6L9.4 18.4L11.4 12.6L16.2 11L21.4 13.8L24.8 15.6L24.2 17.8L18.2 18.2L22.6 20.6L20.8 22.6L15.4 20.6L14.2 23.6Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <polygon
            points="15.4,14.8 19.6,14 18.2,16.6"
            fill={accent}
            stroke={ink}
            strokeWidth="0.85"
            strokeLinejoin="round"
          />
          <polygon points="22.4,17.8 21.5,19.4 20.4,17.9" fill="#ffffff" opacity="0.9" />
          <circle cx="22.8" cy="15.7" r="0.7" fill={ink} />
          <path
            d="M11.6 18.6L13.8 19.8L12.6 22.2"
            fill="none"
            stroke={accent}
            strokeWidth="1.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      );
    case 'potion':
      return (
        <>
          <rect x="13.4" y="7.2" width="5.2" height="3.2" rx="1" fill={accent} stroke={ink} strokeWidth="1" />
          <path
            d="M13.8 10.4H18.2V13.4L22.6 20.4C23.5 21.9 22.4 23.8 20.6 23.8H11.4C9.6 23.8 8.5 21.9 9.4 20.4L13.8 13.4V10.4Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.15"
            strokeLinejoin="round"
          />
          <path
            d="M11.6 18.8H20.4L21.5 20.6C22 21.5 21.4 22.6 20.3 22.6H11.7C10.6 22.6 10 21.5 10.5 20.6L11.6 18.8Z"
            fill={accent}
            opacity="0.9"
          />
        </>
      );
    case 'fish':
      return (
        <>
          <polygon points="11.2,16 6.8,11.6 6.8,20.4" fill={accent} stroke={ink} strokeWidth="1" strokeLinejoin="round" />
          <ellipse cx="17.8" cy="16" rx="7.2" ry="5" fill={primary} stroke={ink} strokeWidth="1.15" />
          <circle cx="21.4" cy="14.7" r="1.1" fill={ink} />
          <path d="M16.4 13.4C15 14.8 15 17.2 16.4 18.6" fill="none" stroke={accent} strokeWidth="1.5" strokeLinecap="round" />
        </>
      );
    case 'skull':
      return (
        <>
          <path
            d="M16 7.4C11.4 7.4 8.6 10.5 8.6 14.6C8.6 17.3 9.9 19.3 11.8 20.3V23.4H20.2V20.3C22.1 19.3 23.4 17.3 23.4 14.6C23.4 10.5 20.6 7.4 16 7.4Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.15"
            strokeLinejoin="round"
          />
          <circle cx="13.2" cy="14.9" r="2.1" fill={accent} />
          <circle cx="18.8" cy="14.9" r="2.1" fill={accent} />
          <path d="M14.2 21.4V23.2M17.8 21.4V23.2" stroke={ink} strokeWidth="1.2" strokeLinecap="round" />
        </>
      );
    case 'partyhat':
      return (
        <>
          <polygon
            points="7.4,22.4 7.8,10.6 11.8,14.8 16,9.4 20.2,14.8 24.2,10.6 24.6,22.4"
            fill={primary}
            stroke={ink}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <polyline
            points="8,19.4 11.2,17.2 13.6,19.6 16,17.2 18.4,19.6 20.8,17.2 24,19.4"
            fill="none"
            stroke={accent}
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <line x1="8" y1="21.2" x2="24" y2="21.2" stroke={accent} strokeWidth="1.4" strokeLinecap="round" opacity="0.7" />
        </>
      );
    case 'santa_hat':
      return (
        <>
          <path
            d="M8.8 19.8C9.2 13.6 13.2 8.2 19.2 8.6C22.4 8.8 23.6 11.6 22.8 16.4L19.4 15.8C19.6 13.2 18.8 12.2 17.6 12.2C15.8 12.2 14.4 14.6 14 19.8Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <rect
            x="7.4"
            y="19.2"
            width="14.2"
            height="4.4"
            rx="2.2"
            fill={accent}
            stroke={ink}
            strokeWidth="1.15"
          />
          <circle cx="22.4" cy="18.2" r="2.6" fill={accent} stroke={ink} strokeWidth="1.1" />
        </>
      );
    case 'fire_cape':
      return (
        <>
          <path
            d="M11.6 7.4H20.4L23.4 21.8L20.8 24L18.4 22L16 24.6L13.6 22L11.2 24L8.6 21.8Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <path
            d="M12.6 10.6C14 12.2 18 12.2 19.4 10.6"
            fill="none"
            stroke={accent}
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          <path
            d="M16 12.8C18.6 15.2 19.2 17.8 17.8 20.6C16.8 19.6 16.4 18.4 16 18.4C15.6 18.4 15.2 19.6 14.2 20.6C12.8 17.8 13.4 15.2 16 12.8Z"
            fill={accent}
          />
          <path
            d="M11.6 15.6C10.8 17.8 11 19.6 11.8 21.2M20.4 15.6C21.2 17.8 21 19.6 20.2 21.2"
            fill="none"
            stroke={accent}
            strokeWidth="1.4"
            strokeLinecap="round"
          />
        </>
      );
    case 'scimitar':
      return (
        <>
          <path
            d="M10.8 17.6C15.2 15.2 19 11.8 22 7.2C24.4 10.6 22.8 16.6 17.6 19.8L12.6 20.4Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <path
            d="M13.2 18.4C16.4 16.8 19.2 14.2 21.2 10.6"
            fill="none"
            stroke="#ffffff"
            strokeWidth="1"
            strokeLinecap="round"
            opacity="0.45"
          />
          <path
            d="M10.2 16.6L14.2 21.4C12.4 23.2 10.4 23.8 8.8 22.2"
            fill="none"
            stroke={accent}
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <line x1="12" y1="19.6" x2="8.4" y2="23.2" stroke={accent} strokeWidth="2.3" strokeLinecap="round" />
          <circle cx="7.9" cy="23.7" r="1.35" fill={primary} stroke={ink} strokeWidth="0.9" />
        </>
      );
    case 'whip':
      return (
        <>
          <path
            d="M11.2 20.2C8.8 17.2 9.1 12.4 12.6 10.2C15.6 8.4 19.8 9.4 21.1 12.3C22.2 14.8 20.2 17.1 17.9 16.7C15.8 16.3 15.5 14 17.1 12.8C18.6 11.7 21 12.2 22.8 15C23.8 16.8 23.7 19.2 22.6 21"
            fill="none"
            stroke={ink}
            strokeWidth="3.4"
            strokeLinecap="round"
          />
          <path
            d="M11.2 20.2C8.8 17.2 9.1 12.4 12.6 10.2C15.6 8.4 19.8 9.4 21.1 12.3C22.2 14.8 20.2 17.1 17.9 16.7C15.8 16.3 15.5 14 17.1 12.8C18.6 11.7 21 12.2 22.8 15C23.8 16.8 23.7 19.2 22.6 21"
            fill="none"
            stroke={primary}
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeDasharray="2.2 1.8"
          />
          <line x1="8.2" y1="23.6" x2="11.8" y2="19.8" stroke={accent} strokeWidth="2.9" strokeLinecap="round" />
          <circle cx="11.6" cy="20" r="1.35" fill={primary} stroke={ink} strokeWidth="0.9" />
          <circle cx="22.6" cy="21.2" r="1.35" fill={accent} stroke={ink} strokeWidth="0.8" />
        </>
      );
    case 'dds':
      return (
        <>
          <path
            d="M13.2 16.2L22.6 7.8L23.4 11.6L16.4 18.8Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <polygon points="18.6,11.4 22.6,7.8 23.4,11.6 20.2,14.8" fill={accent} />
          <circle cx="24" cy="14.2" r="1.15" fill={accent} stroke={ink} strokeWidth="0.7" />
          <path d="M11.6 15L17.4 20.8" stroke={accent} strokeWidth="2.4" strokeLinecap="round" />
          <path d="M13.6 18.8L9 23.4" stroke={accent} strokeWidth="2.3" strokeLinecap="round" />
          <circle cx="8.6" cy="23.8" r="1.4" fill={primary} stroke={ink} strokeWidth="0.9" />
        </>
      );
    case 'godsword':
      return (
        <>
          <polygon
            points="16,6.8 18.6,10.2 18,19.4 14,19.4 13.4,10.2"
            fill={primary}
            stroke={ink}
            strokeWidth="1.15"
            strokeLinejoin="round"
          />
          <line x1="16" y1="9.6" x2="16" y2="17.8" stroke={accent} strokeWidth="1.4" strokeLinecap="round" />
          <path
            d="M8.4 16.6L11.6 19.6H20.4L23.6 16.6L22 20.4L19.4 21H12.6L10 20.4Z"
            fill={accent}
            stroke={ink}
            strokeWidth="1"
            strokeLinejoin="round"
          />
          <line x1="16" y1="21" x2="16" y2="23.4" stroke={accent} strokeWidth="2.6" strokeLinecap="round" />
          <circle cx="16" cy="24" r="1.25" fill={primary} stroke={ink} strokeWidth="0.9" />
        </>
      );
    case 'trident':
      return (
        <>
          <line x1="16" y1="13.8" x2="16" y2="24.8" stroke={accent} strokeWidth="2.4" strokeLinecap="round" />
          <path
            d="M10.2 9.4C9.2 12.6 10.8 14.8 16 14.8C21.2 14.8 22.8 12.6 21.8 9.4"
            fill="none"
            stroke={primary}
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <polygon points="10.2,7.2 8.2,11.2 12.2,10.6" fill={primary} stroke={ink} strokeWidth="0.9" strokeLinejoin="round" />
          <polygon points="21.8,7.2 19.8,10.6 23.8,11.2" fill={primary} stroke={ink} strokeWidth="0.9" strokeLinejoin="round" />
          <polygon points="16,6.8 14,11.2 16,14.8 18,11.2" fill={primary} stroke={ink} strokeWidth="1" strokeLinejoin="round" />
          <circle cx="16" cy="14.8" r="2.1" fill={accent} stroke={ink} strokeWidth="0.95" />
        </>
      );
    case 'spellbook':
      return (
        <>
          <rect
            x="7.4"
            y="9.2"
            width="17.2"
            height="14"
            rx="1.8"
            fill={accent}
            stroke={ink}
            strokeWidth="1.15"
          />
          <path
            d="M16 10.4C13.4 9.2 10.4 9.4 8.8 10.4V20.8C10.4 19.8 13.4 19.6 16 21.2C18.6 19.6 21.6 19.8 23.2 20.8V10.4C21.6 9.4 18.6 9.2 16 10.4Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.05"
            strokeLinejoin="round"
          />
          <line x1="16" y1="10.4" x2="16" y2="21.2" stroke={ink} strokeWidth="1.1" />
          <g stroke={ink} strokeWidth="1.1" strokeLinecap="round" opacity="0.7">
            <line x1="10.4" y1="13" x2="14.2" y2="13" />
            <line x1="10.4" y1="15.4" x2="13.8" y2="15.4" />
            <line x1="10.4" y1="17.8" x2="14" y2="17.8" />
          </g>
          <polygon
            points="19.6,12.2 20.4,14.2 22.4,15 20.4,15.8 19.6,17.8 18.8,15.8 16.8,15 18.8,14.2"
            fill={accent}
          />
        </>
      );
    case 'clue_scroll':
      return (
        <>
          <rect
            x="9.2"
            y="9.6"
            width="13.6"
            height="12.8"
            rx="1.2"
            fill={primary}
            stroke={ink}
            strokeWidth="1.15"
          />
          <rect x="7.8" y="7.6" width="16.4" height="3.2" rx="1.6" fill={accent} stroke={ink} strokeWidth="1.05" />
          <rect x="7.8" y="21.2" width="16.4" height="3.2" rx="1.6" fill={accent} stroke={ink} strokeWidth="1.05" />
          <path
            d="M11.6 18.2C12.8 16.2 14.8 16.2 16 14.6"
            fill="none"
            stroke={ink}
            strokeWidth="1.25"
            strokeLinecap="round"
            strokeDasharray="1.6 1.6"
          />
          <path
            d="M17.2 12.6L20.4 15.8M20.4 12.6L17.2 15.8"
            stroke={accent}
            strokeWidth="2.1"
            strokeLinecap="round"
          />
          <path
            d="M17.2 12.6L20.4 15.8M20.4 12.6L17.2 15.8"
            stroke={ink}
            strokeWidth="0.9"
            strokeLinecap="round"
          />
        </>
      );
    case 'coins':
      return (
        <>
          <path
            d="M7.8 11.4V20.2C7.8 21.8 10.6 23 14 23C17.4 23 20.2 21.8 20.2 20.2V11.4"
            fill={primary}
            stroke={ink}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <ellipse cx="14" cy="11.4" rx="6.2" ry="2.8" fill={primary} stroke={ink} strokeWidth="1.2" />
          <path d="M7.8 14.4C7.8 16 10.6 17.2 14 17.2C17.4 17.2 20.2 16 20.2 14.4" fill="none" stroke={ink} strokeWidth="1" />
          <path d="M7.8 17.4C7.8 19 10.6 20.2 14 20.2C17.4 20.2 20.2 19 20.2 17.4" fill="none" stroke={ink} strokeWidth="1" />
          <circle cx="19.2" cy="19.2" r="5" fill={accent} stroke={ink} strokeWidth="1.2" />
          <circle cx="19.2" cy="19.2" r="2.7" fill="none" stroke={primary} strokeWidth="1.2" />
        </>
      );
    case 'pickaxe':
      return (
        <>
          <line x1="8.8" y1="23.4" x2="19.4" y2="12.2" stroke={accent} strokeWidth="2.8" strokeLinecap="round" />
          <path
            d="M9.8 11.2C14.8 7.4 21.4 8.4 24.2 16.2L20.4 14.6C18.8 11.6 15.8 10.8 12.2 13.2Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <circle cx="18.2" cy="13.4" r="1.5" fill={accent} stroke={ink} strokeWidth="0.9" />
        </>
      );
    case 'anvil':
      return (
        <>
          <path
            d="M7 13.4H12.2V11.6H23.2V15.4C21.2 16.4 19.6 17 19.2 18.6L21.8 22.8H11.6L14 18.6C13.6 17.2 12.2 16.6 10.6 16.2Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <rect x="12.4" y="11.6" width="10.8" height="2.4" rx="0.6" fill={accent} stroke={ink} strokeWidth="0.9" />
          <rect x="10.2" y="21.4" width="13.2" height="2.2" rx="0.9" fill={accent} stroke={ink} strokeWidth="0.9" />
        </>
      );
    case 'herbs':
      return (
        <>
          <path d="M16 24.4C15.6 19.4 16 14 16 8.2" fill="none" stroke={accent} strokeWidth="2" strokeLinecap="round" />
          <path
            d="M16 10.8C13.8 8 15 6.8 16 6.8C17 6.8 18.2 8 16 10.8Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.05"
            strokeLinejoin="round"
          />
          <path
            d="M15.8 15.6C11.2 15.4 8.6 12.8 8.6 9.6C12 9.8 14.8 12.2 15.8 15.6Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.1"
            strokeLinejoin="round"
          />
          <path
            d="M16.2 15.6C20.8 15.4 23.4 12.8 23.4 9.6C20 9.8 17.2 12.2 16.2 15.6Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.1"
            strokeLinejoin="round"
          />
          <path
            d="M15.8 21.2C11.6 21 9.2 18.8 9.2 16C12.2 16.2 14.8 18.2 15.8 21.2Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.1"
            strokeLinejoin="round"
          />
          <path
            d="M16.2 21.2C20.4 21 22.8 18.8 22.8 16C19.8 16.2 17.2 18.2 16.2 21.2Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.1"
            strokeLinejoin="round"
          />
        </>
      );
    case 'prayer':
      return (
        <>
          <path
            d="M16 7.2L18.6 13.4L24.8 16L18.6 18.6L16 24.8L13.4 18.6L7.2 16L13.4 13.4Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <path
            d="M16 10.8L17.6 14.4L21.2 16L17.6 17.6L16 21.2L14.4 17.6L10.8 16L14.4 14.4Z"
            fill={accent}
          />
          <circle cx="16" cy="16" r="1.4" fill="#ffffff" opacity="0.7" />
        </>
      );
    case 'slayer_helm':
      return (
        <>
          <polygon points="10,12 7.4,7.6 12.6,10.2" fill={accent} stroke={ink} strokeWidth="0.95" strokeLinejoin="round" />
          <polygon points="22,12 24.6,7.6 19.4,10.2" fill={accent} stroke={ink} strokeWidth="0.95" strokeLinejoin="round" />
          <path
            d="M9.6 14.4C9.6 10 12.4 7.8 16 7.8C19.6 7.8 22.4 10 22.4 14.4L23.2 20.6L19.4 24.2H12.6L8.8 20.6Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <polygon points="10.8,14.2 15.2,15.6 14.4,17.4 10.6,16.4" fill={accent} stroke={ink} strokeWidth="0.85" />
          <polygon points="21.2,14.2 16.8,15.6 17.6,17.4 21.4,16.4" fill={accent} stroke={ink} strokeWidth="0.85" />
          <path d="M13.6 20.4H18.4" stroke={ink} strokeWidth="1.5" strokeLinecap="round" />
          <line x1="16" y1="18.8" x2="16" y2="23" stroke={accent} strokeWidth="1.4" strokeLinecap="round" />
        </>
      );
    case 'cannon':
      return (
        <>
          <path d="M14.2 16.8L9.6 23.6M17.8 16.8L22.4 23.6M16 17.6V23.8" stroke={accent} strokeWidth="2.2" strokeLinecap="round" />
          <path
            d="M9 14.6L21.8 8.4L24.2 13.2L11.4 19.4C9.6 20.2 8.2 18.8 8.2 17.2C8.2 16 8.4 15.2 9 14.6Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <ellipse cx="23" cy="10.8" rx="1.6" ry="2.8" transform="rotate(-26 23 10.8)" fill={ink} />
          <circle cx="16" cy="17.2" r="2.1" fill={accent} stroke={ink} strokeWidth="0.95" />
        </>
      );
    case 'chest':
      return (
        <>
          <rect
            x="8"
            y="14"
            width="16"
            height="9.4"
            rx="1.6"
            fill={primary}
            stroke={ink}
            strokeWidth="1.2"
          />
          <path
            d="M8 14C8 10.8 10.2 9.2 12.6 9.2H19.4C21.8 9.2 24 10.8 24 14Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <rect x="10.6" y="9.4" width="2.2" height="13.8" fill={accent} opacity="0.88" />
          <rect x="19.2" y="9.4" width="2.2" height="13.8" fill={accent} opacity="0.88" />
          <rect x="14" y="13.2" width="4" height="4.6" rx="0.9" fill={accent} stroke={ink} strokeWidth="1" />
          <circle cx="16" cy="15.4" r="0.9" fill={ink} />
        </>
      );
    case 'campfire':
      return (
        <>
          <line x1="8.4" y1="22.8" x2="23.6" y2="19.2" stroke={accent} strokeWidth="2.8" strokeLinecap="round" />
          <line x1="8.4" y1="19.2" x2="23.6" y2="22.8" stroke={accent} strokeWidth="2.8" strokeLinecap="round" />
          <line x1="8.4" y1="22.8" x2="23.6" y2="19.2" stroke={ink} strokeWidth="0.9" strokeLinecap="round" opacity="0.45" />
          <path
            d="M16.4 7.2C16.4 7.2 21.8 11.2 21.8 15.8C21.8 19 19.2 20.6 16 20.6C12.8 20.6 10.2 19 10.2 15.8C10.2 13.4 11.4 11.6 12.8 10.4C12.8 12.2 13.8 12.8 13.8 12.8C13.8 10 16.4 7.2 16.4 7.2Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.15"
            strokeLinejoin="round"
          />
          <path
            d="M16 13.2C16 13.2 18.4 15.2 18.4 17.4C18.4 18.8 17.3 19.6 16 19.6C14.7 19.6 13.6 18.8 13.6 17.4C13.6 15.6 16 13.2 16 13.2Z"
            fill={accent}
          />
        </>
      );

    // ── Combat & RPG (18) ────────────────────────────────────────────────────
    case 'sword':
      return (
        <>
          <polygon
            points="22.8,7.2 24.4,8.8 14.4,18.8 12.2,16.6"
            fill={primary}
            stroke={ink}
            strokeWidth="1.15"
            strokeLinejoin="round"
          />
          <path d="M10.4 14.8L17.2 21.6" stroke={accent} strokeWidth="2.4" strokeLinecap="round" />
          <path d="M13 19L8.6 23.4" stroke={accent} strokeWidth="2.1" strokeLinecap="round" />
          <circle cx="8.2" cy="23.8" r="1.4" fill={primary} stroke={ink} strokeWidth="0.9" />
        </>
      );
    case 'swords':
      return (
        <>
          <polygon
            points="22.6,7.4 24.2,9 12.6,20.6 11,19"
            fill={primary}
            stroke={ink}
            strokeWidth="1.05"
            strokeLinejoin="round"
          />
          <path d="M10 16.8L15.2 22" stroke={accent} strokeWidth="2.1" strokeLinecap="round" />
          <path d="M11.6 20.2L8.4 23.4" stroke={accent} strokeWidth="1.9" strokeLinecap="round" />
          <polygon
            points="9.4,7.4 7.8,9 19.4,20.6 21,19"
            fill={accent}
            stroke={ink}
            strokeWidth="1.05"
            strokeLinejoin="round"
          />
          <path d="M22 16.8L16.8 22" stroke={primary} strokeWidth="2.1" strokeLinecap="round" />
          <path d="M20.4 20.2L23.6 23.4" stroke={primary} strokeWidth="1.9" strokeLinecap="round" />
        </>
      );
    case 'axe':
      return (
        <>
          <path d="M10 23.5L20.5 11.5" stroke={accent} strokeWidth="2.6" strokeLinecap="round" />
          <path
            d="M15.8 7.8C19.6 6.8 23.6 9.5 23.6 13.8C23.6 16.5 22 18.7 19.8 19.8L17.2 15.8C18.6 15.2 19.2 14.1 19.2 12.9C19.2 11.2 17.8 10.3 15.8 10.8Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.15"
            strokeLinejoin="round"
          />
          <path
            d="M15.8 7.8L12.6 11.2L15.8 14.4"
            fill={primary}
            stroke={ink}
            strokeWidth="1.1"
            strokeLinejoin="round"
          />
        </>
      );
    case 'bow':
      return (
        <>
          <path
            d="M10.5 8.5C18.5 8.5 22.5 11.8 22.5 16C22.5 20.2 18.5 23.5 10.5 23.5"
            fill="none"
            stroke={primary}
            strokeWidth="2.6"
            strokeLinecap="round"
          />
          <line x1="11.2" y1="9" x2="11.2" y2="23" stroke={accent} strokeWidth="1.2" />
          <line x1="7.8" y1="16" x2="23.4" y2="16" stroke={accent} strokeWidth="1.8" strokeLinecap="round" />
          <polygon points="24.8,16 20.8,13.6 20.8,18.4" fill={primary} stroke={ink} strokeWidth="0.9" />
        </>
      );
    case 'staff':
      return (
        <>
          <line x1="10.2" y1="24" x2="19.6" y2="12.2" stroke={accent} strokeWidth="2.5" strokeLinecap="round" />
          <circle cx="20.4" cy="10.8" r="4.1" fill={primary} stroke={ink} strokeWidth="1.15" />
          <circle cx="19.2" cy="9.6" r="1.2" fill="#ffffff" opacity="0.5" />
          <path d="M16.2 13.8L18.4 16" stroke={primary} strokeWidth="1.7" strokeLinecap="round" />
        </>
      );
    case 'helm':
      return (
        <>
          <path
            d="M9.2 16.5C9.2 10.8 12.2 7.6 16 7.6C19.8 7.6 22.8 10.8 22.8 16.5V22.8H18.4V17.4H13.6V22.8H9.2V16.5Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <path d="M16 7.6V14.2" stroke={accent} strokeWidth="2.1" strokeLinecap="round" />
          <path d="M11.6 14.5H20.4" stroke={accent} strokeWidth="2" strokeLinecap="round" />
        </>
      );
    case 'dagger':
      return (
        <>
          <polygon
            points="23.4,8.6 16.2,18.2 13.8,15.8"
            fill={primary}
            stroke={ink}
            strokeWidth="1.15"
            strokeLinejoin="round"
          />
          <line x1="20.4" y1="11.6" x2="15.2" y2="16.8" stroke={accent} strokeWidth="1.2" strokeLinecap="round" />
          <line x1="12" y1="14.6" x2="17.4" y2="20" stroke={accent} strokeWidth="2.2" strokeLinecap="round" />
          <line x1="14" y1="18" x2="9.4" y2="22.6" stroke={accent} strokeWidth="2.2" strokeLinecap="round" />
          <circle cx="8.6" cy="23.4" r="1.4" fill={primary} stroke={ink} strokeWidth="0.9" />
        </>
      );
    case 'hammer':
      return (
        <>
          <line x1="8.8" y1="23.6" x2="19.8" y2="12.6" stroke={accent} strokeWidth="2.8" strokeLinecap="round" />
          <rect
            x="13.8"
            y="8.4"
            width="10.4"
            height="6.8"
            rx="1.2"
            transform="rotate(45 19 11.8)"
            fill={primary}
            stroke={ink}
            strokeWidth="1.2"
          />
          <line x1="14.8" y1="9.2" x2="18.2" y2="12.6" stroke={accent} strokeWidth="1.6" strokeLinecap="round" opacity="0.85" />
          <line x1="19.8" y1="14.2" x2="22.2" y2="16.6" stroke={accent} strokeWidth="1.4" strokeLinecap="round" opacity="0.85" />
        </>
      );
    case 'spear':
      return (
        <>
          <line x1="8" y1="24" x2="19.6" y2="12.4" stroke={accent} strokeWidth="2.3" strokeLinecap="round" />
          <polygon
            points="24.2,7.8 20.6,15.6 18.6,13.4 16.4,11.4"
            fill={primary}
            stroke={ink}
            strokeWidth="1.15"
            strokeLinejoin="round"
          />
          <path d="M16.2 12.6L19.4 15.8" stroke={accent} strokeWidth="2.2" strokeLinecap="round" />
        </>
      );
    case 'mace':
      return (
        <>
          <line x1="8.4" y1="23.6" x2="17.8" y2="14.2" stroke={accent} strokeWidth="2.6" strokeLinecap="round" />
          <g stroke={ink} strokeWidth="1" strokeLinejoin="round">
            <polygon points="20.4,7 21.8,10.6 19,10.6" fill={accent} />
            <polygon points="25,11.6 21.4,13 21.4,10.2" fill={accent} />
            <polygon points="23.6,15.6 20.2,14.8 22,12.8" fill={accent} />
            <polygon points="16.4,8.4 19.8,9.4 17.8,11.4" fill={accent} />
            <polygon points="15.8,12.4 19.2,11 19.2,13.8" fill={accent} />
            <polygon points="20.4,17 19,13.4 21.8,13.4" fill={accent} />
          </g>
          <circle cx="20.4" cy="11.6" r="3.8" fill={primary} stroke={ink} strokeWidth="1.15" />
          <circle cx="19.3" cy="10.4" r="1.1" fill="#ffffff" opacity="0.4" />
        </>
      );
    case 'crossbow':
      return (
        <>
          <path
            d="M11.6 8.4C14.8 11 16.6 13.6 16.6 16C16.6 18.4 14.8 21 11.6 23.6"
            fill="none"
            stroke={primary}
            strokeWidth="2.5"
            strokeLinecap="round"
          />
          <polyline
            points="11.6,8.4 8.2,16 11.6,23.6"
            fill="none"
            stroke={accent}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <line x1="8" y1="16" x2="21.8" y2="16" stroke={accent} strokeWidth="2.5" strokeLinecap="round" />
          <polygon points="24.8,16 20.8,13.8 20.8,18.2" fill={primary} stroke={ink} strokeWidth="0.95" strokeLinejoin="round" />
          <rect x="13.8" y="14.6" width="3.8" height="2.8" rx="0.8" fill={primary} stroke={ink} strokeWidth="0.9" />
        </>
      );
    case 'quiver':
      return (
        <>
          <g stroke={ink} strokeWidth="1.1" strokeLinecap="round">
            <line x1="17.2" y1="11.4" x2="21.2" y2="7.6" />
            <line x1="18.8" y1="13" x2="23.4" y2="9.4" />
            <line x1="15.2" y1="10.8" x2="17.8" y2="7.2" />
          </g>
          <polygon points="21.2,7.6 19.6,7.6 21,9.2" fill={accent} />
          <polygon points="23.4,9.4 21.8,9.4 23,11" fill={accent} />
          <polygon points="17.8,7.2 16.4,7.6 17.8,8.8" fill={accent} />
          <path
            d="M14.2 10.6L19.8 14.8L12.6 24L7.8 20.2Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <path d="M12.6 12.6L18.4 16.8" stroke={accent} strokeWidth="2" strokeLinecap="round" />
          <path d="M10.4 16.8L15.4 20.4" stroke={accent} strokeWidth="1.8" strokeLinecap="round" />
        </>
      );
    case 'buckler':
      return (
        <>
          <circle cx="16" cy="16" r="8.4" fill={primary} stroke={ink} strokeWidth="1.2" />
          <circle cx="16" cy="16" r="6.4" fill="none" stroke={accent} strokeWidth="2" />
          <circle cx="16" cy="16" r="2.7" fill={accent} stroke={ink} strokeWidth="1.05" />
          <circle cx="16" cy="9.6" r="0.9" fill={ink} />
          <circle cx="16" cy="22.4" r="0.9" fill={ink} />
          <circle cx="9.6" cy="16" r="0.9" fill={ink} />
          <circle cx="22.4" cy="16" r="0.9" fill={ink} />
        </>
      );
    case 'gauntlet':
      return (
        <>
          <path
            d="M9.6 18.6V12.2C9.6 10.8 11.8 10.8 11.8 12.2V10.6C11.8 9.2 14.2 9.2 14.2 10.6V9.8C14.2 8.4 16.8 8.4 16.8 9.8V11C16.8 9.6 19.2 9.6 19.2 11V14.2L21.4 12.8C22.8 12 23.8 13.8 22.8 15L19.4 19.6H9.6Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.15"
            strokeLinejoin="round"
          />
          <rect x="9.6" y="13.8" width="9.8" height="2" rx="0.8" fill={accent} opacity="0.85" />
          <rect x="8.8" y="19.4" width="11.4" height="4.4" rx="1.2" fill={accent} stroke={ink} strokeWidth="1.15" />
        </>
      );
    case 'boots':
      return (
        <>
          <path
            d="M10.4 8.2H17.2V16.8L22.8 18.4C24 18.8 24.4 20.2 24.4 21.6V23.4H9.6V16.8L10.4 8.2Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <rect x="9.4" y="7.8" width="8.6" height="3.2" rx="1.1" fill={accent} stroke={ink} strokeWidth="1.05" />
          <rect x="9" y="21.4" width="15.8" height="2.4" rx="0.9" fill={accent} stroke={ink} strokeWidth="1" />
        </>
      );
    case 'cloak':
      return (
        <>
          <path
            d="M12.2 12.4L8.2 23.6C10.8 24.6 13.4 24.6 16 23.8C18.6 24.6 21.2 24.6 23.8 23.6L19.8 12.4Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <path
            d="M11 12.8C11 9.2 13.2 7.2 16 7.2C18.8 7.2 21 9.2 21 12.8L18.6 14.8H13.4Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <path d="M13.6 12.8C13.6 10.6 14.6 9.4 16 9.4C17.4 9.4 18.4 10.6 18.4 12.8L16 14.4Z" fill={ink} />
          <circle cx="16" cy="15.2" r="1.7" fill={accent} stroke={ink} strokeWidth="0.9" />
          <path d="M9.6 21.4C12.4 22.2 19.6 22.2 22.4 21.4" fill="none" stroke={accent} strokeWidth="1.7" strokeLinecap="round" />
        </>
      );
    case 'ring':
      return (
        <>
          <circle cx="16" cy="17.6" r="5.8" fill="none" stroke={ink} strokeWidth="4.2" />
          <circle cx="16" cy="17.6" r="5.8" fill="none" stroke={primary} strokeWidth="2.3" />
          <polygon
            points="12.6,10 16,7.2 19.4,10 16,13.2"
            fill={accent}
            stroke={ink}
            strokeWidth="1.15"
            strokeLinejoin="round"
          />
          <polygon points="16,7.2 19.4,10 16,10" fill="#ffffff" opacity="0.4" />
        </>
      );
    case 'amulet':
      return (
        <>
          <path
            d="M11.2 7.6C11.2 11.4 13 13.8 16 15.2C19 13.8 20.8 11.4 20.8 7.6"
            fill="none"
            stroke={accent}
            strokeWidth="2"
            strokeLinecap="round"
          />
          <circle cx="16" cy="14.8" r="1.4" fill={accent} stroke={ink} strokeWidth="0.9" />
          <polygon
            points="16,15.6 21,19.4 16,24.4 11,19.4"
            fill={primary}
            stroke={ink}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <polygon points="16,17.8 18.6,19.8 16,22.2 13.4,19.8" fill={accent} opacity="0.82" />
        </>
      );

    // ── Nature & Beasts (22) ─────────────────────────────────────────────────
    case 'flame':
      return (
        <>
          <path
            d="M16.6 6.8C16.6 6.8 23 11.4 23 17.4C23 21.6 19.9 24.4 16 24.4C12.1 24.4 9 21.6 9 17.4C9 14.5 10.4 12.2 11.8 10.8C11.8 12.8 12.8 13.8 12.8 13.8C12.8 10.4 16.6 6.8 16.6 6.8Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.15"
            strokeLinejoin="round"
          />
          <path
            d="M16 14.6C16 14.6 19 16.8 19 19.6C19 21.5 17.7 22.8 16 22.8C14.3 22.8 13 21.5 13 19.6C13 17.6 16 14.6 16 14.6Z"
            fill={accent}
            opacity="0.92"
          />
        </>
      );
    case 'droplet':
      return (
        <>
          <path
            d="M16 7.2C16 7.2 23 14.5 23 18.6C23 22.2 19.9 24.6 16 24.6C12.1 24.6 9 22.2 9 18.6C9 14.5 16 7.2 16 7.2Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <path
            d="M13 19C13 20.7 14.3 22 16 22"
            fill="none"
            stroke={accent}
            strokeWidth="1.9"
            strokeLinecap="round"
          />
        </>
      );
    case 'leaf':
      return (
        <>
          <path
            d="M23.5 8.5C15.5 8.5 9.2 12.5 8.8 20.5C8.8 20.5 16.8 23.2 22.2 17.8C24.2 15.8 24.2 11.8 23.5 8.5Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.15"
            strokeLinejoin="round"
          />
          <path d="M8.6 23.4C11.4 18.8 15.8 14.8 21.4 11.2" stroke={accent} strokeWidth="1.8" strokeLinecap="round" />
        </>
      );
    case 'moon':
      return (
        <>
          <path
            d="M20.8 19.8C15.6 19.8 12.2 16.4 12.2 11.2C12.2 9.8 12.5 8.5 13.1 7.4C9.8 8.6 7.8 11.8 7.8 15.5C7.8 20.4 11.6 24.2 16.5 24.2C20.2 24.2 23.4 22.2 24.6 18.9C23.5 19.5 22.2 19.8 20.8 19.8Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.15"
            strokeLinejoin="round"
          />
          <polygon points="21,8.6 21.9,10.7 24,11.2 22.3,12.6 22.7,14.7 21,13.6 19.3,14.7 19.7,12.6 18,11.2 20.1,10.7" fill={accent} />
        </>
      );
    case 'sun':
      return (
        <>
          <g stroke={accent} strokeWidth="2" strokeLinecap="round">
            <line x1="16" y1="6.8" x2="16" y2="9" />
            <line x1="16" y1="23" x2="16" y2="25.2" />
            <line x1="6.8" y1="16" x2="9" y2="16" />
            <line x1="23" y1="16" x2="25.2" y2="16" />
            <line x1="9.4" y1="9.4" x2="11" y2="11" />
            <line x1="21" y1="21" x2="22.6" y2="22.6" />
            <line x1="22.6" y1="9.4" x2="21" y2="11" />
            <line x1="11" y1="21" x2="9.4" y2="22.6" />
          </g>
          <circle cx="16" cy="16" r="5" fill={primary} stroke={ink} strokeWidth="1.2" />
        </>
      );
    case 'snowflake':
      return (
        <>
          <g stroke={primary} strokeWidth="2" strokeLinecap="round">
            <line x1="16" y1="7.2" x2="16" y2="24.8" />
            <line x1="8.4" y1="11.6" x2="23.6" y2="20.4" />
            <line x1="23.6" y1="11.6" x2="8.4" y2="20.4" />
          </g>
          <g stroke={accent} strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="14.2,9.2 16,10.8 17.8,9.2" fill="none" />
            <polyline points="14.2,22.8 16,21.2 17.8,22.8" fill="none" />
          </g>
          <circle cx="16" cy="16" r="3" fill={accent} stroke={ink} strokeWidth="1" />
        </>
      );
    case 'paw':
      return (
        <>
          <circle cx="10.2" cy="13.2" r="2.2" fill={accent} stroke={ink} strokeWidth="0.9" />
          <circle cx="14" cy="9.6" r="2.2" fill={accent} stroke={ink} strokeWidth="0.9" />
          <circle cx="18.6" cy="9.6" r="2.2" fill={accent} stroke={ink} strokeWidth="0.9" />
          <circle cx="22.2" cy="13.2" r="2.2" fill={accent} stroke={ink} strokeWidth="0.9" />
          <path
            d="M16 14.2C12.8 14.2 10.6 16.8 10.6 19.6C10.6 22 12.2 23.8 14.2 23.8C15 23.8 15.6 23.4 16 23.4C16.4 23.4 17 23.8 17.8 23.8C19.8 23.8 21.4 22 21.4 19.6C21.4 16.8 19.2 14.2 16 14.2Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.15"
          />
        </>
      );
    case 'crab':
      return (
        <>
          <g stroke={ink} strokeWidth="1.4" strokeLinecap="round">
            <line x1="9.6" y1="18.4" x2="7.2" y2="20.4" />
            <line x1="10.6" y1="20.6" x2="8.4" y2="23.2" />
            <line x1="22.4" y1="18.4" x2="24.8" y2="20.4" />
            <line x1="21.4" y1="20.6" x2="23.6" y2="23.2" />
          </g>
          <path
            d="M10 15.4C7.6 13.4 7.4 10.2 9.4 8.6L10.4 11.4L12.6 9.8C13.4 11.4 12.8 13.8 11.2 15.4Z"
            fill={accent}
            stroke={ink}
            strokeWidth="1.05"
            strokeLinejoin="round"
          />
          <path
            d="M22 15.4C24.4 13.4 24.6 10.2 22.6 8.6L21.6 11.4L19.4 9.8C18.6 11.4 19.2 13.8 20.8 15.4Z"
            fill={accent}
            stroke={ink}
            strokeWidth="1.05"
            strokeLinejoin="round"
          />
          <ellipse cx="16" cy="18.2" rx="6.6" ry="4.6" fill={primary} stroke={ink} strokeWidth="1.2" />
          <circle cx="13.8" cy="16.4" r="1.1" fill={ink} />
          <circle cx="18.2" cy="16.4" r="1.1" fill={ink} />
        </>
      );
    case 'shrimp':
      return (
        <>
          <path
            d="M18.8 10.2C21.6 11.4 23.6 13.4 24 15.6"
            fill="none"
            stroke={accent}
            strokeWidth="1.2"
            strokeLinecap="round"
          />
          <path
            d="M19.8 8.4C22.4 8.2 24.2 9.2 24.8 10.6"
            fill="none"
            stroke={accent}
            strokeWidth="1.1"
            strokeLinecap="round"
          />
          <polygon points="15.2,21.2 19.4,24.4 19.8,20.2" fill={accent} stroke={ink} strokeWidth="1" strokeLinejoin="round" />
          <path
            d="M21 10.2C18.6 7.4 12.6 7.6 9.6 11.6C6.8 15.4 8.2 21.8 14.4 23.2L15.4 19.4C12.2 18.4 11.8 15.6 13.4 13.6C14.8 11.8 18 11.6 19.8 13.6Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <line x1="10.2" y1="14.4" x2="13.2" y2="15.2" stroke={accent} strokeWidth="1.3" strokeLinecap="round" />
          <line x1="9.4" y1="17.8" x2="12.6" y2="17.4" stroke={accent} strokeWidth="1.3" strokeLinecap="round" />
          <circle cx="18.6" cy="10.2" r="1.05" fill={ink} />
        </>
      );
    case 'octopus':
      return (
        <>
          <g fill="none" stroke={accent} strokeWidth="2.3" strokeLinecap="round">
            <path d="M11 18.4C9.2 20 8.2 22 9.8 23.4" />
            <path d="M14 19C13.4 21.2 12.4 23 13.6 24.2" />
            <path d="M18 19C18.6 21.2 19.6 23 18.4 24.2" />
            <path d="M21 18.4C22.8 20 23.8 22 22.2 23.4" />
          </g>
          <path
            d="M9.4 15.2C9.4 10.6 12.2 7.6 16 7.6C19.8 7.6 22.6 10.6 22.6 15.2C22.6 18 20.4 19.8 16 19.8C11.6 19.8 9.4 18 9.4 15.2Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.2"
          />
          <circle cx="13.4" cy="14.6" r="1.45" fill={ink} />
          <circle cx="18.6" cy="14.6" r="1.45" fill={ink} />
          <circle cx="13.8" cy="14.1" r="0.45" fill="#ffffff" opacity="0.85" />
          <circle cx="19" cy="14.1" r="0.45" fill="#ffffff" opacity="0.85" />
        </>
      );
    case 'shark':
      return (
        <>
          <polygon points="15.2,12 17.6,7.2 19.6,12.2" fill={accent} stroke={ink} strokeWidth="1.05" strokeLinejoin="round" />
          <polygon points="11.2,19 7.2,15.6 8.2,21.6 10.6,23.2" fill={accent} stroke={ink} strokeWidth="1.05" strokeLinejoin="round" />
          <path
            d="M10.2 19C11.4 14 16.4 10.4 24.4 11.4C23.8 16.4 20 20.4 12.2 20.8Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <path d="M16.2 19.2C18.8 18.6 21.4 16.8 23.2 14.4" fill="none" stroke={accent} strokeWidth="1.4" strokeLinecap="round" />
          <circle cx="21" cy="13.4" r="1" fill={ink} />
          <path d="M15.8 14.8V16.8M17.4 14.6V16.4" stroke={ink} strokeWidth="1" strokeLinecap="round" />
        </>
      );
    case 'wolf':
      return (
        <>
          <path
            d="M8.8 13.6L9.4 7.4L13.8 10.6H18.2L22.6 7.4L23.2 13.6L24.4 16.8L21.2 18.2L16 24.2L10.8 18.2L7.6 16.8Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <polygon points="10.4,12.2 10.6,9.4 12.8,11.2" fill={accent} />
          <polygon points="21.6,12.2 21.4,9.4 19.2,11.2" fill={accent} />
          <polygon points="11.4,15 14.6,16 12,16.8" fill={accent} stroke={ink} strokeWidth="0.7" />
          <polygon points="20.6,15 17.4,16 20,16.8" fill={accent} stroke={ink} strokeWidth="0.7" />
          <polygon points="14.2,19.4 17.8,19.4 16,22.2" fill={ink} />
        </>
      );
    case 'owl':
      return (
        <>
          <path
            d="M10.4 10.8L9.6 7.6L13.2 9.4H18.8L22.4 7.6L21.6 10.8C22.6 12.4 23 14.6 22.8 17C22.6 21.4 19.8 24.2 16 24.2C12.2 24.2 9.4 21.4 9.2 17C9 14.6 9.4 12.4 10.4 10.8Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <circle cx="13.2" cy="14" r="2.8" fill={accent} stroke={ink} strokeWidth="1" />
          <circle cx="18.8" cy="14" r="2.8" fill={accent} stroke={ink} strokeWidth="1" />
          <circle cx="13.2" cy="14" r="1.2" fill={ink} />
          <circle cx="18.8" cy="14" r="1.2" fill={ink} />
          <polygon points="16,15.4 14.6,17.8 16,19.4 17.4,17.8" fill={accent} stroke={ink} strokeWidth="0.9" strokeLinejoin="round" />
        </>
      );
    case 'phoenix':
      return (
        <>
          <path
            d="M16 17.6L13 23.6L16 21.6L19 23.6Z"
            fill={accent}
            stroke={ink}
            strokeWidth="1"
            strokeLinejoin="round"
          />
          <path
            d="M16 13.4C12.8 10 9.6 9.4 7.2 11.2C8.4 15.2 11 17.4 14.2 18.2L16 19.8L17.8 18.2C21 17.4 23.6 15.2 24.8 11.2C22.4 9.4 19.2 10 16 13.4Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <polygon points="16,7.2 17.6,11.6 16,14.8 14.4,11.6" fill={accent} stroke={ink} strokeWidth="0.95" strokeLinejoin="round" />
          <path d="M10.4 12.6C11.8 14 13.2 14.6 14.6 15" fill="none" stroke={accent} strokeWidth="1.3" strokeLinecap="round" />
          <path d="M21.6 12.6C20.2 14 18.8 14.6 17.4 15" fill="none" stroke={accent} strokeWidth="1.3" strokeLinecap="round" />
        </>
      );
    case 'butterfly':
      return (
        <>
          <path d="M16 10.6C14.8 8.6 13.4 7.8 12.2 8" fill="none" stroke={ink} strokeWidth="1.1" strokeLinecap="round" />
          <path d="M16 10.6C17.2 8.6 18.6 7.8 19.8 8" fill="none" stroke={ink} strokeWidth="1.1" strokeLinecap="round" />
          <path
            d="M15.6 14.6C12.4 9.2 7.4 8.8 7.6 13.6C7.8 16.4 10.6 17.4 13.2 17.2C10 18.4 8.4 21 10.2 23C12 24.6 14.8 22.8 15.6 19.4Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.1"
            strokeLinejoin="round"
          />
          <path
            d="M16.4 14.6C19.6 9.2 24.6 8.8 24.4 13.6C24.2 16.4 21.4 17.4 18.8 17.2C22 18.4 23.6 21 21.8 23C20 24.6 17.2 22.8 16.4 19.4Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.1"
            strokeLinejoin="round"
          />
          <circle cx="11.2" cy="13.4" r="1.4" fill={accent} />
          <circle cx="20.8" cy="13.4" r="1.4" fill={accent} />
          <rect x="14.9" y="10.4" width="2.2" height="11.6" rx="1.1" fill={accent} stroke={ink} strokeWidth="0.9" />
        </>
      );
    case 'mushroom':
      return (
        <>
          <path
            d="M12.6 16.8H19.4L20 22.4C20 23.4 19.2 24.2 18.2 24.2H13.8C12.8 24.2 12 23.4 12 22.4Z"
            fill={accent}
            stroke={ink}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <path
            d="M7.6 16.4C7.6 10.8 11.4 7.6 16 7.6C20.6 7.6 24.4 10.8 24.4 16.4C24.4 17.4 23.4 17.8 22.4 17.8H9.6C8.6 17.8 7.6 17.4 7.6 16.4Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <circle cx="12.2" cy="13.6" r="1.7" fill={accent} />
          <circle cx="16.4" cy="10.8" r="1.8" fill={accent} />
          <circle cx="20.4" cy="14" r="1.4" fill={accent} />
        </>
      );
    case 'tree':
      return (
        <>
          <rect x="14" y="17.8" width="4" height="6.6" rx="0.8" fill={accent} stroke={ink} strokeWidth="1.15" />
          <path
            d="M16 7.2C18.6 7.2 20.6 8.8 20.8 11C22.8 11.6 24 13.4 23.6 15.6C23.2 17.6 21.4 19 19.4 19H12.6C10.6 19 8.8 17.6 8.4 15.6C8 13.4 9.2 11.6 11.2 11C11.4 8.8 13.4 7.2 16 7.2Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <path
            d="M12.6 12.8C13.4 11.2 14.6 10.4 16.4 10.4"
            fill="none"
            stroke={accent}
            strokeWidth="1.5"
            strokeLinecap="round"
            opacity="0.82"
          />
        </>
      );
    case 'cactus':
      return (
        <>
          <line x1="9" y1="23.8" x2="23" y2="23.8" stroke={accent} strokeWidth="2.2" strokeLinecap="round" />
          <path
            d="M13.6 23.2V11C13.6 9.6 14.7 8.6 16 8.6C17.3 8.6 18.4 9.6 18.4 11V23.2Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <path
            d="M13.6 18.6H10.6C9.4 18.6 8.6 17.6 8.6 16.4V13.2C8.6 12 11.2 12 11.2 13.2V16H13.6"
            fill={primary}
            stroke={ink}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <path
            d="M18.4 16.4H21.4C22.6 16.4 23.4 15.4 23.4 14.2V11.2C23.4 10 20.8 10 20.8 11.2V13.8H18.4"
            fill={primary}
            stroke={ink}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <circle cx="16" cy="8" r="1.35" fill={accent} stroke={ink} strokeWidth="0.85" />
        </>
      );
    case 'mountain':
      return (
        <>
          <polygon points="7.2,23.4 12.6,13.6 18,23.4" fill={accent} stroke={ink} strokeWidth="1.15" strokeLinejoin="round" />
          <polygon points="10.4,23.4 18,8.6 24.8,23.4" fill={primary} stroke={ink} strokeWidth="1.2" strokeLinejoin="round" />
          <polygon points="18,8.6 15.2,14 16.8,13.2 18,14.6 19.2,13.2 20.8,14" fill={accent} stroke={ink} strokeWidth="0.9" strokeLinejoin="round" />
        </>
      );
    case 'wave':
      return (
        <>
          <path
            d="M7.6 20.6C9.8 12.6 14.8 8.4 20.2 9.4C23.2 10 24.6 12.2 23.4 14.4C22.2 12.8 20 12.2 18.6 13.6C17.2 15 17.6 17.6 20.4 18.6L24.4 20.6V23.4H7.6Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <path
            d="M11.6 14.8C13.6 11.8 16.8 10.6 19.8 11.2"
            fill="none"
            stroke={accent}
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <path
            d="M8.8 21.4C11.4 20.4 13.6 20.4 16 21.4C18.4 22.4 20.6 22.4 23.2 21.4"
            fill="none"
            stroke={accent}
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </>
      );
    case 'tornado':
      return (
        <>
          <ellipse cx="16" cy="9.4" rx="7.6" ry="2.2" fill={primary} stroke={ink} strokeWidth="1.15" />
          <ellipse cx="14.8" cy="13" rx="5.8" ry="1.8" fill={accent} stroke={ink} strokeWidth="1.1" />
          <ellipse cx="16.8" cy="16.4" rx="4.6" ry="1.6" fill={primary} stroke={ink} strokeWidth="1.1" />
          <ellipse cx="15.2" cy="19.8" rx="3.2" ry="1.3" fill={accent} stroke={ink} strokeWidth="1.05" />
          <polygon points="14.2,21.2 18.2,21.2 15.8,24.8" fill={primary} stroke={ink} strokeWidth="1.05" strokeLinejoin="round" />
        </>
      );
    case 'comet':
      return (
        <>
          <path
            d="M13 16.2L22.8 7.6L16.2 17.6Z"
            fill={accent}
            stroke={ink}
            strokeWidth="1"
            strokeLinejoin="round"
          />
          <path
            d="M14.2 19.2L24.2 12.2L16.8 20.4Z"
            fill={primary}
            stroke={ink}
            strokeWidth="0.95"
            strokeLinejoin="round"
          />
          <line x1="11.2" y1="13.8" x2="17.2" y2="8.4" stroke={accent} strokeWidth="1.7" strokeLinecap="round" />
          <circle cx="12" cy="20" r="4.6" fill={primary} stroke={ink} strokeWidth="1.2" />
          <circle cx="12" cy="20" r="2.2" fill={accent} />
        </>
      );

    // ── Badges & Fun (20) ────────────────────────────────────────────────────
    case 'trophy':
      return (
        <>
          <path
            d="M10.4 8.2H21.6V14C21.6 17.4 19.1 19.6 16 19.6C12.9 19.6 10.4 17.4 10.4 14V8.2Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.15"
          />
          <path d="M10.4 10H8C8 13.2 9.4 14.8 10.8 15" fill="none" stroke={accent} strokeWidth="1.8" strokeLinecap="round" />
          <path d="M21.6 10H24C24 13.2 22.6 14.8 21.2 15" fill="none" stroke={accent} strokeWidth="1.8" strokeLinecap="round" />
          <rect x="14.4" y="19.4" width="3.2" height="3.2" fill={accent} />
          <rect x="11.4" y="22.2" width="9.2" height="2.4" rx="1" fill={accent} stroke={ink} strokeWidth="0.9" />
        </>
      );
    case 'gem':
      return (
        <>
          <polygon
            points="11.6,8.6 20.4,8.6 24.6,14 16,24.4 7.4,14"
            fill={primary}
            stroke={ink}
            strokeWidth="1.15"
            strokeLinejoin="round"
          />
          <polygon points="11.6,8.6 20.4,8.6 16,14" fill={accent} opacity="0.85" />
          <line x1="7.8" y1="14" x2="24.2" y2="14" stroke={ink} strokeWidth="0.9" opacity="0.55" />
          <line x1="16" y1="14" x2="16" y2="23.8" stroke={accent} strokeWidth="1.35" opacity="0.85" />
        </>
      );
    case 'dice':
      return (
        <>
          <rect
            x="8"
            y="8"
            width="16"
            height="16"
            rx="3.4"
            fill={primary}
            stroke={ink}
            strokeWidth="1.2"
          />
          <circle cx="12.2" cy="12.2" r="1.45" fill={accent} />
          <circle cx="19.8" cy="12.2" r="1.45" fill={accent} />
          <circle cx="16" cy="16" r="1.45" fill={accent} />
          <circle cx="12.2" cy="19.8" r="1.45" fill={accent} />
          <circle cx="19.8" cy="19.8" r="1.45" fill={accent} />
        </>
      );
    case 'anchor':
      return (
        <>
          <circle cx="16" cy="9.4" r="2.2" fill="none" stroke={accent} strokeWidth="1.9" />
          <line x1="16" y1="11.6" x2="16" y2="24" stroke={primary} strokeWidth="2.3" strokeLinecap="round" />
          <line x1="11.2" y1="14.2" x2="20.8" y2="14.2" stroke={accent} strokeWidth="2" strokeLinecap="round" />
          <path
            d="M9.4 18.6C9.4 22.1 12.2 24.2 16 24.2C19.8 24.2 22.6 22.1 22.6 18.6"
            fill="none"
            stroke={primary}
            strokeWidth="2.2"
            strokeLinecap="round"
          />
        </>
      );
    case 'compass':
      return (
        <>
          <circle cx="16" cy="16" r="8.4" fill={primary} stroke={ink} strokeWidth="1.2" />
          <circle cx="16" cy="16" r="6.2" fill="var(--bg-surface-elevated)" opacity="0.28" />
          <polygon points="16,9.4 18.4,16 16,17.2 13.6,16" fill={accent} />
          <polygon points="16,22.6 18.4,16 16,14.8 13.6,16" fill={ink} opacity="0.65" />
        </>
      );
    case 'flag':
      return (
        <>
          <line x1="10.2" y1="7.4" x2="10.2" y2="24.6" stroke={accent} strokeWidth="2.2" strokeLinecap="round" />
          <path
            d="M11 8.4H23.2L19.8 13.4L23.2 18.4H11V8.4Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.15"
            strokeLinejoin="round"
          />
          <rect x="11" y="12.2" width="8.6" height="2.4" fill={accent} opacity="0.78" />
        </>
      );
    case 'medal':
      return (
        <>
          <polygon points="10.4,7.4 13.8,7.4 16,13.4 13.4,13.8" fill={accent} stroke={ink} strokeWidth="1" strokeLinejoin="round" />
          <polygon points="21.6,7.4 18.2,7.4 16,13.4 18.6,13.8" fill={accent} stroke={ink} strokeWidth="1" strokeLinejoin="round" />
          <circle cx="16" cy="18.2" r="6.4" fill={primary} stroke={ink} strokeWidth="1.2" />
          <polygon
            points="16,14.2 17.2,16.8 20,17.2 18,19 18.5,21.8 16,20.4 13.5,21.8 14,19 12,17.2 14.8,16.8"
            fill={accent}
          />
        </>
      );
    case 'key':
      return (
        <>
          <line x1="14.2" y1="16" x2="23.4" y2="16" stroke={ink} strokeWidth="3.8" strokeLinecap="round" />
          <line x1="14.2" y1="16" x2="23.4" y2="16" stroke={primary} strokeWidth="2.1" strokeLinecap="round" />
          <rect x="18.4" y="16" width="2" height="3.8" rx="0.5" fill={accent} stroke={ink} strokeWidth="0.9" />
          <rect x="21.3" y="16" width="2" height="4.6" rx="0.5" fill={accent} stroke={ink} strokeWidth="0.9" />
          <circle cx="11.4" cy="16" r="4.3" fill={primary} stroke={ink} strokeWidth="1.2" />
          <circle cx="11.4" cy="16" r="1.8" fill={accent} stroke={ink} strokeWidth="0.9" />
        </>
      );
    case 'hourglass':
      return (
        <>
          <path
            d="M10.4 8.6H21.6V10.6C21.6 13.4 18.2 15.2 17 16C18.2 16.8 21.6 18.6 21.6 21.4V23.4H10.4V21.4C10.4 18.6 13.8 16.8 15 16C13.8 15.2 10.4 13.4 10.4 10.6Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <polygon points="12.2,11.2 19.8,11.2 16,14.8" fill={accent} />
          <polygon points="16,18 20,22 12,22" fill={accent} />
          <rect x="9" y="7.2" width="14" height="2.4" rx="1" fill={accent} stroke={ink} strokeWidth="1.05" />
          <rect x="9" y="22.4" width="14" height="2.4" rx="1" fill={accent} stroke={ink} strokeWidth="1.05" />
        </>
      );
    case 'bell':
      return (
        <>
          <circle cx="16" cy="8.4" r="1.5" fill="none" stroke={accent} strokeWidth="1.6" />
          <circle cx="16" cy="22.6" r="2.1" fill={accent} stroke={ink} strokeWidth="1.05" />
          <path
            d="M10.4 17.6V14.4C10.4 11 12.8 9.2 16 9.2C19.2 9.2 21.6 11 21.6 14.4V17.6L23.6 20.6H8.4Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <rect x="8.2" y="19.6" width="15.6" height="2.2" rx="1" fill={accent} stroke={ink} strokeWidth="0.95" />
        </>
      );
    case 'lantern':
      return (
        <>
          <path d="M13.2 9.8C13.2 7.6 18.8 7.6 18.8 9.8" fill="none" stroke={accent} strokeWidth="1.7" strokeLinecap="round" />
          <polygon points="16,9.2 21.8,12.2 10.2,12.2" fill={primary} stroke={ink} strokeWidth="1.15" strokeLinejoin="round" />
          <rect x="11.2" y="12.2" width="9.6" height="9.4" rx="1" fill={accent} stroke={ink} strokeWidth="1.2" />
          <line x1="16" y1="12.2" x2="16" y2="21.6" stroke={ink} strokeWidth="1.05" opacity="0.55" />
          <path
            d="M16 14.2C16 14.2 18 16.2 18 17.8C18 19 17.1 19.8 16 19.8C14.9 19.8 14 19 14 17.8C14 16.2 16 14.2 16 14.2Z"
            fill="#ffffff"
            opacity="0.72"
          />
          <rect x="9.6" y="21.6" width="12.8" height="2.6" rx="1" fill={primary} stroke={ink} strokeWidth="1.15" />
        </>
      );
    case 'candle':
      return (
        <>
          <path
            d="M16 7.4C16 7.4 18.8 10.2 18.8 12.2C18.8 13.8 17.6 14.8 16 14.8C14.4 14.8 13.2 13.8 13.2 12.2C13.2 10.2 16 7.4 16 7.4Z"
            fill={accent}
            stroke={ink}
            strokeWidth="1.1"
            strokeLinejoin="round"
          />
          <line x1="16" y1="14.4" x2="16" y2="15.8" stroke={ink} strokeWidth="1.3" strokeLinecap="round" />
          <rect x="12.4" y="15.6" width="7.2" height="6.8" rx="1" fill={primary} stroke={ink} strokeWidth="1.2" />
          <path d="M12.4 16.8C13.4 18.2 14.6 17.6 15.6 18.6C16.2 19.2 17.4 18 17.8 16.6" fill="none" stroke={accent} strokeWidth="1.2" strokeLinecap="round" />
          <rect x="9.4" y="22.2" width="13.2" height="2.4" rx="1.1" fill={accent} stroke={ink} strokeWidth="1.05" />
        </>
      );
    case 'book':
      return (
        <>
          <path
            d="M10.4 7.8H22V21.4H10.4C9.2 21.4 8.6 22 8.6 22.8V9.6C8.6 8.6 9.4 7.8 10.4 7.8Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <path
            d="M10.4 21.4H22V24H10.4C9.2 24 8.6 23.4 8.6 22.7C8.6 22 9.2 21.4 10.4 21.4Z"
            fill={accent}
            stroke={ink}
            strokeWidth="1.1"
            strokeLinejoin="round"
          />
          <rect x="8.6" y="7.8" width="3.2" height="14.6" rx="1" fill={accent} stroke={ink} strokeWidth="1.1" />
          <polygon points="16.8,11.6 19.2,14.6 16.8,17.6 14.4,14.6" fill={accent} stroke={ink} strokeWidth="0.9" strokeLinejoin="round" />
        </>
      );
    case 'feather':
      return (
        <>
          <path
            d="M23.4 7.6C17.2 7.8 11.4 12 9.4 18.4L13.8 20.6C19.8 18.4 23.2 13.4 23.4 7.6Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <path d="M15.8 12.6L19.4 13.6M13.6 15.6L17.4 16.6" stroke={ink} strokeWidth="1" strokeLinecap="round" opacity="0.55" />
          <path d="M8 24L20.8 10.4" fill="none" stroke={accent} strokeWidth="2.1" strokeLinecap="round" />
        </>
      );
    case 'music_note':
      return (
        <>
          <line x1="13" y1="20.4" x2="13" y2="10.2" stroke={primary} strokeWidth="2.2" strokeLinecap="round" />
          <line x1="22.4" y1="18.6" x2="22.4" y2="8.4" stroke={primary} strokeWidth="2.2" strokeLinecap="round" />
          <polygon
            points="12.2,9.8 23.2,7.6 23.2,11.2 12.2,13.4"
            fill={accent}
            stroke={ink}
            strokeWidth="1.05"
            strokeLinejoin="round"
          />
          <ellipse cx="10.6" cy="21.2" rx="3.2" ry="2.4" transform="rotate(-18 10.6 21.2)" fill={primary} stroke={ink} strokeWidth="1.15" />
          <ellipse cx="20" cy="19.4" rx="3.2" ry="2.4" transform="rotate(-18 20 19.4)" fill={primary} stroke={ink} strokeWidth="1.15" />
        </>
      );
    case 'gamepad':
      return (
        <>
          <path
            d="M11 11.4H21C23.2 11.4 24.8 13.8 24.8 17.6C24.8 21.2 22.8 23 20.6 21.6L18.4 19.4H13.6L11.4 21.6C9.2 23 7.2 21.2 7.2 17.6C7.2 13.8 8.8 11.4 11 11.4Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <path d="M10.4 15.6H13.8M12.1 13.9V17.3" stroke={accent} strokeWidth="1.9" strokeLinecap="round" />
          <circle cx="19.2" cy="16.4" r="1.15" fill={accent} />
          <circle cx="21.6" cy="14.6" r="1.15" fill={accent} />
        </>
      );
    case 'target':
      return (
        <>
          <circle cx="15.4" cy="16.6" r="8" fill={primary} stroke={ink} strokeWidth="1.2" />
          <circle cx="15.4" cy="16.6" r="5" fill="#ffffff" opacity="0.88" stroke={ink} strokeWidth="1" />
          <circle cx="15.4" cy="16.6" r="2.5" fill={accent} />
          <line x1="15.4" y1="16.6" x2="23.6" y2="8.4" stroke={ink} strokeWidth="1.8" strokeLinecap="round" />
          <polygon points="24.6,7.4 21.4,7.8 21.6,10.2" fill={accent} stroke={ink} strokeWidth="0.85" strokeLinejoin="round" />
        </>
      );
    case 'rocket':
      return (
        <>
          <path
            d="M14.2 20.8C14.2 20.8 14.4 24.4 16 24.8C17.6 24.4 17.8 20.8 17.8 20.8Z"
            fill={accent}
            stroke={ink}
            strokeWidth="0.95"
            strokeLinejoin="round"
          />
          <polygon points="12.2,17.2 8.8,20.8 12.2,21" fill={accent} stroke={ink} strokeWidth="1" strokeLinejoin="round" />
          <polygon points="19.8,17.2 23.2,20.8 19.8,21" fill={accent} stroke={ink} strokeWidth="1" strokeLinejoin="round" />
          <path
            d="M16 7.2C18.8 10 20 13.4 20 17.8V21H12V17.8C12 13.4 13.2 10 16 7.2Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <path d="M13.5 11.4C14.2 9.4 15.1 8 16 7.2C16.9 8 17.8 9.4 18.5 11.4Z" fill={accent} stroke={ink} strokeWidth="1" strokeLinejoin="round" />
          <circle cx="16" cy="15.2" r="2.1" fill={accent} stroke={ink} strokeWidth="1" />
          <circle cx="15.4" cy="14.6" r="0.65" fill="#ffffff" opacity="0.7" />
        </>
      );
    case 'magnet':
      return (
        <>
          <path
            d="M10.4 11.8V16.8C10.4 20 12.9 22.4 16 22.4C19.1 22.4 21.6 20 21.6 16.8V11.8"
            fill="none"
            stroke={ink}
            strokeWidth="6"
            strokeLinecap="butt"
          />
          <path
            d="M10.4 11.8V16.8C10.4 20 12.9 22.4 16 22.4C19.1 22.4 21.6 20 21.6 16.8V11.8"
            fill="none"
            stroke={primary}
            strokeWidth="3.8"
            strokeLinecap="butt"
          />
          <rect x="7.6" y="8.8" width="5.6" height="3.5" rx="0.8" fill={accent} stroke={ink} strokeWidth="1.1" />
          <rect x="18.8" y="8.8" width="5.6" height="3.5" rx="0.8" fill={accent} stroke={ink} strokeWidth="1.1" />
          <path d="M14.2 8L16 10L17.8 8" fill="none" stroke={accent} strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" />
        </>
      );
    case 'ghost':
      return (
        <>
          <path
            d="M9.2 22.8V14.4C9.2 10.2 12.2 7.4 16 7.4C19.8 7.4 22.8 10.2 22.8 14.4V22.8L20.4 20.8L18.2 23.2L16 20.8L13.8 23.2L11.6 20.8Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <path d="M10.2 21.4L11.6 19.6L13.8 21.8L16 19.6L18.2 21.8L20.4 19.6L21.8 21.4" fill="none" stroke={accent} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          <ellipse cx="13.2" cy="14" rx="1.4" ry="1.8" fill={ink} />
          <ellipse cx="18.8" cy="14" rx="1.4" ry="1.8" fill={ink} />
          <circle cx="16" cy="17.8" r="1.2" fill={ink} />
        </>
      );
  }
}
