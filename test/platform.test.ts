import { afterEach, describe, expect, it, vi } from 'vitest';
import { detectPlatform } from '../src/web/platform.js';

const g = globalThis as { claude?: unknown };
afterEach(() => {
  delete g.claude;
  vi.unstubAllGlobals();
});

describe('where the wizard runs', () => {
  it('outside Claude: browser download, sources from GitHub, no Claude', async () => {
    const p = await detectPlatform();
    expect(p.inArtifact).toBe(false);
    expect(p.askClaude).toBeNull();
    expect(p.loadOfficial).toBeNull();
  });

  it('inside a Claude artifact: saves as .txt, reads the published list, asks Claude on the viewer\'s plan', async () => {
    const saved: { filename: string; data: string }[] = [];
    const prompts: unknown[] = [];
    const sample = async (input: string, opts: unknown) => {
      prompts.push([input, opts]);
      return { text: '{"lines":["x"],"questions":[]}' };
    };
    g.claude = { use: async (name: string) => (name === 'sample' ? sample : name === 'downloads' ? { save: async (r: { filename: string; data: string }) => (saved.push(r), { status: 'saved' }) } : null) };
    vi.stubGlobal('fetch', async (url: string) => (url === 'content/official.json' ? new Response('[{"key":"warlock-the fiend"}]') : new Response('', { status: 404 })));
    const p = await detectPlatform();
    expect(p.inArtifact).toBe(true);
    expect(await p.download('Warlock - The Coven.js', 'script')).toEqual({ savedAs: 'Warlock - The Coven.txt' });
    expect(saved).toEqual([{ filename: 'Warlock - The Coven.txt', data: 'script' }]);
    expect(await p.loadOfficial!()).toEqual([{ key: 'warlock-the fiend' }]);
    expect(await p.askClaude!('hello')).toBe('{"lines":["x"],"questions":[]}');
    expect(prompts).toEqual([['hello', { modelTier: 'default' }]]);
  });

  it('reports a declined download and has no Claude when the viewer cannot ask it', async () => {
    g.claude = { use: async (name: string) => (name === 'downloads' ? { save: async () => Promise.reject({ code: 'declined' }) } : null) };
    const p = await detectPlatform();
    expect(await p.download('a.js', 'x')).toEqual({ declined: true });
    expect(p.askClaude).toBeNull();
  });
});
