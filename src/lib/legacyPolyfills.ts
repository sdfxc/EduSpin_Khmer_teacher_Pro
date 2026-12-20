/**
 * Lightweight compatibility polyfills for older mobile browsers:
 * - iPhone 5 (iOS 10.3)
 * - iPhone 5s / 6 / 6 Plus (iOS 12.5)
 * - iPhone 6s / 7 / 7 Plus (iOS 15.8)
 * - Older Android Chrome / WebView
 *
 * Loaded first in src/main.tsx before React, Firebase, or app modules execute.
 */

(function installLegacyPolyfills() {
  if (typeof window === 'undefined') return;

  var g: any = window;

  // globalThis (Safari < 12.2 / iPhone 5 & 6)
  if (typeof g.globalThis === 'undefined') {
    g.globalThis = g;
  }

  // Object.hasOwn (Safari < 15.4)
  if (typeof (Object as any).hasOwn !== 'function') {
    (Object as any).hasOwn = function hasOwn(obj: any, prop: PropertyKey) {
      if (obj === null || obj === undefined) {
        throw new TypeError('Cannot convert undefined or null to object');
      }
      return Object.prototype.hasOwnProperty.call(Object(obj), prop);
    };
  }

  // Object.fromEntries (Safari < 12.1)
  if (typeof (Object as any).fromEntries !== 'function') {
    (Object as any).fromEntries = function fromEntries(entries: Iterable<[PropertyKey, any]>) {
      var obj: Record<PropertyKey, any> = {};
      if (!entries) return obj;
      var arr = Array.from(entries);
      for (var i = 0; i < arr.length; i++) {
        var pair = arr[i];
        if (pair) {
          obj[pair[0]] = pair[1];
        }
      }
      return obj;
    };
  }

  // Array.prototype.flat (Safari < 12)
  if (typeof (Array.prototype as any).flat !== 'function') {
    (Array.prototype as any).flat = function flat(this: any[], depth?: number) {
      var d = depth === undefined ? 1 : Number(depth);
      if (isNaN(d) || d <= 0) return this.slice();
      var result: any[] = [];
      for (var i = 0; i < this.length; i++) {
        if (!(i in this)) continue;
        var item = this[i];
        if (Array.isArray(item) && d > 0) {
          result = result.concat((item as any).flat(d - 1));
        } else {
          result.push(item);
        }
      }
      return result;
    };
  }

  // Array.prototype.flatMap (Safari < 12)
  if (typeof (Array.prototype as any).flatMap !== 'function') {
    (Array.prototype as any).flatMap = function flatMap(
      this: any[],
      callback: (value: any, index: number, array: any[]) => any,
      thisArg?: any
    ) {
      return (this.map(callback, thisArg) as any).flat(1);
    };
  }

  // Array.prototype.at (Safari < 15.4)
  if (typeof (Array.prototype as any).at !== 'function') {
    (Array.prototype as any).at = function at(this: any[], n: number) {
      var idx = Math.trunc(Number(n)) || 0;
      if (idx < 0) idx += this.length;
      if (idx < 0 || idx >= this.length) return undefined;
      return this[idx];
    };
  }

  // String.prototype.at (Safari < 15.4)
  if (typeof (String.prototype as any).at !== 'function') {
    (String.prototype as any).at = function at(this: string, n: number) {
      var idx = Math.trunc(Number(n)) || 0;
      if (idx < 0) idx += this.length;
      if (idx < 0 || idx >= this.length) return undefined;
      return this.charAt(idx);
    };
  }

  // Array.prototype.findLast (Safari < 15.4)
  if (typeof (Array.prototype as any).findLast !== 'function') {
    (Array.prototype as any).findLast = function findLast(
      this: any[],
      predicate: (value: any, index: number, array: any[]) => boolean,
      thisArg?: any
    ) {
      for (var i = this.length - 1; i >= 0; i--) {
        if (predicate.call(thisArg, this[i], i, this)) {
          return this[i];
        }
      }
      return undefined;
    };
  }

  // Array.prototype.findLastIndex (Safari < 15.4)
  if (typeof (Array.prototype as any).findLastIndex !== 'function') {
    (Array.prototype as any).findLastIndex = function findLastIndex(
      this: any[],
      predicate: (value: any, index: number, array: any[]) => boolean,
      thisArg?: any
    ) {
      for (var i = this.length - 1; i >= 0; i--) {
        if (predicate.call(thisArg, this[i], i, this)) {
          return i;
        }
      }
      return -1;
    };
  }

  // String.prototype.replaceAll (Safari < 13.4)
  if (typeof (String.prototype as any).replaceAll !== 'function') {
    (String.prototype as any).replaceAll = function replaceAll(
      this: string,
      search: string | RegExp,
      replacement: any
    ) {
      if (search instanceof RegExp) {
        if (!search.global) {
          throw new TypeError('replaceAll must be called with a global RegExp');
        }
        return this.replace(search, replacement);
      }
      return this.split(String(search)).join(
        typeof replacement === 'function' ? replacement(search) : String(replacement)
      );
    };
  }

  // Promise.prototype.finally (Safari < 11.1 / iPhone 5)
  if (typeof Promise !== 'undefined' && typeof (Promise.prototype as any).finally !== 'function') {
    (Promise.prototype as any).finally = function finallyPolyfill(this: Promise<any>, onFinally: () => any) {
      var P = this.constructor as PromiseConstructor;
      return this.then(
        function (value: any) {
          return P.resolve(onFinally()).then(function () {
            return value;
          });
        },
        function (reason: any) {
          return P.resolve(onFinally()).then(function () {
            throw reason;
          });
        }
      );
    };
  }

  // Promise.allSettled (Safari < 13 / iPhone 5 & 6)
  if (typeof Promise !== 'undefined' && typeof (Promise as any).allSettled !== 'function') {
    (Promise as any).allSettled = function allSettled(promises: Iterable<any>) {
      var arr = Array.from(promises);
      return Promise.all(
        arr.map(function (p) {
          return Promise.resolve(p).then(
            function (value) {
              return { status: 'fulfilled', value: value };
            },
            function (reason) {
              return { status: 'rejected', reason: reason };
            }
          );
        })
      );
    };
  }

  // queueMicrotask (Safari < 12.1)
  if (typeof g.queueMicrotask !== 'function') {
    g.queueMicrotask = function queueMicrotask(cb: () => void) {
      if (typeof Promise !== 'undefined') {
        Promise.resolve()
          .then(cb)
          .catch(function (err) {
            setTimeout(function () {
              throw err;
            }, 0);
          });
      } else {
        setTimeout(cb, 0);
      }
    };
  }

  // structuredClone (Safari < 15.4)
  if (typeof g.structuredClone !== 'function') {
    g.structuredClone = function structuredClone(value: any) {
      if (value === undefined || value === null || typeof value !== 'object') {
        return value;
      }
      try {
        return JSON.parse(JSON.stringify(value));
      } catch (e) {
        if (Array.isArray(value)) return value.slice();
        var copy: Record<string, any> = {};
        for (var k in value) {
          if (Object.prototype.hasOwnProperty.call(value, k)) {
            copy[k] = value[k];
          }
        }
        return copy;
      }
    };
  }

  // Minimal safe AbortController fallback (iPhone 5 / iOS 10.3 & early iOS 11)
  if (typeof g.AbortController === 'undefined') {
    g.AbortController = function AbortController() {
      var listeners: Array<() => void> = [];
      var signal: any = {
        aborted: false,
        reason: undefined,
        onabort: null,
        addEventListener: function (type: string, fn: () => void) {
          if (type === 'abort' && typeof fn === 'function') listeners.push(fn);
        },
        removeEventListener: function (type: string, fn: () => void) {
          if (type !== 'abort') return;
          listeners = listeners.filter(function (item) {
            return item !== fn;
          });
        },
        dispatchEvent: function () {
          return true;
        },
      };
      this.signal = signal;
      this.abort = function (reason?: any) {
        if (signal.aborted) return;
        signal.aborted = true;
        signal.reason = reason;
        if (typeof signal.onabort === 'function') {
          try {
            signal.onabort();
          } catch (e) {}
        }
        for (var i = 0; i < listeners.length; i++) {
          try {
            listeners[i]();
          } catch (e) {}
        }
      };
    };
  }

  // crypto.randomUUID fallback (Safari < 15.4)
  if (typeof g.crypto !== 'undefined' && typeof g.crypto.randomUUID !== 'function') {
    g.crypto.randomUUID = function randomUUID() {
      var bytes = new Uint8Array(16);
      if (typeof g.crypto.getRandomValues === 'function') {
        g.crypto.getRandomValues(bytes);
      } else {
        for (var i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
      }
      bytes[6] = (bytes[6] & 0x0f) | 0x40;
      bytes[8] = (bytes[8] & 0x3f) | 0x80;
      var hex: string[] = [];
      for (var j = 0; j < 16; j++) {
        hex.push((bytes[j] + 0x100).toString(16).slice(1));
      }
      return (
        hex[0] + hex[1] + hex[2] + hex[3] + '-' +
        hex[4] + hex[5] + '-' +
        hex[6] + hex[7] + '-' +
        hex[8] + hex[9] + '-' +
        hex[10] + hex[11] + hex[12] + hex[13] + hex[14] + hex[15]
      );
    };
  }
})();

export {};
