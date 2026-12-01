// Where the wizard runs decides how it downloads, where it reads the official content, and whether it can ask Claude.
// In a Claude artifact the page asks Claude on the viewer's own plan, saves files through the artifact's download
// capability, and reads the official content from files published with it. Elsewhere it uses the browser directly.
import { downloadFile } from './download.js';
import { loadOfficialScripts } from '../wizard/official.js';

/** Files published next to the wizard in the artifact; the same releases the tests use. */
export const ARTIFACT_CONTENT = ['content/ListsClasses.js', 'content/ListsSources.js', 'content/all_WotC_5e_published.js'];

type Sample = ((input: string, opts?: { modelTier?: 'quick' | 'default' | 'complex'; signal?: AbortSignal }) => Promise<{ text: string; truncated?: boolean }>) & object;
type Downloads = { save: (r: { filename: string; data: string }) => Promise<{ status: string }> };
type ClaudeRuntime = { use: (name: string) => Promise<unknown> };

export interface Platform {
  inArtifact: boolean;
  /** Saves the exported script. The artifact only offers .txt among text types; MPMB reads any text file. */
  download: (fileName: string, content: string) => Promise<{ savedAs: string } | { declined: true }>;
  loadScripts: () => Promise<string[]>;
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
      askClaude: null,
    };
  }
  const [sample, downloads] = (await Promise.all([rt.use('sample'), rt.use('downloads')])) as [Sample | null, Downloads | null];
  let content: Promise<string[]> | null = null;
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
    loadScripts: () =>
      (content ??= Promise.all(
        ARTIFACT_CONTENT.map(async (f) => {
          const res = await fetch(f);
          if (!res.ok) throw new Error(`${f}: HTTP ${res.status}`);
          return res.text();
        }),
      ).catch((e) => {
        content = null;
        throw e;
      })),
    askClaude: sample ? async (prompt) => (await sample(prompt, { modelTier: 'default' })).text : null,
  };
}
