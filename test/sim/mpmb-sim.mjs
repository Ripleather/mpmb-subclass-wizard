// A simulation of MPMB's Character Record Sheet: it runs MPMB's real document-level
// JavaScript in a Node vm context, with only the Adobe Acrobat API replaced by stubs.
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const TOSOURCE = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'acrobat-js.js'), 'utf8') // a path, not a URL object: test environments such as jsdom replace the global URL;

function anyStub() {
  return new Proxy(function () {}, {
    get: (_t, p) => (p === Symbol.toPrimitive ? () => '' : p === 'submitName' ? '' : anyStub()),
    set: () => true,
    apply: () => anyStub(),
  });
}

function loadSources(mpmbDir) {
  const files = [];
  for (const dir of ['_functions', '_variables']) {
    for (const f of fs.readdirSync(path.join(mpmbDir, dir)).sort()) {
      if (f === 'Startup.js' || !f.endsWith('.js')) continue; // Startup.js only runs Acrobat's open-document events
      files.push({ name: `${dir}/${f}`, code: fs.readFileSync(path.join(mpmbDir, dir, f), 'utf8') });
    }
  }
  return files;
}

const sourceCache = new Map();

// Values that the real PDF's form fields hold by default and that MPMB parses as code.
// An empty field would make eval_ish() return undefined where the sheet expects an array or boolean.
const FIELD_DEFAULTS = {
  'SpellSlotsRemember': '[false,false]',
  'Adventuring Gear Remember': 'false',
  'Highlighting': 'true',
  'Unit System': 'imperial',
  // The carrying capacity multiplier in the Equipment section
  'Carrying Capacity Multiplier': '1',
  // How wild shapes are calculated: the sheet's default setting, as its Wild Shape Options menu writes it
  'Wildshapes.Remember': 'default!#TheListSeparator#!nothing',
};
// The same for the fields of each companion page: which optional sections show (image, equipment), and the
// proficiency of each skill (a drop-down of "nothing", "proficient" and "expertise" on the Colourful sheets).
const FIELD_DEFAULT_PATTERNS = [
  [/(^|\.)Companion\.Layers\.Remember$/, '[false,false]'],
  [/(^|\.)Text\.Comp\.Use\.Skills\.\w+\.Prof$/, 'nothing'],
];
const fieldDefault = (name) => FIELD_DEFAULTS[name] ?? FIELD_DEFAULT_PATTERNS.find(([re]) => re.test(name))?.[1] ?? '';

// The Validate actions of the real PDF's form fields that MPMB relies on. Acrobat runs a field's Validate
// action whenever its value changes, also when a script sets it; the action can change event.value.
// The sheet's class field sets "Character Level", and the validation then updates everything that depends
// on the level, companion pages included (UpdateLevelFeatures("all")).
// An attack row's "Weapon Selection" field applies the chosen attack (ApplyWeapon reads event.target.name
// when no field name is passed); on a companion page the sheet fills these rows when it adds a creature.
const FIELD_VALIDATE = [
  [/^Character Level$/, 'levelFieldVal();'],
  [/(^|\.)Attack\.\d+\.Weapon Selection$/, 'ApplyWeapon(event.value);'],
  // The armor and shield fields on the 1st page apply what is entered
  [/^AC Armor Description$/, 'ApplyArmor(event.value);'],
  [/^AC Shield Bonus Description$/, 'ApplyShield(event.value);'],
  // A Wild Shape page's form drop-downs apply the chosen creature
  [/(^|\.)Wildshape\.Race\.\d$/, 'ApplyWildshape();'],
];
const validateAction = (name) => FIELD_VALIDATE.find(([re]) => re.test(name))?.[1];

/** The page a field of a spawned template page is on, from the prefix in its name; other fields are on page 0. */
const spawnedPage = (name) => { const m = /^P(\d+)\./.exec(name); return m ? Number(m[1]) : 0; };

