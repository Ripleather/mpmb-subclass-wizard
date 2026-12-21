import type { BalanceCheck } from '../../wizard/balance.js';
import type { Texts } from '../i18n.js';

/** What Claude remarked in a balance check: each finding with its comparison and advice, or that there is nothing. */
export function BalanceFindings({ t, check, showLevel = false }: { t: Texts; check: BalanceCheck; showLevel?: boolean }) {
  const b = t.balance;
  return (
    <div class="balance-result">
      {check.findings.length === 0 && <p class="balance-none">{b.none}</p>}
      {check.findings.map((f, i) => (
        <div class={`finding ${f.verdict}`} key={i}>
          <p class="finding-head">
            <span class="verdict">{f.verdict === 'strong' ? b.strong : b.weak}</span>
            {showLevel && <span class="finding-level">{b.atLevel(f.level)}</span>}
          </p>
          <p>{f.finding}</p>
          <p>
            <span class="finding-label">{b.comparison}</span> {f.comparison}
          </p>
          <p>
            <span class="finding-label">{b.advice}</span> {f.advice}
          </p>
        </div>
      ))}
      {check.findings.length > 0 && <p class="hint">{b.yours}</p>}
      <p class="hint">
        {b.comparedWith(check.comparedWith.join('; '))}
        {check.outliers?.length ? ` ${b.outliers(check.outliers.join('; '))}` : ''}
      </p>
    </div>
  );
}
