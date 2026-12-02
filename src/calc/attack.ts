// The attack calculator: works out what an attack row on the sheet shows for an attack (a weapon or cantrip, as the
// player types it), with the attack code of the subclass's features run on it. The wizard uses it to check own code
// against examples, since the sheet's code may not be part of the wizard. It follows the sheet's behaviour (sheet
// v14.2.0, MPMB's ApplyWeapon and CalcAttackDmgHit) and is proven against the real sheet code in the tests.
import type { RegexData, SheetData, WeaponData } from './sheetData.js';

export const ABBR = ['Str', 'Dex', 'Con', 'Int', 'Wis', 'Cha'] as const;
export type Abbr = (typeof ABBR)[number];

/** The character an example is about: one class, its level and ability scores, and what it can cast. */
export interface CalcCharacter {
  className: string;
  classLevel: number;
  scores: Record<Abbr, number>;
  /** Spellcasting entries the character has (MPMB's CurrentSpells): the key, its ability and the spells chosen there. */
  casters: { key: string; ability: Abbr; spells: string[] }[];
  /** Weapon proficiencies: simple and martial weapons, and other weapons by name or type. */
  weaponProfs: { simple: boolean; martial: boolean; other: string[] };
}

/** Attack code of the features, already made into functions (see hooks.ts). */
export interface CalcHooks {
  atkAdd: NamedHook[];
  atkCalc: NamedHook[];
  spellCalc: NamedHook[];
}
export interface NamedHook {
  name: string;
  /** The level of the feature it belongs to: the sheet runs feature code by that level. */
  level?: number;
  fn: (...args: any[]) => any;
}

/** What the attack row shows. */
export interface AttackRow {
  /** The sheet recognized the attack (a weapon or attack cantrip it knows); otherwise the row stays empty. */
  recognized: boolean;
  description: string;
  toHit: string;
  damage: string;
  damageType: string;
  range: string;
  /** The ability the attack uses, e.g. "Str"; empty for none. */
  ability: string;
  /** Errors from the features' code, as the sheet would report them. */
  errors: string[];
}

const DAMAGE_TYPES = ['acid', 'bludgeoning', 'cold', 'fire', 'force', 'lightning', 'necrotic', 'piercing', 'poison', 'psychic', 'radiant', 'slashing', 'thunder'];
/** The die of a cantrip that grows with character level (MPMB's cantripDie). */
const CANTRIP_DIE = [1, 1, 1, 1, 2, 2, 2, 2, 2, 2, 3, 3, 3, 3, 3, 3, 4, 4, 4, 4];

export const profBonus = (level: number) => Math.ceil(Math.max(level, 1) / 4) + 1;
export const abilityMod = (score: number) => Math.floor((score - 10) / 2);
const regex = (r: RegexData) => new RegExp(r.re, r.flags);
const flatSources = (src: unknown): unknown[] => (Array.isArray(src) ? src.flatMap((s) => (Array.isArray(s) ? s : [s])) : [src]);

/** The sheet's environment the features' code may use, for this character. */
export function sheetEnv(ch: CalcCharacter, data: SheetData, weapons: Record<string, WeaponData>) {
  const pb = profBonus(ch.classLevel);
  const field = (name: string): string | number => {
    const m = /^(Str|Dex|Con|Int|Wis|Cha)( Mod)?$/.exec(name);
    if (m) return m[2] ? abilityMod(ch.scores[m[1] as Abbr]) : ch.scores[m[1] as Abbr];
    if (name === 'Character Level') return ch.classLevel;
    if (name === 'Proficiency Bonus') return pb;
    return '';
  };
  return {
    What: field,
    How: field,
    classes: { known: { [ch.className]: { name: ch.className, level: ch.classLevel } }, totallevel: ch.classLevel, primary: ch.className },
    SpellsList: data.spells,
    WeaponsList: weapons,
    AbilityScores: { abbreviations: [...ABBR], names: ['Strength', 'Dexterity', 'Constitution', 'Intelligence', 'Wisdom', 'Charisma'] },
    FieldNumbers: { attacks: 5, actions: 6 },
    CurrentSpells: Object.fromEntries(ch.casters.map((c) => [c.key, { selectCa: c.spells, abilityToUse: [ABBR.indexOf(c.ability) + 1] }])),
    isArray: Array.isArray,
  };
}

