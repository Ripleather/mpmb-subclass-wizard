// Interface texts. The interface follows the builder's language; what goes on the sheet is always English.
import type { Problem, StepNumber } from '../wizard/draft.js';
import type { ExampleIssue } from '../calc/examples.js';

export type Lang = 'en' | 'nl';

export function detectLang(languages: readonly string[] = globalThis.navigator?.languages ?? []): Lang {
  return (languages[0] ?? '').toLowerCase().startsWith('nl') ? 'nl' : 'en';
}

const en = {
  appName: 'Subclass wizard',
  appFor: "for MPMB's Character Record Sheet",
  otherLang: 'Nederlands',
  version: 'Version',
  startLead: 'Design a D&D 5e subclass in your own words. The wizard makes the file you import into the sheet.',
  startNew: 'Start a new subclass',
  startNewReplaces: 'Replaces the work saved in this browser once you start typing.',
  open: 'Open a file',
  openHint: 'A .js or .txt file you exported from this wizard earlier.',
  continueWork: (name: string) => `Continue with ${name}`,
  savedAt: (when: string) => `Saved in this browser on ${when}`,
  untitled: 'untitled subclass',
  notFromWizard: 'This file was not made with this wizard, so there is no design in it to open.',
  damaged: 'The design in this file is damaged and cannot be opened.',
  close: 'Close',
  closeHint: 'Your work stays saved in this browser.',
  steps: { 1: 'Sketch', 2: 'Reference', 3: 'Level by level', 4: 'Export' } as Record<StepNumber, string>,
  stepNav: 'Steps',
  back: 'Back',
  nextTo: (s: string) => `Next: ${s}`,
  sketch: {
    title: 'Sketch the subclass',
    lead: 'Write down the idea and the theme. Write in any language: this is for you and the wizard, and never appears on the sheet.',
    className: 'Class',
    addOnClass: (cls: string) => `The ${cls} is an add-on class in MPMB's sheet. The subclass only works once the WotC content with the ${cls} is loaded in the sheet.`,
    name: 'Name of the subclass',
    nameHint: 'In English, as the sheet shows it. Example: The Coven.',
    concept: 'Concept and theme',
    conceptHint: 'What is it about, how does it feel, what kind of character fits it?',
    sourceTitle: 'Where it comes from',
    sourceLead: 'The sheet lists every subclass with its source.',
    sourceName: 'Source name',
    sourceNameHint: 'Example: My Homebrew Patrons.',
    abbreviation: 'Abbreviation',
    abbreviationHint: 'Up to 12 letters, digits or colons. Example: MHP.',
  },
  reference: {
    title: 'Pick a reference',
    lead: 'Choose an official subclass to measure your design against, from any class, or go on without one.',
    search: 'Search',
    searchHint: 'By subclass, class or book. Example: hexblade, cleric, Tasha.',
    noMatch: 'No official subclass matches this search.',
    chosen: 'Your reference',
    change: 'Choose another',
    remove: 'Go on without a reference',
    keep: 'Keep the current reference',
    noneChosen: 'No reference chosen. Search for one below, or go on to the next step without one.',
    hits: 'Matching subclasses',
    more: (n: number) => `${n} more. Type more to narrow it down.`,
    none: 'No reference',
    loading: 'Loading the official subclasses…',
    failed: 'The official subclasses could not be loaded from GitHub. Check your connection and try again.',
    retry: 'Try again',
    keptChoice: 'Your earlier choice',
    sources: 'Read live from:',
  },
  levels: {
    title: 'Level by level',
    lead: 'For now, write the text for the sheet in English. In the next version you write in your own language and Claude makes the English sheet text.',
    leadClaude: 'Describe each feature in your own words, in any language. Claude asks what is still open and then sets the feature up for the sheet. You review it and confirm.',
    refLabel: (name: string) => `Reference: ${name}`,
    refLevel: (n: number) => `level ${n}`,
    refNone: 'The reference has no feature at this level.',
    refPerLevel: 'The sheet composes this text per level. Read it in the sheet or in the book.',
    refLoading: 'Loading the reference…',
    refFailed: 'The reference could not be loaded from GitHub. Check your connection and try again.',
    refMissing: (name: string) => `${name} is not in the official content the wizard reads.`,
    level: 'Level',
    empty: 'No feature at this level yet.',
    add: 'Add a feature',
    otherLevel: 'Add a feature at another level',
    otherLevelHint: 'Some subclasses also gain a feature at a level outside the usual ones.',
    remove: 'Remove feature',
    removeAsk: (name: string) => `Remove ${name || 'this feature'}? Its conversation and text go with it.`,
    removeYes: 'Yes, remove',
    removeNo: 'Keep',
    featureName: 'Feature name',
    text: 'Text on the sheet',
    textHint: 'One line per paragraph.',
    keeps: 'Also has, kept as it is:',
    extras: { spells: 'granted spells', spellChoices: 'spells to pick', additional: 'a note per level', spellChanges: 'spell changes', mechanics: 'mechanics', code: 'custom code', choices: (n: number) => `${n} choices`, extraChoices: (n: number, name: string) => `${n} options (${name})`, creatures: (n: number) => (n === 1 ? '1 creature' : `${n} creatures`), wildShape: 'the Wild Shape page', items: 'items and feats' },
    additionsTitle: 'Additions to the class',
    additionsLead: 'Kept as they are in the export.',
    spellcasting: 'Spellcasting',
    expandedSpells: 'Expanded spell list',
    pacts: 'New pact boons',
    invocations: 'New invocations',
    newSpells: 'New spells',
    companionTemplates: 'Companion rules',
    parts: {
      title: 'Parts of the subclass',
      lead: 'What belongs to the subclass as a whole. A feature\'s conversation sets up what that feature needs; here you discuss each part, or add one.',
      discuss: 'Discuss',
      close: 'Close',
      none: 'Not set up yet',
      from: (feature: string) => `from the feature ${feature}`,
      confirmed: 'confirmed',
      confirm: 'Confirm',
      first: 'Describe it in your own words, in any language',
      add: { pacts: 'New pact boon', invocations: 'New invocation', newSpells: 'New spell', companionTemplates: 'New companion rules' },
    },
    examples: {
      title: 'Examples of own attack code, checked',
      loading: 'Checking the examples…',
      failed: 'The data to check the examples did not load. The export step offers to load it again.',
      error: (m: string) => `The examples could not be checked: ${m}`,
      unchecked: (hook: string) => `Own attack code (${hook}) without examples: it cannot be checked, and the download waits for examples. Ask Claude for them in the conversation.`,
      which: (attack: string, level: number) => `${attack}, level ${level}:`,
      ok: 'matches.',
      wrong: 'does not match.',
      without: (r: string) => `Without the code: ${r}`,
      with: (r: string) => `With the code: ${r}`,
      issue: (i: ExampleIssue): string => {
        const sign = (n: number) => `${n >= 0 ? '+' : ''}${n}`;
        switch (i.kind) {
          case 'codeFails': return `The code fails: ${i.error}`;
          case 'unknownAttack': return `The sheet does not know the attack "${i.attack}".`;
          case 'changes': return 'The row changes, and the example expects no change.';
          case 'description': return `The description reads "${i.actual}", without "${i.expected}".`;
          case 'toHitChange': return `To hit goes from ${i.before} to ${i.after}; the example expects ${sign(i.expected)}.`;
          case 'damageBonusChange': return `Damage goes from ${i.before || 'nothing'} to ${i.after || 'nothing'}; the example expects ${sign(i.expected)}.`;
          case 'damage': return `Damage reads ${i.actual || 'nothing'}; the example expects ${i.expected}.`;
          case 'damageType': return `The damage type is ${i.actual || 'empty'}; the example expects ${i.expected}.`;
          case 'range': return `The range is ${i.actual || 'empty'}; the example expects ${i.expected}.`;
          case 'ability': return `The attack uses ${i.actual || 'no ability'}; the example expects ${i.expected}.`;
        }
      },
    },
    conv: {
      turns: 'Conversation with Claude',
      you: 'You',
      first: 'Describe the feature in your own words, in any language',
      answer: 'Your answer',
      send: 'Send',
      talking: 'Claude is reading…',
      converting: 'Claude is setting up the feature for the sheet…',
      checking: 'Claude compares your text with what the sheet does…',
      unusable: 'Claude gave no usable answer. Try again.',
      failed: 'This did not work:',
      retryConvert: 'Let Claude set up the feature again',
      review: 'Review',
      sheetText: 'Text on the sheet (English)',
      automation: 'What the sheet does by itself',
      textOnly: 'Nothing: the feature is text on the sheet only.',
      differences: 'The text and what the sheet does disagree:',
      confirmAnyway: 'Confirm anyway',
      confirm: 'Confirm this feature',
      confirmed: 'Confirmed.',
    },
  },
  balance: {
    titleAt: (level: number) => `Balance at level ${level}`,
    judging: 'Claude is judging the balance from this level up…',
    failed: 'Claude gave no usable balance judgement.',
    retry: 'Try again',
    none: 'Claude has no remarks on the balance here.',
    strong: 'Clearly strong',
    weak: 'Clearly weak',
    atLevel: (level: number) => `from level ${level}`,
    comparison: 'Compared:',
    advice: 'Advice:',
    yours: 'This is advice. You decide what to do with it.',
    comparedWith: (names: string) => `Compared with: ${names}.`,
    outliers: (names: string) => `Left out as outliers: ${names}.`,
    wholeTitle: 'Balance over all levels',
    wholeLead: (first: number) => `Before the download, Claude checks the balance of the whole progression once, from level ${first} to 20.`,
    wholeStart: 'Check the balance',
    judgingWhole: 'Claude is judging the whole progression. This takes a while…',
    wholeFailed: 'Claude gave no usable balance judgement. Try again, or download without it.',
  },
  export: {
    title: 'Export',
    lead: 'The file holds the subclass for the sheet, and your design, so you can open it here again later.',
    blocked: 'Fix these first:',
    goTo: (s: string) => `Go to ${s}`,
    download: (file: string) => `Download ${file}`,
    downloaded: 'Downloaded. Check it in the sheet:',
    txtNote: 'Inside Claude the file is saved as .txt. It holds the same script.',
    declined: 'The download was cancelled. Press the button again to save the file.',
    failed: 'The file could not be saved here.',
    checklist: (name: string, cls: string, first: string, level: number, addOn: boolean) => [
      'Open your MPMB sheet (v14.2.0 or newer) in Adobe Acrobat, with the content you normally use loaded.',
      ...(addOn ? [`The ${cls} class is an add-on: load the WotC content in the sheet before you import this file.`] : []),
      'Import the file with "Add Extra Materials".',
      `Type "${name} ${cls} ${level}" in the class field. The sheet shows ${first}.`,
      'Raise the level step by step to 20. Every feature appears at its level, and no error message shows up.',
    ],
    retryExamples: 'Load the data for the examples again',
    report: 'Report a problem',
    reportHint: 'Attach the .js file and describe what the sheet did.',
  },
  problem: (p: Problem, steps: Record<StepNumber, string>): string => {
    switch (p.code) {
      case 'nameMissing': return 'The subclass has no name.';
      case 'sourceNameMissing': return 'The source has no name.';
      case 'abbreviationMissing': return 'The source has no abbreviation.';
      case 'abbreviationInvalid': return 'The abbreviation may only hold letters, digits or colons, at most 12.';
      case 'noFeatures': return 'The subclass has no features yet.';
      case 'featureNameMissing': return `Feature ${p.position} at level ${p.level} has no name.`;
      case 'featureTextMissing': return `${p.feature || 'A feature'} at level ${p.level} has no text for the sheet.`;
      case 'other': return `${steps[p.step]}: ${p.where}: ${p.message}`;
      case 'examplesLoading': return 'The examples of own attack code are still being checked.';
      case 'examplesUnavailable': return 'The examples of own attack code could not be checked: the data for it did not load.';
      case 'attackCodeUnchecked': return `${p.owner}: own attack code (${p.hook}) has no examples, so it cannot be checked. Ask Claude for examples in the conversation.`;
      case 'exampleFails': return `${p.owner}: the example "${p.attack}" at level ${p.level} does not match what the code does.`;
    }
  },
};

