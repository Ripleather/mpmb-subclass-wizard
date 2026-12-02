/**
 * Class frames: the fixed structure a subclass of each class fills in (2014 rules).
 * Each frame is checked in the tests against MPMB's ClassList and against the official subclasses.
 */
export interface ClassFrame {
  name: string;
  /** Levels at which the class gains subclass features (PHB 2014, Tasha's for the Artificer). */
  subclassFeatureLevels: number[];
  /** Number of spells in an expanded spell list, where the class rules fix it. */
  expandedSpellCount?: number;
  /** The class comes from an add-on (the WotC content), so it must be loaded in the sheet first. */
  needsAddOn?: boolean;
}

export const CLASS_FRAMES = {
  artificer: { name: 'Artificer', subclassFeatureLevels: [3, 5, 9, 15], needsAddOn: true },
  barbarian: { name: 'Barbarian', subclassFeatureLevels: [3, 6, 10, 14] },
  bard: { name: 'Bard', subclassFeatureLevels: [3, 6, 14] },
  cleric: { name: 'Cleric', subclassFeatureLevels: [1, 2, 6, 8, 17] },
  druid: { name: 'Druid', subclassFeatureLevels: [2, 6, 10, 14] },
  fighter: { name: 'Fighter', subclassFeatureLevels: [3, 7, 10, 15, 18] },
  monk: { name: 'Monk', subclassFeatureLevels: [3, 6, 11, 17] },
  paladin: { name: 'Paladin', subclassFeatureLevels: [3, 7, 15, 20] },
  ranger: { name: 'Ranger', subclassFeatureLevels: [3, 7, 11, 15] },
  rogue: { name: 'Rogue', subclassFeatureLevels: [3, 9, 13, 17] },
  sorcerer: { name: 'Sorcerer', subclassFeatureLevels: [1, 6, 14, 18] },
  warlock: { name: 'Warlock', subclassFeatureLevels: [1, 6, 10, 14], expandedSpellCount: 10 },
  wizard: { name: 'Wizard', subclassFeatureLevels: [2, 6, 10, 14] },
} satisfies Record<string, ClassFrame>;

export type ClassKey = keyof typeof CLASS_FRAMES;
export const CLASS_KEYS = Object.keys(CLASS_FRAMES) as [ClassKey, ...ClassKey[]];

/** Subclass features may come at the class's subclass levels and at any later level, as some official subclasses do. */
export const featureLevelAllowed = (cls: ClassKey, level: number) =>
  Number.isInteger(level) && level >= CLASS_FRAMES[cls].subclassFeatureLevels[0] && level <= 20;
