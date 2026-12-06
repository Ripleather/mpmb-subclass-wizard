# Step 3: Level by level

Goal: every level finished, one at a time: each part designed, its English sheet text and book text approved,
its balance judged.

## Per level

1. Show the reference's parts of this level next to what the builder has in mind (or ask for their idea).
2. Per part, in this order:
   - **The idea**: talk it through until it is clear what it does at the table. Ask what is missing: action type,
     range, duration, uses and recovery, save and DC, what happens on a success, how it scales. One question at a time.
   - **Three pillars**: judge it on exploration, combat and roleplay. Say which pillars it serves; when it serves only
     one, say so and offer a concrete way to widen it, if the builder wants that.
   - **Balance**: see `4-balance.md`.
   - **Sheet text**: write it in MPMB's style (see `design-file.md`). Show it with, in plain words, what the sheet will
     do by itself (for example: "the sheet adds expertise in Persuasion from level 6"). Wait for approval.
   - **Book text**: write it in the style of the books ("you"). Wait for approval.
   - **Record**: put the approved part in `work/design.json`, `npm run approve`, `npm run save`, send the file.
3. Options of one choice (like Maiden, Mother and Crone) weigh about the same. Lay them side by side, name the
   strongest and the weakest, and adjust until they are even.
4. Parts that are not features (pact boons, invocations, new spells, a changed existing spell, companion rules,
   expanded spells, spellcasting for a class without its own) are designed where they come up, with the same steps,
   and are their own parts for approval.
5. The level is finished when every part is approved, including its texts. Then run
   `npm run check-design -- work/design.json` (see `5-build-and-test.md`); fix and re-approve what it finds.
6. Before the next level, the independent review of `4-balance.md`, when available.

## Changes to earlier levels

A change to an approved part makes it a proposal again (the approval record sees every changed word). Name the
change and its effect on later levels, judge the balance again from that level up, and get approval again.
