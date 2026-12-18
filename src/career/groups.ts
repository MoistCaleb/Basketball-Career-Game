import type { RatingKey } from '../sim/types';

export const GROUPS: readonly { key: 'shoot' | 'finish' | 'play' | 'def' | 'reb' | 'ath'; label: string; keys: RatingKey[] }[] = [
  { key: 'shoot', label: 'Shooting', keys: ['mid', 'three', 'ft'] },
  { key: 'finish', label: 'Finishing', keys: ['ins'] },
  { key: 'play', label: 'Playmaking', keys: ['pass', 'handle', 'iq'] },
  { key: 'def', label: 'Defense', keys: ['perD', 'intD', 'stl', 'blk'] },
  { key: 'reb', label: 'Rebounding', keys: ['oreb', 'dreb'] },
  { key: 'ath', label: 'Athleticism', keys: ['spd', 'stam'] },
];
