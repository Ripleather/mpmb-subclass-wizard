// Polyfill for SpiderMonkey's toSource(), which Acrobat JavaScript provides and MPMB relies on.
(function () {
  function src(v, seen) {
    if (v === null) return 'null';
    if (v === undefined) return '(void 0)';
    var t = typeof v;
    if (t === 'string') return JSON.stringify(v);
    if (t === 'number' || t === 'boolean') return String(v);
    if (t === 'function') return '(' + v.toString() + ')';
    if (v instanceof RegExp) return v.toString();
    if (v instanceof Date) return '(new Date(' + v.getTime() + '))';
    if (seen.indexOf(v) !== -1) return '{}';
    seen = seen.concat([v]);
    if (Array.isArray(v)) return '[' + v.map(function (x) { return src(x, seen); }).join(', ') + ']';
    var parts = [];
    for (var k in v) if (Object.prototype.hasOwnProperty.call(v, k)) parts.push(JSON.stringify(k) + ':' + src(v[k], seen));
    return '({' + parts.join(', ') + '})';
  }
  Object.defineProperty(Object.prototype, 'toSource', { value: function () { return src(this.valueOf(), []); }, enumerable: false, writable: true, configurable: true });
})();
