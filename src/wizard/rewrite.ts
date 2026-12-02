// First piece of step 5b: Claude turns the builder's rough text, in any language, into English sheet lines.
// The builder decides: the answer is shown next to the text and only replaces it when the builder takes it over.

export interface RewriteInput {
  className: string;
  subclassName: string;
  level: number;
  featureName: string;
  text: string;
}

export interface RewriteAnswer {
  /** English lines for the sheet, in the style MPMB uses: first person, short, one fact per line. */
  lines: string[];
  /** What is missing or unclear in the builder's text; asked in the builder's own language. */
  questions: string[];
}

export function rewritePrompt(i: RewriteInput): string {
  return [
    'You help someone write a homebrew subclass for D&D 5e (2014 rules) for MPMB\'s Character Record Sheet.',
    `Class: ${i.className}. Subclass: ${i.subclassName || '(unnamed)'}. Feature at level ${i.level}: ${i.featureName || '(unnamed)'}.`,
    '',
    'The builder wrote this rough description, possibly in another language than English:',
    '<<<',
    i.text,
    '>>>',
    '',
    'Rewrite it as the text MPMB shows on the sheet for a class feature:',
    '- English, first person ("I can ..."), short lines, one rule per line, the way MPMB\'s own features read.',
    '- Use the exact 5e rules terms (bonus action, saving throw, proficiency bonus, short rest, and so on).',
    '- Keep exactly the mechanics the builder wrote. Add nothing, drop nothing, change no numbers.',
    '- Where the description is unclear or misses something the rules need (range, duration, uses, recovery, saving throw ability, DC), do not guess: ask about it.',
    '- Ask in the language the builder wrote in. Make no suggestions and give no opinion on balance.',
    '',
    'Answer with JSON only, no other text: {"lines": ["..."], "questions": ["..."]}. Use an empty list when there is nothing to ask.',
  ].join('\n');
}

/** Reads Claude's answer; null when it is not the JSON asked for. */
export function parseRewrite(text: string): RewriteAnswer | null {
  const json = text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1);
  try {
    const v = JSON.parse(json) as Partial<RewriteAnswer>;
    const strings = (a: unknown) => Array.isArray(a) && a.every((x) => typeof x === 'string');
    if (!strings(v.lines) || !strings(v.questions ?? [])) return null;
    return { lines: (v.lines as string[]).map((l) => l.trim()).filter(Boolean), questions: (v.questions ?? []).map((q) => q.trim()).filter(Boolean) };
  } catch {
    return null;
  }
}
