// The character an example is about, derived from the design: the class at a level, with the given ability scores.
import { CLASS_FRAMES, type ClassFrame, type ClassKey } from '../classes.js';
import type { SubclassDesign } from '../design.js';
import type { Abbr, CalcCharacter } from './attack.js';
import type { SheetData } from './sheetData.js';

/** Classes whose spellcasting starts at 2nd level; the other spellcasting classes have it from 1st level. */
const CASTS_FROM_2 = new Set(['paladin', 'ranger']);

/**
 * The character at a class level: its spellcasting (the class's own, or the subclass's for a class without it, from
 * the first subclass level) with the spells the example says it has chosen, and its weapon proficiencies (the
 * class's, plus those of the subclass's features up to that level).
 */
export function characterFor(design: SubclassDesign, level: number, scores: Record<Abbr, number>, data: SheetData, chosenSpells: string[] = []): CalcCharacter {
  const cls = design.className as ClassKey;
  const frame: ClassFrame = CLASS_FRAMES[cls];
  const casters: CalcCharacter['casters'] = [];
  const spells = chosenSpells.map((s) => s.toLowerCase());
  if (frame.spellcaster && level >= (CASTS_FROM_2.has(cls) ? 2 : 1)) casters.push({ key: cls, ability: frame.abilitySave as Abbr, spells });
  else if (design.spellcasting && level >= frame.subclassFeatureLevels[0]) casters.push({ key: cls, ability: design.spellcasting.ability, spells });
  const base = data.classWeapons[cls] ?? { simple: true, martial: false, other: [] };
  const weaponProfs = { simple: base.simple, martial: base.martial, other: [...base.other] };
  for (const f of design.features) {
    const w = f.level <= level ? f.mechanics?.weapons : undefined;
    if (!w) continue;
    weaponProfs.simple ||= !!w.simple;
    weaponProfs.martial ||= !!w.martial;
    weaponProfs.other.push(...(w.other ?? []));
  }
  return { className: cls, classLevel: level, scores, casters, weaponProfs };
}
