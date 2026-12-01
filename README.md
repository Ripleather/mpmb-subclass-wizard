# MPMB Subclass Wizard

An open-source wizard that turns a homebrew D&D 5e subclass into an add-on script for
[MPMB's Character Record Sheet](https://flapkan.com/mpmb/charsheets). The goal: a `.js` file
that works 100% when imported into the sheet, made by people who design subclasses but don't write code.

Status: step 3 of the build. The generator turns a subclass design (JSON) into an MPMB script for the
2014 rules, tested against sheet versions v13.2.3 and v14.2.0. There is no wizard interface yet.

## How "it works" is checked

`test/sim/` runs MPMB's own document-level JavaScript (fetched from MPMB's repository at a pinned tag; set `MPMB_TAG` to choose one)
in Node, with only the Adobe Acrobat API replaced. Every generated script goes through the same path as
in the sheet:

1. **Import:** MPMB's `RunUserScript`, the routine behind "Add Extra Materials".
2. **Choose the subclass:** the class field is set to e.g. `Test Patron Warlock 6`, and MPMB's
   `ApplyClasses` and `UpdateLevelFeatures` run for every level from 1 to 20.
3. **Report:** any alert and any message MPMB writes to the Acrobat JavaScript console fails the test.

With `withWotc`, the simulation also loads MPMB's WotC content add-on (PHB, XGtE, TCoE, ...) from
[safety-orange's imports](https://github.com/safety-orange/Imports-for-MPMB-s-Character-Sheet), in the release that
matches the sheet version, so changes to PHB spells such as Hex are tested the way players use them.
`test/sim/acrobat-js.js` reproduces the parts of Acrobat's JavaScript engine that MPMB relies on.

The simulation is calibrated against MPMB's own Lolth subclass, a script with a syntax error, a script
that fails when run, and a feature whose code throws when chosen.

The final check is in the real PDF: import the file in Adobe Acrobat and choose the subclass.
The test subclass in `examples/` passed this check in the v14 sheet, levels 1 to 20.

## Use

```sh
npm install
npm run fetch-mpmb     # downloads MPMB's code into .cache/ (GPL-3.0, not committed here)
npm run check          # typecheck + tests
npm run generate -- examples/test-patron.json out
```

## License

MIT. MPMB's code is GPL-3.0 and is only downloaded for testing; it is not part of this repository.
