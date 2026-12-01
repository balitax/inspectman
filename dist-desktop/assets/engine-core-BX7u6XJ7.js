const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["./dist-Coo4xl0X.js","./index-H9S6hiI_.js","./index-BAvxjyLi.css","./dist-FNpS8Uk5.js","./dist-B1ogqQiF.js"])))=>i.map(i=>d[i]);
import{n as e,t}from"./index-H9S6hiI_.js";var n=[[`lodash`,/\b_\b|lodash/],[`crypto-js`,/CryptoJS|crypto-js/],[`moment`,/\bmoment\b/]],r=e=>n.filter(([,t])=>t.test(e)).map(([e])=>e);async function i(t){switch(t){case`lodash`:return(await e(async()=>{let{default:e}=await import(`./lodash.min-xZXeUb-0.js`);return{default:e}},[],import.meta.url)).default;case`crypto-js`:return(await e(async()=>{let{default:e}=await import(`./crypto-js-B91kl0M-.js`);return{default:e}},[],import.meta.url)).default;case`moment`:return(await e(async()=>{let{default:e}=await import(`./moment.min-DHUtKU-O.js`);return{default:e}},[],import.meta.url)).default}}var a=String.raw`
var C = JSON.parse(__CTX_JSON);
var __logs = [], __tests = [], __blocks = [], __failed = null, __nextSet = false, __nextVal = null;

function __fmt(a) { try { return typeof a === 'string' ? a : (a === undefined ? 'undefined' : JSON.stringify(a)); } catch (e) { return String(a); } }
function __errText(e) { return e && e.message !== undefined ? ((e.name && e.name !== 'Error' ? e.name + ': ' : '') + e.message) : String(e); }
function __log(level) { return function () { __logs.push({ level: level, text: Array.prototype.map.call(arguments, __fmt).join(' ') }); }; }
globalThis.console = { log: __log('log'), info: __log('info'), debug: __log('log'), warn: __log('warn'), error: __log('error') };

/* ---------- base64 ---------- */
var __B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
globalThis.btoa = function (s) {
  s = String(s); var out = '';
  for (var i = 0; i < s.length; i += 3) {
    var a = s.charCodeAt(i), b = s.charCodeAt(i + 1), c = s.charCodeAt(i + 2);
    if (a > 255 || b > 255 || c > 255) throw new Error('btoa: string contains characters outside Latin1');
    var n = (a << 16) | ((b || 0) << 8) | (c || 0);
    out += __B64[(n >> 18) & 63] + __B64[(n >> 12) & 63] + (i + 1 < s.length ? __B64[(n >> 6) & 63] : '=') + (i + 2 < s.length ? __B64[n & 63] : '=');
  }
  return out;
};
globalThis.atob = function (s) {
  s = String(s).replace(/=+$/, ''); var out = '', bits = 0, acc = 0;
  for (var i = 0; i < s.length; i++) { var v = __B64.indexOf(s[i]); if (v < 0) throw new Error('atob: invalid character'); acc = (acc << 6) | v; bits += 6; if (bits >= 8) { bits -= 8; out += String.fromCharCode((acc >> bits) & 255); } }
  return out;
};

/* ---------- variable scopes ---------- */
function __str(v) { return typeof v === 'string' ? v : (v !== null && typeof v === 'object' ? JSON.stringify(v) : String(v)); }
function Scope(store) { this.store = store; }
Scope.prototype.get = function (k) { return Object.prototype.hasOwnProperty.call(this.store, k) ? this.store[k] : undefined; };
Scope.prototype.set = function (k, v) { this.store[k] = __str(v); };
Scope.prototype.unset = function (k) { delete this.store[k]; };
Scope.prototype.has = function (k) { return Object.prototype.hasOwnProperty.call(this.store, k); };
Scope.prototype.clear = function () { for (var k in this.store) delete this.store[k]; };
Scope.prototype.toObject = function () { var o = {}; for (var k in this.store) o[k] = this.store[k]; return o; };
Scope.prototype.replaceIn = function (s) { return __replace(String(s)); };

var ENV = new Scope(C.environment || {}), COL = new Scope(C.collectionVariables || {}), GLB = new Scope(C.globals || {}), LOCAL = new Scope({}), ITER = new Scope(C.iterationData || {});
var __DYN = {
  '$guid': function () { return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) { var r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3) | 8).toString(16); }); },
  '$timestamp': function () { return String(Math.floor(Date.now() / 1000)); },
  '$isoTimestamp': function () { return new Date().toISOString(); },
  '$randomInt': function () { return String(Math.floor(Math.random() * 1001)); }
};
__DYN['$randomUUID'] = __DYN['$guid'];
function __lookup(k) {
  if (LOCAL.has(k)) return LOCAL.get(k);
  if (ITER.has(k)) return ITER.get(k);
  if (ENV.has(k)) return ENV.get(k);
  if (COL.has(k)) return COL.get(k);
  if (GLB.has(k)) return GLB.get(k);
  return undefined;
}
function __replace(s) { return s.replace(/\{\{\s*(\$?[\w.-]+)\s*\}\}/g, function (m, k) { var v = __lookup(k); if (v !== undefined) return v; return __DYN[k] ? __DYN[k]() : m; }); }
var VARS = new Scope({});
VARS.get = function (k) { return __lookup(k); };
VARS.has = function (k) { return __lookup(k) !== undefined; };
VARS.set = function (k, v) { LOCAL.set(k, v); };
VARS.unset = function (k) { LOCAL.unset(k); };
VARS.toObject = function () { var o = {}; [GLB, COL, ITER, ENV, LOCAL].forEach(function (s) { for (var k in s.store) o[k] = s.store[k]; }); return o; };

/* ---------- Postman-style property list ---------- */
function PropList(items) { this.list = (items || []).map(function (h) { return { key: h.key, value: h.value, disabled: !!h.disabled }; }); this.dirty = false; }
PropList.prototype.find = function (k) { k = String(k).toLowerCase(); for (var i = 0; i < this.list.length; i++) if (String(this.list[i].key).toLowerCase() === k) return this.list[i]; return undefined; };
PropList.prototype.get = function (k) { var h = this.find(k); return h ? h.value : undefined; };
PropList.prototype.has = function (k) { return !!this.find(k); };
PropList.prototype.add = function (h) { this.list.push({ key: h.key, value: String(h.value), disabled: !!h.disabled }); this.dirty = true; };
PropList.prototype.upsert = function (h) { var e = this.find(h.key); if (e) { e.value = String(h.value); e.disabled = !!h.disabled; } else this.add(h); this.dirty = true; };
PropList.prototype.remove = function (k) { var key = String(k).toLowerCase(); this.list = this.list.filter(function (h) { return String(h.key).toLowerCase() !== key; }); this.dirty = true; };
PropList.prototype.clear = function () { this.list = []; this.dirty = true; };
PropList.prototype.each = function (fn) { this.list.forEach(fn); };
PropList.prototype.count = function () { return this.list.length; };
PropList.prototype.toObject = function () { var o = {}; this.list.forEach(function (h) { if (!h.disabled) o[h.key] = h.value; }); return o; };
PropList.prototype.all = function () { return this.list.slice(); };

function __parseQuery(url) { var i = url.indexOf('?'); if (i < 0) return []; return url.slice(i + 1).split('#')[0].split('&').filter(Boolean).map(function (p) { var j = p.indexOf('='); return { key: j < 0 ? p : p.slice(0, j), value: j < 0 ? '' : p.slice(j + 1) }; }); }
function UrlObj(raw) { this.raw = raw; this.query = new PropList(__parseQuery(raw)); }
UrlObj.prototype.toString = function () {
  if (!this.query.dirty) return this.raw;
  var base = this.raw.split('#')[0].split('?')[0];
  var q = this.query.list.filter(function (p) { return !p.disabled && p.key; }).map(function (p) { return p.key + '=' + p.value; }).join('&');
  return base + (q ? '?' + q : '');
};
UrlObj.prototype.update = function (s) { this.raw = String(s); this.query = new PropList(__parseQuery(this.raw)); };
UrlObj.prototype.getHost = function () { var m = /^(?:[a-z][a-z0-9+.-]*:\/\/)?([^\/?#]*)/i.exec(this.raw); return m ? m[1] : ''; };
UrlObj.prototype.getPath = function () { var m = /^(?:[a-z][a-z0-9+.-]*:\/\/)?[^\/?#]*([^?#]*)/i.exec(this.raw); return m ? (m[1] || '/') : '/'; };
UrlObj.prototype.getQueryString = function () { var i = this.toString().indexOf('?'); return i < 0 ? '' : this.toString().slice(i + 1); };

/* ---------- Chai-style expect ---------- */
function AssertionError(msg) { this.name = 'AssertionError'; this.message = msg; }
AssertionError.prototype = Object.create(Error.prototype);
function __insp(v) { try { if (typeof v === 'string') return "'" + v + "'"; if (v === undefined) return 'undefined'; if (typeof v === 'function') return '[Function]'; var s = JSON.stringify(v); s = s === undefined ? String(v) : s; return s.length > 120 ? s.slice(0, 120) + '...' : s; } catch (e) { return String(v); } }
function __deepEq(a, b) {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return a !== a && b !== b;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  var ka = Object.keys(a), kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  for (var i = 0; i < ka.length; i++) { var k = ka[i]; if (!Object.prototype.hasOwnProperty.call(b, k) || !__deepEq(a[k], b[k])) return false; }
  return true;
}
function __type(v) { if (v === null) return 'null'; if (Array.isArray(v)) return 'array'; if (typeof v === 'object') return Object.prototype.toString.call(v).slice(8, -1).toLowerCase(); return typeof v; }
function Assertion(obj, msg) { this.obj = obj; this.msg = msg; this.flags = {}; }
['to', 'be', 'been', 'is', 'that', 'which', 'and', 'has', 'have', 'with', 'at', 'of', 'same', 'but', 'does', 'still', 'also'].forEach(function (n) { Object.defineProperty(Assertion.prototype, n, { get: function () { return this; } }); });
['not', 'deep', 'nested', 'own', 'any', 'all'].forEach(function (n) { Object.defineProperty(Assertion.prototype, n, { get: function () { this.flags[n] = true; return this; } }); });
Assertion.prototype.check = function (ok, msg, negMsg) { var pass = this.flags.not ? !ok : !!ok; if (!pass) throw new AssertionError((this.msg ? this.msg + ': ' : '') + (this.flags.not ? negMsg : msg)); return this; };
Assertion.prototype.eq = function (exp) { var o = this.obj; var same = this.flags.deep ? __deepEq(o, exp) : (o === exp || (o !== o && exp !== exp)); return this.check(same, 'expected ' + __insp(o) + ' to ' + (this.flags.deep ? 'deeply ' : '') + 'equal ' + __insp(exp), 'expected ' + __insp(o) + ' to not equal ' + __insp(exp)); };
Assertion.prototype.equal = Assertion.prototype.equals = Assertion.prototype.eq;
Assertion.prototype.eql = Assertion.prototype.eqls = function (exp) { return this.check(__deepEq(this.obj, exp), 'expected ' + __insp(this.obj) + ' to deeply equal ' + __insp(exp), 'expected ' + __insp(this.obj) + ' to not deeply equal ' + __insp(exp)); };
Assertion.prototype.above = Assertion.prototype.gt = Assertion.prototype.greaterThan = function (n) { return this.check(this.obj > n, 'expected ' + __insp(this.obj) + ' to be above ' + n, 'expected ' + __insp(this.obj) + ' to be at most ' + n); };
Assertion.prototype.least = Assertion.prototype.gte = function (n) { return this.check(this.obj >= n, 'expected ' + __insp(this.obj) + ' to be at least ' + n, 'expected ' + __insp(this.obj) + ' to be below ' + n); };
Assertion.prototype.below = Assertion.prototype.lt = Assertion.prototype.lessThan = function (n) { return this.check(this.obj < n, 'expected ' + __insp(this.obj) + ' to be below ' + n, 'expected ' + __insp(this.obj) + ' to be at least ' + n); };
Assertion.prototype.most = Assertion.prototype.lte = function (n) { return this.check(this.obj <= n, 'expected ' + __insp(this.obj) + ' to be at most ' + n, 'expected ' + __insp(this.obj) + ' to be above ' + n); };
Assertion.prototype.within = function (a, b) { return this.check(this.obj >= a && this.obj <= b, 'expected ' + __insp(this.obj) + ' to be within ' + a + '..' + b, 'expected ' + __insp(this.obj) + ' to not be within ' + a + '..' + b); };
Assertion.prototype.closeTo = function (n, d) { return this.check(Math.abs(this.obj - n) <= d, 'expected ' + __insp(this.obj) + ' to be close to ' + n + ' +/- ' + d, 'expected ' + __insp(this.obj) + ' not to be close to ' + n); };
Assertion.prototype.a = Assertion.prototype.an = function (t) { var actual = __type(this.obj); return this.check(actual === String(t).toLowerCase(), 'expected ' + __insp(this.obj) + ' to be a ' + t + ' but got ' + actual, 'expected ' + __insp(this.obj) + ' not to be a ' + t); };
Assertion.prototype.instanceOf = Assertion.prototype.instanceof = function (c) { return this.check(this.obj instanceof c, 'expected value to be an instance of ' + (c && c.name), 'expected value not to be an instance of ' + (c && c.name)); };
Assertion.prototype.include = Assertion.prototype.includes = Assertion.prototype.contain = Assertion.prototype.contains = function (v) {
  var o = this.obj, ok;
  if (typeof o === 'string') ok = o.indexOf(v) >= 0;
  else if (Array.isArray(o)) { var self = this; ok = o.some(function (x) { return self.flags.deep ? __deepEq(x, v) : x === v; }); }
  else if (o && typeof o === 'object') { ok = Object.keys(v || {}).every(function (k) { return __deepEq(o[k], v[k]); }); }
  else ok = false;
  return this.check(ok, 'expected ' + __insp(o) + ' to include ' + __insp(v), 'expected ' + __insp(o) + ' to not include ' + __insp(v));
};
Assertion.prototype.property = function (name, val) {
  var o = this.obj, cur = o, has = o !== null && o !== undefined;
  if (has) { var parts = this.flags.nested ? String(name).split('.') : [name]; for (var i = 0; i < parts.length; i++) { if (cur !== null && cur !== undefined && (this.flags.own ? Object.prototype.hasOwnProperty.call(Object(cur), parts[i]) : parts[i] in Object(cur))) cur = cur[parts[i]]; else { has = false; break; } } }
  if (arguments.length > 1 && has) { var eq = this.flags.deep ? __deepEq(cur, val) : cur === val; this.check(eq, 'expected ' + __insp(o) + ' to have property ' + __insp(name) + ' of ' + __insp(val) + ', but got ' + __insp(cur), 'expected ' + __insp(o) + ' to not have property ' + __insp(name) + ' of ' + __insp(val)); }
  else this.check(has, 'expected ' + __insp(o) + ' to have property ' + __insp(name), 'expected ' + __insp(o) + ' to not have property ' + __insp(name));
  return new Assertion(cur, this.msg);
};
Assertion.prototype.ownProperty = Assertion.prototype.haveOwnProperty = function (n) { this.flags.own = true; return this.property(n); };
Assertion.prototype.keys = Assertion.prototype.key = function () {
  var want = Array.prototype.slice.call(arguments); if (want.length === 1 && Array.isArray(want[0])) want = want[0];
  var have = Object.keys(this.obj || {}), any = this.flags.any;
  var ok = any ? want.some(function (k) { return have.indexOf(k) >= 0; }) : want.every(function (k) { return have.indexOf(k) >= 0; }) && (this.flags.contain || this.flags.include ? true : have.length === want.length);
  return this.check(ok, 'expected ' + __insp(have) + ' to have keys ' + __insp(want), 'expected ' + __insp(have) + ' to not have keys ' + __insp(want));
};
function __lengthOf(self, n) { var l = self.obj == null ? undefined : self.obj.length; return self.check(l === n, 'expected ' + __insp(self.obj) + ' to have length ' + n + ' but got ' + l, 'expected ' + __insp(self.obj) + ' to not have length ' + n); }
Assertion.prototype.lengthOf = function (n) { return __lengthOf(this, n); };
Object.defineProperty(Assertion.prototype, 'length', { get: function () {
  var self = this, f = function (n) { return __lengthOf(self, n); };
  var len = function () { return self.obj == null ? undefined : self.obj.length; };
  f.above = f.gt = f.greaterThan = function (n) { return new Assertion(len(), self.msg).above(n); };
  f.below = f.lt = f.lessThan = function (n) { return new Assertion(len(), self.msg).below(n); };
  f.least = f.gte = function (n) { return new Assertion(len(), self.msg).least(n); };
  f.most = f.lte = function (n) { return new Assertion(len(), self.msg).most(n); };
  f.within = function (a, b) { return new Assertion(len(), self.msg).within(a, b); };
  return f;
} });
Assertion.prototype.match = Assertion.prototype.matches = function (re) { return this.check(re.test(this.obj), 'expected ' + __insp(this.obj) + ' to match ' + re, 'expected ' + __insp(this.obj) + ' not to match ' + re); };
Assertion.prototype.string = function (s) { return this.check(typeof this.obj === 'string' && this.obj.indexOf(s) >= 0, 'expected ' + __insp(this.obj) + ' to contain string ' + __insp(s), 'expected ' + __insp(this.obj) + ' not to contain string ' + __insp(s)); };
Assertion.prototype.oneOf = function (list) { return this.check(list.indexOf(this.obj) >= 0, 'expected ' + __insp(this.obj) + ' to be one of ' + __insp(list), 'expected ' + __insp(this.obj) + ' not to be one of ' + __insp(list)); };
Assertion.prototype.members = function (list) { var o = this.obj, self = this; var ok = Array.isArray(o) && list.every(function (x) { return o.some(function (y) { return self.flags.deep ? __deepEq(x, y) : x === y; }); }) && (this.flags.include || this.flags.contain ? true : o.length === list.length); return this.check(ok, 'expected ' + __insp(o) + ' to have members ' + __insp(list), 'expected ' + __insp(o) + ' not to have members ' + __insp(list)); };
Assertion.prototype.satisfy = function (fn) { return this.check(!!fn(this.obj), 'expected ' + __insp(this.obj) + ' to satisfy the predicate', 'expected ' + __insp(this.obj) + ' not to satisfy the predicate'); };
Assertion.prototype['throw'] = Assertion.prototype.throws = function () { var threw = false; try { this.obj(); } catch (e) { threw = true; } return this.check(threw, 'expected function to throw', 'expected function not to throw'); };
[['ok', function (o) { return !!o; }, 'truthy'], ['true', function (o) { return o === true; }, 'true'], ['false', function (o) { return o === false; }, 'false'], ['null', function (o) { return o === null; }, 'null'], ['undefined', function (o) { return o === undefined; }, 'undefined'], ['NaN', function (o) { return o !== o; }, 'NaN'], ['exist', function (o) { return o !== null && o !== undefined; }, 'exist'], ['empty', function (o) { return o == null ? true : (typeof o === 'object' && !Array.isArray(o) ? Object.keys(o).length === 0 : o.length === 0); }, 'empty']].forEach(function (d) {
  Object.defineProperty(Assertion.prototype, d[0], { get: function () { return this.check(d[1](this.obj), 'expected ' + __insp(this.obj) + ' to be ' + d[2], 'expected ' + __insp(this.obj) + ' not to be ' + d[2]); } });
});
function expect(v, msg) { return new Assertion(v, msg); }
expect.fail = function (m) { throw new AssertionError(m || 'expect.fail()'); };

/* ---------- request / response ---------- */
var __req = C.request || { method: 'GET', url: '', headers: [], body: { mode: 'none', raw: '' }, name: '', id: '' };
var __urlObj = new UrlObj(__req.url), __reqHeaders = new PropList(__req.headers), __bodyRaw0 = __req.body && __req.body.raw || '';
var __request = { name: __req.name, id: __req.id, method: __req.method, headers: __reqHeaders, body: { mode: (__req.body && __req.body.mode) || 'none', raw: __bodyRaw0 } };
Object.defineProperty(__request, 'url', { get: function () { return __urlObj; }, set: function (v) { __urlObj = new UrlObj(typeof v === 'string' ? v : (v && v.raw) || String(v)); __urlObj.query.dirty = false; }, enumerable: true });
__request.addHeader = function (h) { __reqHeaders.add(h); };
__request.removeHeader = function (k) { __reqHeaders.remove(k); };

function __mkResponse(R) {
  var rh = new PropList(R.headers);
  var __ct = function () { return String(rh.get('content-type') || ''); };
  var okRange = function (a, b) { return R.code >= a && R.code < b; };
  var chk = function (ok, msg) { if (!ok) throw new AssertionError(msg); };
  var resp = {
    code: R.code, status: R.status, responseTime: R.responseTime, responseSize: R.size, headers: rh,
    json: function () { try { return JSON.parse(R.body); } catch (e) { throw new Error('Response body is not valid JSON: ' + e.message); } },
    text: function () { return R.body; },
    reason: function () { return R.status; }
  };
  resp.to = {
    have: {
      status: function (v) { if (typeof v === 'number') chk(R.code === v, 'expected response to have status code ' + v + ' but got ' + R.code); else chk(R.status === v, 'expected response to have status reason ' + __insp(v) + ' but got ' + __insp(R.status)); },
      header: function (k, v) { chk(rh.has(k), 'expected response to have header ' + __insp(k)); if (v !== undefined) chk(rh.get(k) === v, 'expected header ' + k + ' to be ' + __insp(v) + ' but got ' + __insp(rh.get(k))); },
      body: function (v) { chk(v === undefined ? R.body.length > 0 : (v instanceof RegExp ? v.test(R.body) : R.body === v), 'expected response body to match'); },
      jsonBody: function (a, b) { var j; try { j = JSON.parse(R.body); } catch (e) { chk(false, 'expected response to have a JSON body'); } if (a === undefined) return; if (typeof a === 'string' && b === undefined) chk(a in j, 'expected JSON body to have key ' + __insp(a)); else if (typeof a === 'string') chk(__deepEq(j[a], b), 'expected JSON body key ' + a + ' to equal ' + __insp(b)); else chk(__deepEq(j, a), 'expected JSON body to equal ' + __insp(a)); }
    },
    be: {}
  };
  [['ok', function () { return R.code === 200; }], ['success', function () { return okRange(200, 300); }], ['redirection', function () { return okRange(300, 400); }], ['clientError', function () { return okRange(400, 500); }], ['serverError', function () { return okRange(500, 600); }], ['error', function () { return okRange(400, 600); }], ['json', function () { return /json/i.test(__ct()); }], ['html', function () { return /html/i.test(__ct()); }], ['text', function () { return /text/i.test(__ct()); }]].forEach(function (d) {
    Object.defineProperty(resp.to.be, d[0], { get: function () { chk(d[1](), 'expected response to be ' + d[0] + ' (status ' + R.code + ')'); return true; } });
  });
  Object.defineProperty(resp.to, 'not', { get: function () { return { have: { status: function (v) { chk(R.code !== v, 'expected response not to have status ' + v); }, header: function (k) { chk(!rh.has(k), 'expected response not to have header ' + __insp(k)); } }, be: { get ok() { chk(R.code !== 200, 'expected response not to be ok'); return true; }, get error() { chk(!okRange(400, 600), 'expected response not to be an error'); return true; } } }; } });
  return resp;
}
var __response = C.response ? __mkResponse(C.response) : undefined;

/* ---------- pm.sendRequest (the only way out of the sandbox; the host performs the request) ---------- */
function __normReq(x) {
  var r = typeof x === 'string' ? { url: x } : (x || {});
  var headers = [];
  var h = r.header || r.headers;
  if (Array.isArray(h)) h.forEach(function (e) { if (e && !e.disabled && e.key) headers.push({ name: String(e.key), value: __replace(String(e.value)) }); });
  else if (h && typeof h === 'object') Object.keys(h).forEach(function (k) { headers.push({ name: k, value: __replace(String(h[k])) }); });
  var hasCT = headers.some(function (e) { return e.name.toLowerCase() === 'content-type'; });
  var b = r.body, text;
  if (typeof b === 'string') text = __replace(b);
  else if (b && b.mode === 'raw') text = __replace(String(b.raw || ''));
  else if (b && b.mode === 'urlencoded') {
    text = (b.urlencoded || []).filter(function (e) { return e && !e.disabled; }).map(function (e) { return encodeURIComponent(e.key) + '=' + encodeURIComponent(__replace(String(e.value))); }).join('&');
    if (!hasCT) headers.push({ name: 'Content-Type', value: 'application/x-www-form-urlencoded' });
  } else if (b && b.mode === 'formdata') throw new Error('pm.sendRequest does not support form-data bodies');
  var url = r.url && r.url.toString ? r.url.toString() : r.url;
  if (!url) throw new Error('pm.sendRequest needs a URL');
  return { url: __replace(String(url)), method: String(r.method || 'GET').toUpperCase(), headers: headers, body: text, timeoutMs: typeof r.timeout === 'number' ? r.timeout : undefined };
}
function __sendRequest(req, cb) {
  var p;
  try {
    if (typeof __hostRequest !== 'function') throw new Error('pm.sendRequest is not available here');
    p = __hostRequest(JSON.stringify(__normReq(req))).then(function (json) { return __mkResponse(JSON.parse(json)); }, function (e) { throw (e instanceof Error ? e : new Error(String(e))); });
  } catch (e) { p = Promise.reject(e); }
  if (typeof cb === 'function') return p.then(function (res) { cb(null, res); return res; }, function (err) { cb(err, undefined); });
  return p;
}

/* ---------- pm.test / pm ---------- */
function __test(name, fn) {
  var rec = { name: String(name), passed: true, error: null, pending: false };
  __tests.push(rec);
  try {
    var r = fn && fn();
    if (r && typeof r.then === 'function') { rec.pending = true; r.then(function () { rec.pending = false; }, function (e) { rec.pending = false; rec.passed = false; rec.error = __errText(e); }); }
  } catch (e) { rec.passed = false; rec.error = __errText(e); }
}
__test.skip = function (name) { __tests.push({ name: String(name), passed: true, error: null, pending: false, skipped: true }); };
__test.index = function () { return __tests.length; };

function __setNext(n) { __nextSet = true; __nextVal = n === undefined ? null : n; }
var pm = {
  environment: ENV, collectionVariables: COL, globals: GLB, variables: VARS, iterationData: ITER,
  request: __request, response: __response,
  test: __test, expect: expect,
  info: { eventName: C.event, iteration: (C.info && C.info.iteration) || 1, iterationCount: (C.info && C.info.iterationCount) || 1, requestName: __req.name, requestId: __req.id },
  cookies: { get: function () { return undefined; }, has: function () { return false; }, toObject: function () { return {}; } },
  sendRequest: __sendRequest,
  setNextRequest: __setNext
};
globalThis.pm = pm;
globalThis.postman = {
  setNextRequest: __setNext,
  setEnvironmentVariable: function (k, v) { ENV.set(k, v); }, getEnvironmentVariable: function (k) { return ENV.get(k); }, clearEnvironmentVariable: function (k) { ENV.unset(k); },
  setGlobalVariable: function (k, v) { GLB.set(k, v); }, getGlobalVariable: function (k) { return GLB.get(k); }, clearGlobalVariable: function (k) { GLB.unset(k); }
};
globalThis.expect = expect;
globalThis.environment = ENV.store;
globalThis.globals = GLB.store;
globalThis.data = ITER.store;
if (C.response) {
  globalThis.responseBody = C.response.body; globalThis.responseCode = { code: C.response.code, name: C.response.status, detail: C.response.status };
  globalThis.responseTime = C.response.responseTime;
}
globalThis.tests = new Proxy({}, { set: function (t, name, v) { __tests.push({ name: String(name), passed: !!v, error: v ? null : 'assertion was false', pending: false }); return true; } });
globalThis.require = function (name) {
  if (name === 'chai') return { expect: expect, assert: undefined };
  if (name === 'lodash' && typeof _ !== 'undefined') return _;
  if (name === 'crypto-js' && typeof CryptoJS !== 'undefined') return CryptoJS;
  if (name === 'moment' && typeof moment !== 'undefined') return moment;
  if (name === 'uuid') return { v4: __DYN['$guid'] };
  throw new Error("Module '" + name + "' is not available in Inspectman scripts. Available: chai, lodash, crypto-js, moment, uuid");
};
globalThis.AssertionError = AssertionError;

function __runBlocks() {
  var chain = Promise.resolve();
  __blocks.forEach(function (b) { chain = chain.then(function () { if (__failed === null) return b(); }).catch(function (e) { if (__failed === null) __failed = __errText(e); }); });
  return chain;
}
function __result() {
  var body = __bodyRaw0;
  return JSON.stringify({
    environment: ENV.store, collectionVariables: COL.store, globals: GLB.store, local: LOCAL.store,
    request: { method: __request.method, url: __urlObj.toString(), headers: __reqHeaders.all(), headersChanged: __reqHeaders.dirty, bodyRaw: __request.body.raw, bodyChanged: __request.body.raw !== body },
    tests: __tests.map(function (t) { return { name: t.name, passed: t.pending ? false : t.passed, error: t.pending ? 'async test did not finish' : t.error, skipped: !!t.skipped }; }),
    logs: __logs, nextSet: __nextSet, next: __nextVal, error: __failed
  });
}
`,o,s,c=`auto`;function l(e){c=e,o=void 0,s=void 0}function u(){try{return typeof WebAssembly<`u`&&new WebAssembly.Module(new Uint8Array([0,97,115,109,1,0,0,0]))instanceof WebAssembly.Module}catch{return!1}}function d(){return o??=(async()=>{let t=await e(()=>import(`./dist-Coo4xl0X.js`).then(e=>e.t),__vite__mapDeps([0,1,2]),import.meta.url);if(c!==`asmjs`&&u())try{let n=await e(()=>import(`./dist-FNpS8Uk5.js`),__vite__mapDeps([3,1,2]),import.meta.url),r=await t.newQuickJSWASMModuleFromVariant(n.default);return s=`wasm`,r}catch(e){if(c===`wasm`)throw e}else if(c===`wasm`)throw Error(`WebAssembly is not allowed in this context`);let n=await e(()=>import(`./dist-B1ogqQiF.js`),__vite__mapDeps([4,1,2]),import.meta.url),r=await t.newQuickJSWASMModuleFromVariant(n.default);return s=`asmjs`,r})(),o.catch(()=>{o=void 0}),o}var f=e=>/out of memory/i.test(e)?`Script ran out of memory`:`Script timed out after ${t.timeoutMs/1e3}s`,p=e=>/interrupted|out of memory/i.test(e??``),m=(e,t)=>({environment:e.environment,collectionVariables:e.collectionVariables,globals:e.globals,local:{},request:{method:e.request.method,url:e.request.url,headers:e.request.headers.map(e=>({...e,disabled:!!e.disabled})),headersChanged:!1,bodyRaw:e.request.body.raw,bodyChanged:!1},tests:[],logs:[],nextSet:!1,next:null,error:t,backend:s});async function h(e,n,i){let c=e.filter(e=>e.trim());if(!c.length)return m(n,``);let l;try{l=await d()}catch(e){let t=e instanceof Error?e.message:String(e);return/content security policy|wasm-eval|unsafe-eval/i.test(t)?m(n,"The script engine is blocked by the Content Security Policy. Run `npm run build` and reload the extension at chrome://extensions so the new manifest is applied."):m(n,`Could not start the script engine: ${t}`)}try{await v(c.join(`
`))}catch(e){return m(n,`Could not load a script library: ${e instanceof Error?e.message:String(e)}`)}let u=l.newContext(),h=!1,g=!0,y=()=>{h=!0,o=void 0},b=[],x=new Set,S=t.timeoutMs,C=1/0,w=e=>{let t=Date.now();C=t+S;try{return e()}finally{S-=Date.now()-t,C=1/0}},T=e=>{C=Date.now()+2e4;try{return e()}finally{C=1/0}};try{u.runtime.setMemoryLimit(s===`asmjs`?Math.min(t.memoryBytes,8388608):t.memoryBytes),u.runtime.setInterruptHandler(()=>Date.now()>C);let e=u.newFunction(`__hostRequest`,e=>{let t=u.newPromise();b.push(t),x.add(t);let n;try{n=JSON.parse(u.getString(e))}catch{n={method:`GET`,url:``,headers:[]}}let r=(e,n)=>{if(x.delete(t),!g)return;let r=u.newString(n);try{e?t.resolve(r):t.reject(r)}finally{r.dispose()}};return i?i.sendRequest(n).then(e=>r(!0,JSON.stringify(e)),e=>r(!1,e instanceof Error?e.message:String(e))):r(!1,`pm.sendRequest is not available here`),t.handle});u.setProp(u.global,`__hostRequest`,e),e.dispose();for(let e of r(c.join(`
`))){let t=T(()=>u.evalCode(_(e),`${e}.js`));if(t.error){let r=u.dump(t.error);return t.error.dispose(),m(n,`Could not load ${e}: ${r.message??`unknown error`}`)}t.value.dispose()}let o=`var __CTX_JSON = ${JSON.stringify(JSON.stringify(n))};\n${a}\n`+c.map(e=>`__blocks.push(async function () {\n${e}\n});`).join(`
`)+`
__runBlocks();`,l=w(()=>u.evalCode(o,`script.js`));if(l.error){let e=u.dump(l.error);return l.error.dispose(),p(e.message)&&y(),m(n,e.message===`interrupted`?f(`interrupted`):`${e.name??`Error`}: ${e.message??`script failed to start`}`)}l.value.dispose();let d=Date.now()+t.wallMs;for(let e=0;e<1e5;e++){let e=w(()=>u.runtime.executePendingJobs());if(e.error){let t=u.dump(e.error);if(e.error.dispose(),p(t.message))return y(),m(n,f(t.message??``));break}if(e.value>0)continue;if(x.size===0)break;let r=d-Date.now();if(r<=0)return y(),m(n,`Script timed out after ${t.wallMs/1e3}s waiting for pm.sendRequest`);let i;await Promise.race([...[...x].map(e=>e.settled),new Promise(e=>{i=setTimeout(e,r)})]),clearTimeout(i)}let h=w(()=>u.evalCode(`__result()`,`result.js`));if(h.error){let e=u.dump(h.error);return h.error.dispose(),p(e.message)&&y(),m(n,e.message===`interrupted`?f(`interrupted`):`Script failed: ${e.message??`unknown error`}`)}let v=u.dump(h.value);h.value.dispose();let S=JSON.parse(v);return S.error&&p(S.error)&&(y(),S.error=f(S.error)),S.backend=s,S}catch(e){let t=e instanceof Error?e.message:String(e);return y(),m(n,/out of memory/i.test(t)?`Script ran out of memory`:`Script engine error: ${t}`)}finally{if(g=!1,!h)try{for(let e of b)try{e.dispose()}catch{}u.dispose()}catch{o=void 0}}}var g=new Map;function _(e){let t=g.get(e);if(t===void 0)throw Error(`library ${e} not preloaded`);return t}async function v(e){for(let t of r(e))g.has(t)||g.set(t,await i(t))}export{h as runScriptsCore,l as setCoreBackend};