// Approval per part of a design: the builder approves each part (the subclass itself, every feature with its options,
// every pact, invocation, new spell and companion rule, the expanded spell list and the spellcasting) on its latest
// version. The design keeps a fingerprint of each approved part; when the part changes afterwards, its approval lapses
// and it is a proposal again. The sheet is built only when every part is approved.
import type { SubclassDesign } from './design.js';

export type PartStatus = 'approved' | 'proposal' | 'changed since approval';

export interface Part {
  /** Stable key, e.g. "subclass", "features:witch's aspect", "invocations:dark venoms", "expandedSpells". */
  key: string;
  /** How the builder recognises it, e.g. "Feature Witch's Aspect (level 1)". */
  label: string;
  /** Everything of the part that ends up in the sheet or the pdf; the wizard's own notes are left out. */
  content: unknown;
}

const LIST_PARTS = [
  ['pacts', 'Pact boon'],
  ['invocations', 'Invocation'],
  ['newSpells', 'New spell'],
  ['companionTemplates', 'Companion rules'],
] as const;

/** The parts of a design, in the order the builder meets them. */
export function partsOf(d: SubclassDesign): Part[] {
  const parts: Part[] = [
    { key: 'subclass', label: `Subclass ${d.name} (${d.className}, ${d.source.name})`, content: { className: d.className, name: d.name, source: d.source, bookIntro: d.bookIntro } },
    ...d.features.map((f) => {
      const { wizard: _notes, ...content } = f;
      return { key: `features:${f.name.toLowerCase()}`, label: `Feature ${f.name} (level ${f.level})`, content };
    }),
  ];
  if (d.expandedSpells) parts.push({ key: 'expandedSpells', label: 'Expanded spell list', content: d.expandedSpells });
  if (d.spellcasting) parts.push({ key: 'spellcasting', label: 'Spellcasting', content: d.spellcasting });
  for (const [list, label] of LIST_PARTS) {
    for (const x of (d[list] ?? []) as { name: string }[]) parts.push({ key: `${list}:${x.name.toLowerCase()}`, label: `${label} ${x.name}`, content: x });
  }
  return parts;
}

/** JSON with the keys of every object sorted, so the same content always gives the same text. */
function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().filter((k) => (v as any)[k] !== undefined).map((k) => `${JSON.stringify(k)}:${stable((v as any)[k])}`).join(',')}}`;
  return JSON.stringify(v);
}

/** A short fingerprint of a part's content (two 53-bit hashes), the same in Node and the browser. */
export function fingerprint(content: unknown): string {
  const text = stable(content);
  const hash = (seed: number) => {
    let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed;
    for (let i = 0; i < text.length; i++) {
      const c = text.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 2654435761);
      h2 = Math.imul(h2 ^ c, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, '0');
  };
  return hash(1) + hash(2);
}

export function statusOf(d: SubclassDesign, part: Part): PartStatus {
  const approved = d.approvals?.[part.key];
  if (!approved) return 'proposal';
  return approved === fingerprint(part.content) ? 'approved' : 'changed since approval';
}

/** Every part with its status. */
export function approvalStatus(d: SubclassDesign): (Part & { status: PartStatus })[] {
  return partsOf(d).map((p) => ({ ...p, status: statusOf(d, p) }));
}

/** A part by its key, its label or its bare name ("Test Gift"); null when none or more than one part fits. */
export function findPart(parts: Part[], w: string): Part | null {
  const l = w.trim().toLowerCase();
  const exact = parts.find((x) => x.key.toLowerCase() === l || x.label.toLowerCase() === l);
  if (exact) return exact;
  const byName = parts.filter((x) => x.key.split(':').slice(1).join(':') === l);
  return byName.length === 1 ? byName[0] : null;
}

/**
 * Records the builder's approval of parts on their current content: by key, label or bare name (any case).
 * Returns the new design and what it could not find (or found more than once).
 */
export function approve(d: SubclassDesign, which: string[]): { design: SubclassDesign; unknown: string[] } {
  const parts = partsOf(d);
  const approvals = { ...(d.approvals ?? {}) };
  const unknown: string[] = [];
  for (const w of which) {
    const p = findPart(parts, w);
    if (!p) unknown.push(w);
    else approvals[p.key] = fingerprint(p.content);
  }
  // Approvals of parts that no longer exist are dropped, so a renamed part cannot keep an old approval
  for (const k of Object.keys(approvals)) if (!parts.some((p) => p.key === k)) delete approvals[k];
  return { design: { ...d, approvals }, unknown };
}
