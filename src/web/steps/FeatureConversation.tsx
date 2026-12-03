import { useRef, useState } from 'preact/hooks';
import type { Draft, Feature } from '../../wizard/draft.js';
import type { Texts } from '../i18n.js';
import type { Platform } from '../platform.js';
import { checkTextPrompt, convert, parseCheck, parseTalk, talkPrompt, textEdited, type FeatureContext, type Turn } from '../../wizard/conversation.js';
import { describeFeature, describeParts, type Lang } from '../../wizard/describe.js';

type Busy = 'talking' | 'converting' | 'checking' | null;

/**
 * The conversation about one feature with Claude, and the review screen once Claude has turned it into the feature.
 * draft is read through a ref, since the answers arrive after the builder may have changed other things.
 */
export function FeatureConversation({ t, lang, draft, index, reference, askClaude, onChange }: {
  t: Texts;
  lang: Lang;
  draft: Draft;
  index: number;
  reference?: FeatureContext['reference'];
  askClaude: NonNullable<Platform['askClaude']>;
  onChange: (d: Draft) => void;
}) {
  const c = t.levels.conv;
  const latest = useRef(draft);
  latest.current = draft;
  const f = draft.features[index];
  const turns = f.wizard?.turns ?? [];
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<string[] | null>(null);
  const [parts, setParts] = useState<string[]>([]);
  const [differences, setDifferences] = useState<string[] | null>(null);

  const ctx = (d: Draft): FeatureContext => ({ draft: d, index, reference });
  const withFeature = (d: Draft, g: Feature): Draft => ({ ...d, features: d.features.map((x, i) => (i === index ? g : x)) });
  const setTurns = (d: Draft, next: Turn[], confirmed = false): Draft => {
    const g = d.features[index];
    return withFeature(d, { ...g, wizard: { ...g.wizard, turns: next, confirmed } });
  };

  const runConvert = async (d: Draft, next: Turn[]) => {
    setBusy('converting');
    const outcome = await convert(ctx(d), next, askClaude);
    const now = latest.current;
    if (outcome.kind === 'done') {
      setParts(outcome.partsChanged);
      onChange({ ...outcome.draft, features: outcome.draft.features.map((x, i) => (i === index ? x : now.features[i] ?? x)) });
    } else if (outcome.kind === 'questions') {
      onChange(setTurns(now, [...next, { role: 'claude', text: outcome.questions.join('\n') }]));
    } else {
      setError(outcome.problems);
    }
  };

  const send = async () => {
    const text = message.trim();
    if (!text || busy) return;
    setError(null);
    setDifferences(null);
    const next: Turn[] = [...turns, { role: 'builder', text }];
    let d = setTurns(latest.current, next);
    onChange(d);
    setMessage('');
    setBusy('talking');
    try {
      const answer = parseTalk(await askClaude(talkPrompt(ctx(d), next)));
      if (!answer) {
        setError([c.unusable]);
        return;
      }
      const withReply: Turn[] = [...next, { role: 'claude', text: answer.reply }];
      d = setTurns(latest.current, withReply);
      onChange(d);
      if (answer.ready) await runConvert(d, withReply);
    } catch {
      setError([c.unusable]);
    } finally {
      setBusy(null);
    }
  };

  const retryConvert = async () => {
    setError(null);
    try {
      await runConvert(latest.current, turns);
    } catch {
      setError([c.unusable]);
    } finally {
      setBusy(null);
    }
  };

  const confirm = async (force = false) => {
    setError(null);
    if (!force && textEdited(f)) {
      setBusy('checking');
      try {
        const found = parseCheck(await askClaude(checkTextPrompt(ctx(latest.current))));
        if (!found) {
          setError([c.unusable]);
          return;
        }
        if (found.length) {
          setDifferences(found);
          return;
        }
      } catch {
        setError([c.unusable]);
        return;
      } finally {
        setBusy(null);
      }
    }
    setDifferences(null);
    const g = latest.current.features[index];
    onChange(withFeature(latest.current, { ...g, wizard: { turns: g.wizard?.turns ?? [], convertedText: g.description.filter((l) => l.trim()), confirmed: true } }));
  };

  const converted = !!f.wizard?.convertedText;
  const confirmed = !!f.wizard?.confirmed;
  const automation = converted ? [...describeFeature(f, lang), ...describeParts(draft, parts, lang)] : [];

  return (
    <div class="conversation">
      {turns.length > 0 && (
        <ol class="turns" aria-label={c.turns}>
          {turns.map((x, i) => (
            <li key={i} class={`turn ${x.role}`}>
              <span class="who">{x.role === 'builder' ? c.you : 'Claude'}</span>
              <p>{x.text}</p>
            </li>
          ))}
        </ol>
      )}
      {busy && (
        <p class="hint" role="status">
          {busy === 'talking' ? c.talking : busy === 'converting' ? c.converting : c.checking}
        </p>
      )}
      {error && (
        <div class="error" role="alert">
          <p>{c.failed}</p>
          <ul>
            {error.map((e, i) => (
              <li key={i}>{e}</li>
            ))}
          </ul>
          {turns.length > 0 && turns[turns.length - 1].role === 'claude' && (
            <button type="button" onClick={retryConvert}>
              {c.retryConvert}
            </button>
          )}
        </div>
      )}
      <label class="field">
        <span>{turns.length ? c.answer : c.first}</span>
        <textarea rows={turns.length ? 3 : 5} value={message} onInput={(e) => setMessage((e.currentTarget as HTMLTextAreaElement).value)} disabled={!!busy} />
      </label>
      <button type="button" class="primary" disabled={!message.trim() || !!busy} onClick={send}>
        {c.send}
      </button>

      {converted && (
        <section class="review" aria-label={c.review}>
          <h3>{c.review}</h3>
          <label class="field">
            <span>{c.sheetText}</span>
            <textarea
              lang="en"
              rows={Math.max(3, f.description.length + 1)}
              value={f.description.join('\n')}
              onInput={(e) => {
                setDifferences(null);
                const g = latest.current.features[index];
                onChange(withFeature(latest.current, { ...g, description: (e.currentTarget as HTMLTextAreaElement).value.split('\n'), wizard: { turns: g.wizard?.turns ?? [], convertedText: g.wizard?.convertedText, confirmed: false } }));
              }}
            />
          </label>
          <p class="ref-title">{c.automation}</p>
          {automation.length ? (
            <ul class="automation">
              {automation.map((l, i) => (
                <li key={i}>{l}</li>
              ))}
            </ul>
          ) : (
            <p class="hint">{c.textOnly}</p>
          )}
          {differences && (
            <div class="warning" role="alert">
              <p>{c.differences}</p>
              <ul>
                {differences.map((d, i) => (
                  <li key={i}>{d}</li>
                ))}
              </ul>
              <button type="button" onClick={() => confirm(true)}>
                {c.confirmAnyway}
              </button>
            </div>
          )}
          {confirmed ? (
            <p class="confirmed" role="status">
              {c.confirmed}
            </p>
          ) : (
            <button type="button" class="primary" disabled={!!busy} onClick={() => confirm()}>
              {c.confirm}
            </button>
          )}
        </section>
      )}
    </div>
  );
}
