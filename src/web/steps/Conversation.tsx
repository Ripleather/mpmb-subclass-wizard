import { useRef, useState } from 'preact/hooks';
import type { Draft } from '../../wizard/draft.js';
import type { Texts } from '../i18n.js';
import { parseCheck, parseTalk, type Turn } from '../../wizard/conversation.js';

export type Outcome = { kind: 'done'; draft: Draft } | { kind: 'questions'; questions: string[] } | { kind: 'failed'; problems: string[] };

/** What a conversation is about (a feature or a subclass part): how to read and change it in the draft. */
export interface ConversationAdapter {
  turns: (d: Draft) => Turn[];
  /** The draft with these turns; the confirmation goes, since something changed. */
  setTurns: (d: Draft, turns: Turn[]) => Draft;
  talkPrompt: (d: Draft, turns: Turn[]) => string;
  convert: (d: Draft, turns: Turn[]) => Promise<Outcome>;
  converted: (d: Draft) => boolean;
  confirmed: (d: Draft) => boolean;
  /** Sheet lines the builder may edit directly; undefined where there are none. */
  text: (d: Draft) => string[] | undefined;
  setText: (d: Draft, lines: string[]) => Draft;
  edited: (d: Draft) => boolean;
  checkPrompt: (d: Draft) => string;
  confirm: (d: Draft) => Draft;
  automation: (d: Draft) => string[];
}

type Busy = 'talking' | 'converting' | 'checking' | null;

/**
 * The conversation with Claude about one thing in the design, in two phases, and its review once it is set up.
 * The draft and the adapter are read through refs, since answers arrive after other changes.
 */
export function Conversation({ t, draft, adapter, askClaude, onChange, confirmLabel, firstLabel }: { t: Texts; draft: Draft; adapter: ConversationAdapter; askClaude: (p: string) => Promise<string>; onChange: (d: Draft) => void; confirmLabel: string; firstLabel?: string }) {
  const c = t.levels.conv;
  const latest = useRef(draft);
  latest.current = draft;
  const a = useRef(adapter);
  a.current = adapter;
  const turns = adapter.turns(draft);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<string[] | null>(null);
  const [differences, setDifferences] = useState<string[] | null>(null);

  const runConvert = async (next: Turn[]) => {
    setBusy('converting');
    const outcome = await a.current.convert(latest.current, next);
    if (outcome.kind === 'done') onChange(outcome.draft);
    else if (outcome.kind === 'questions') onChange(a.current.setTurns(latest.current, [...next, { role: 'claude', text: outcome.questions.join('\n') }]));
    else setError(outcome.problems);
  };

  const send = async () => {
    const text = message.trim();
    if (!text || busy) return;
    setError(null);
    setDifferences(null);
    const next: Turn[] = [...turns, { role: 'builder', text }];
    onChange(a.current.setTurns(latest.current, next));
    setMessage('');
    setBusy('talking');
    try {
      const answer = parseTalk(await askClaude(a.current.talkPrompt(latest.current, next)));
      if (!answer) {
        setError([c.unusable]);
        return;
      }
      const withReply: Turn[] = [...next, { role: 'claude', text: answer.reply }];
      onChange(a.current.setTurns(latest.current, withReply));
      if (answer.ready) await runConvert(withReply);
    } catch {
      setError([c.unusable]);
    } finally {
      setBusy(null);
    }
  };

  const retryConvert = async () => {
    setError(null);
    try {
      await runConvert(a.current.turns(latest.current));
    } catch {
      setError([c.unusable]);
    } finally {
      setBusy(null);
    }
  };

  const confirm = async (force = false) => {
    setError(null);
    if (!force && a.current.edited(latest.current)) {
      setBusy('checking');
      try {
        const found = parseCheck(await askClaude(a.current.checkPrompt(latest.current)));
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
    onChange(a.current.confirm(latest.current));
  };

  const converted = adapter.converted(draft);
  const lines = adapter.text(draft);
  const automation = converted ? adapter.automation(draft) : [];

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
        <span>{turns.length ? c.answer : firstLabel ?? c.first}</span>
        <textarea rows={turns.length ? 3 : 5} value={message} onInput={(e) => setMessage((e.currentTarget as HTMLTextAreaElement).value)} disabled={!!busy} />
      </label>
      <button type="button" class="primary" disabled={!message.trim() || !!busy} onClick={send}>
        {c.send}
      </button>

      {converted && (
        <section class="review" aria-label={c.review}>
          <h3>{c.review}</h3>
          {lines && (
            <label class="field">
              <span>{c.sheetText}</span>
              <textarea
                lang="en"
                rows={Math.max(3, lines.length + 1)}
                value={lines.join('\n')}
                onInput={(e) => {
                  setDifferences(null);
                  onChange(a.current.setText(latest.current, (e.currentTarget as HTMLTextAreaElement).value.split('\n')));
                }}
              />
            </label>
          )}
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
          {adapter.confirmed(draft) ? (
            <p class="confirmed" role="status">
              {c.confirmed}
            </p>
          ) : (
            <button type="button" class="primary" disabled={!!busy} onClick={() => confirm()}>
              {confirmLabel}
            </button>
          )}
        </section>
      )}
    </div>
  );
}
