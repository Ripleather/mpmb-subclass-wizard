import { useState } from 'preact/hooks';
import type { Draft } from '../../wizard/draft.js';
import type { Texts } from '../i18n.js';
import { checkPromptFor, subclassLine, type Turn } from '../../wizard/conversation.js';
import { describePart, type Lang } from '../../wizard/describe.js';
import { convertPart, descriptionOf, isList, partKey, partKindsFor, partNotes, partValue, talkPartPrompt, withPartNotes, type PartKind } from '../../wizard/parts.js';
import { Conversation, type ConversationAdapter } from './Conversation.js';
import { examplesOf, type ExamplesView } from '../../wizard/examplesView.js';

/** The conversation about one subclass part; `name` is undefined for a new item of a list until Claude has set it up. */
function PartConversation({ t, lang, draft, kind, name: initial, reference, askClaude, onChange, onNamed, examples = null, onConfirmed }: {
  t: Texts;
  lang: Lang;
  draft: Draft;
  kind: PartKind;
  name?: string;
  reference?: { name: string };
  askClaude: (p: string) => Promise<string>;
  onChange: (d: Draft) => void;
  onNamed: (name: string) => void;
  examples?: ExamplesView | null;
  onConfirmed?: (d: Draft) => void;
}) {
  const [name, setName] = useState(initial);
  const key = partKey(kind, name);
  const notes = (d: Draft) => partNotes(d, kind, name);
  const setDescription = (d: Draft, lines: string[]): Draft => {
    const list = (d[kind] as { name: string; description: string[] }[]).map((x) => (x.name === name ? { ...x, description: lines } : x));
    return { ...d, [kind]: list } as Draft;
  };
  const adapter: ConversationAdapter = {
    turns: (d) => notes(d)?.turns ?? [],
    setTurns: (d, turns: Turn[]) => withPartNotes(d, key, { ...notes(d), turns, confirmed: false }),
    talkPrompt: (d, turns) => talkPartPrompt(d, kind, name, turns, reference),
    convert: async (d, turns) => {
      const out = await convertPart(d, kind, name, turns, askClaude);
      if (out.kind !== 'done') return out;
      // a new item's conversation moves to the item's own notes
      const next = isList(kind) && !name ? withPartNotes(out.draft, kind, undefined) : out.draft;
      if (out.name && out.name !== name) {
        setName(out.name);
        onNamed(out.name);
      }
      return { kind: 'done', draft: next };
    },
    converted: (d) => notes(d)?.convertedText !== undefined,
    confirmed: (d) => !!notes(d)?.confirmed,
    text: (d) => descriptionOf(d, kind, name),
    setText: (d, lines) => withPartNotes(setDescription(d, lines), key, { ...notes(d)!, confirmed: false }),
    edited: (d) => {
      const text = descriptionOf(d, kind, name);
      return !!text && JSON.stringify(text.filter((l) => l.trim())) !== JSON.stringify(notes(d)?.convertedText ?? []);
    },
    checkPrompt: (d) => {
      const { description, ...automation } = partValue(d, kind, name) as { description: string[] };
      return checkPromptFor([subclassLine(d)], description, automation, notes(d)?.turns ?? []);
    },
    confirm: (d) => withPartNotes(d, key, { ...notes(d)!, convertedText: descriptionOf(d, kind, name)?.filter((l) => l.trim()) ?? [], confirmed: true }),
    afterConfirm: (d) => onConfirmed?.(d),
    automation: (d) => describePart(kind, partValue(d, kind, name), lang),
  };
  return <Conversation t={t} draft={draft} adapter={adapter} askClaude={askClaude} onChange={onChange} confirmLabel={t.levels.parts.confirm} firstLabel={t.levels.parts.first} examples={name && (kind === 'pacts' || kind === 'invocations') ? examplesOf(examples, name) : null} />;
}

/** Step 3's block for the subclass parts that are not a feature, each with its own conversation. */
export function PartsBlock({ t, lang, draft, reference, askClaude, onChange, examples = null, onConfirmed }: {
  t: Texts;
  lang: Lang;
  draft: Draft;
  reference?: { name: string };
  askClaude: (p: string) => Promise<string>;
  onChange: (d: Draft) => void;
  examples?: ExamplesView | null;
  /** A part was confirmed: it counts at every level, so all levels are assessed again. */
  onConfirmed?: (d: Draft) => void;
}) {
  const l = t.levels;
  const p = l.parts;
  // the open conversation: the part's key, or "<kind>:+" for a new item
  const [open, setOpen] = useState<string | null>(null);
  const toggle = (k: string) => setOpen(open === k ? null : k);
  const label: Record<PartKind, string> = { expandedSpells: l.expandedSpells, spellcasting: l.spellcasting, pacts: l.pacts, invocations: l.invocations, newSpells: l.newSpells, companionTemplates: l.companionTemplates };

  const row = (kind: PartKind, name: string | undefined, summary: string) => {
    const k = partKey(kind, name);
    const notes = partNotes(draft, kind, name);
    return (
      <li key={k} class="part">
        <div class="part-line">
          <span class="part-name">{summary}</span>
          {notes?.origin && <span class="hint">{p.from(notes.origin)}</span>}
          {notes?.confirmed && <span class="confirmed">{p.confirmed}</span>}
          <button type="button" class="link" aria-expanded={open === k} onClick={() => toggle(k)}>
            {open === k ? p.close : p.discuss}
            <span class="visually-hidden">: {summary}</span>
          </button>
        </div>
        {open === k && <PartConversation t={t} lang={lang} draft={draft} kind={kind} name={name} reference={reference} askClaude={askClaude} onChange={onChange} onNamed={(n) => setOpen(partKey(kind, n))} examples={examples} onConfirmed={onConfirmed} />}
      </li>
    );
  };

  return (
    <section class="parts" aria-labelledby="parts-title">
      <h2 id="parts-title">{p.title}</h2>
      <p class="hint">{p.lead}</p>
      {partKindsFor(draft.className).map((kind) => (
        <div key={kind} class="part-kind">
          <h3>{label[kind]}</h3>
          <ul class="part-list">
            {isList(kind)
              ? ((draft[kind] as { name: string }[] | undefined) ?? []).map((x) => row(kind, x.name, x.name))
              : row(kind, undefined, kind === 'expandedSpells' ? (draft.expandedSpells?.join(', ') || p.none) : draft.spellcasting ? `${draft.spellcasting.ability}, ${draft.spellcasting.slots.kind}` : p.none)}
            {isList(kind) && (
              <li class="part">
                <button type="button" class="link" aria-expanded={open === `${kind}:+`} onClick={() => toggle(`${kind}:+`)}>
                  {open === `${kind}:+` ? p.close : p.add[kind]}
                </button>
                {open === `${kind}:+` && <PartConversation t={t} lang={lang} draft={draft} kind={kind} reference={reference} askClaude={askClaude} onChange={onChange} onNamed={(n) => setOpen(partKey(kind, n))} onConfirmed={onConfirmed} />}
              </li>
            )}
          </ul>
        </div>
      ))}
    </section>
  );
}
