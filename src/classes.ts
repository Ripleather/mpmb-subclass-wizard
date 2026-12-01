/**
 * Class frames: the fixed structure a subclass of each class fills in (2014 rules).
 * Each frame is checked against MPMB's own ClassList in the tests.
 */
export interface ClassFrame {
  name: string;
  /** Levels at which the class gains subclass features (PHB 2014). */
  subclassFeatureLevels: number[];
  /** Number of spells in an expanded spell list, if the class uses one. */
  expandedSpellCount?: number;
}

export const CLASS_FRAMES = {
  warlock: { name: 'Warlock', subclassFeatureLevels: [1, 6, 10, 14], expandedSpellCount: 10 },
} satisfies Record<string, ClassFrame>;

export type ClassKey = keyof typeof CLASS_FRAMES;
