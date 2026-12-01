import { useEffect, useState } from 'preact/hooks';
import { officialSubclasses, type OfficialSubclass } from '../wizard/official.js';

export type Official = { state: 'loading' } | { state: 'failed' } | { state: 'ready'; list: OfficialSubclass[] };

/** The official subclasses, loaded once for the whole wizard; a failed load can be retried. */
export function useOfficial(loadScripts: () => Promise<string[]>, loadOfficial?: () => Promise<OfficialSubclass[]>): { official: Official; retry: () => void } {
  const [official, setOfficial] = useState<Official>({ state: 'loading' });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    setOfficial({ state: 'loading' });
    (loadOfficial ? loadOfficial() : loadScripts().then((scripts) => officialSubclasses(scripts)))
      .then((list) => live && setOfficial({ state: 'ready', list }))
      .catch(() => live && setOfficial({ state: 'failed' }));
    return () => {
      live = false;
    };
  }, [attempt]);
  return { official, retry: () => setAttempt((a) => a + 1) };
}
