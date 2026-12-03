import type { Texts } from '../i18n.js';
import type { LevelFeedback } from '../../wizard/balance.js';

/** The balance feedback for one level: unasked, never binding. */
export function BalanceNote({ t, fb }: { t: Texts; fb: LevelFeedback | undefined }) {
  const b = t.levels.balance;
  if (!fb) return null;
  if (fb.verdict === 'fine') return <p class="balance fine">{b.fine}</p>;
  return (
    <div class={`balance ${fb.verdict === 'too strong' ? 'strong' : 'weak'}`} role="note">
      <p class="balance-verdict">{fb.verdict === 'too strong' ? b.tooStrong : b.tooWeak}</p>
      <p>{fb.feedback}</p>
      {fb.comparisons.length > 0 && (
        <ul>
          {fb.comparisons.map((c, i) => (
            <li key={i}>{c}</li>
          ))}
        </ul>
      )}
      {fb.advice && (
        <p>
          <strong>{b.advice}</strong> {fb.advice}
        </p>
      )}
      <p class="hint">{b.yourCall}</p>
    </div>
  );
}
