// The subclass as a document in the style of the published books (two columns, a features table, a heading and a
// level line per feature, the class options after the subclass), as HTML that WeasyPrint turns into a pdf.
// Every text comes from the design's approved book texts; tables and stat blocks are made from the design's data.
import type { SubclassDesign } from '../design.js';
import { CLASS_FRAMES } from '../classes.js';

type Block = NonNullable<SubclassDesign['features'][number]['book']>[number];
type Creature = NonNullable<SubclassDesign['features'][number]['creatures']>[number];

export interface BookOptions {
  /** Absolute path of the folder with the fonts (assets/fonts). */
  fontsDir: string;
  /** The spell level of an existing spell, for the expanded spell list table. */
  spellLevel?: (spell: string) => number | undefined;
  /** Spell slots per class level 1-20 (from the rules), for the spellcasting table of a class without spellcasting. */
  slots?: (classLevel: number) => number[];
}

/** What the pdf needs and the design does not have yet. */
export function bookProblems(d: SubclassDesign): string[] {
  const out: string[] = [];
  if (!d.bookIntro) out.push('the subclass has no opening text (bookIntro)');
  for (const f of d.features) if (!f.book) out.push(`feature ${f.name} has no book text`);
  for (const p of d.pacts ?? []) if (!p.book) out.push(`pact boon ${p.name} has no book text`);
  for (const v of d.invocations ?? []) if (!v.book) out.push(`invocation ${v.name} has no book text`);
  for (const s of d.newSpells ?? []) if (!s.book && !s.descriptionFull) out.push(`new spell ${s.name} has no book text`);
  for (const t of d.companionTemplates ?? []) if (!t.book) out.push(`companion rules ${t.name} have no book text`);
  return out;
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** ***Lead.*** in bold italics, **bold**, *italics*. */
const inline = (s: string) => esc(s)
  .replace(/\*\*\*(.+?)\*\*\*/g, '<span class="lead">$1</span>')
  .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
  .replace(/\*(.+?)\*/g, '<i>$1</i>');
export const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
const SCHOOLS: Record<string, string> = { Abjur: 'abjuration', Conj: 'conjuration', Div: 'divination', Ench: 'enchantment', Evoc: 'evocation', Illus: 'illusion', Necro: 'necromancy', Trans: 'transmutation' };
const SIZES: Record<number | string, string> = { 0: 'Gargantuan', 1: 'Huge', 2: 'Large', 3: 'Medium', 4: 'Small', 5: 'Tiny' };

function table(t: { caption?: string; header: string[]; rows: string[][] }): string {
  const short = (c: string) => c.length <= 12;
  const centred = t.header.map((_, i) => t.rows.every((r) => short(r[i])));
  return [
    '<table>',
    t.caption ? `<caption>${inline(t.caption)}</caption>` : '',
    `<thead><tr>${t.header.map((h, i) => `<th${centred[i] ? ' class="c"' : ''}>${inline(h)}</th>`).join('')}</tr></thead>`,
    `<tbody>${t.rows.map((r) => `<tr>${r.map((c, i) => `<td${centred[i] ? ' class="c"' : ''}>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody>`,
    '</table>',
  ].join('');
}

function blocks(bs: Block[]): string {
  return bs.map((b) => {
    if (typeof b === 'string') return `<p>${inline(b)}</p>`;
    if ('flavour' in b) return `<p class="flavour">${inline(b.flavour)}</p>`;
    return table(b.table);
  }).join('\n');
}

/** MPMB's modifier notation in words: "oProf" → "your proficiency bonus", "oCha" → "your Charisma modifier". */
const ABILITIES: Record<string, string> = { Str: 'Strength', Dex: 'Dexterity', Con: 'Constitution', Int: 'Intelligence', Wis: 'Wisdom', Cha: 'Charisma' };
function modWords(expr: string | number): string {
  const one = (t: string): string => {
    const m = /^max\((.+)\|(.+)\)$/.exec(t);
    if (m) return `${one(m[1])} (minimum ${one(m[2])})`;
    if (/^o?Prof$/.test(t)) return t.startsWith('o') ? 'your proficiency bonus' : 'its proficiency bonus';
    const a = /^(o?)(Str|Dex|Con|Int|Wis|Cha)$/.exec(t);
    if (a) return a[1] ? `your ${ABILITIES[a[2]]} modifier` : `its ${ABILITIES[a[2]]} modifier`;
    return t;
  };
  return String(expr).split(/\s*\+\s*/).map((t) => one(t.trim())).join(' + ');
}

function statBlock(c: Creature, classLabel: string): string {
  const mod = (s: number) => { const m = Math.floor((s - 10) / 2); return `${s} (${m >= 0 ? '+' : ''}${m})`; };
  const ac = typeof c.ac === 'number' ? String(c.ac) : c.ac.replace(/^(\d+)\s*\+\s*(.+)$/, (_, n, e) => `${n} + ${modWords(e)}`);
  const NUM = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
  const dice = c.hitDiceFollowClassLevel ? `a number of d${c.hitDice.die} equal to your ${classLabel} level` : `${c.hitDice.count}d${c.hitDice.die}`;
  const hp = c.hpFormula
    ? `${[c.hpFormula.base ? String(c.hpFormula.base) : '', c.hpFormula.plusAbilityModifier ? `your ${ABILITIES[c.hpFormula.plusAbilityModifier]} modifier` : '', c.hpFormula.perClassLevel ? `${c.hpFormula.perClassLevel === 1 ? '' : `${NUM[c.hpFormula.perClassLevel] ?? c.hpFormula.perClassLevel} times `}your ${classLabel} level` : ''].filter(Boolean).join(' + ')}${c.hpFormula.atLeastNormal ? `, at least ${c.hp}` : ''}; hit dice: ${dice}`
    : `${c.hp} (${dice})`;
  const line = (label: string, v?: string) => (v ? `<p><b>${label}</b> ${inline(v)}</p>` : '');
  const signed = (n: number) => `${n >= 0 ? '+' : ''}${n}`;
  const saves = c.savesFollowMaster ? 'as yours' : c.saves ? Object.entries(c.saves).map(([a, v]) => `${a} ${signed(v)}`).join(', ') : '';
  const skills = c.skills ? Object.entries(c.skills).map(([s, v]) => `${s} ${signed(v)}`).join(', ') : '';
  const senses = [c.senses, c.passivePerception !== undefined ? `passive Perception ${c.passivePerception}` : ''].filter(Boolean).join(', ');
  const attack = (a: Creature['attacks'][number]) => {
    const dmg = a.damage.dice ? `${a.damage.dice}d${a.damage.die}` : '';
    const parts = [dmg, a.abilityToDamage && a.ability !== 'none' ? `its ${ABILITIES[a.ability]} modifier` : '', a.damageBonus ? modWords(a.damageBonus) : ''].filter(Boolean).join(' + ');
    const hit = a.saveDC ? (a.masterSpellAttack ? 'your spell save DC' : 'its save DC') : a.masterSpellAttack ? 'your spell attack modifier' : [a.ability !== 'none' ? `its ${ABILITIES[a.ability]} modifier` : '', 'its proficiency bonus', a.toHit ? modWords(a.toHit) : ''].filter(Boolean).join(' + ');
    return `<p><span class="lead">${esc(a.name)}.</span> ${esc(a.range)}, ${a.saveDC ? 'save' : 'to hit'}: ${esc(hit)}. Damage: ${esc(parts || '0')} ${esc(a.damage.type)}${a.description ? `. ${inline(a.description)}` : ''}${a.fromLevel ? ` (from ${ordinal(a.fromLevel)} level)` : ''}.</p>`;
  };
  const texts = (xs?: { name: string; description: string; minlevel?: number }[]) => (xs ?? []).map((x) => `<p><span class="lead">${esc(x.name)}.</span> ${inline(x.description)}${x.minlevel && x.minlevel > 1 ? ` (from ${ordinal(x.minlevel)} level)` : ''}</p>`).join('');
  return [
    '<div class="stat">',
    `<h4>${esc(c.name)}</h4>`,
    `<p class="sub">${SIZES[c.size as any] ?? c.size} ${esc(c.type)}${c.subtype ? ` (${esc(c.subtype)})` : ''}, ${esc(c.alignment)}</p>`,
    '<hr>',
    line('Armor Class', ac),
    line('Hit Points', hp),
    line('Speed', c.speed),
    '<hr>',
    `<table class="abilities"><thead><tr>${['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA'].map((a) => `<th class="c">${a}</th>`).join('')}</tr></thead><tbody><tr>${c.scores.map((s) => `<td class="c">${mod(s)}</td>`).join('')}</tr></tbody></table>`,
    '<hr>',
    line('Saving Throws', saves),
    line('Skills', skills),
    line('Damage Vulnerabilities', c.damageVulnerabilities),
    line('Damage Resistances', c.damageResistances),
    line('Damage Immunities', c.damageImmunities),
    line('Condition Immunities', c.conditionImmunities),
    line('Senses', senses),
    line('Languages', c.languages),
    line('Challenge', String(c.challengeRating)),
    line('Proficiency Bonus', c.proficiencyFollowsMaster ? 'equals your bonus' : signed(c.proficiencyBonus)),
    '<hr>',
    texts(c.traits),
    texts(c.features),
    c.attacks.length || c.actions?.length ? '<h5>Actions</h5>' : '',
    c.attacksPerAction > 1 ? `<p><span class="lead">Multiattack.</span> It makes ${c.attacksPerAction} attacks.</p>` : '',
    c.attacks.map(attack).join(''),
    texts(c.actions),
    texts(c.notes),
    '</div>',
  ].join('\n');
}

export function renderBookHtml(d: SubclassDesign, opts: BookOptions): string {
  const short = d.name.replace(/^the\s+/i, '');
  const frame = CLASS_FRAMES[d.className];
  const classLabel = frame.name.toLowerCase();
  const font = (file: string) => `url("file://${opts.fontsDir}/${file}")`;
  const levels = [...new Set(d.features.map((f) => f.level))].sort((a, b) => a - b);

  const features = d.features.map((f) => [
    `<h3>${esc(f.name)}</h3>`,
    `<div class="level">${ordinal(f.level)}-level ${esc(short)} feature</div>`,
    blocks(f.book ?? []),
    ...(f.creatures ?? []).map((c) => statBlock(c, classLabel)),
  ].join('\n')).join('\n');

  let expanded = '';
  if (d.expandedSpells?.length) {
    const byLevel = new Map<number, string[]>();
    for (const s of d.expandedSpells) {
      const l = opts.spellLevel?.(s) ?? 0;
      byLevel.set(l, [...(byLevel.get(l) ?? []), s]);
    }
    const rows = [...byLevel].sort(([a], [b]) => a - b).map(([l, ss]) => [l ? ordinal(l) : 'Cantrip', ss.map((s) => `*${s.toLowerCase()}*`).join(', ')]);
    expanded = table({ caption: `${short} Expanded Spells`, header: ['Spell Level', 'Spells'], rows });
  }

  let spellcasting = '';
  if (d.spellcasting && opts.slots) {
    const sc = d.spellcasting;
    const from = frame.subclassFeatureLevels[0];
    const at = (x: unknown, l: number) => (Array.isArray(x) ? x[l - 1] : x);
    const knownSpells = sc.known.spells !== undefined && typeof sc.known.spells !== 'string';
    const slotRows = Array.from({ length: 21 - from }, (_, i) => i + from).map((l) => {
      const slots = opts.slots!(l);
      return [ordinal(l), ...(sc.known.cantrips !== undefined ? [String(at(sc.known.cantrips, l) ?? 0)] : []), ...(knownSpells ? [String(at(sc.known.spells, l) ?? 0)] : []), ...slots.slice(0, 5).map((n) => (n ? String(n) : '—'))];
    });
    const maxSlot = Math.max(...Array.from({ length: 21 - from }, (_, i) => opts.slots!(i + from).filter((n) => n).length), 1);
    spellcasting = table({
      caption: `${short} Spellcasting`,
      header: [`${frame.name} Level`, ...(sc.known.cantrips !== undefined ? ['Cantrips Known'] : []), ...(knownSpells ? ['Spells Known'] : []), ...Array.from({ length: maxSlot }, (_, i) => ordinal(i + 1))],
      rows: slotRows.map((r) => r.slice(0, r.length - (5 - maxSlot))),
    });
  }

  const pacts = (d.pacts ?? []).map((p) => [`<h2>${esc(p.name)}</h2>`, blocks(p.book ?? []), ...(p.creatures ?? []).map((c) => statBlock(c, classLabel))].join('\n')).join('\n');
  const invocations = (d.invocations ?? []).map((v) => {
    const pre = [v.prerequisites?.level ? `${ordinal(v.prerequisites.level)} level` : '', v.prerequisites?.pact ?? '', v.prerequisites?.thisPatronOnly ? `${d.name} patron` : ''].filter(Boolean).join(', ');
    return [`<div class="keep"><h3>${esc(v.name)}</h3>`, pre ? `<div class="level">Prerequisite: ${esc(pre)}</div>` : '', blocks(v.book ?? []), '</div>'].join('\n');
  }).join('\n');
  const spells = (d.newSpells ?? []).map((s) => [
    `<div class="keep"><h3>${esc(s.name)}</h3>`,
    `<div class="level">${s.level ? `${ordinal(s.level)}-level ${SCHOOLS[s.school] ?? s.school}` : `${SCHOOLS[s.school] ?? s.school} cantrip`}${s.ritual ? ' (ritual)' : ''}</div>`,
    `<p><b>Casting Time:</b> ${esc(s.time)}<br><b>Range:</b> ${esc(s.range)}<br>${s.components ? `<b>Components:</b> ${esc(s.components.split(',').join(', '))}${s.compMaterial ? ` (${esc(s.compMaterial)})` : ''}<br>` : ''}<b>Duration:</b> ${esc(s.duration)}</p>`,
    blocks(s.book ?? s.descriptionFull ?? []),
    '</div>',
  ].join('\n')).join('\n');
  const templates = (d.companionTemplates ?? []).map((t) => [`<h3>${esc(t.name)}</h3>`, blocks(t.book ?? [])].join('\n')).join('\n');
  const isWarlock = d.className === 'warlock';
  const section = (title: string, body: string, newPage = false) => (body ? `</div>\n<div class="section-title"${newPage ? ' style="break-before: page;"' : ''}>${title}</div>\n<div class="cols">\n${body}` : '');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${esc(d.name)}</title>
<style>
  @font-face { font-family: "Body"; src: ${font('crimson-text-latin-400-normal.woff')}; }
  @font-face { font-family: "Body"; font-style: italic; src: ${font('crimson-text-latin-400-italic.woff')}; }
  @font-face { font-family: "Body"; font-weight: bold; src: ${font('crimson-text-latin-700-normal.woff')}; }
  @font-face { font-family: "Body"; font-weight: bold; font-style: italic; src: ${font('crimson-text-latin-700-italic.woff')}; }
  @font-face { font-family: "Head"; src: ${font('Caladea-Regular.ttf')}; }
  @font-face { font-family: "Head"; font-weight: bold; src: ${font('Caladea-Bold.ttf')}; }
  @page {
    size: letter;
    margin: 0.65in 0.6in 0.8in 0.6in;
    background: #f6efdd;
    @bottom-center { content: "${esc(d.source.name).replace(/"/g, '\\"')}"; font-family: "Head"; font-size: 8pt; color: #8a7346; letter-spacing: 0.08em; }
    @bottom-right { content: counter(page); font-family: "Head"; font-size: 9pt; color: #58180d; }
  }
  html { font-family: "Body"; font-size: 10.6pt; line-height: 1.28; color: #1d1a16; }
  .cols { column-count: 2; column-gap: 0.32in; }
  p { margin: 0 0 0.45em 0; text-align: justify; hyphens: auto; hyphenate-character: "-"; }
  h1 { font-family: "Head"; font-weight: bold; font-variant: small-caps; color: #58180d; font-size: 26pt; margin: 0 0 0.15em 0; letter-spacing: 0.02em; }
  h2 { font-family: "Head"; font-weight: bold; font-variant: small-caps; color: #58180d; font-size: 16pt; margin: 0.7em 0 0.25em 0; border-bottom: 2px solid #c9ad6a; padding-bottom: 1px; break-after: avoid; }
  h3 { font-family: "Head"; font-weight: bold; font-variant: small-caps; color: #58180d; font-size: 12.5pt; margin: 0.8em 0 0.15em 0; break-after: avoid; }
  h4 { font-family: "Head"; font-weight: bold; font-variant: small-caps; color: #58180d; font-size: 13pt; margin: 0; }
  h5 { font-family: "Head"; font-weight: normal; font-variant: small-caps; color: #58180d; font-size: 11.5pt; margin: 0.4em 0 0.2em 0; border-bottom: 1px solid #58180d; break-after: avoid; }
  .level { font-style: italic; margin-bottom: 0.3em; }
  .lead { font-weight: bold; font-style: italic; }
  .flavour { font-style: italic; color: #3b322a; }
  .intro p { font-style: italic; }
  .section-title { font-family: "Head"; font-weight: bold; font-variant: small-caps; color: #58180d; font-size: 20pt; border-bottom: 3px solid #c9ad6a; margin: 0.4em 0 0.4em 0; }
  table { width: 100%; border-collapse: collapse; margin: 0.4em 0 0.8em 0; font-size: 9.6pt; break-inside: avoid; }
  caption { break-after: avoid; font-family: "Head"; font-weight: bold; font-variant: small-caps; color: #1d1a16; text-align: left; font-size: 11pt; margin-bottom: 0.2em; }
  th { text-align: left; font-family: "Head"; font-weight: bold; padding: 2px 5px; vertical-align: bottom; }
  td { padding: 3px 5px; vertical-align: top; }
  tbody tr:nth-child(odd) { background: #e0e5c1; }
  td.c, th.c { text-align: center; white-space: nowrap; }
  .stat { background: #fdf1dc; border-top: 3px solid #e69a28; border-bottom: 3px solid #e69a28; padding: 0.4em 0.6em; margin: 0.6em 0 0.9em 0; font-size: 9.8pt; break-inside: avoid; }
  .stat .sub { font-style: italic; margin-bottom: 0.2em; }
  .stat hr { border: 0; border-top: 2px solid #922610; margin: 0.25em 0; }
  .stat p { color: #58180d; margin-bottom: 0.2em; }
  .stat table.abilities { margin: 0.1em 0; font-size: 9pt; }
  .stat table.abilities tbody tr { background: none; }
  .keep { break-inside: avoid; }
</style>
</head>
<body>
<div class="cols">
<h1>${esc(d.name.replace(/^the\s+/i, (m) => m[0].toUpperCase() + m.slice(1)))}</h1>
<div class="intro">
${(d.bookIntro ?? []).map((p) => `<p>${inline(p)}</p>`).join('\n')}
</div>
${table({ caption: `${short} Features`, header: [`${frame.name} Level`, 'Feature'], rows: levels.map((l) => [ordinal(l), d.features.filter((f) => f.level === l).map((f) => f.name).join(', ')]) })}
${expanded}
${spellcasting}
${features}
${section(isWarlock ? `Pact Boon Option${(d.pacts?.length ?? 0) > 1 ? 's' : ''}` : 'Pact Boon Options', pacts)}
${section('Eldritch Invocation Options', invocations, !!pacts)}
${section(`Spell${(d.newSpells?.length ?? 0) > 1 ? 's' : ''}`, spells)}
${section('Companion Rules', templates)}
</div>
</body>
</html>
`;
}