// Fields of the real PDF that are drop-down boxes and that MPMB sets by index (PickDropdown, currentValueIndices):
// the ability and the damage type of an attack row.
const FIELD_TYPES = [
  [/(^|\.)Attack\.\d+\.Mod$/, 'combobox'],
  [/(^|\.)Attack\.\d+\.Damage Type$/, 'combobox'],
  [/^Spell DC \d Mod$/, 'combobox'],
];
// The items of drop-downs whose value MPMB reads back as text: an ability save DC's ability on the 1st page.
const FIELD_ITEMS = [
  [/^Spell DC \d Mod$/, ['', 'Str', 'Dex', 'Con', 'Int', 'Wis', 'Cha', 'HoS']],
  // The damage type of an attack row, in the order of MPMB's DamageTypes. The labels of the real drop-down are not in
  // MPMB's code: these full names are assumed. Conditions the generator writes match the first letters only, so
  // that an abbreviated label (such as "Bludgeon.") matches too.
  [/(^|\.)Attack\.\d+\.Damage Type$/, ['', 'Acid', 'Bludgeoning', 'Cold', 'Fire', 'Force', 'Lightning', 'Necrotic', 'Piercing', 'Poison', 'Psychic', 'Radiant', 'Slashing', 'Thunder']],
];
// Tooltips of the real PDF that MPMB uses to remember settings: the skills are sorted alphabetically.
const FIELD_USERNAMES = {
  'Text.SkillsNames': 'alphabeta',
};

/**
 * @param {object} options
 * @param {boolean} [options.withWotc] also load MPMB's WotC content (PHB, XGtE, ...), as most players have it in their sheet
 */
