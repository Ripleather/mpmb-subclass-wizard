import type { Draft, Feature } from '../../wizard/draft.js';
import type { Texts } from '../i18n.js';
import type { Platform } from '../platform.js';
import { checkTextPrompt, convert, talkPrompt, textEdited, type FeatureContext, type Turn } from '../../wizard/conversation.js';
import { describeFeature, describeParts, type Lang } from '../../wizard/describe.js';
import { recordOrigin } from '../../wizard/parts.js';
import { Conversation, type ConversationAdapter } from './Conversation.js';
import type { ExamplesView } from '../../wizard/examplesView.js';

/** The conversation about one feature, and its review. */
export function FeatureConversation({ t, lang, draft, index, reference, askClaude, onChange, examples = null, onConfirmed }: {
  t: Texts;
  lang: Lang;
  draft: Draft;
  index: number;
  reference?: FeatureContext['reference'];
  askClaude: NonNullable<Platform['askClaude']>;
  onChange: (d: Draft) => void;
  examples?: ExamplesView | null;
  /** The builder confirmed the feature: its level and the levels above it are assessed again. */
  onConfirmed?: (d: Draft, level: number) => void;
}) {
  const ctx = (d: Draft): FeatureContext => ({ draft: d, index, reference });
  const feature = (d: Draft) => d.features[index];
  const withFeature = (d: Draft, g: Feature): Draft => ({ ...d, features: d.features.map((x, i) => (i === index ? g : x)) });
  const notes = (d: Draft) => feature(d).wizard;
  // the parts the last conversion of this feature brought along, to show them in the review
  const partsFrom = (d: Draft) => Object.entries(d.wizardParts ?? {}).filter(([, w]) => w.origin === feature(d).name).map(([k]) => k.split(':')[0]);

  const adapter: ConversationAdapter = {
    turns: (d) => notes(d)?.turns ?? [],
    setTurns: (d, turns: Turn[]) => withFeature(d, { ...feature(d), wizard: { ...notes(d), turns, confirmed: false } }),
    talkPrompt: (d, turns) => talkPrompt(ctx(d), turns),
    convert: async (d, turns) => {
      const out = await convert(ctx(d), turns, askClaude);
      if (out.kind !== 'done') return out;
      return { kind: 'done', draft: recordOrigin(out.draft, out.feature.name, out.parts) };
    },
    converted: (d) => !!notes(d)?.convertedText,
    confirmed: (d) => !!notes(d)?.confirmed,
    text: (d) => feature(d).description,
    setText: (d, lines) => withFeature(d, { ...feature(d), description: lines, wizard: { turns: notes(d)?.turns ?? [], convertedText: notes(d)?.convertedText, confirmed: false } }),
    edited: (d) => textEdited(feature(d)),
    checkPrompt: (d) => checkTextPrompt(ctx(d)),
    confirm: (d) => withFeature(d, { ...feature(d), wizard: { turns: notes(d)?.turns ?? [], convertedText: feature(d).description.filter((l) => l.trim()), confirmed: true } }),
    afterConfirm: (d) => onConfirmed?.(d, feature(d).level),
    automation: (d) => [...describeFeature(feature(d), lang), ...describeParts(d, [...new Set(partsFrom(d))], lang)],
  };
  return <Conversation t={t} draft={draft} adapter={adapter} askClaude={askClaude} onChange={onChange} confirmLabel={t.levels.conv.confirm} examples={examples} />;
}
