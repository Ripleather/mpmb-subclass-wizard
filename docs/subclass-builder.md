# Build a subclass with Claude

[Nederlands](subclass-builder.nl.md)

The **mpmb-subclass-builder** skill lets you design a homebrew D&D 5e subclass (2014 rules) together with Claude, in a regular chat. You end up with two files:

- a `.js` add-on script for [MPMB's Character Record Sheet](https://flapkan.com/mpmb/charsheets), version 14.2.0 or newer
- a PDF write-up of your subclass in the layout of the official books

Claude writes the script, tests it against MPMB's own code and explains every choice in plain language.

## What you need

- **A Claude account with skills.** Skills are available on every Claude plan.
- **Code execution turned on.** In Claude's settings, turn on *Code execution and file creation*.
- **Network access for code execution.** The setting *Package managers only* is enough: it allows `github.com` and npm, where the skill gets its tools. On a Team or Enterprise plan, your admin manages this setting.
- **MPMB's Character Record Sheet**, version 14.2.0 or newer, with the WotC content add-on loaded, and Adobe Acrobat or Acrobat Reader to open it. You need these for your own test at the end.

Building a full subclass takes many messages, often over several chats. It counts towards your plan's usage.

## Install the skill

1. Download `mpmb-subclass-builder.zip` from the [latest release](https://github.com/Ripleather/mpmb-subclass-wizard/releases/latest).
2. In Claude, go to **Customize > Skills**.
3. Click **+**, then **Create skill**, then **Upload a skill**, and choose the ZIP file.
4. Check that the skill is switched on in your list of skills.

## Start

Open a new chat and write *"I want to build a subclass"*. Write in your own language: Claude talks with you in that language, and writes the text on the sheet in English.

Claude first checks that code execution, network access and the tools work. If something is missing, Claude tells you what to change. Then Claude sets up the generator and the test environment. That takes a few minutes.

## How it works

1. **Sketch:** the class, the name, the concept, the tone, and the source name the sheet shows.
2. **Reference:** you pick a published subclass whose pacing you want to follow: what each level gives and how much it weighs.
3. **Level by level:** you design each level, part by part, next to the parts of your reference. Each level is finished, including the English text on the sheet, before the next one starts.
4. **Balance:** Claude compares each level with the middle of published 2014 content, across all classes, and quotes the official sheet text it compares with. The options of one choice weigh about the same. Each feature is judged on exploration, combat and roleplay.
5. **Build and test:** Claude turns the design into the `.js` file and runs it in a test environment with MPMB's real code, on every level from 1 to 20 and for every option.
6. **PDF:** Claude makes the write-up in the layout of the official books.
7. **Your test:** you import the `.js` file in the real sheet. See [Test in the real sheet](#test-in-the-real-sheet).

How Claude works with you:

- Claude asks one question at a time.
- For every decision, Claude gives the full trade-off: what it gives, what it costs, and its limits.
- Claude processes nothing without your explicit approval of the latest version of the text.
- When Claude says something is too weak or too strong, a concrete alternative comes with it.
- You decide. Claude advises.

## Your design file

Your design lives inside the `.js` file, as a comment the sheet skips. After every approval, Claude sends you the updated file. Always keep the latest version.

Claude tells you when a chat is getting long, with the reason. To continue in a new chat, upload your latest `.js` file and write *"Continue building my subclass"*. Claude picks up where you left off.

The same file also opens in the [subclass wizard](https://github.com/Ripleather/mpmb-subclass-wizard#the-wizard).

## Test in the real sheet

1. Open MPMB's Character Record Sheet with the WotC content loaded.
2. Import your `.js` file with **Add Extra Materials**.
3. Choose your subclass in the class field and go through the levels from 1 to 20.
4. Check that every feature, option and number appears as designed.

Found a problem? [Report it as an issue](https://github.com/Ripleather/mpmb-subclass-wizard/issues), with your `.js` file attached.
