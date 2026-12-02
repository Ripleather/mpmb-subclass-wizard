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
  /** The class has its own spellcasting (MPMB: `spellcastingFactor`). */
  spellcaster?: boolean;
  /** The ability of the class's own save DC on the 1st page (MPMB: `abilitySave`), if it has one. */
  abilitySave?: 'Int' | 'Wis' | 'Cha';
}

export const CLASS_FRAMES = {
  artificer: { name: 'Artificer', subclassFeatureLevels: [3, 5, 9, 15], needsAddOn: true, spellcaster: true, abilitySave: 'Int' },
  barbarian: { name: 'Barbarian', subclassFeatureLevels: [3, 6, 10, 14] },
  bard: { name: 'Bard', subclassFeatureLevels: [3, 6, 14], spellcaster: true, abilitySave: 'Cha' },
  cleric: { name: 'Cleric', subclassFeatureLevels: [1, 2, 6, 8, 17], spellcaster: true, abilitySave: 'Wis' },
  druid: { name: 'Druid', subclassFeatureLevels: [2, 6, 10, 14], spellcaster: true, abilitySave: 'Wis' },
  fighter: { name: 'Fighter', subclassFeatureLevels: [3, 7, 10, 15, 18] },
  monk: { name: 'Monk', subclassFeatureLevels: [3, 6, 11, 17], abilitySave: 'Wis' },
  paladin: { name: 'Paladin', subclassFeatureLevels: [3, 7, 15, 20], spellcaster: true, abilitySave: 'Cha' },
  ranger: { name: 'Ranger', subclassFeatureLevels: [3, 7, 11, 15], spellcaster: true, abilitySave: 'Wis' },
  rogue: { name: 'Rogue', subclassFeatureLevels: [3, 9, 13, 17] },
  sorcerer: { name: 'Sorcerer', subclassFeatureLevels: [1, 6, 14, 18], spellcaster: true, abilitySave: 'Cha' },
  warlock: { name: 'Warlock', subclassFeatureLevels: [1, 6, 10, 14], expandedSpellCount: 10, spellcaster: true, abilitySave: 'Cha' },
  wizard: { name: 'Wizard', subclassFeatureLevels: [2, 6, 10, 14], spellcaster: true, abilitySave: 'Int' },
} satisfies Record<string, ClassFrame>;

export type ClassKey = keyof typeof CLASS_FRAMES;
export const CLASS_KEYS = Object.keys(CLASS_FRAMES) as [ClassKey, ...ClassKey[]];

/** Subclass features may come at the class's subclass levels and at any later level, as some official subclasses do. */
export const featureLevelAllowed = (cls: ClassKey, level: number) =>
  Number.isInteger(level) && level >= CLASS_FRAMES[cls].subclassFeatureLevels[0] && level <= 20;

/** The frame of a class, with every optional part typed. */
export const classFrame = (cls: ClassKey): ClassFrame => CLASS_FRAMES[cls];
