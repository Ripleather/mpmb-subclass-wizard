// Interface texts. The interface follows the builder's language; what goes on the sheet is always English.
import type { Problem, StepNumber } from '../wizard/draft.js';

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
    leadClaude: 'Describe each feature in your own words, in any language. Claude turns it into the English text for the sheet; you decide whether to take it over.',
    textClaude: 'Description',
    textClaudeHint: 'Your own words, in any language. After taking over Claude\'s version, this holds the English sheet text.',
    claudeAsk: 'Let Claude write the sheet text',
    claudeBusy: 'Claude is writing…',
    claudeFailed: 'Claude gave no usable answer. Try again.',
    claudeLines: 'Sheet text by Claude',
    claudeQuestions: 'Claude asks',
    claudeTake: 'Take over this text',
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
    remove: 'Remove feature',
    featureName: 'Feature name',
    text: 'Text on the sheet',
    textHint: 'One line per paragraph.',
    keeps: 'Also has, kept as it is:',
    extras: { spells: 'granted spells', spellChanges: 'spell changes', mechanics: 'mechanics', code: 'custom code', choices: (n: number) => `${n} choices` },
    additionsTitle: 'Additions to the class',
    additionsLead: 'Kept as they are in the export.',
    expandedSpells: 'Expanded spell list',
    pacts: 'New pact boons',
    invocations: 'New invocations',
    newSpells: 'New spells',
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
    checklist: (name: string, cls: string, first: string) => [
      'Open your MPMB sheet (v13 or v14) in Adobe Acrobat, with the content you normally use loaded.',
      'Import the file with "Add Extra Materials".',
      `Type "${name} ${cls} 1" in the class field. The sheet shows ${first}.`,
      'Raise the level step by step to 20. Every feature appears at its level, and no error message shows up.',
    ],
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
    leadClaude: 'Beschrijf elke feature in je eigen woorden, in elke taal. Claude maakt er de Engelse sheettekst van; jij beslist of je die overneemt.',
    textClaude: 'Beschrijving',
    textClaudeHint: 'In je eigen woorden, in elke taal. Na het overnemen van Claudes versie staat hier de Engelse sheettekst.',
    claudeAsk: 'Laat Claude de sheettekst schrijven',
    claudeBusy: 'Claude schrijft…',
    claudeFailed: 'Claude gaf geen bruikbaar antwoord. Probeer het opnieuw.',
    claudeLines: 'Sheettekst van Claude',
    claudeQuestions: 'Claude vraagt',
    claudeTake: 'Deze tekst overnemen',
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
    remove: 'Feature verwijderen',
    featureName: 'Naam van de feature',
    text: 'Tekst op de sheet',
    textHint: 'Eén regel per alinea.',
    keeps: 'Heeft ook, blijft zoals het is:',
    extras: { spells: 'spells die hij geeft', spellChanges: 'aangepaste spells', mechanics: 'mechaniek', code: 'eigen code', choices: (n) => `${n} keuzes` },
    additionsTitle: 'Uitbreidingen van de class',
    additionsLead: 'Blijven ongewijzigd in de export.',
    expandedSpells: 'Expanded spell list',
    pacts: 'Nieuwe pact boons',
    invocations: 'Nieuwe invocations',
    newSpells: 'Nieuwe spells',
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
    checklist: (name, cls, first) => [
      'Open je MPMB-sheet (v13 of v14) in Adobe Acrobat, met de content geladen die je normaal gebruikt.',
      'Importeer het bestand met "Add Extra Materials".',
      `Typ "${name} ${cls} 1" in het class-veld. De sheet toont ${first}.`,
      'Verhoog het level stap voor stap tot 20. Elke feature verschijnt op zijn level, zonder foutmelding.',
    ],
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
    }
  },
};

export const TEXTS: Record<Lang, Texts> = { en, nl };
