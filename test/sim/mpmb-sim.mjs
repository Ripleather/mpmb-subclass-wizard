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
  const field = (name) => {
    if (!fields.has(name)) {
      const store = { value: FIELD_DEFAULTS[name] ?? '', defaultValue: FIELD_DEFAULTS[name] ?? '', type: 'text', name, display: 0, readonly: false, userName: '', submitName: '', currentValueIndices: 0, page: 0, rect: [0, 0, 0, 0] };
      fields.set(name, new Proxy(store, {
        get: (t, p) => (p in t ? t[p] : p === Symbol.toPrimitive ? undefined : anyStub()),
        // Acrobat stores line breaks in a text field's value as "\r"; MPMB relies on that when it replaces text
        set: (t, p, v) => { t[p] = p === 'value' && typeof v === 'string' ? v.replace(/\r\n|\n/g, '\r') : v; return true; },
      }));
    }
    return fields.get(name);
  };
  const sandbox = {
    console: { println: (m) => { consoleLog.push(String(m)); }, show: () => {}, clear: () => {} },
    app: {
      platform: 'WIN', viewerVersion: 2024,
      alert: (m) => { alerts.push(typeof m === 'object' && m ? String(m.cMsg) : String(m)); return 4; },
      setTimeOut: () => ({}), clearTimeOut: () => {}, response: () => null, execDialog: () => 'ok',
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
        f.value = FIELD_DEFAULTS[name] ?? '';
      }
    }, numPages: 10, getTemplate: () => anyStub(),
    display: { visible: 0, hidden: 1, noPrint: 2, noView: 3 },
    color: { black: ['G', 0], white: ['G', 1], transparent: ['T'], red: ['RGB', 1, 0, 0], blue: ['RGB', 0, 0, 1], gray: ['G', 0.5], ltGray: ['G', 0.75], dkGray: ['G', 0.25] },
    style: {}, border: { s: 'solid', d: 'dashed', b: 'beveled', i: 'inset', u: 'underline' }, font: {}, highlight: {}, position: {},
    scaleHow: {}, scaleWhen: {}, zoomtype: {}, global: { setPersistent: () => {} }, identity: {},
  };
  const ctx = vm.createContext(sandbox);
  vm.runInContext('var tDoc = this;', ctx);
  vm.runInContext(TOSOURCE, ctx);
  for (const f of sourceCache.get(mpmbDir)) vm.runInContext(f.code, ctx, { filename: f.name });
  vm.runInContext('InitiateLists(); IsNotImport = false;', ctx);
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
    /** Enters a class string (e.g. "Test Patron Warlock 6") in the class field and applies the class features. */
    applyClass(classText) {
      ctx.__cls = classText;
      let error = null;
      try { run('ApplyClasses(__cls, true); UpdateLevelFeatures("class");'); } catch (e) { error = String(e); }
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
      try { run('ClassFeatureOptions(__sel);'); } catch (e) { error = String(e); }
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
    /** Runs code inside the sheet; for diagnostics. */
    evaluate(code) { return run(code); },
    get ClassList() { return ctx.ClassList; },
    get ClassSubList() { return ctx.ClassSubList; },
    get SpellsList() { return ctx.SpellsList; },
    get SourceList() { return ctx.SourceList; },
  };
}
