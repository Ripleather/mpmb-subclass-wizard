# Step 5: Build and test

Goal: a `.js` file that does on the sheet exactly what the design says, on every level and for every option.

1. `npm run status -- work/design.json`: every part must be approved. If not, finish those parts first.
2. `npm run check-design -- work/design.json`: the simulated sheet (MPMB's real code, v14.2.0, with the WotC content)
   goes through levels 1 to 20 and back, for every option of every choice, every pact boon, every invocation and
   every extra option. It lists every difference between the design and the sheet, and every error or alert the
   sheet gives.
3. For every problem: find the cause in the design, propose the fix to the builder in plain words (what they will
   see differently), and change the design only after approval. Then check again.
4. `npm run build-sheet -- work/design.json out`: it refuses unapproved parts and writes the file only after a clean
   check. Then `npm run save -- work/design.json out` and send the builder the file.

Never edit the generated `.js` by hand and never patch it after generation: every fix goes through the design, so the
builder's file stays the single source.

If the check finds a problem that no change to the design can fix, the generator or the simulation has a gap. Tell
the builder plainly what does not work, and ask them to report it at
https://github.com/Ripleather/mpmb-subclass-wizard/issues with their `.js` file.
