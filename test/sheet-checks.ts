import type { SubclassDesign } from '../src/design.js';

type Mechanics = NonNullable<SubclassDesign['features'][number]['mechanics']>;

const SKILL_ABBR: Record<string, string> = {
  Acrobatics: 'Acr', 'Animal Handling': 'Ani', Arcana: 'Arc', Athletics: 'Ath', Deception: 'Dec', History: 'His', Insight: 'Ins',
  Intimidation: 'Inti', Investigation: 'Inv', Medicine: 'Med', Nature: 'Nat', Perception: 'Perc', Performance: 'Perf',
  Persuasion: 'Pers', Religion: 'Rel', 'Sleight of Hand': 'Sle', Stealth: 'Ste', Survival: 'Sur',
};

/**
 * For each mechanic of a feature, pact or invocation: is it on the simulated sheet right now?
 * `owner` is its name, which the sheet uses in the source of everything it adds.
 */
export function mechanicsOnSheet(sim: any, owner: string, m: Mechanics): Record<string, boolean> {
  const fields: Record<string, string> = sim.fieldValues();
  const p = sim.profs();
  const fromOwner = (srcs: unknown) => (Array.isArray(srcs) ? srcs : srcs && typeof srcs === 'object' ? Object.keys(srcs) : []).some((s) => String(s).includes(owner));
  const fieldWith = (prefix: RegExp, value: string) => Object.entries(fields).some(([k, v]) => prefix.test(k) && String(v) === value);
  const out: Record<string, boolean> = {};

  if (m.action) {
    const prefix = { action: /^Action \d+$/, 'bonus action': /^Bonus Action \d+$/, reaction: /^Reaction \d+$/ }[m.action];
    out[`${m.action}`] = fieldWith(prefix, owner);
  }
  if (m.uses) {
    const row = Object.entries(fields).find(([k, v]) => /^Limited Feature \d+$/.test(k) && v === owner)?.[0].split(' ').pop();
    out['uses'] = !!row && fields[`Limited Feature Recovery ${row}`] === m.uses.recovery;
  }
  for (const a of m.armor ?? []) out[`armor ${a}`] = fromOwner(p.armour?.[a === 'shields' ? 'shields' : a]);
  if (m.weapons?.simple) out['simple weapons'] = fromOwner(p.weapon?.simple);
  if (m.weapons?.martial) out['martial weapons'] = fromOwner(p.weapon?.martial);
  for (const s of m.skills ?? []) out[`skill ${s}`] = fromOwner(p.skill?.[SKILL_ABBR[s]]);
  for (const s of m.saves ?? []) out[`save ${s}`] = fromOwner(p.save?.[s]);
  for (const t of m.tools ?? []) out[`tool ${t}`] = fromOwner(p.tool?.[t.toLowerCase()]);
  for (const l of m.languages ?? []) out[`language ${l}`] = fromOwner(p.language?.[l.toLowerCase()]);
  for (const r of m.resistances ?? []) out[`resistance ${r}`] = fromOwner(p.resistance?.[r.toLowerCase()]?.src);
  for (const a of m.saveAdvantages ?? []) out[`advantage vs ${a}`] = fromOwner(p.savetxt?.adv_vs?.[a.toLowerCase()]?.src);
  for (const v of m.vision ?? []) {
    const ranges = p.vision?.[v.type.toLowerCase()]?.ranges ?? {};
    out[`vision ${v.type}`] = Object.entries(ranges).some(([k, r]) => k.includes(owner) && Number(r) === v.range);
  }
  for (const s of m.speed ?? []) {
    const spd = p.speed?.[s.mode]?.spd ?? {};
    out[`speed ${s.mode}`] = Object.entries(spd).some(([k, val]) => k.includes(owner) && String(val) === s.change);
  }
  if (m.armorClass) {
    out['armor class'] = Object.values(p.specialarmour ?? {}).some((x: any) => String(x.source).includes(owner) && x.mod === m.armorClass!.bonus);
  }
  return out;
}

/** The same keys, all set to one value: what the sheet should show when the owner is (not) active. */
export const all = (r: Record<string, boolean>, v: boolean) => Object.fromEntries(Object.keys(r).map((k) => [k, v]));
