import { useEffect, useState } from 'preact/hooks';
import type { SheetData } from '../calc/sheetData.js';
import type { AttackDataState } from '../wizard/draft.js';

/** The attack calculator's data, loaded once for the whole wizard; a failed load can be retried. */
export function useAttackData(load: () => Promise<SheetData>): { attack: AttackDataState; retryAttack: () => void } {
  const [attack, setAttack] = useState<AttackDataState>({ state: 'loading' });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    setAttack({ state: 'loading' });
    load()
      .then((data) => live && setAttack({ state: 'ready', data }))
      .catch(() => live && setAttack({ state: 'failed' }));
    return () => {
      live = false;
    };
  }, [attempt]);
  return { attack, retryAttack: () => setAttempt((a) => a + 1) };
}
