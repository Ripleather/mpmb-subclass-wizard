# MPMB Subclass Wizard

An open-source wizard that turns a homebrew D&D 5e subclass into an add-on script for
[MPMB's Character Record Sheet](https://flapkan.com/mpmb/charsheets). The goal: a `.js` file
that works 100% when imported into the sheet, made by people who design subclasses but don't write code.

## Build a subclass with Claude

The skill **mpmb-subclass-builder** builds a subclass with you in a regular Claude chat: you design, Claude writes and
tests the sheet file and makes a PDF in the layout of the official books.
Manual: [English](docs/subclass-builder.md) · [Nederlands](docs/subclass-builder.nl.md)

Status: step 5a of the build. The generator turns a subclass design into an MPMB script for the 2014 rules,
tested against sheet version v14.2.0 (the 2014 rules line; older sheets are not supported). The wizard has its four steps (sketch, reference,
level by level, export), saves work in the browser, and reopens files it exported. Writing features in your
own words, with Claude turning them into mechanics, comes next.

## The wizard

1. **Sketch:** name, concept and theme (in any language; never on the sheet), and the source the sheet lists.
2. **Reference:** pick an official subclass of any class, or none (balance is judged across classes). The list is read live from the sheet's own
   code and MPMB's WotC content add-on; the wizard only parses that code and never runs it.
3. **Level by level:** the features at each subclass level, with the English text for the sheet. Parts made
   elsewhere (spellcasting, spells, mechanics, attack effects, spell effects, items and feats, choices, extra choices, custom code, pacts, invocations, creatures, companion rules, wild shape) are kept as they are.
4. **Export:** one `.js` file for the sheet. It also holds the design, so the wizard can open it again.

## How "it works" is checked

`test/sim/` runs MPMB's own document-level JavaScript (fetched from MPMB's repository at a pinned tag; set `MPMB_TAG` to choose one)
in Node, with only the Adobe Acrobat API replaced. Every generated script goes through the same path as
in the sheet:

1. **Import:** MPMB's `RunUserScript`, the routine behind "Add Extra Materials".
2. **Choose the subclass:** the class field is set to e.g. `Test Patron Warlock 6`, and MPMB's
   `ApplyClasses` runs for every level from 1 to 20. As in Acrobat, setting the character level runs that field's
   validation, which updates everything level-dependent, companion pages included.
   Companion pages are spawned from their template and deleted with their fields; the simulation runs the fields'
   calculations (max HP, attack rows) the way Acrobat does, and can open a page's Companion Options menu.
3. **Report:** any alert and any message MPMB writes to the Acrobat JavaScript console fails the test.

With `withWotc`, the simulation also loads MPMB's WotC content add-on (PHB, XGtE, TCoE, ...) from
[safety-orange's imports](https://github.com/safety-orange/Imports-for-MPMB-s-Character-Sheet), in the release that
matches the sheet version, so changes to PHB spells such as Hex are tested the way players use them.
`test/sim/acrobat-js.js` reproduces the parts of Acrobat's JavaScript engine that MPMB relies on.

The simulation is calibrated against MPMB's own Lolth subclass, a script with a syntax error, a script
that fails when run, and a feature whose code throws when chosen. For companion pages it is calibrated
against the official Steel Defender, Drake Companion, Ranger's Companion and Undead Thralls, and for the Wild Shape page
against the official Circle of the Moon.

The final check is in the real PDF: import the file in Adobe Acrobat and choose the subclass.
The test subclass in `examples/` passed this check in the v14 sheet, levels 1 to 20.

## Use

```sh
npm install
npm run fetch-mpmb     # downloads MPMB's code into .cache/ (GPL-3.0, not committed here)
npm run check          # typecheck + tests + build
npm run dev            # the wizard on http://localhost:5173
npm run generate -- examples/test-patron.json out
```

## License

MIT. MPMB's code is GPL-3.0 and is only downloaded for testing; it is not part of this repository.
