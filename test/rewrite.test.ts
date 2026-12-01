import { describe, expect, it } from 'vitest';
import { parseRewrite, rewritePrompt } from '../src/wizard/rewrite.js';

describe('Claude rewrites the builder\'s words into sheet text', () => {
  it('asks for sheet lines without suggestions, with questions in the builder\'s language', () => {
    const p = rewritePrompt({ className: 'Warlock', subclassName: 'The Coven', level: 6, featureName: 'Hag Sight', text: 'Ik zie in het donker' });
    expect(p).toContain('Ik zie in het donker');
    expect(p).toContain('Class: Warlock. Subclass: The Coven. Feature at level 6: Hag Sight.');
    expect(p).toMatch(/Add nothing, drop nothing, change no numbers/);
    expect(p).toMatch(/Make no suggestions/);
    expect(p).toMatch(/Ask in the language the builder wrote in/);
  });

  it('reads the JSON answer, also with text around it', () => {
    expect(parseRewrite('Sure! {"lines": [" I can see 60 ft in darkness ", ""], "questions": []} Hope that helps')).toEqual({ lines: ['I can see 60 ft in darkness'], questions: [] });
    expect(parseRewrite('{"lines": ["A"]}')).toEqual({ lines: ['A'], questions: [] });
  });

  it('refuses answers that are not the JSON asked for', () => {
    expect(parseRewrite('no json here')).toBeNull();
    expect(parseRewrite('{"lines": "one string"}')).toBeNull();
    expect(parseRewrite('{"lines": [1, 2]}')).toBeNull();
  });
});