export type Texts = typeof en;

const nl: Texts = {
  appName: 'Subclass-wizard',
  appFor: 'voor MPMB\'s Character Record Sheet',
  otherLang: 'English',
  version: 'Versie',
  startLead: 'Ontwerp een D&D 5e-subclass in je eigen woorden. De wizard maakt het bestand dat je in de sheet importeert.',
  startNew: 'Nieuwe subclass maken',
  startNewReplaces: 'Vervangt het werk dat in deze browser bewaard is zodra je begint te typen.',
  open: 'Bestand openen',
  openHint: 'Een .js- of .txt-bestand dat je eerder uit deze wizard hebt geëxporteerd.',
  continueWork: (name) => `Verder met ${name}`,
  savedAt: (when) => `Bewaard in deze browser op ${when}`,
  untitled: 'naamloze subclass',
  notFromWizard: 'Dit bestand is niet met deze wizard gemaakt en bevat dus geen ontwerp om te openen.',
  damaged: 'Het ontwerp in dit bestand is beschadigd en kan niet worden geopend.',
  close: 'Sluiten',
  closeHint: 'Je werk blijft bewaard in deze browser.',
  steps: { 1: 'Schets', 2: 'Referentie', 3: 'Per level', 4: 'Export' },
  stepNav: 'Stappen',
  back: 'Terug',
  nextTo: (s) => `Volgende: ${s}`,
  sketch: {
    title: 'Schets de subclass',
    lead: 'Schrijf het idee en het thema op. Elke taal is goed: dit is voor jou en de wizard en komt nooit op de sheet.',
    className: 'Class',
    addOnClass: (cls) => `De ${cls} is een add-on-class in de sheet van MPMB. De subclass werkt pas als de WotC-content met de ${cls} in de sheet is geladen.`,
    name: 'Naam van de subclass',
    nameHint: 'In het Engels, zoals de sheet hem toont. Voorbeeld: The Coven.',
    concept: 'Concept en thema',
    conceptHint: 'Waar gaat het over, hoe voelt het, welk personage past erbij?',
    sourceTitle: 'Herkomst',
    sourceLead: 'De sheet toont bij elke subclass de bron.',
    sourceName: 'Naam van de bron',
    sourceNameHint: 'Voorbeeld: My Homebrew Patrons.',
    abbreviation: 'Afkorting',
    abbreviationHint: 'Maximaal 12 letters, cijfers of dubbele punten. Voorbeeld: MHP.',
  },
  reference: {
    title: 'Kies een referentie',
    lead: 'Kies een officiële subclass om je ontwerp aan te meten, van elke class, of ga verder zonder.',
    search: 'Zoeken',
    searchHint: 'Op subclass, class of boek. Voorbeeld: hexblade, cleric, Tasha.',
    noMatch: 'Geen officiële subclass past bij deze zoekterm.',
    chosen: 'Je referentie',
    change: 'Andere kiezen',
    remove: 'Verder zonder referentie',
    keep: 'Huidige referentie houden',
    noneChosen: 'Geen referentie gekozen. Zoek er hieronder een, of ga zonder referentie door naar de volgende stap.',
    hits: 'Gevonden subclasses',
    more: (n) => `Nog ${n}. Typ meer om te verfijnen.`,
    none: 'Geen referentie',
    loading: 'De officiële subclasses worden geladen…',
    failed: 'De officiële subclasses konden niet van GitHub worden geladen. Controleer je verbinding en probeer het opnieuw.',
    retry: 'Opnieuw proberen',
    keptChoice: 'Je eerdere keuze',
    sources: 'Live gelezen uit:',
  },
  levels: {
    title: 'Per level',
    lead: 'Schrijf de tekst voor de sheet voorlopig in het Engels. In de volgende versie schrijf je in je eigen taal en maakt Claude de Engelse sheettekst.',
    leadClaude: 'Beschrijf elke feature in je eigen woorden, in elke taal. Claude vraagt door wat nog open is en zet de feature daarna klaar voor de sheet. Jij controleert en bevestigt.',
    refLabel: (name) => `Referentie: ${name}`,
    refLevel: (n) => `level ${n}`,
    refNone: 'De referentie heeft geen feature op dit level.',
    refPerLevel: 'De sheet stelt deze tekst per level samen. Lees hem in de sheet of in het boek.',
    refLoading: 'De referentie wordt geladen…',
    refFailed: 'De referentie kon niet van GitHub worden geladen. Controleer je verbinding en probeer het opnieuw.',
    refMissing: (name) => `${name} staat niet in de officiële content die de wizard leest.`,
    level: 'Level',
    empty: 'Nog geen feature op dit level.',
    add: 'Feature toevoegen',
    otherLevel: 'Feature op een ander level toevoegen',
    otherLevelHint: 'Sommige subclasses krijgen ook een feature op een level buiten de gebruikelijke.',
    remove: 'Feature verwijderen',
    removeAsk: (name) => `${name || 'Deze feature'} verwijderen? Het gesprek en de tekst gaan mee weg.`,
    removeYes: 'Ja, verwijderen',
    removeNo: 'Behouden',
    featureName: 'Naam van de feature',
    text: 'Tekst op de sheet',
    textHint: 'Eén regel per alinea.',
    keeps: 'Heeft ook, blijft zoals het is:',
    extras: { spells: 'spells die hij geeft', spellChoices: 'spells om te kiezen', additional: 'een notitie per level', spellChanges: 'aangepaste spells', mechanics: 'mechaniek', code: 'eigen code', choices: (n) => `${n} keuzes`, extraChoices: (n, name) => `${n} opties (${name})`, creatures: (n) => (n === 1 ? '1 wezen' : `${n} wezens`), wildShape: 'de Wild Shape-pagina', items: 'items en feats' },
    additionsTitle: 'Uitbreidingen van de class',
    additionsLead: 'Blijven ongewijzigd in de export.',
    spellcasting: 'Spellcasting',
    expandedSpells: 'Expanded spell list',
    pacts: 'Nieuwe pact boons',
    invocations: 'Nieuwe invocations',
    newSpells: 'Nieuwe spells',
    companionTemplates: 'Companion-regels',
    parts: {
      title: 'Onderdelen van de subclass',
      lead: 'Wat bij de subclass als geheel hoort. Een feature-gesprek zet klaar wat die feature nodig heeft; hier bespreek je elk onderdeel, of voeg je er een toe.',
      discuss: 'Bespreken',
      close: 'Sluiten',
      none: 'Nog niet klaargezet',
      from: (feature) => `uit de feature ${feature}`,
      confirmed: 'bevestigd',
      confirm: 'Bevestigen',
      first: 'Beschrijf het in je eigen woorden, in elke taal',
      add: { pacts: 'Nieuwe pact boon', invocations: 'Nieuwe invocation', newSpells: 'Nieuwe spell', companionTemplates: 'Nieuwe companion-regels' },
    },
    examples: {
      title: 'Voorbeelden bij eigen aanvalscode, nagerekend',
      loading: 'De voorbeelden worden nagerekend…',
      failed: 'De gegevens om de voorbeelden na te rekenen laadden niet. Bij de export kun je ze opnieuw laden.',
      error: (m) => `De voorbeelden konden niet worden nagerekend: ${m}`,
      unchecked: (hook) => `Eigen aanvalscode (${hook}) zonder voorbeelden: die kan niet worden nagerekend, en downloaden wacht op voorbeelden. Vraag Claude er in het gesprek om.`,
      which: (attack, level) => `${attack}, level ${level}:`,
      ok: 'klopt.',
      wrong: 'klopt niet.',
      without: (r) => `Zonder de code: ${r}`,
      with: (r) => `Met de code: ${r}`,
      issue: (i) => {
        const sign = (n: number) => `${n >= 0 ? '+' : ''}${n}`;
        switch (i.kind) {
          case 'codeFails': return `De code geeft een fout: ${i.error}`;
          case 'unknownAttack': return `De sheet kent de aanval "${i.attack}" niet.`;
          case 'changes': return 'De regel verandert, en het voorbeeld verwacht geen verandering.';
          case 'description': return `De beschrijving luidt "${i.actual}", zonder "${i.expected}".`;
          case 'toHitChange': return `To hit gaat van ${i.before} naar ${i.after}; het voorbeeld verwacht ${sign(i.expected)}.`;
          case 'damageBonusChange': return `Damage gaat van ${i.before || 'niets'} naar ${i.after || 'niets'}; het voorbeeld verwacht ${sign(i.expected)}.`;
          case 'damage': return `Damage is ${i.actual || 'niets'}; het voorbeeld verwacht ${i.expected}.`;
          case 'damageType': return `Het damage type is ${i.actual || 'leeg'}; het voorbeeld verwacht ${i.expected}.`;
          case 'range': return `De range is ${i.actual || 'leeg'}; het voorbeeld verwacht ${i.expected}.`;
          case 'ability': return `De aanval gebruikt ${i.actual || 'geen ability'}; het voorbeeld verwacht ${i.expected}.`;
        }
      },
    },
    conv: {
      turns: 'Gesprek met Claude',
      you: 'Jij',
      first: 'Beschrijf de feature in je eigen woorden, in elke taal',
      answer: 'Je antwoord',
      send: 'Versturen',
      talking: 'Claude leest mee…',
      converting: 'Claude zet de feature klaar voor de sheet…',
      checking: 'Claude vergelijkt je tekst met wat de sheet doet…',
      unusable: 'Claude gaf geen bruikbaar antwoord. Probeer het opnieuw.',
      failed: 'Dit lukte niet:',
      retryConvert: 'Laat Claude de feature opnieuw klaarzetten',
      review: 'Controle',
      sheetText: 'Tekst op de sheet (Engels)',
      automation: 'Wat de sheet automatisch doet',
      textOnly: 'Niets: de feature staat alleen als tekst op de sheet.',
      differences: 'De tekst en wat de sheet doet, verschillen:',
      confirmAnyway: 'Toch bevestigen',
      confirm: 'Deze feature bevestigen',
      confirmed: 'Bevestigd.',
    },
  },
  balance: {
    titleAt: (level) => `Balans op level ${level}`,
    judging: 'Claude beoordeelt de balans vanaf dit level…',
    failed: 'Claude gaf geen bruikbaar balansoordeel.',
    retry: 'Opnieuw proberen',
    none: 'Claude heeft hier geen opmerkingen over de balans.',
    strong: 'Duidelijk sterk',
    weak: 'Duidelijk zwak',
    atLevel: (level) => `vanaf level ${level}`,
    comparison: 'Vergelijking:',
    advice: 'Advies:',
    yours: 'Dit is advies. Jij beslist wat je ermee doet.',
    comparedWith: (names) => `Vergeleken met: ${names}.`,
    outliers: (names) => `Buiten de meetlat gelaten als uitschieter: ${names}.`,
    wholeTitle: 'Balans over alle levels',
    wholeLead: (first) => `Vóór de download controleert Claude één keer de balans van het hele verloop, van level ${first} tot en met 20.`,
    wholeStart: 'Controleer de balans',
    judgingWhole: 'Claude beoordeelt het hele verloop. Dit duurt even…',
    wholeFailed: 'Claude gaf geen bruikbaar balansoordeel. Probeer het opnieuw, of download zonder oordeel.',
  },
  export: {
    title: 'Export',
    lead: 'Het bestand bevat de subclass voor de sheet en je ontwerp, zodat je het hier later weer kunt openen.',
    blocked: 'Los eerst dit op:',
    goTo: (s) => `Naar ${s}`,
    download: (file) => `Download ${file}`,
    downloaded: 'Gedownload. Controleer het in de sheet:',
    txtNote: 'Binnen Claude wordt het bestand opgeslagen als .txt. Het bevat hetzelfde script.',
    declined: 'De download is geannuleerd. Druk opnieuw op de knop om het bestand op te slaan.',
    failed: 'Het bestand kon hier niet worden opgeslagen.',
    checklist: (name, cls, first, level, addOn) => [
      'Open je MPMB-sheet (v14.2.0 of nieuwer) in Adobe Acrobat, met de content geladen die je normaal gebruikt.',
      ...(addOn ? [`De class ${cls} is een add-on: laad de WotC-content in de sheet voordat je dit bestand importeert.`] : []),
      'Importeer het bestand met "Add Extra Materials".',
      `Typ "${name} ${cls} ${level}" in het class-veld. De sheet toont ${first}.`,
      'Verhoog het level stap voor stap tot 20. Elke feature verschijnt op zijn level, zonder foutmelding.',
    ],
    retryExamples: 'De gegevens voor de voorbeelden opnieuw laden',
    report: 'Probleem melden',
    reportHint: 'Voeg het .js-bestand toe en beschrijf wat de sheet deed.',
  },
  problem: (p, steps) => {
    switch (p.code) {
      case 'nameMissing': return 'De subclass heeft geen naam.';
      case 'sourceNameMissing': return 'De bron heeft geen naam.';
      case 'abbreviationMissing': return 'De bron heeft geen afkorting.';
      case 'abbreviationInvalid': return 'De afkorting mag alleen letters, cijfers of dubbele punten bevatten, maximaal 12.';
      case 'noFeatures': return 'De subclass heeft nog geen features.';
      case 'featureNameMissing': return `Feature ${p.position} op level ${p.level} heeft geen naam.`;
      case 'featureTextMissing': return `${p.feature || 'Een feature'} op level ${p.level} heeft geen tekst voor de sheet.`;
      case 'other': return `${steps[p.step]}: ${p.where}: ${p.message}`;
      case 'examplesLoading': return 'De voorbeelden bij eigen aanvalscode worden nog nagerekend.';
      case 'examplesUnavailable': return 'De voorbeelden bij eigen aanvalscode konden niet worden nagerekend: de gegevens daarvoor laadden niet.';
      case 'attackCodeUnchecked': return `${p.owner}: eigen aanvalscode (${p.hook}) heeft geen voorbeelden en kan dus niet worden nagerekend. Vraag Claude in het gesprek om voorbeelden.`;
      case 'exampleFails': return `${p.owner}: het voorbeeld "${p.attack}" op level ${p.level} klopt niet met wat de code doet.`;
    }
  },
};

export const TEXTS: Record<Lang, Texts> = { en, nl };