export function createMpmbSim({ mpmbDir = process.env.MPMB_DIR, sheetVersion = process.env.MPMB_SHEET_VERSION, withWotc = false, wotcFile = process.env.MPMB_WOTC_FILE } = {}) {
  if (!sourceCache.has(mpmbDir)) sourceCache.set(mpmbDir, loadSources(mpmbDir));
  const alerts = [];
  const consoleLog = [];
  const fields = new Map();
  let ctx;
  const validating = new Set();
  const field = (name) => {
    if (!fields.has(name)) {
      const store = { value: fieldDefault(name), defaultValue: fieldDefault(name), type: FIELD_TYPES.find(([re]) => re.test(name))?.[1] ?? 'text', name, display: 0, readonly: false, userName: FIELD_USERNAMES[name] ?? '', submitName: '', currentValueIndices: 0, page: spawnedPage(name), rect: [0, 0, 0, 0], checked: {} };
      // Check boxes: Acrobat keeps a checked state per widget, which checkThisBox sets and isBoxChecked reads
      store.checkThisBox = (i, b) => { store.checked[i] = b !== false; };
      store.isBoxChecked = (i) => !!store.checked[i];
      const proxy = new Proxy(store, {
        get: (t, p) => (p in t ? t[p] : p === Symbol.toPrimitive ? undefined : anyStub()),
        // Acrobat stores line breaks in a text field's value as "\r"; MPMB relies on that when it replaces text
        set: (t, p, v) => {
          // A drop-down with known items: its value and selected index follow each other, as in Acrobat
          const items = FIELD_ITEMS.find(([re]) => re.test(name))?.[1];
          if (items && p === 'currentValueIndices') { t.currentValueIndices = Number(v); t.value = items[Number(v)] ?? ''; return true; }
          if (items && p === 'value' && items.includes(String(v))) t.currentValueIndices = items.indexOf(String(v));
          if (p === 'value' && typeof v === 'string') v = v.replace(/\r\n|\n/g, '\r');
          const action = p === 'value' ? validateAction(name) : undefined;
          if (action && !validating.has(name) && String(v) !== String(t.value)) {
            // Acrobat's Validate event: the action sees the new value in event.value, the old one still in the field
            validating.add(name);
            const saved = ctx.event;
            ctx.event = { name: 'Validate', type: 'Field', target: proxy, value: v, rc: true };
            try {
              vm.runInContext(action, ctx);
              if (ctx.event.rc !== false) t.value = ctx.event.value;
            } finally {
              ctx.event = saved;
              validating.delete(name);
            }
            return true;
          }
          t[p] = v;
          return true;
        },
      });
      fields.set(name, proxy);
    }
    return fields.get(name);
  };
  const sandbox = {
    console: { println: (m) => { consoleLog.push(String(m)); }, show: () => {}, clear: () => {} },
    app: {
      platform: 'WIN', viewerVersion: 2024,
      alert: (m) => { alerts.push(typeof m === 'object' && m ? String(m.cMsg) : String(m)); return 4; },
      setTimeOut: () => ({}), clearTimeOut: () => {}, response: () => null,
      // Acrobat's dialogs: the player accepts what the dialog proposes. The dialog's initialize() loads its
      // proposed values, commit() reads them back with store(), and the result is the OK button.
      execDialog: (dialog) => {
        const values = {};
        const dlg = { load: (o) => Object.assign(values, o), store: () => ({ ...values }), enable: () => {}, visible: () => {}, setForeColorRed: () => {}, setForeColorBlack: () => {}, focus: () => {}, end: () => {} };
        if (typeof dialog?.initialize === 'function') dialog.initialize(dlg);
        if (typeof dialog?.commit === 'function') dialog.commit(dlg);
        return 'ok';
      },
      // Acrobat's progress bar: its text is undefined until begin() and again after end()
      thermometer: { text: undefined, value: 0, duration: 0, begin() { this.text = ''; }, end() { this.text = undefined; } },
    },
    util: { printf: (...a) => a.join(' '), printd: () => '' },
    event: {},
    info: { SheetVersion: sheetVersion, SheetType: 'Colorful Letter' },
    getField: field, bookmarkRoot: anyStub(), calculateNow: () => {},
    // Acrobat's resetForm(): back to the default value for the named fields and their children, or for all fields
    resetForm: (names) => {
      const targets = names === undefined || names === null ? null : [].concat(names).map(String);
      for (const [name, f] of fields) {
        if (targets && !targets.some((t) => name === t || name.startsWith(t + '.'))) continue;
        f.value = fieldDefault(name);
        f.currentValueIndices = 0;
        f.checked = {};
      }
    }, numPages: 10, getTemplate: () => anyStub(),
    // Acrobat's deletePages(): the fields of a page spawned from a template go with it. Those fields carry
    // the page number they were spawned at in their name ("P2.AScomp.Comp.Race").
    deletePages: (start, end = start) => {
      for (const name of [...fields.keys()]) {
        const page = /^P(\d+)\./.exec(name);
        if (page && Number(page[1]) >= start && Number(page[1]) <= end) fields.delete(name);
      }
    },
    display: { visible: 0, hidden: 1, noPrint: 2, noView: 3 },
    color: { black: ['G', 0], white: ['G', 1], transparent: ['T'], red: ['RGB', 1, 0, 0], blue: ['RGB', 0, 0, 1], gray: ['G', 0.5], ltGray: ['G', 0.75], dkGray: ['G', 0.25] },
    style: {}, border: { s: 'solid', d: 'dashed', b: 'beveled', i: 'inset', u: 'underline' }, font: {}, highlight: {}, position: {},
    scaleHow: {}, scaleWhen: {}, zoomtype: {}, global: { setPersistent: () => {} }, identity: {},
  };
  ctx = vm.createContext(sandbox);
  vm.runInContext('var tDoc = this;', ctx);
  vm.runInContext(TOSOURCE, ctx);
  for (const f of sourceCache.get(mpmbDir)) vm.runInContext(f.code, ctx, { filename: f.name });
  // IsNotImport stays as the sheet sets it (true): it is only false while the sheet imports another sheet's data
  vm.runInContext('InitiateLists();', ctx);
  if (withWotc) {
    ctx.__script = fs.readFileSync(wotcFile, 'utf8');
    if (vm.runInContext('RunUserScript(false, __script)', ctx) !== true) throw new Error(`WotC content did not load: ${alerts.join(' | ')}`);
    alerts.length = 0;
  }
  consoleLog.length = 0;

  const run = (code) => vm.runInContext(code, ctx);
  const takeAlerts = () => alerts.splice(0, alerts.length);
  const takeConsole = () => consoleLog.splice(0, consoleLog.length);

  return {
    /** Imports an add-on script the way the sheet's "Add Extra Materials" does. */
    importScript(source) {
      ctx.__script = source;
      const ok = run('RunUserScript(false, __script)') === true;
      // v14 renamed the post-import step; run whichever this sheet version has, as the sheet itself does
      if (ok) run(typeof ctx.setStuffAfterUserScripts === 'function'
        ? 'setStuffAfterUserScripts(); getDynamicFindVariables();'
        : 'spellsAfterUserScripts(true); getDynamicFindVariables();');
      return { ok, alerts: takeAlerts(), console: takeConsole() };
    },
    /**
     * Enters a class string (e.g. "Test Patron Warlock 6") in the class field, as a player does. The sheet applies
     * the class and sets the character level; that field's validation updates everything level-dependent.
     */
    applyClass(classText) {
      ctx.__cls = classText;
      let error = null;
      try { run('ApplyClasses(__cls, true);'); } catch (e) { error = String(e); }
      return {
        error,
        alerts: takeAlerts(),
        console: takeConsole(),
        known: JSON.parse(run('JSON.stringify(classes.known)')),
        classFeatures: String(field('Class Features').value),
      };
    },
    /**
     * Chooses an option from the sheet's class features menu, as a player does,
     * e.g. ["warlock", "pact boon", "pact of the chain"] or ["warlock", "eldritch invocations", "agonizing blast", "extra"].
     */
    chooseClassFeatureOption(selection) {
      ctx.__sel = selection.map((x) => String(x).toLowerCase()); // the sheet's getMenu() returns menu choices in lower case
      let error = null;
      // The player clicks the "Choose Feature" button: Acrobat runs its Mouse Up action with that button as event.target.
      // The sheet then treats the choice as made at the current level, not at the level before the last level change.
      const saved = ctx.event;
      ctx.event = { name: 'Mouse Up', type: 'Field', target: { name: 'Class Features Menu' } };
      try { run('ClassFeatureOptions(__sel);'); } catch (e) { error = String(e); } finally { ctx.event = saved; }
      return { error, alerts: takeAlerts(), console: takeConsole(), classFeatures: String(field('Class Features').value), extraNotes: String(field('Extra.Notes').value) };
    },
    /**
     * Builds the class features menu the way the sheet does when a player opens it, and returns the entries
     * of one feature, e.g. ("warlock", "eldritch invocations"), as { name, enabled, selection }.
     * A disabled entry fails its prerequisites; `selection` can be passed to chooseClassFeatureOption.
     */
    classFeatureMenu(classKey, featureKey) {
      let error = null;
      try { run('MakeClassMenu();'); } catch (e) { error = String(e); }
      const menu = JSON.parse(run('JSON.stringify(Menus.classfeatures || [])'));
      const prefix = `${classKey}#${featureKey}#`.toLowerCase();
      const entries = [];
      const walk = (items) => {
        for (const it of items || []) {
          if (it.oSubMenu) walk(it.oSubMenu);
          else if (typeof it.cReturn === 'string' && it.cReturn.toLowerCase().startsWith(prefix)) {
            entries.push({ name: String(it.cName).split('\t')[0], enabled: it.bEnabled !== false, selection: it.cReturn.split('#') });
          }
        }
      };
      walk(menu);
      return { error, alerts: takeAlerts(), console: takeConsole(), entries };
    },
    /** The entries a class currently adds to the "Bonus Spells" section of the spell selection, by feature. */
    bonusSpells(classKey) {
      return JSON.parse(run(`JSON.stringify(CurrentSpells[${JSON.stringify(classKey)}] ? CurrentSpells[${JSON.stringify(classKey)}].bonus || {} : {})`));
    },
    /** All form fields that hold a non-empty value, by name. */
    fieldValues() {
      const out = {};
      for (const [name, f] of fields) if (f.value !== '' && f.value !== undefined && f.value !== null) out[name] = f.value;
      return out;
    },
    /**
     * Enters an attack (a weapon, cantrip or spell) in the first attack row, as a player does, and returns what
     * the sheet shows: description, damage, to hit (or DC for save-based attacks).
     */
    attack(name) {
      ctx.__atk = name;
      let error = null;
      try {
        run('Value("Attack.1.Weapon Selection", __atk); ApplyWeapon(__atk, "Attack.1.Weapon Selection"); CalcAttackDmgHit("Attack.1.Weapon Selection");');
      } catch (e) { error = String(e); }
      return {
        error, alerts: takeAlerts(), console: takeConsole(),
        description: String(field('Attack.1.Description').value),
        damage: String(field('Attack.1.Damage').value),
        toHit: String(field('Attack.1.To Hit').value),
        damageType: String(field('Attack.1.Damage Type').value),
        range: String(field('Attack.1.Range').value),
        mod: String(field('Attack.1.Mod').value),
        modIndex: Number(field('Attack.1.Mod').currentValueIndices),
      };
    },
    /**
     * A spell as it goes onto the spell sheet for a caster, with all changes applied. Like the sheet's spell sheet
     * dialog, this allows spell-changing code (calcChanges.spellAdd) unless the player turned that off.
     */
    spell(key, caster = 'warlock') {
      ctx.__sp = key; ctx.__caster = caster;
      return JSON.parse(run('(function () { if (CurrentCasters.allowSpellAdd === undefined) CurrentCasters.allowSpellAdd = true; return JSON.stringify(GetSpellObject(__sp, __caster)); })()'));
    },
    /** The character's proficiencies, resistances, senses and the like, as the sheet tracks them (CurrentProfs). */
    profs() {
      return JSON.parse(run('JSON.stringify(CurrentProfs)'));
    },
    /**
     * The companion pages, as a player sees them: for each page its prefix, the creature on it and its fields
     * (names without the page prefix). Acrobat recalculates the max HP and the attack rows (to hit, damage)
     * through the fields' Calculate actions; those are run here first.
     */
    companions() {
      const prefixes = String(run('What("Template.extras.AScomp")')).split(',').slice(1).filter(Boolean);
      return prefixes.map((prefix) => {
        // A Calculate action sets the field's new value in event.value; Acrobat then puts it in the field
        const calc = (fld, code) => {
          const saved = ctx.event;
          const target = field(prefix + fld);
          const before = target.value;
          ctx.event = { name: 'Calculate', type: 'Field', target, value: before, rc: true };
          try {
            run(code);
            // Some actions set the field themselves (calcHP); only a changed event.value replaces that
            if (ctx.event.rc !== false && ctx.event.value !== before) target.value = ctx.event.value;
          } finally { ctx.event = saved; }
        };
        calc('Comp.Use.HP.Max', 'calcHP(true);');
        for (let i = 1; i <= 3; i++) calc(`Comp.Use.Attack.${i}.To Hit`, 'CalcAttackDmgHit(event.target.name);');
        const fieldsOnPage = {};
        for (const [name, f] of fields) {
          if (!name.startsWith(prefix) || f.value === '' || f.value === undefined || f.value === null) continue;
          fieldsOnPage[name.slice(prefix.length)] = f.value;
        }
        const crea = JSON.parse(run(`JSON.stringify(CurrentCompRace[${JSON.stringify(prefix)}] || null)`));
        // The AC field holds a formula ("14+Dex", "11+oProf"); the sheet shows its total, worked out by EvalBonus
        const ac = run(`EvalBonus(What(${JSON.stringify(prefix + 'Comp.Use.AC')}), ${JSON.stringify(prefix)})`);
        return { prefix, creature: crea, fields: fieldsOnPage, ac };
      });
    },
    /** Adds an empty companion page, as the Companion Options menu's "Add extra companion page" does; returns its prefix. */
    addCompanionPage() {
      run('DoTemplate("AScomp", "Add");');
      return String(run('What("Template.extras.AScomp")')).split(',').pop();
    },
    /**
     * Builds the Companion Options menu of a companion page, as the sheet does when the player opens it, and
     * returns its entries as { path, selection }: path is the menu text from top to entry.
     */
    companionMenu(prefix) {
      ctx.__pre = prefix;
      let error = null;
      try { run('MakeCompMenu_CompOptions(__pre, "justMenu");'); } catch (e) { error = String(e); }
      const menu = JSON.parse(run('JSON.stringify(Menus.companion || [])'));
      const entries = [];
      const walk = (items, path) => {
        for (const it of items || []) {
          if (it.oSubMenu) walk(it.oSubMenu, [...path, String(it.cName).split('\t')[0]]);
          else if (it.cReturn && it.cReturn !== '-') entries.push({ path: [...path, String(it.cName).split('\t')[0]], selection: String(it.cReturn).split('#'), enabled: it.bEnabled !== false });
        }
      };
      walk(menu, []);
      return { error, alerts: takeAlerts(), console: takeConsole(), entries };
    },
    /** Chooses an entry of a companion page's Companion Options menu, as a player does. */
    chooseCompanionOption(prefix, selection) {
      ctx.__pre = prefix;
      ctx.__sel = selection.map((x) => String(x).toLowerCase()); // the sheet's getMenu() returns menu choices in lower case
      let error = null;
      try { run('MakeCompMenu_CompOptions(__pre, __sel);'); } catch (e) { error = String(e); }
      return { error, alerts: takeAlerts(), console: takeConsole() };
    },
    /**
     * The character's max HP calculation, as the tooltip of the HP field shows it. The HP field's calculation
     * runs it; here with the "don't change the max HP" setting, so that only the calculation is read.
     */
    hitPoints() {
      run('SetHPTooltip(true, false);');
      const [average, fixed, max] = String(run('How("HP Max")')).split(',').map(Number);
      return { average, fixed, max, tooltip: String(run('Who("HP Max")')) };
    },
    /** Runs code inside the sheet; for diagnostics. */
    evaluate(code) { return run(code); },
    get ClassList() { return ctx.ClassList; },
    get ClassSubList() { return ctx.ClassSubList; },
    get SpellsList() { return ctx.SpellsList; },
    get SourceList() { return ctx.SourceList; },
  };
}
