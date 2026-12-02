// The class features of the sheet that change attacks, written out for the attack calculator so that an example
// shows what the sheet would show (the sheet's own code may not be part of the wizard). Each follows what the
// feature does on sheet v14.2.0; the tests compare the calculator with the sheet itself.
import type { CalcHooks, NamedHook } from './attack.js';

type Hook = NamedHook & { level: number };
const note = (fields: any, text: string) => { fields.Description += (fields.Description ? '; ' : '') + text; };
const TWO_HANDED = /heavy|((^|[^+-]\b)2|\btwo).?hand(ed)?s?/i;

/** The attack-changing features of a class, with the class level each comes at; lvl is the character's class level. */
function classFeatures(className: string, lvl: number, mod: (i: number) => number): { atkAdd: Hook[]; atkCalc: Hook[] } {
  const atkAdd: Hook[] = [];
  const atkCalc: Hook[] = [];
  const add = (list: Hook[], name: string, level: number, fn: Hook['fn']) => { if (lvl >= level) list.push({ name, level, fn }); };
  switch (className) {
    case 'barbarian':
      add(atkCalc, 'Barbarian: Rage', 1, (fields, v, output) => {
        if (v.isMeleeWeapon && fields.Mod === 1 && /\brage\b/i.test(v.WeaponTextName)) output.extraDmg += lvl < 9 ? 2 : lvl < 16 ? 3 : 4;
      });
      add(atkAdd, 'Barbarian: Brutal Critical', 9, (fields, v) => {
        if (!v.isMeleeWeapon) return;
        v.extraCritM = (v.extraCritM ? v.extraCritM : 0) + (lvl < 13 ? 1 : lvl < 17 ? 2 : 3);
        const rx = /\d+(d\d+ extra on a crit(ical)?( hit)? in melee)/i;
        if (rx.test(fields.Description)) fields.Description = fields.Description.replace(rx, `${v.extraCritM}$1`);
        else if (/d\d/.test(fields.Damage_Die)) note(fields, `${v.extraCritM}${String(fields.Damage_Die).replace(/.*(d\d+).*/, '$1')} extra on a crit in melee`);
      });
      break;
    case 'monk':
      add(atkAdd, 'Monk: Martial Arts', 1, (fields, v) => {
        const monkWeapon = v.theWea.monkweapon || v.baseWeaponName === 'unarmed strike' || v.baseWeaponName === 'shortsword'
          || (v.isMeleeWeapon && /simple/i.test(v.theWea.type) && !TWO_HANDED.test(fields.Description));
        if (!monkWeapon) return;
        v.theWea.monkweapon = true;
        const die = lvl < 5 ? 4 : lvl < 11 ? 6 : lvl < 17 ? 8 : 10;
        const current = /^\d+(d\d+)?$/.test(String(fields.Damage_Die)) ? String(fields.Damage_Die).split('d').reduce((a, b) => a * Number(b), 1) : NaN;
        if (Number.isNaN(current) || current < die) fields.Damage_Die = `1d${die}`;
        if (fields.Mod === 1 || fields.Mod === 2 || mod(fields.Mod) < mod(v.StrDex)) fields.Mod = v.StrDex;
      });
      add(atkAdd, 'Monk: Ki-Empowered Strikes', 6, (fields, v) => {
        if (v.baseWeaponName === 'unarmed strike' && !v.thisWeapon[1] && !v.theWea.isMagicWeapon && !/counts as( a)? magical/i.test(fields.Description)) note(fields, 'Counts as magical');
      });
      break;
    case 'paladin':
      add(atkAdd, 'Paladin: Improved Divine Smite', 11, (fields, v) => {
        if (v.isMeleeWeapon) note(fields, `+1d8 Radiant damage${v.isThrownWeapon ? ' in melee' : ''}`);
      });
      break;
    case 'rogue':
      add(atkAdd, 'Rogue: Sneak Attack', 1, (fields, v) => {
        if (!v.isSpell && !v.isDC && (v.isRangedWeapon || /\bfinesse\b/i.test(fields.Description))) {
          v.sneakAtk = Math.ceil(lvl / 2);
          note(fields, `Sneak attack ${v.sneakAtk}d6`);
        }
      });
      break;
    default:
      break;
  }
  return { atkAdd, atkCalc };
}

/**
 * All attack code for the character: the class's own features and the subclass's, in the order the sheet runs them
 * (by the level of the feature, the class's own first when the levels are the same).
 */
export function withClassFeatures(className: string, lvl: number, mod: (i: number) => number, subclass: CalcHooks): CalcHooks {
  const own = classFeatures(className, lvl, mod);
  const order = (cls: Hook[], sub: NamedHook[]) =>
    [...cls.map((h) => ({ h, level: h.level, rank: 0 })), ...sub.map((h, i) => ({ h, level: h.level ?? 0, rank: 1 + i }))]
      .sort((a, b) => a.level - b.level || a.rank - b.rank)
      .map((x) => x.h);
  return { atkAdd: order(own.atkAdd, subclass.atkAdd), atkCalc: order(own.atkCalc, subclass.atkCalc), spellCalc: subclass.spellCalc };
}