/** Which known weapon the text of an attack row is (MPMB's ParseWeapon): the longest match, then the newest source. */
function parseWeapon(text: string, weapons: Record<string, WeaponData>, data: SheetData): string {
  const input = text.replace(/off.{0,3}hand/i, '').normalize('NFD').replace(/[̀-ͯ]/g, '');
  const date = (src: unknown) => {
    const dates = [0];
    for (const s of flatSources(src)) {
      if (typeof s !== 'string' || !(s in data.sourceDates)) continue;
      const d = s === 'SRD' ? 1 : s === 'HB' ? 90001231 : data.sourceDates[s];
      if (d !== null && !Number.isNaN(d)) dates.push(d);
    }
    return Math.max(...dates);
  };
  // a weapon counts only when at least one of its sources is known to the sheet (MPMB's testSource)
  const validSource = (src: unknown) => flatSources(src).some((s) => typeof s === 'string' && s in data.sourceDates);
  let found = '';
  let foundLen = 0;
  let foundDate = 0;
  for (const [key, w] of Object.entries(weapons)) {
    const base = w.baseWeapon ? weapons[w.baseWeapon] : undefined;
    if ((w.baseWeapon && !base) || !w.regExpSearch) continue;
    const rx = regex(w.regExpSearch);
    const m = input.match(rx);
    if (!m) continue;
    if (w.source !== undefined && !w.__own && !validSource(w.source)) continue;
    let len = Math.min(input.length, m[0].length, w.name.length);
    if (base && base.regExpSearch) {
      const bm = input.match(regex(base.regExpSearch));
      len = Math.max(len, Math.min(input.length, bm ? bm[0].length : 100, base.name.length));
    }
    const d = w.__own ? 0 : date(w.source);
    if (len < foundLen || (len === foundLen && d < foundDate)) continue;
    found = key;
    foundLen = len;
    foundDate = d;
  }
  return found;
}

function proficient(key: string, w: WeaponData, ch: CalcCharacter): boolean {
  if (w.isAlwaysProf || /natural|spell|cantrip|alwaysprof/i.test(String(w.type))) return true;
  if (w.isAlwaysProf === false) return false;
  const type = String(w.type ?? '').toLowerCase();
  if ((type === 'simple' && ch.weaponProfs.simple) || (type === 'martial' && ch.weaponProfs.martial)) return true;
  if (!ch.weaponProfs.other.length) return false;
  const rx = new RegExp(`;(${(ch.weaponProfs.other.join('s?|') + 's?').replace(/ss\?(\||$)/g, 's?$1')});`, 'i');
  const names = [key, w.type, ...(w.list ? [w.list] : []), ...(w.baseWeapon ? [w.baseWeapon] : []), ...(Array.isArray(w.nameAlt) ? (w.nameAlt as string[]) : [])];
  return rx.test(`;${names.join(';')};`);
}

/** The damage die as the sheet works it out: cantrip dice (C, B, Q) grow with the character level. */
function damageDie(die: string | number, level: number): string | number {
  if (!die) return 0;
  if (!Number.isNaN(Number(die))) return Number(die);
  let s = String(die);
  if (/^(?=.*(B|C|Q))(?=.*d\d).*$/.test(s)) {
    const c = CANTRIP_DIE[Math.min(Math.max(level, 1), CANTRIP_DIE.length) - 1];
    s = s.replace(/cha/gi, 'kha').replace(/con/gi, 'kon');
    s = s.replace(/C/g, String(c)).replace(/B/g, String(c - 1)).replace(/Q/g, String(c + 1)).replace(/0.?d\d+/g, '0');
    s = s.replace(/kha/g, 'Cha').replace(/kon/g, 'Kon');
  }
  return s;
}

/** A bonus from a modifier field: a number, or text with ability abbreviations and "Prof" (MPMB's EvalBonus). */
function bonus(input: unknown, ch: CalcCharacter): number {
  if (!input) return 0;
  if (!Number.isNaN(Number(input))) return Number(input);
  let s = String(input).replace(/,/g, '.').replace(/dc/gi, '');
  const abbrRx = /(o?(Str|Dex|Con|Int|Wis|Cha|HoS|Prof))(o?(Str|Dex|Con|Int|Wis|Cha|HoS|Prof))/gi;
  s = s.replace(abbrRx, '$1+$3').replace(abbrRx, '$1+$3');
  s = s.replace(/[+-/*]+([+/*])/g, '$1').replace(/--/g, '+').replace(/^[+/*]+|[+-/*]+$/g, '');
  for (const a of ABBR) s = s.replace(new RegExp(`o?${a}`, 'gi'), String(abilityMod(ch.scores[a])));
  s = s.replace(/o?Prof/gi, String(profBonus(ch.classLevel)));
  if (!/^[-+*/().0-9 ]*$/.test(s)) return 0;
  try {
    const v = Function(`return (${s || 0});`)();
    return Number.isNaN(Number(v)) ? 0 : Math.floor(Number(v));
  } catch {
    return 0;
  }
}

