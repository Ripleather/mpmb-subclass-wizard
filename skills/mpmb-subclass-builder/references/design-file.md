# The design file and the commands

## Where things are

`scripts/setup.sh` prints the folder of the repository (by default `~/mpmb-subclass-wizard`). Run every command there.
Keep the working design as `work/design.json` in that folder; the builder's own copy is the `.js` file you send them.

## The design

The design is JSON, checked by the schema in `src/design.ts`. Every field there has a comment that says what it does
on the sheet; read the parts you need before you write them. `examples/test-patron.json` (warlock) and the other
`examples/test-<class>.json` files show every kind of part.

- **Sheet text** (`description` of a feature, option, pact, invocation): MPMB's style, first person ("I gain …"),
  short lines, one rule per line. Long texts go to the Notes on the 3rd page (`mechanics.notes` with `onThirdPage`),
  with a short line in the feature such as "Full text: see Notes on the 3rd page"; a note can start at a later level
  (`fromLevel`).
- **Book text** (`book` on features, pacts, invocations, spells and companion rules; `bookIntro` for the opening):
  the style of the official books, second person ("You gain …"), full sentences. A paragraph can start with a lead in
  bold italics (`***Maiden.***`), spell names in italics (`*hex*`), a flavour paragraph is `{ "flavour": "…" }`, a table
  is `{ "table": { "caption", "header", "rows" } }`. Options of a choice are described inside their feature's book text.
- **Automation first.** A rule becomes plain text on the sheet only when no field of the schema (and no custom code
  pattern) can automate it. Before you settle for text, check the schema for: `mechanics` (actions, uses, skills,
  `expertise`, proficiencies, resistances, saves, advantages, vision, speed, AC, hit points, scores, notes), `spells`
  (with `fromLevel`), `spellChoices`, `spellChanges`, `newSpells`, `creatures`, `companionTemplates`, `choices`
  (with `choicesFollow` when a later feature follows an earlier choice), `extraChoices`, `attackEffects`,
  `spellEffects`, `items`, `code`, `descriptionFromLevel` (a text that changes at a level). Tell the builder in one
  line when something stays text, and why.
- The builder never sees JSON. Show them the sheet text, the book text and, in plain words, what the sheet does
  automatically.

## Commands

| Command | What it does |
|---|---|
| `npm run status -- <file>` | every part: approved, proposal, or changed since approval |
| `npm run approve -- <file> "<part>"` | records the builder's approval of a part as it is now (name, label or key) |
| `npm run save -- <file> <out>` | the builder's `.js` file: the design, plus the sheet code once everything is approved and checked |
| `npm run check-design -- <file>` | the full check in the simulated sheet, every level and every option |
| `npm run build-sheet -- <file> <out>` | the sheet file: refuses unapproved parts, writes only after a clean check |
| `npm run build-pdf -- <file> <out>` | the PDF: refuses unapproved parts and missing book texts |
| `npm run official -- find <words>` | published subclasses by name, class or book |
| `npm run official -- show "<subclass>"` | a published subclass's features with their sheet text, per level |

`<file>` is `work/design.json` or a `.js` file the builder uploaded. An approval holds only for the part as it was:
change one word, and the part is a proposal again until the builder approves it once more. Approve only what the
builder approved, part by part.
