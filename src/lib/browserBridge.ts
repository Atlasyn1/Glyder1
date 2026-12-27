export interface InspectedElementInfo {
  selector: string;
  tag: string;
  id: string;
  className: string;
  breadcrumb: string[];
  textPreview: string;
  attributes: Array<{ name: string; value: string }>;
  styles: Record<string, string>;
  rect: { width: number; height: number; top: number; left: number };
}

export interface DomTreeNode {
  tag: string;
  id: string;
  className: string;
  selector: string;
  textSnippet: string;
  children: DomTreeNode[];
}

export interface StorageSnapshot {
  localStorage: Array<{ key: string; value: string }>;
  sessionStorage: Array<{ key: string; value: string }>;
  cookies: string;
  title: string;
  url: string;
  viewport: string;
}

export function buildBrowserBridgeScript(): string {
  return `<script>
    (function () {
      function send(payload) {
        try { window.parent.postMessage(Object.assign({ __chordcode: true }, payload), '*'); } catch (e) {}
      }

      function serializeValue(val, depth) {
        depth = depth || 0;
        if (val === undefined) return { text: 'undefined', type: 'undefined', expandable: false };
        if (val === null) return { text: 'null', type: 'null', expandable: false };
        if (typeof val === 'string') return { text: depth === 0 ? val : JSON.stringify(val), type: 'string', expandable: false };
        if (typeof val === 'number' || typeof val === 'boolean' || typeof val === 'bigint') return { text: String(val), type: typeof val, expandable: false };
        if (typeof val === 'function') return { text: 'ƒ ' + (val.name || 'anonymous') + '()', type: 'function', expandable: false };
        if (val instanceof Error) return { text: (val.stack || val.name + ': ' + val.message), type: 'error', expandable: false };
        if (val instanceof Element) {
          var idPart = val.id ? '#' + val.id : '';
          var clsPart = typeof val.className === 'string' && val.className.trim()
            ? '.' + val.className.trim().split(/\\s+/).slice(0, 3).join('.')
            : '';
          return { text: '<' + val.tagName.toLowerCase() + idPart + clsPart + '>', type: 'element', expandable: false };
        }
        try {
          var seen = [];
          var json = JSON.stringify(val, function (_k, v) {
            if (v instanceof Element) return '<' + v.tagName.toLowerCase() + (v.id ? '#' + v.id : '') + '>';
            if (typeof v === 'object' && v !== null) {
              if (seen.indexOf(v) !== -1) return '[Circular]';
              seen.push(v);
            }
            return v;
          }, 2);
          return { text: json || String(val), type: Array.isArray(val) ? 'array' : 'object', expandable: (json && json.length > 48) };
        } catch (e) {
          return { text: String(val), type: 'object', expandable: false };
        }
      }

      // Console capture
      ['log', 'info', 'warn', 'error'].forEach(function (lvl) {
        var orig = console[lvl];
        console[lvl] = function () {
          var parts = Array.prototype.slice.call(arguments).map(function (a) {
            return serializeValue(a, 0).text;
          });
          send({ type: 'console', level: lvl, text: parts.join(' '), origin: 'app' });
          if (orig) orig.apply(console, arguments);
        };
      });
      var origTable = console.table;
      console.table = function (data) {
        try { send({ type: 'console', level: 'info', text: JSON.stringify(data, null, 2), origin: 'app' }); } catch (e) {}
        if (origTable) origTable.apply(console, arguments);
      };
      var origClear = console.clear;
      console.clear = function () {
        send({ type: 'consoleClear' });
        if (origClear) origClear.apply(console, arguments);
      };

      window.addEventListener('error', function (e) {
        send({ type: 'console', level: 'error', text: (e.message || 'Script error') + (e.lineno ? ' (' + (e.filename || 'app.js') + ':' + e.lineno + ')' : ''), origin: 'app' });
      });
      window.addEventListener('unhandledrejection', function (e) {
        var reason = e.reason ? (e.reason.message || String(e.reason)) : 'Unhandled promise rejection';
        send({ type: 'console', level: 'error', text: 'Unhandled Rejection: ' + reason, origin: 'app' });
      });

      // Network capture (fetch + XMLHttpRequest)
      if (window.fetch) {
        var origFetch = window.fetch.bind(window);
        window.fetch = function (input, init) {
          var start = performance.now();
          var url = typeof input === 'string' ? input : (input && input.url) || '';
          var method = (init && init.method) || (input && input.method) || 'GET';
          return origFetch(input, init).then(function (resp) {
            var dur = performance.now() - start;
            try {
              resp.clone().text().then(function (txt) {
                send({ type: 'network', method: method, url: url, status: resp.status, statusText: resp.statusText, durationMs: dur, sizeBytes: txt.length, bodyPreview: txt.slice(0, 4000) });
              }).catch(function () {
                send({ type: 'network', method: method, url: url, status: resp.status, statusText: resp.statusText, durationMs: dur, sizeBytes: 0, bodyPreview: '' });
              });
            } catch (e) {}
            return resp;
          }).catch(function (err) {
            send({ type: 'network', method: method, url: url, status: 0, statusText: String(err && err.message || 'Network Error'), durationMs: performance.now() - start, sizeBytes: 0, bodyPreview: String(err && err.message || err) });
            throw err;
          });
        };
      }
      if (window.XMLHttpRequest) {
        var origOpen = XMLHttpRequest.prototype.open;
        var origSend = XMLHttpRequest.prototype.send;
        XMLHttpRequest.prototype.open = function (method, url) {
          this.__gm = method || 'GET';
          this.__gu = String(url || '');
          return origOpen.apply(this, arguments);
        };
        XMLHttpRequest.prototype.send = function () {
          var self = this;
          var start = performance.now();
          this.addEventListener('loadend', function () {
            var txt = '';
            try { txt = typeof self.responseText === 'string' ? self.responseText : ''; } catch (e) {}
            send({ type: 'network', method: self.__gm || 'GET', url: self.__gu || '', status: self.status, statusText: self.statusText || '', durationMs: performance.now() - start, sizeBytes: txt.length, bodyPreview: txt.slice(0, 4000) });
          });
          return origSend.apply(this, arguments);
        };
      }

      // Unique CSS selector builder
      function getSelector(el) {
        if (!el || !(el instanceof Element)) return '';
        if (el.id) return '#' + el.id;
        var parts = [];
        var cur = el;
        while (cur && cur.nodeType === 1 && cur !== document.documentElement) {
          var tag = cur.tagName.toLowerCase();
          if (cur.id) { parts.unshift('#' + cur.id); break; }
          var idx = 1;
          var sib = cur.previousElementSibling;
          while (sib) { if (sib.tagName === cur.tagName) idx++; sib = sib.previousElementSibling; }
          parts.unshift(tag + (cur.parentElement && cur.parentElement.querySelectorAll(':scope > ' + tag).length > 1 ? ':nth-of-type(' + idx + ')' : ''));
          cur = cur.parentElement;
        }
        return parts.join(' > ') || el.tagName.toLowerCase();
      }

      function describeElement(el) {
        var cs = window.getComputedStyle(el);
        var styleKeys = [
          'display', 'position', 'width', 'height',
          'color', 'background-color', 'font-size', 'font-weight',
          'padding', 'margin', 'border', 'border-radius',
          'flex-direction', 'justify-content', 'align-items', 'gap'
        ];
        var styles = {};
        styleKeys.forEach(function (k) { styles[k] = cs.getPropertyValue(k); });
        var attrs = [];
        for (var i = 0; i < el.attributes.length; i++) {
          attrs.push({ name: el.attributes[i].name, value: el.attributes[i].value });
        }
        var bc = [];
        var cur = el;
        while (cur && cur.nodeType === 1 && cur !== document.documentElement.parentNode) {
          var label = cur.tagName.toLowerCase() + (cur.id ? '#' + cur.id : '') + (typeof cur.className === 'string' && cur.className.trim() ? '.' + cur.className.trim().split(/\\s+/).slice(0, 2).join('.') : '');
          bc.unshift(label);
          cur = cur.parentElement;
        }
        var r = el.getBoundingClientRect();
        return {
          selector: getSelector(el),
          tag: el.tagName.toLowerCase(),
          id: el.id || '',
          className: typeof el.className === 'string' ? el.className : '',
          breadcrumb: bc,
          textPreview: (el.childNodes.length === 1 && el.childNodes[0].nodeType === 3) ? String(el.textContent || '') : '',
          attributes: attrs,
          styles: styles,
          rect: { width: Math.round(r.width), height: Math.round(r.height), top: Math.round(r.top), left: Math.round(r.left) },
        };
      }

      function walkDom(el, depth) {
        if (!el || depth > 5) return null;
        var children = [];
        for (var i = 0; i < el.children.length && i < 40; i++) {
          var ch = el.children[i];
          if (ch.id === '__glyder_inspect_box' || ch.id === '__glyder_inspect_tip' || ch.tagName === 'SCRIPT' && ch.textContent && ch.textContent.indexOf('__chordcode') !== -1) continue;
          var node = walkDom(ch, depth + 1);
          if (node) children.push(node);
        }
        var textSnippet = '';
        if (el.children.length === 0 && el.textContent) {
          textSnippet = el.textContent.trim().slice(0, 40);
        }
        return {
          tag: el.tagName.toLowerCase(),
          id: el.id || '',
          className: typeof el.className === 'string' ? el.className : '',
          selector: getSelector(el),
          textSnippet: textSnippet,
          children: children,
        };
      }

      // Chrome-style Inspect overlay box
      var inspecting = false;
      var box = null;
      var tip = null;

      function ensureOverlay() {
        if (!box) {
          box = document.createElement('div');
          box.id = '__glyder_inspect_box';
          box.style.cssText = 'position:fixed;pointer-events:none;z-index:2147483646;border:2px solid #0f766e;background:rgba(20,184,166,0.18);box-sizing:border-box;display:none;border-radius:2px;';
          document.body.appendChild(box);
        }
        if (!tip) {
          tip = document.createElement('div');
          tip.id = '__glyder_inspect_tip';
          tip.style.cssText = 'position:fixed;pointer-events:none;z-index:2147483647;background:#0b1412;color:#5eead4;font:11px/1.3 ui-monospace,SFMono-Regular,monospace;padding:2px 6px;border-radius:3px;border:1px solid #14b8a6;display:none;white-space:nowrap;';
          document.body.appendChild(tip);
        }
      }

      function highlightEl(el) {
        if (!el || !document.body) return;
        ensureOverlay();
        var r = el.getBoundingClientRect();
        box.style.left = r.left + 'px';
        box.style.top = r.top + 'px';
        box.style.width = r.width + 'px';
        box.style.height = r.height + 'px';
        box.style.display = 'block';
        var label = el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\\s+/)[0] : '') + '  ' + Math.round(r.width) + '×' + Math.round(r.height);
        tip.textContent = label;
        tip.style.left = Math.max(4, Math.min(window.innerWidth - 180, r.left)) + 'px';
        tip.style.top = (r.top > 26 ? r.top - 24 : r.bottom + 4) + 'px';
        tip.style.display = 'block';
      }

      function hideOverlay() {
        if (box) box.style.display = 'none';
        if (tip) tip.style.display = 'none';
      }

      function onInspectMove(e) {
        if (!inspecting) return;
        var el = document.elementFromPoint(e.clientX, e.clientY);
        if (el && el !== box && el !== tip) highlightEl(el);
      }

      function onInspectClick(e) {
        if (!inspecting) return;
        e.preventDefault();
        e.stopPropagation();
        var el = document.elementFromPoint(e.clientX, e.clientY);
        inspecting = false;
        document.body.style.cursor = '';
        hideOverlay();
        if (el && el !== box && el !== tip) {
          window.$0 = el;
          send({ type: 'elementSelected', element: describeElement(el) });
          send({ type: 'domTree', tree: walkDom(document.body, 0) });
        }
      }

      document.addEventListener('mousemove', onInspectMove, true);
      document.addEventListener('click', onInspectClick, true);

      function getStorageSnapshot() {
        var ls = [], ss = [];
        try { for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); ls.push({ key: k, value: String(localStorage.getItem(k)) }); } } catch (e) {}
        try { for (var j = 0; j < sessionStorage.length; j++) { var k2 = sessionStorage.key(j); ss.push({ key: k2, value: String(sessionStorage.getItem(k2)) }); } } catch (e) {}
        var ck = '';
        try { ck = document.cookie || ''; } catch (e) {}
        return { localStorage: ls, sessionStorage: ss, cookies: ck, title: document.title || '', url: String(location.href || ''), viewport: window.innerWidth + '×' + window.innerHeight };
      }

      // Chrome DevTools REPL & Inspector message listener (persistent global scope!)
      window.$_ = undefined;
      window.__glyderUserVars = [];

      function installDevToolsHelpers() {
        if (typeof window.$ !== 'function') {
          window.$ = function (sel, root) { return (root || document).querySelector(sel); };
        }
        if (typeof window.$$ !== 'function') {
          window.$$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
        }
        window.dir = function (obj) { console.log(obj); return undefined; };
        window.keys = function (obj) { return obj && typeof obj === 'object' ? Object.keys(obj) : []; };
        window.values = function (obj) { return obj && typeof obj === 'object' ? Object.values(obj) : []; };
        window.clear = function () { send({ type: 'consoleClear' }); return undefined; };
        window.copy = function (v) {
          send({ type: 'copyToClipboard', text: serializeValue(v, 0).text });
          return 'Copied to clipboard';
        };
      }

      function trackUserVar(name) {
        if (name && window.__glyderUserVars.indexOf(name) === -1) {
          window.__glyderUserVars.push(name);
          if (window.__glyderUserVars.length > 80) window.__glyderUserVars.shift();
        }
      }

      function rewriteTopLevelDecls(src) {
        // Track brace depth (ignoring strings/comments) and only rewrite top-level decls (depth === 0)
        var lines = src.split('\\n');
        var depth = 0;
        var out = [];
        for (var li = 0; li < lines.length; li++) {
          var line = lines[li];
          if (depth === 0) {
            var mVar = line.match(/^(\\s*)(?:var|let|const)\\s+([a-zA-Z_$][\\w$]*)\\s*=/);
            var mBare = line.match(/^(\\s*)(?:var|let)\\s+([a-zA-Z_$][\\w$]*)\\s*;?\\s*$/);
            var mFn = line.match(/^(\\s*)(async\\s+)?function\\s+([a-zA-Z_$][\\w$]*)\\s*\\(/);
            var mCls = line.match(/^(\\s*)class\\s+([a-zA-Z_$][\\w$]*)/);
            if (mVar) {
              trackUserVar(mVar[2]);
              line = line.replace(/^(\\s*)(?:var|let|const)\\s+([a-zA-Z_$][\\w$]*)\\s*=/, '$1globalThis.$2 =');
            } else if (mBare) {
              trackUserVar(mBare[2]);
              line = mBare[1] + 'if (!("' + mBare[2] + '" in globalThis)) globalThis.' + mBare[2] + ' = undefined;';
            } else if (mFn) {
              trackUserVar(mFn[3]);
              line = line.replace(/^(\\s*)(async\\s+)?function\\s+([a-zA-Z_$][\\w$]*)\\s*\\(/, '$1globalThis.$3 = $2function $3(');
            } else if (mCls) {
              trackUserVar(mCls[2]);
              line = line.replace(/^(\\s*)class\\s+([a-zA-Z_$][\\w$]*)/, '$1globalThis.$2 = class $2');
            }
          }
          // Update brace depth conservatively (skipping single/double quoted literals)
          var inStr = null;
          for (var ci = 0; ci < line.length; ci++) {
            var ch = line[ci];
            var next = line[ci + 1];
            if (inStr) {
              if (ch === '\\\\') { ci++; continue; }
              if (ch === inStr) inStr = null;
              continue;
            }
            if (ch === '/' && next === '/') break;
            if (ch === '"' || ch === "'" || ch === '\`') { inStr = ch; continue; }
            if (ch === '{') depth++;
            else if (ch === '}' && depth > 0) depth--;
          }
          out.push(line);
        }
        return out.join('\\n');
      }

      function evalInGlobalScope(rawCode) {
        var trimmed = rawCode.trim();
        var rewritten = rewriteTopLevelDecls(rawCode);
        var usesAwait = /\\bawait\\b/.test(trimmed) && !/^\\s*(?:async\\s+)?function\\b/.test(trimmed);
        var indirectEval = eval;

        if (usesAwait) {
          // Top-level await support like Chrome DevTools
          var asyncBody = rewritten;
          if (!/\\breturn\\b/.test(trimmed) && trimmed.indexOf(';') === -1 && trimmed.indexOf('\\n') === -1) {
            asyncBody = 'return (' + rewritten + ');';
          }
          return indirectEval('(async function () {\\n' + asyncBody + '\\n})()');
        }

        // Plain object literal like { a: 1, b: 2 } should evaluate as object, not block
        if (/^\\{[\\s\\S]*\\}$/.test(trimmed) && !trimmed.includes(';') && trimmed.includes(':')) {
          return indirectEval('(' + rewritten + ')');
        }

        // Try expression first only if it doesn't start with a statement keyword
        var isStatement = /^(?:var|let|const|if|for|while|do|switch|try|class|function|async\\s+function|return|throw|globalThis\\.)\\b/.test(trimmed);
        if (!isStatement && trimmed.indexOf(';') === -1 && trimmed.indexOf('\\n') === -1) {
          try {
            return indirectEval('(' + rewritten + ')');
          } catch (_exprErr) {
            // Fall through to statement eval
          }
        }
        return indirectEval(rewritten);
      }

      installDevToolsHelpers();
      window.addEventListener('message', function (ev) {
        var d = ev.data;
        if (!d) return;

        if (d.__glyder_eval) {
          installDevToolsHelpers();
          var code = String(d.code || '');
          try {
            var res = evalInGlobalScope(code);
            if (res && typeof res.then === 'function') {
              res.then(function (resolved) {
                window.$_ = resolved;
                var serOk = serializeValue(resolved, 0);
                send({ type: 'evalResult', id: d.id, ok: true, text: serOk.text, valueType: serOk.type, expandable: serOk.expandable, vars: window.__glyderUserVars });
              }).catch(function (asyncErr) {
                send({ type: 'evalResult', id: d.id, ok: false, text: asyncErr && asyncErr.stack ? asyncErr.stack : String(asyncErr), valueType: 'error', expandable: false, vars: window.__glyderUserVars });
              });
              return;
            }
            window.$_ = res;
            var ser = serializeValue(res, 0);
            send({ type: 'evalResult', id: d.id, ok: true, text: ser.text, valueType: ser.type, expandable: ser.expandable, vars: window.__glyderUserVars });
          } catch (err) {
            send({ type: 'evalResult', id: d.id, ok: false, text: err && err.stack ? err.stack : String(err), valueType: 'error', expandable: false, vars: window.__glyderUserVars });
          }
          return;
        }

        if (d.__glyder_inspect !== undefined) {
          inspecting = Boolean(d.__glyder_inspect);
          if (document.body) document.body.style.cursor = inspecting ? 'crosshair' : '';
          if (!inspecting) hideOverlay();
          return;
        }

        if (d.__glyder_getDom) {
          send({ type: 'domTree', tree: walkDom(document.body, 0) });
          return;
        }

        if (d.__glyder_selectElement) {
          try {
            var target = document.querySelector(d.selector);
            if (target) {
              window.$0 = target;
              if (d.highlight) {
                highlightEl(target);
                setTimeout(hideOverlay, 1200);
              }
              if (d.scroll) target.scrollIntoView({ behavior: 'smooth', block: 'center' });
              send({ type: 'elementSelected', element: describeElement(target) });
            }
          } catch (e) {}
          return;
        }

        if (d.__glyder_editElement) {
          try {
            var elEdit = document.querySelector(d.selector);
            if (elEdit) {
              if (d.styleProp) elEdit.style.setProperty(d.styleProp, d.styleValue);
              if (typeof d.text === 'string') elEdit.textContent = d.text;
              if (typeof d.className === 'string') elEdit.className = d.className;
              if (d.remove) {
                elEdit.remove();
                send({ type: 'domTree', tree: walkDom(document.body, 0) });
                send({ type: 'elementSelected', element: null });
                return;
              }
              send({ type: 'elementSelected', element: describeElement(elEdit) });
            }
          } catch (e) {}
          return;
        }

        if (d.__glyder_getStorage) {
          send({ type: 'storageSnapshot', storage: getStorageSnapshot() });
          return;
        }
        if (d.__glyder_setStorage) {
          try {
            var store = d.area === 'session' ? sessionStorage : localStorage;
            store.setItem(d.key, d.value);
          } catch (e) {}
          send({ type: 'storageSnapshot', storage: getStorageSnapshot() });
          return;
        }
        if (d.__glyder_delStorage) {
          try {
            var store2 = d.area === 'session' ? sessionStorage : localStorage;
            store2.removeItem(d.key);
          } catch (e) {}
          send({ type: 'storageSnapshot', storage: getStorageSnapshot() });
          return;
        }
        if (d.__glyder_clearStorage) {
          try {
            var store3 = d.area === 'session' ? sessionStorage : localStorage;
            store3.clear();
          } catch (e) {}
          send({ type: 'storageSnapshot', storage: getStorageSnapshot() });
          return;
        }
      });
    })();
  </script>`;
}
