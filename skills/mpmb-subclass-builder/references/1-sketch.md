# Step 1: Sketch

Goal: the frame of the subclass, before any feature.

Collect, one question at a time:

1. **Class**: one of the 13 classes (the 12 of the Player's Handbook and the Artificer). An Artificer subclass works
   only when the WotC content with the Artificer is loaded in the sheet; say so when the builder picks it.
2. **Name** as the sheet lists it, e.g. "the Coven" (the sheet shows "the Coven" in its subclass list).
3. **Concept and tone**: what the subclass is about, its fantasy, its themes, tone references. In the builder's own
   words; this never goes on the sheet. Ask until you could explain it back in two sentences, then do so.
4. **Source**: the name of the homebrew collection and a short abbreviation (letters, digits or ":", at most 12),
   e.g. "Ripleather's Homebrew" and "RH". The sheet shows the abbreviation behind every feature.

No balance feedback in this step. Do give your honest view when the concept has a clear risk (it overlaps an
official subclass, or the fantasy needs something the class cannot carry), with a concrete way around it.

Show the sketch compactly and ask for approval. A design file needs at least one feature, so the sketch stays in the
chat until the first feature is written in step 3. Then write `work/design.json` (`schemaVersion` 1, `edition`
"2014", `className`, `name`, `concept`, `source` and the first feature), record the approved sketch with
`npm run approve -- work/design.json subclass`, `save` and send the file.
