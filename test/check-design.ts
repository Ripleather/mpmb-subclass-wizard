// The check for any design: the generated script goes through the simulated sheet on every level 1 to 20 and back
// down, once for every option of every choice, plus every pact, invocation and extra option. Every difference
// between the design and the sheet is reported in plain words; no problems means the script does what the design says.
// Used by the tests (all test subclasses) and by `npm run check-design` (any design or exported file).
// @ts-expect-error plain JS module
import { createMpmbSim } from './sim/mpmb-sim.mjs';
import { featureKeys, renderMpmb } from '../src/render/mpmb.js';
import { SubclassDesignSchema, type SubclassDesign } from '../src/design.js';
import { CLASS_FRAMES, classFrame } from '../src/classes.js';
import { creatureProblems, expectedSlots, mechanicsOnSheet, slotsOnSheet, spellChoiceEntries, spellListProblems } from './sheet-checks.js';

type Feature = SubclassDesign['features'][number];
type Option = NonNullable<Feature['choices']>[number];
type Mechanics = NonNullable<Feature['mechanics']>;

export interface CheckOptions {
  mpmbDir?: string;
  /** A script to check in place of the generated one (to prove the check finds faults). */
  script?: string;
  /** Stop collecting after this many problems (default 200). */
  maxProblems?: number;
}

export interface CheckReport {
  /** What was gone through, e.g. "levels 1-20 and back with Witch's Aspect: Crone". */
  runs: string[];
  problems: string[];
}

/** The character's ability modifiers in every run, so creature pages and modifiers have numbers to work with. */
const MODS = { Str: 1, Dex: 2, Con: 2, Int: 3, Wis: 2, Cha: 4 };
const LEVELS = [...Array.from({ length: 20 }, (_, i) => i + 1), 14, 9, 6, 3, 1];
const ABILITY_INDEX: Record<string, number> = { Str: 1, Dex: 2, Con: 3, Int: 4, Wis: 5, Cha: 6 };

