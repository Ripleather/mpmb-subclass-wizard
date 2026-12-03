// Where the wizard runs decides how it downloads, where it reads the official content, and whether it can ask Claude.
// In a Claude artifact the page asks Claude on the viewer's own plan, saves files through the artifact's download
// capability, and reads the official content from files published with it. Elsewhere it uses the browser directly.
import { downloadFile } from './download.js';
import { loadOfficialScripts, type OfficialSubclass } from '../wizard/official.js';
import { sheetData, type SheetData } from '../calc/sheetData.js';

/** The official subclasses, extracted at build time from the same releases the tests use, published next to the wizard. */
export const ARTIFACT_CONTENT = 'content/official.json';
export const ARTIFACT_ATTACK_DATA = 'content/attack-data.json';

type Sample = ((input: string, opts?: { modelTier?: 'quick' | 'default' | 'complex'; signal?: AbortSignal }) => Promise<{ text: string; truncated?: boolean }>) & object;
type Downloads = { save: (r: { filename: string; data: string }) => Promise<{ status: string }> };
type ClaudeRuntime = { use: (name: string) => Promise<unknown> };

export interface Platform {
  inArtifact: boolean;
  /** Saves the exported script. The artifact only offers .txt among text types; MPMB reads any text file. */
  download: (fileName: string, content: string) => Promise<{ savedAs: string } | { declined: true }>;
  loadScripts: () => Promise<string[]>;
  /** Ready-made list of official subclasses; set where the wizard cannot read the sources itself. */
  loadOfficial: (() => Promise<OfficialSubclass[]>) | null;
  /** The attack calculator's data, to check examples of own attack code. */
  loadAttackData: () => Promise<SheetData>;
  /** Asks Claude on the viewer's own plan; null when this place cannot. */
  askClaude: ((prompt: string) => Promise<string>) | null;
}

const runtime = (): ClaudeRuntime | undefined => {
  const c = (globalThis as { claude?: ClaudeRuntime }).claude;
  return typeof c?.use === 'function' ? c : undefined;
};

/** Resolves once: in an artifact the capabilities arrive after the page's first run. */
export async function detectPlatform(): Promise<Platform> {
  // The runtime script may attach a moment after the page starts; give it a short while.
  let rt = runtime();
  for (let i = 0; !rt && i < 20; i++) {
    await new Promise((r) => setTimeout(r, 50));
    rt = runtime();
  }
  if (!rt) {
    return {
      inArtifact: false,
      download: async (fileName, content) => {
        downloadFile(fileName, content);
        return { savedAs: fileName };
      },
      loadScripts: () => loadOfficialScripts(),
      loadOfficial: null,
      loadAttackData: () => loadOfficialScripts().then((scripts) => sheetData(scripts)),
      askClaude: null,
    };
  }
  const [sample, downloads] = (await Promise.all([rt.use('sample'), rt.use('downloads')])) as [Sample | null, Downloads | null];
  let content: Promise<OfficialSubclass[]> | null = null;
  let attackData: Promise<SheetData> | null = null;
  return {
    inArtifact: true,
    download: async (fileName, content) => {
      if (!downloads) throw new Error('downloads unavailable');
      const savedAs = fileName.replace(/\.js$/i, '.txt');
      try {
        await downloads.save({ filename: savedAs, data: content });
        return { savedAs };
      } catch (e) {
        if ((e as { code?: string }).code === 'declined') return { declined: true };
        throw e;
      }
    },
    loadScripts: () => Promise.reject(new Error('not available in an artifact')),
    loadOfficial: () =>
      (content ??= fetch(ARTIFACT_CONTENT)
        .then((res) => {
          if (!res.ok) throw new Error(`${ARTIFACT_CONTENT}: HTTP ${res.status}`);
          return res.json() as Promise<OfficialSubclass[]>;
        })
        .catch((e) => {
          content = null;
          throw e;
        })),
    loadAttackData: () =>
      (attackData ??= fetch(ARTIFACT_ATTACK_DATA)
        .then((res) => {
          if (!res.ok) throw new Error(`${ARTIFACT_ATTACK_DATA}: HTTP ${res.status}`);
          return res.json() as Promise<SheetData>;
        })
        .catch((e) => {
          attackData = null;
          throw e;
        })),
    askClaude: sample ? async (prompt) => (await sample(prompt, { modelTier: 'default' })).text : null,
  };
}
