# Step 7: The builder's test

Goal: the builder sees the subclass work in their own sheet.

Give the builder concrete check points for their subclass, one list, in their language:

1. Open MPMB's Character Record Sheet (v14.2.0 or newer) with the WotC content loaded. Remove an older version of this
   subclass's file first ("Add Extra Materials" lists it), or the subclass appears twice.
2. Import the `.js` file with "Add Extra Materials".
3. Per level where something happens: which level to set, which choice to make with the "Choose Feature" button, and
   what they should see (the feature and its text, a limited feature, a proficiency or expertise, a spell, a note on
   the 3rd page, a companion page).
4. One switch of each choice at a higher level, and one step back down, with what should change.

When the builder reports a difference: reproduce it in the simulation first (`npm run check-design`), then fix it
through the design as in step 5. When the simulation shows no problem but the sheet does, ask for the exact steps and
a screenshot, and ask the builder to report it at https://github.com/Ripleather/mpmb-subclass-wizard/issues with the
`.js` file: the simulation has a gap.

The subclass is finished when the builder confirms it works.
