// Behaviour of Acrobat's JavaScript engine (an old SpiderMonkey) that MPMB relies on and Node lacks.
// toSource(): Acrobat provides it, and MPMB uses it to copy objects.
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

// Acrobat's JavaScript engine passes "" to a replace() callback for a capture group that did not
// participate in the match; modern engines pass undefined. MPMB content relies on the old behaviour.
(function () {
  var nativeReplace = String.prototype.replace;
  Object.defineProperty(String.prototype, 'replace', {
    value: function (pattern, replacement) {
      if (typeof replacement !== 'function') return nativeReplace.call(this, pattern, replacement);
      return nativeReplace.call(this, pattern, function () {
        var args = Array.prototype.slice.call(arguments);
        // args: match, p1..pn, offset, string (and possibly named groups); only the captures can be undefined
        var last = typeof args[args.length - 1] === 'object' && args[args.length - 1] !== null ? args.length - 3 : args.length - 2;
        for (var i = 1; i < last; i++) if (args[i] === undefined) args[i] = '';
        return replacement.apply(this, args);
      });
    },
    enumerable: false, writable: true, configurable: true,
  });
})();