export function checkDesign(input: SubclassDesign, opts: CheckOptions = {}): CheckReport {
  const design = SubclassDesignSchema.parse(input);
  const mpmbDir = opts.mpmbDir ?? process.env.MPMB_DIR;
  const script = opts.script ?? renderMpmb(design);
  const max = opts.maxProblems ?? 200;
  const cls = design.className;
  const frame = CLASS_FRAMES[cls];
  const keys = featureKeys(design);
  const classText = (n: number) => `${design.name.replace(/^the\s+/i, '')} ${frame.name} ${n}`;
  const report: CheckReport = { runs: [], problems: [] };
  let where = '';
  const problem = (msg: string) => { if (report.problems.length < max) report.problems.push(`${where}: ${msg}`); };
  const clean = (r: any, what: string) => {
    for (const m of [r?.error, ...(r?.alerts ?? []), ...(r?.console ?? [])].filter(Boolean)) problem(`${what}: the sheet reports "${String(m).slice(0, 300)}"`);
  };
  const differences = (seen: Record<string, boolean>, want: boolean) => Object.entries(seen).filter(([, v]) => v !== want).map(([k]) => k);

  function sheet() {
    const sim = createMpmbSim({ mpmbDir, withWotc: true });
    sim.evaluate(Object.entries(MODS).map(([a, v]) => `Value("${a} Mod", ${v});`).join(' '));
    const r = sim.importScript(script);
    clean(r, 'importing the script');
    return sim;
  }
  const menuEntries = (sim: any, featureKey: string) => {
    const m = sim.classFeatureMenu(cls, featureKey);
    clean(m, `the menu of ${featureKey}`);
    return (m.entries ?? []) as { name: string; enabled: boolean; selection: string[] }[];
  };
  const choose = (sim: any, featureKey: string, name: string, what: string) => {
    const e = menuEntries(sim, featureKey).find((x) => x.name === name || x.name.startsWith(name));
    if (!e) { problem(`${what}: "${name}" is not in the menu`); return null; }
    if (!e.enabled) { problem(`${what}: "${name}" is greyed out in the menu`); return null; }
    const r = sim.chooseClassFeatureOption(e.selection);
    clean(r, what);
    return r;
  };
  const mechanicsCheck = (sim: any, owner: string, m: Mechanics | undefined, level: number, active: boolean, what: string) => {
    if (!m) return;
    const wrong = differences(mechanicsOnSheet(sim, owner, m, level), active);
    if (wrong.length) problem(`${what} ${active ? 'should be on the sheet but is missing' : 'should be gone but is still on the sheet'}: ${wrong.join(', ')}`);
  };
  /** How often the sheet applies the "Bonus Spells" entry of an owner for a spell at its current level (FunctionsSpells.js). */
  const spellTimes = (sim: any, owner: string, spell: string) => {
    const lvl = Number(sim.evaluate(`CurrentSpells[${JSON.stringify(cls)}] ? CurrentSpells[${JSON.stringify(cls)}].level : 0`));
    const entries = (Object.values(sim.bonusSpells(cls)).flat() as any[]).filter((b) => b.name === owner && b.selection?.[0] === spell.toLowerCase());
    return entries.reduce((n, e) => n + (!e.times ? 1 : Array.isArray(e.times) ? e.times[Math.min(e.times.length, lvl) - 1] : e.times), 0);
  };
  const dcBonus = (sim: any) => {
    const ability = classFrame(cls).spellcaster ? undefined : design.spellcasting?.ability;
    const abi = ABILITY_INDEX[ability ?? classFrame(cls).abilitySave ?? 'Cha'] ?? 6;
    return Number(sim.evaluate(`typeof runSpellCalc === "function" ? runSpellCalc("dc", ${JSON.stringify(cls)}, ${abi}) : 0`)) || 0;
  };

  // The option runs: every option of every choice the player makes; a feature that follows another takes its option
  const follows = new Map(design.features.map((f) => [f, f.choicesFollow ? design.features.find((g) => g.name.toLowerCase() === f.choicesFollow!.toLowerCase()) : undefined]));
  const own = design.features.filter((f) => f.choices?.length && !follows.get(f));
  const first = new Map(own.map((f) => [f, f.choices![0].name]));
  const runs: Map<Feature, string>[] = [first];
  for (const f of own) for (const c of f.choices!.slice(1)) runs.push(new Map([...first, [f, c.name]]));

  for (const picks of runs) {
    const label = own.length ? `with ${[...picks].map(([f, o]) => `${f.name}: ${o}`).join(', ')}` : '';
    report.runs.push(`levels 1-20 and back ${label}`.trim());
    const sim = sheet();
    const optionOf = (f: Feature): Option | undefined => {
      const src = follows.get(f) ?? f;
      const name = picks.get(src);
      return name ? f.choices?.find((c) => c.name.toLowerCase() === name.toLowerCase()) : undefined;
    };
    let climbing = true;
    let prev = 0;
    for (const level of LEVELS) {
      where = `${label ? `${label}, ` : ''}level ${level}`;
      if (level < prev) climbing = false;
      prev = level;
      let r = sim.applyClass(classText(level));
      clean(r, 'changing the level');
      // The player makes each choice when its feature arrives
      for (const f of own) {
        if (climbing && f.level === level) {
          const c = choose(sim, keys[design.features.indexOf(f)], picks.get(f)!, `choosing ${picks.get(f)} for ${f.name}`);
          if (c) r = c;
        }
      }
      const cf = String(r.classFeatures ?? sim.fieldValues()['Class Features'] ?? '');
      for (const f of design.features) {
        const active = level >= f.level;
        const opt = f.choices?.length ? optionOf(f) : undefined;
        const shown = opt ? `${f.name}: ${opt.name}` : f.name;
        const count = cf.split(`◆ ${shown}#`).length - 1;
        if (count !== (active ? 1 : 0)) problem(`${shown} is shown ${count} times in Class Features, the design says ${active ? 'once' : 'not yet'}`);
        // The text of the current level
        const stagesOf = (x: { description: string[]; descriptionFromLevel?: { level: number; description: string[] }[] }) => [{ level: 1, description: x.description }, ...(x.descriptionFromLevel ?? [])];
        const stages = stagesOf(opt ?? f);
        if (active) {
          const now = [...stages].reverse().find((s) => s.level <= level)!;
          if (!cf.includes(now.description[0])) problem(`${shown}: the text from level ${now.level} is missing ("${now.description[0].slice(0, 60)}")`);
          for (const s of stages) if (s !== now && !now.description.includes(s.description[0]) && cf.includes(s.description[0])) problem(`${shown}: the text from level ${s.level} is shown at level ${level}`);
        }
        mechanicsCheck(sim, f.name, f.mechanics, level, active, `what ${f.name} does`);
        // A note from a later level: on the 3rd page (or a notes page) exactly from that level
        for (const n of f.mechanics?.notes ?? []) {
          if (!n.fromLevel) continue;
          const want = active && level >= n.fromLevel;
          const text = String(n.onThirdPage ? sim.fieldValues()['Extra.Notes'] ?? '' : JSON.stringify(sim.fieldValues()));
          if (text.includes(`◆ ${n.name}#`) !== want) problem(`the note "${n.name}" ${want ? 'is missing' : 'is already there'} (the design says from level ${n.fromLevel})`);
        }
        for (const c of f.choices ?? []) mechanicsCheck(sim, `${f.name}: ${c.name}`, c.mechanics, level, active && c === opt, `what ${f.name}: ${c.name} does`);
        for (const [owner, spells] of [[f.name, f.spells], ...(f.choices ?? []).map((c) => [c.name, c === opt ? c.spells : undefined] as const)] as const) {
          for (const g of spells ?? []) {
            const want = active && level >= (g.fromLevel ?? 0) ? 1 : 0;
            const got = spellTimes(sim, owner, g.spell);
            if (got !== want) problem(`${owner} gives ${g.spell} ${got} times, the design says ${want}`);
          }
        }
        if (f.spellChoices?.length) {
          const entries = spellChoiceEntries(sim, cls, f.spellChoices);
          for (const c of f.spellChoices) {
            const e = entries[c.name];
            if (!!e !== active) problem(`spells to pick "${c.name}" ${active ? 'missing' : 'still offered'}`);
            if (e) for (const p of spellListProblems(sim, e, c.from).problems) problem(`spells to pick "${c.name}": ${p}`);
          }
        }
        // Creature pages
        const pages = sim.companions();
        for (const c of f.creatures ?? []) {
          const page = pages.find((p: any) => p.fields['Comp.Race'] === c.name);
          if (!active || !c.addPage) { if (page) problem(`${c.name} is on a companion page before ${f.name} arrives`); continue; }
          if (!page) { problem(`${c.name} is missing from the companion pages`); continue; }
          if (c.companionRules) continue;
          const spellAbility = design.spellcasting?.ability ?? classFrame(cls).abilitySave;
          for (const p of creatureProblems(page, c, level, { mods: MODS, spellAbility, dcBonus: dcBonus(sim) })) problem(`${c.name}: ${p}`);
        }
      }
      if (design.spellcasting && level >= frame.subclassFeatureLevels[0]) {
        const want = expectedSlots(design.spellcasting.slots, level);
        const got = slotsOnSheet(sim);
        if (JSON.stringify(got) !== JSON.stringify(want)) problem(`spell slots ${JSON.stringify(got)}, the rules say ${JSON.stringify(want)}`);
      }
    }
  }

  // Pacts: each one chosen at 3rd level puts its mechanics on the sheet, and takes them along when another is chosen
  if (design.pacts?.length) {
    report.runs.push('each pact boon at level 3');
    const sim = sheet();
    where = 'pact boons, level 3';
    clean(sim.applyClass(classText(3)), 'changing the level');
    for (const p of design.pacts) {
      if (!choose(sim, 'pact boon', p.name, `choosing ${p.name}`)) continue;
      for (const q of design.pacts) mechanicsCheck(sim, q.name, q.mechanics, 3, q === p, `what ${q.name} does while ${p.name} is chosen`);
    }
  }

  // Invocations: greyed out below their level, available from it, and on the sheet once chosen
  if (design.invocations?.length) {
    const groups = new Map<string, typeof design.invocations>();
    for (const v of design.invocations) groups.set(v.prerequisites?.pact ?? '', [...(groups.get(v.prerequisites?.pact ?? '') ?? []), v]);
    for (const [pact, invs] of groups) {
      report.runs.push(`invocations${pact ? ` with ${pact}` : ''}`);
      const sim = sheet();
      // The class gets its invocations at the level of its own feature (2nd for the warlock)
      const base = Number(sim.evaluate(`ClassList[${JSON.stringify(cls)}].features["eldritch invocations"].minlevel`)) || 1;
      for (const v of invs) {
        const lvl = Math.max(v.prerequisites?.level ?? 1, base);
        where = `${v.name}, level ${lvl}`;
        clean(sim.applyClass(classText(Math.max(lvl, pact ? 3 : 1))), 'changing the level');
        if (pact) choose(sim, 'pact boon', pact, `choosing ${pact}`);
        if (lvl > Math.max(base, pact ? 3 : 1)) {
          clean(sim.applyClass(classText(lvl - 1)), 'changing the level');
          const e = menuEntries(sim, 'eldritch invocations').find((x) => x.name.startsWith(v.name));
          if (!e) problem(`${v.name} is not in the invocations menu`);
          else if (e.enabled) problem(`${v.name} is available at level ${lvl - 1}, before its level ${lvl}`);
          clean(sim.applyClass(classText(lvl)), 'changing the level');
        }
        mechanicsCheck(sim, v.name, v.mechanics, lvl, false, `what ${v.name} does before it is chosen`);
        const r = choose(sim, 'eldritch invocations', v.name, `choosing ${v.name}`);
        if (!r) continue;
        if (!String(r.extraNotes ?? '').includes(v.name)) problem(`${v.name} is missing from the 3rd page after choosing it`);
        mechanicsCheck(sim, v.name, v.mechanics, lvl, true, `what ${v.name} does`);
        for (const g of v.spells ?? []) {
          const want = lvl >= (g.fromLevel ?? 0) ? 1 : 0;
          const got = spellTimes(sim, v.name, g.spell);
          if (got !== want) problem(`${v.name} gives ${g.spell} ${got} times at level ${lvl}, the design says ${want}`);
          if (g.fromLevel && g.fromLevel > lvl) {
            clean(sim.applyClass(classText(g.fromLevel)), 'changing the level');
            if (spellTimes(sim, v.name, g.spell) !== 1) problem(`${v.name} does not give ${g.spell} at level ${g.fromLevel}`);
            clean(sim.applyClass(classText(lvl)), 'changing the level');
          }
        }
      }
    }
  }

  // Extra options: each one the player picks is on the 3rd page with its mechanics; automatic ones from their level
  design.features.forEach((f, i) => {
    const x = f.extraChoices;
    if (!x) return;
    const auto = new Map((x.automatic ?? []).map((a) => [a.option, a.level ?? f.level]));
    report.runs.push(`each option of ${x.name}`);
    for (const o of x.options) {
      const sim = sheet();
      const lvl = Math.max(f.level, o.level ?? 0, auto.get(o.name) ?? 0);
      where = `${x.name}: ${o.name}, level ${lvl}`;
      clean(sim.applyClass(classText(lvl)), 'changing the level');
      if (!auto.has(o.name) && !choose(sim, keys[i], o.name, `choosing ${o.name}`)) continue;
      const notes = String(sim.fieldValues()['Extra.Notes'] ?? '');
      if (!notes.includes(o.name)) problem(`${o.name} is missing from the 3rd page`);
      mechanicsCheck(sim, o.name, o.mechanics, lvl, true, `what ${o.name} does`);
      if (auto.has(o.name) && lvl > 1) {
        where = `${x.name}: ${o.name}, level ${lvl - 1}`;
        clean(sim.applyClass(classText(lvl - 1)), 'changing the level');
        if (String(sim.fieldValues()['Extra.Notes'] ?? '').includes(`◆ ${o.name}`)) problem(`${o.name} is still on the 3rd page below its level`);
      }
    }
  });

  return report;
}