/**
 * What the sheet's attack row shows for the attack, for this character with these features' code.
 * extraWeapons are the subclass's own weapons (its weaponOptions), keyed as the sheet keys them.
 */
export function calculateAttack(attack: string, ch: CalcCharacter, data: SheetData, hooks: CalcHooks, extraWeapons: Record<string, WeaponData> = {}): AttackRow {
  const weapons: Record<string, WeaponData> = { ...data.weapons };
  for (const [k, w] of Object.entries(extraWeapons)) weapons[k] = { ...w, __own: true } as WeaponData;
  const errors: string[] = [];
  const empty: AttackRow = { recognized: false, description: '', toHit: '', damage: '', damageType: '', range: '', ability: '', errors };
  const key = parseWeapon(attack, weapons, data);
  const aWea = weapons[key];
  if (!attack) return empty;
  // An attack the sheet does not know leaves the row's fields empty, but the sheet still calculates the row
  const theWea: WeaponData = aWea
    ? ({ ...(aWea.baseWeapon && weapons[aWea.baseWeapon] ? weapons[aWea.baseWeapon] : {}), ...aWea } as WeaponData)
    : ({ name: '', damage: ['', '', ''] } as WeaponData);

  // What MPMB remembers about the attack (FindWeapons): magic bonus, ability to damage, the spell it is and who casts it
  const magicM = /(?:^|\s|\(|\[)([+-]\d+)/.exec(attack);
  const magic = magicM ? parseFloat(magicM[1]) : 0;
  let modToDmg = theWea.abilitytodamage !== undefined ? !!theWea.abilitytodamage : true;
  const spellKey = theWea.SpellsList ? String(theWea.SpellsList) : data.spells[key] ? key : theWea.baseWeapon && data.spells[theWea.baseWeapon] ? theWea.baseWeapon : '';
  const isSpellAttack = !!spellKey && /spell|cantrip/i.test(`${theWea.type}${theWea.list}`);
  const spellCasters = isSpellAttack ? ch.casters.filter((c) => c.spells.includes(spellKey)).map((c) => c.key) : [];
  const thisWeapon: [string, number, boolean, string, string[]] = [key, magic, modToDmg, isSpellAttack ? spellKey : '', spellCasters];

  // The attack row's fields as ApplyWeapon fills them
  const fields: Record<string, any> = {
    Proficiency: proficient(key, theWea, ch),
    Mod: 0,
    Range: theWea.range ?? '',
    Damage_Type: theWea.damage[2],
    Description: theWea.description ?? '',
    Description_Tooltip: '',
    To_Hit_Bonus: theWea.dc ? `dc${theWea.modifiers?.[0] ? String(theWea.modifiers[0]).replace(/dc/gi, '') : ''}` : theWea.modifiers?.[0] ? theWea.modifiers[0] : 0,
    Damage_Bonus: theWea.modifiers?.[1] ? theWea.modifiers[1] : 0,
    Damage_Die: `${theWea.damage[0]}${parseFloat(String(theWea.damage[1])) ? `d${theWea.damage[1]}` : ''}`,
    Weight: '',
  };
  const score = (i: number) => (i >= 1 && i <= 6 ? ch.scores[ABBR[i - 1]] : 0);
  const mod = (i: number) => (i >= 1 && i <= 6 ? abilityMod(ch.scores[ABBR[i - 1]]) : 0);
  // the higher of Str and Dex by score, Str when equal (MPMB's getHighestAbility)
  let strDex = 0;
  let strDexScore = 0;
  for (const i of [1, 2]) if (!strDexScore || score(i) > strDexScore) [strDex, strDexScore] = [i, score(i)];
  let weaponMod = /finesse/i.test(String(theWea.description ?? '')) ? strDex : Number(theWea.ability ?? 0);
  const isDCatApply = /dc/i.test(String(fields.To_Hit_Bonus));
  const pb = profBonus(ch.classLevel);
  const highestCaster = (keys: string[], isDC: boolean) => {
    let best = { ability: 0, score: 0, caster: '' };
    for (const k of keys) {
      const c = ch.casters.find((x) => x.key === k);
      if (!c) continue;
      const i = ABBR.indexOf(c.ability) + 1;
      const s = mod(i) + score(i) / 100 + pb + (isDC ? 8 : 0);
      if (s > best.score) best = { ability: i, score: s, caster: k };
    }
    return best;
  };
  const fixedCaster = theWea.useSpellMod && ch.casters.some((c) => c.key === theWea.useSpellMod) ? String(theWea.useSpellMod) : '';
  const forceSpellAbility = theWea.useSpellcastingAbility === undefined ? '' : theWea.useSpellcastingAbility ? 'y' : 'n';
  if (fixedCaster) weaponMod = highestCaster([fixedCaster], isDCatApply).ability;
  else if ((thisWeapon[3] || forceSpellAbility === 'y') && forceSpellAbility !== 'n') {
    weaponMod = highestCaster(spellCasters.length ? spellCasters : ch.casters.map((c) => c.key), isDCatApply).ability;
  }
  fields.Mod = weaponMod;

  const textOf = (desc: string) => `${attack} ${desc}`;
  const isSpell = !!thisWeapon[3] || /cantrip|spell/i.test(String(theWea.type));
  const isWeapon = theWea.isNotWeapon ? false : !isSpell || !/cantrip|spell/i.test(String(theWea.type));
  const flags = (desc: string, range: string) => {
    const isMeleeWeapon = isWeapon && /melee/i.test(range);
    return {
      isDC: /dc/i.test(String(fields.To_Hit_Bonus)),
      isSpell,
      isWeapon,
      isMeleeWeapon,
      isRangedWeapon: isWeapon && !isMeleeWeapon && /\d/i.test(range),
      isNaturalWeapon: isWeapon && /natural/i.test(String(theWea.type)),
      isThrownWeapon: isWeapon && /\bthrown\b/i.test(desc) && /\d ?(ft|m)\.?($|[^)])/i.test(range),
      isSimpleOrMartial: isWeapon && /simple|martial/i.test(String(theWea.type)),
    };
  };

  if (aWea && hooks.atkAdd.length) {
    const v: Record<string, any> = {
      WeaponText: textOf(fields.Description), WeaponTextName: attack, ...flags(fields.Description, fields.Range),
      theWea, StrDex: strDex, WeaponName: key, baseWeaponName: theWea.baseWeapon ? theWea.baseWeapon : key, thisWeapon,
    };
    for (const h of hooks.atkAdd) {
      try {
        h.fn(fields, v);
      } catch (e) {
        errors.push(`${h.name} (atkAdd): ${(e as Error).message}`);
      }
    }
  }

  // The fields as the sheet stores them, then read back for the calculation (CalcAttackDmgHit)
  const dmgTypeLabel = (t: unknown) => {
    const s = String(t ?? '');
    const i = DAMAGE_TYPES.indexOf(s.toLowerCase());
    return i === -1 ? s : DAMAGE_TYPES[i].charAt(0).toUpperCase() + DAMAGE_TYPES[i].slice(1);
  };
  const stored = {
    Proficiency: !!fields.Proficiency,
    Mod: fields.Mod ? Number(fields.Mod) : 0,
    Range: fields.Range ? String(fields.Range) : '',
    Damage_Type: fields.Damage_Type ? dmgTypeLabel(fields.Damage_Type) : '',
    Description: fields.Description ? String(fields.Description) : '',
    To_Hit_Bonus: fields.To_Hit_Bonus ? fields.To_Hit_Bonus : '',
    Damage_Bonus: fields.Damage_Bonus ? fields.Damage_Bonus : '',
    Damage_Die: fields.Damage_Die ? fields.Damage_Die : '',
  };
  const row = { recognized: !!aWea, description: stored.Description, damageType: stored.Damage_Type, range: stored.Range, ability: stored.Mod ? ABBR[stored.Mod - 1] : '', errors };

  const calcFields: Record<string, any> = { ...stored };
  const isDC = /dc/i.test(String(calcFields.To_Hit_Bonus));
  const output: Record<string, any> = {
    prof: calcFields.Proficiency ? pb : 0, die: calcFields.Damage_Die, modToDmg, mod: mod(calcFields.Mod), magic,
    bHit: calcFields.To_Hit_Bonus, bDmg: calcFields.Damage_Bonus, extraDmg: 0, extraHit: 0,
  };
  const weaponText = textOf(calcFields.Description);
  const isOffHand = /^(?!.*(spell|cantrip))(?=.*(off.{0,3}hand|secondary)).*$/i.test(weaponText);
  if (isOffHand) output.modToDmg = output.mod < 0;
  const notSpellAbility = theWea.useSpellcastingAbility === false;
  if (hooks.atkCalc.length) {
    const v: Record<string, any> = {
      WeaponText: weaponText, WeaponTextName: attack, ...flags(calcFields.Description, calcFields.Range), isDC,
      theWea, WeaponName: key, baseWeaponName: theWea.baseWeapon ? theWea.baseWeapon : key, thisWeapon, isOffHand,
    };
    for (const h of hooks.atkCalc) {
      try {
        h.fn(calcFields, v, output);
      } catch (e) {
        errors.push(`${h.name} (atkCalc): ${(e as Error).message}`);
      }
    }
  }

  // The spellcasting class whose spell attack or DC counts (the highest), and spellCalc bonuses
  const spType = isDC ? 'dc' : 'attack';
  let casters: string[] = [];
  if (fixedCaster) {
    casters = [fixedCaster];
    const c = ch.casters.find((x) => x.key === fixedCaster)!;
    const i = ABBR.indexOf(c.ability) + 1;
    if (i !== calcFields.Mod) {
      calcFields.Mod = i;
      row.ability = ABBR[i - 1];
      output.mod = mod(i);
    }
    output.prof = pb;
  } else if (thisWeapon[3] && spellCasters.length && !notSpellAbility) {
    casters = spellCasters.filter((k) => ABBR.indexOf(ch.casters.find((c) => c.key === k)!.ability) + 1 === calcFields.Mod);
  }
  if (!casters.length && isSpell && !notSpellAbility) casters = ['Pl@c3h0ld3r'];
  if (casters.length) {
    let best: { total: number; spellCalc: number } | undefined;
    for (const k of casters) {
      let spellCalc = 0;
      const known = ch.casters.find((c) => c.key === k);
      for (const h of hooks.spellCalc) {
        try {
          const r = h.fn(spType, known ? [k] : [], calcFields.Mod, thisWeapon[3]);
          if (!Number.isNaN(Number(r))) spellCalc += Number(r);
        } catch (e) {
          errors.push(`${h.name} (spellCalc): ${(e as Error).message}`);
        }
      }
      const total = output.prof + output.mod + spellCalc;
      if (!best || total > best.total) best = { total, spellCalc };
    }
    if (best) output.extraHit += best.spellCalc;
  }
  if (!attack) return { ...row, toHit: '', damage: '' };

  // The totals
  let dmgDie: string | number = '';
  let dmgNum: number | string = 0;
  let hitNum = 0;
  const add = (n: unknown, what?: 'dmg' | 'hit') => {
    let x = Number(n);
    if (Number.isNaN(x)) x = 0;
    if (!what || what === 'dmg') dmgNum = (dmgNum as number) + x;
    if (!what || what === 'hit') hitNum += x;
  };
  for (const k of Object.keys(output)) {
    switch (k) {
      case 'die': dmgDie = damageDie(output.die, ch.classLevel); break;
      case 'mod': if (output.modToDmg) add(output.mod, 'dmg'); add(output.mod, 'hit'); break;
      case 'prof': add(output.prof, 'hit'); break;
      case 'extraHit': add(output.extraHit, 'hit'); break;
      case 'extraDmg': add(output.extraDmg, 'dmg'); break;
      case 'bHit': if (isDC) add(8, 'hit'); add(bonus(output.bHit, ch), 'hit'); break;
      case 'bDmg': add(bonus(output.bDmg, ch), 'dmg'); break;
      case 'magic': add(output.magic); break;
      default: break;
    }
  }
  if (!Number.isNaN(Number(dmgDie))) dmgDie = Number(dmgDie);
  if (dmgDie && Number.isNaN(Number(dmgDie)) && parseFloat(String(dmgNum)) > 0) dmgNum = `+${dmgNum}`;
  const dmgTot: string | number = dmgDie === '―' || dmgDie === '-' ? dmgDie : typeof dmgDie === 'number' && typeof dmgNum === 'number' ? dmgDie + dmgNum : `${dmgDie}${dmgNum === 0 ? '' : dmgNum}`;
  const hitTot = `${isDC ? 'DC ' : hitNum >= 0 ? '+' : ''}${hitNum}`;
  return { ...row, damage: dmgTot == 0 ? '' : String(dmgTot), toHit: calcFields.Range === 'With melee wea' ? '' : hitTot };
}
