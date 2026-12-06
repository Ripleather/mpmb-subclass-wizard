# Step 6: PDF

Goal: the write-up of the subclass in the layout of the official books.

1. Every part needs its approved book text (step 3), and the subclass needs its opening: `bookIntro`, two short
   flavour paragraphs in the books' style that say what the subclass is and who walks this path. Write a proposal in
   the tone of the approved texts and the concept, and wait for approval.
2. `npm run build-pdf -- work/design.json out`: it refuses unapproved parts and lists missing book texts. The tables
   (features per level, expanded spells, spellcasting) and creature stat blocks come from the design itself.
3. Look at every page before you send it (render the pages to images and read them): no text cut off, tables whole,
   headings not alone at the bottom of a column. A layout problem is fixed by changing the book text only with the
   builder's approval.
4. Send the PDF with one line.
