import { createHash, createHmac } from 'node:crypto';
import { getQuickJS } from 'quickjs-emscripten';
import type { RunResult } from '../../contracts/index.js';

type AssertionResult = RunResult['assertions'][number];
type ConsoleEntry = RunResult['consoleOutput'][number];

export interface ScriptExecutionInput {
  phase: 'preRequest' | 'postResponse';
  code: string;
  approved: boolean;
  requestContext: {
    name?: string;
    url: string;
    method: string;
    headers: Array<{ key: string; value: string }>;
  };
  responseContext?: {
    code: number;
    status: string;
    responseTime?: number;
    headers: Array<{ name: string; value: string }>;
    cookies?: Array<{ name: string; value: string }>;
    bodyText: string | null;
  };
  variables: Record<string, string>;
  sendRequest?: (req: {
    url: string;
    method?: string;
    headers?: Record<string, string>;
    body?: string;
  }) => Promise<{
    code: number;
    status: string;
    headers: Array<{ key: string; value: string }>;
    bodyText: string;
  }>;
  timeoutMs?: number;
  memoryLimitBytes?: number;
}

export interface ScriptExecutionOutput {
  assertions: AssertionResult[];
  consoleOutput: ConsoleEntry[];
  updatedVariables: Record<string, string>;
  collectionUpdates?: Record<string, string>;
  globalUpdates?: Record<string, string>;
  environmentUnsets?: string[];
  collectionUnsets?: string[];
  globalUnsets?: string[];
  nextRequest?: string | null;
  headerMutations?: Array<{ action: 'add' | 'upsert' | 'remove'; key: string; value?: string }>;
  visualizer?: { template: string; data?: unknown };
  error: string | null;
}

const DEFAULT_SCRIPT_TIMEOUT_MS = 500;
const DEFAULT_MEMORY_LIMIT_BYTES = 16 * 1024 * 1024;

const PM_BOOTSTRAP = `
const __assertions = [];
const __logs = [];
const __envUpdates = {};
const __colUpdates = {};
const __globalUpdates = {};
const __envUnsets = [];
const __colUnsets = [];
const __globalUnsets = [];
let __visualizer = null;
let __nextRequest = undefined;
const __headerMutations = [];
const __pendingRequests = [];
const __requestCallbacks = {};

const _ = {
  get(obj, path, defaultVal) {
    const parts = Array.isArray(path) ? path : String(path).split('.');
    let cur = obj;
    for (const p of parts) {
      if (cur == null || typeof cur !== 'object') return defaultVal;
      cur = cur[p];
    }
    return cur === undefined ? defaultVal : cur;
  },
  isEmpty(val) {
    if (val == null) return true;
    if (typeof val === 'string' || Array.isArray(val)) return val.length === 0;
    if (typeof val === 'object') return Object.keys(val).length === 0;
    return false;
  },
  isEqual: __deepEqual,
  uniq(arr) { return Array.isArray(arr) ? Array.from(new Set(arr)) : []; },
  pick(obj, keys) {
    const out = {};
    for (const k of keys || []) if (obj && Object.prototype.hasOwnProperty.call(obj, k)) out[k] = obj[k];
    return out;
  },
  omit(obj, keys) {
    const drop = new Set(keys || []);
    const out = {};
    for (const k of Object.keys(obj || {})) if (!drop.has(k)) out[k] = obj[k];
    return out;
  },
  cloneDeep(val) { return val === undefined ? undefined : JSON.parse(JSON.stringify(val)); },
};

const tv4 = {
  validate(data, schema) {
    if (!schema || typeof schema !== 'object') return true;
    if (schema.type) {
      const actual = Array.isArray(data) ? 'array' : data === null ? 'null' : typeof data;
      if (schema.type === 'integer') {
        if (typeof data !== 'number' || !Number.isInteger(data)) return false;
      } else if (actual !== schema.type) {
        return false;
      }
    }
    if (Array.isArray(schema.required) && data && typeof data === 'object') {
      for (const reqKey of schema.required) {
        if (!Object.prototype.hasOwnProperty.call(data, reqKey)) return false;
      }
    }
    if (schema.properties && data && typeof data === 'object' && !Array.isArray(data)) {
      for (const [k, subSchema] of Object.entries(schema.properties)) {
        if (Object.prototype.hasOwnProperty.call(data, k) && !tv4.validate(data[k], subSchema)) {
          return false;
        }
      }
    }
    if (schema.items && Array.isArray(data)) {
      for (const item of data) {
        if (!tv4.validate(item, schema.items)) return false;
      }
    }
    return true;
  },
};

const CryptoJS = {
  enc: {
    Utf8: {
      parse(s) { return { __raw: String(s ?? '') }; },
      stringify(w) { return w && w.__raw !== undefined ? String(w.__raw) : String(w ?? ''); },
    },
    Base64: {
      stringify(w) { return __hostCrypto('b64enc', w && w.__raw !== undefined ? w.__raw : String(w ?? ''), ''); },
      parse(s) { return { __raw: __hostCrypto('b64dec', String(s ?? ''), '') }; },
    },
    Hex: {
      stringify(w) { return __hostCrypto('hexEnc', w && w.__raw !== undefined ? w.__raw : String(w ?? ''), ''); },
    },
  },
  SHA256(s) {
    const hex = __hostCrypto('sha256', String(s ?? ''), '');
    return { toString() { return hex; } };
  },
  MD5(s) {
    const hex = __hostCrypto('md5', String(s ?? ''), '');
    return { toString() { return hex; } };
  },
  HmacSHA256(msg, key) {
    const hex = __hostCrypto('hmacSha256', String(msg ?? ''), String(key ?? ''));
    return { toString() { return hex; } };
  },
};

function __deepEqual(a, b) {
  if (Object.is(a, b)) return true;
  if (typeof a !== typeof b || a === null || b === null || typeof a !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  return keysA.every((k) => Object.prototype.hasOwnProperty.call(b, k) && __deepEqual(a[k], b[k]));
}

function __makeExpect(actual, negated = false) {
  const assertCond = (cond, msg) => {
    const pass = negated ? !cond : Boolean(cond);
    if (!pass) throw new Error(negated ? 'Expected not: ' + msg : msg);
  };
  const api = {
    get to() { return api; },
    get be() { return api; },
    get have() { return api; },
    get and() { return api; },
    get not() { return __makeExpect(actual, !negated); },
    equal(expected) {
      assertCond(Object.is(actual, expected), 'Expected ' + JSON.stringify(actual) + ' to equal ' + JSON.stringify(expected));
      return api;
    },
    eql(expected) {
      assertCond(__deepEqual(actual, expected), 'Expected ' + JSON.stringify(actual) + ' to deep equal ' + JSON.stringify(expected));
      return api;
    },
    a(typeName) {
      const actualType = Array.isArray(actual) ? 'array' : actual === null ? 'null' : typeof actual;
      assertCond(actualType === typeName, 'Expected ' + actualType + ' to be a ' + typeName);
      return api;
    },
    an(typeName) {
      const actualType = Array.isArray(actual) ? 'array' : actual === null ? 'null' : typeof actual;
      assertCond(actualType === typeName, 'Expected ' + actualType + ' to be an ' + typeName);
      return api;
    },
    get empty() {
      const isEmpty = actual === null || actual === undefined
        ? true
        : typeof actual === 'string' || Array.isArray(actual)
          ? actual.length === 0
          : typeof actual === 'object'
            ? Object.keys(actual).length === 0
            : false;
      assertCond(isEmpty, 'Expected ' + JSON.stringify(actual) + ' to be empty');
      return api;
    },
    lengthOf(n) {
      const len = actual && typeof actual.length === 'number' ? actual.length : -1;
      assertCond(len === n, 'Expected length ' + len + ' to equal ' + n);
      return api;
    },
    at: {
      least(n) {
        assertCond(typeof actual === 'number' && actual >= n, 'Expected ' + actual + ' >= ' + n);
        return api;
      },
      most(n) {
        assertCond(typeof actual === 'number' && actual <= n, 'Expected ' + actual + ' <= ' + n);
        return api;
      },
    },
    include(item) {
      const ok = typeof actual === 'string'
        ? actual.includes(String(item))
        : Array.isArray(actual)
          ? actual.includes(item)
          : false;
      assertCond(ok, 'Expected value to include ' + JSON.stringify(item));
      return api;
    },
    property(key, val) {
      const has = actual !== null && typeof actual === 'object' && Object.prototype.hasOwnProperty.call(actual, key);
      assertCond(has, 'Expected object to have property ' + String(key));
      if (arguments.length > 1) {
        assertCond(__deepEqual(actual[key], val), 'Expected property ' + String(key) + ' to equal ' + JSON.stringify(val));
      }
      return api;
    },
    above(n) { assertCond(typeof actual === 'number' && actual > n, 'Expected ' + actual + ' > ' + n); return api; },
    below(n) { assertCond(typeof actual === 'number' && actual < n, 'Expected ' + actual + ' < ' + n); return api; },
    get true() { assertCond(actual === true, 'Expected ' + JSON.stringify(actual) + ' to be true'); return api; },
    get false() { assertCond(actual === false, 'Expected ' + JSON.stringify(actual) + ' to be false'); return api; },
    get null() { assertCond(actual === null, 'Expected ' + JSON.stringify(actual) + ' to be null'); return api; },
    get undefined() { assertCond(actual === undefined, 'Expected value to be undefined'); return api; },
  };
  return api;
}

const console = {
  log(...args) { __logs.push({ level: 'log', message: args.map((x) => typeof x === 'string' ? x : JSON.stringify(x)).join(' ') }); },
  warn(...args) { __logs.push({ level: 'warn', message: args.map((x) => typeof x === 'string' ? x : JSON.stringify(x)).join(' ') }); },
  error(...args) { __logs.push({ level: 'error', message: args.map((x) => typeof x === 'string' ? x : JSON.stringify(x)).join(' ') }); },
};

const pm = {
  test(name, fn) {
    const start = Date.now();
    try {
      fn();
      __assertions.push({ id: 'assert-' + __assertions.length, name: String(name), passed: true, durationMs: Date.now() - start });
    } catch (e) {
      __assertions.push({ id: 'assert-' + __assertions.length, name: String(name), passed: false, durationMs: Date.now() - start, error: e && e.message ? String(e.message) : String(e) });
    }
  },
  expect(actual) { return __makeExpect(actual, false); },
  environment: {
    get(key) { return Object.prototype.hasOwnProperty.call(__vars, key) ? __vars[key] : undefined; },
    set(key, val) { __vars[key] = String(val); __envUpdates[key] = String(val); },
    unset(key) { delete __vars[key]; delete __envUpdates[key]; if (!__envUnsets.includes(key)) __envUnsets.push(key); },
  },
  collectionVariables: {
    get(key) { return Object.prototype.hasOwnProperty.call(__vars, key) ? __vars[key] : undefined; },
    set(key, val) { __vars[key] = String(val); __colUpdates[key] = String(val); },
    unset(key) { delete __vars[key]; delete __colUpdates[key]; if (!__colUnsets.includes(key)) __colUnsets.push(key); },
  },
  globals: {
    get(key) { return Object.prototype.hasOwnProperty.call(__vars, key) ? __vars[key] : undefined; },
    set(key, val) { __vars[key] = String(val); __globalUpdates[key] = String(val); },
    unset(key) { delete __vars[key]; delete __globalUpdates[key]; if (!__globalUnsets.includes(key)) __globalUnsets.push(key); },
  },
  variables: {
    get(key) { return Object.prototype.hasOwnProperty.call(__vars, key) ? __vars[key] : undefined; },
    set(key, val) { __vars[key] = String(val); __envUpdates[key] = String(val); },
    unset(key) { delete __vars[key]; delete __envUpdates[key]; if (!__envUnsets.includes(key)) __envUnsets.push(key); },
  },
  request: {
    ...__request,
    headers: {
      add(h) {
        if (h && h.key) __headerMutations.push({ action: 'add', key: String(h.key), value: String(h.value || '') });
      },
      upsert(h) {
        if (h && h.key) __headerMutations.push({ action: 'upsert', key: String(h.key), value: String(h.value || '') });
      },
      remove(k) {
        __headerMutations.push({ action: 'remove', key: String(k) });
      },
      all() { return __request.headers || []; },
    },
  },
  cookies: {
    get(name) {
      const list = (__response && __response.cookies) || [];
      const found = list.find((c) => c.name === name);
      return found ? found.value : undefined;
    },
    has(name) {
      const list = (__response && __response.cookies) || [];
      return list.some((c) => c.name === name);
    },
    toObject() {
      const out = {};
      for (const c of (__response && __response.cookies) || []) out[c.name] = c.value;
      return out;
    },
  },
  execution: {
    setNextRequest(target) {
      __nextRequest = target === null ? null : String(target);
    },
  },
  info: {
    requestName: __request.name || '',
    eventName: __phase,
  },
  visualizer: {
    set(template, data) {
      __visualizer = { template: String(template || ''), data: data ?? {} };
    },
  },
  sendRequest(reqOrUrl, cb) {
    const id = __pendingRequests.length;
    const reqObj = typeof reqOrUrl === 'string'
      ? { url: reqOrUrl, method: 'GET' }
      : (reqOrUrl && typeof reqOrUrl === 'object' ? reqOrUrl : { url: '', method: 'GET' });
    __pendingRequests.push({ id, req: reqObj });
    if (typeof cb === 'function') __requestCallbacks[id] = cb;
  },
  response: __response ? {
    code: __response.code,
    status: __response.status,
    responseTime: __response.responseTime || 0,
    headers: __response.headers,
    text() { return __response.bodyText || ''; },
    json() { return JSON.parse(__response.bodyText || 'null'); },
    to: {
      have: {
        status(expected) {
          if (typeof expected === 'number') {
            if (__response.code !== expected) {
              throw new Error('Expected response to have status ' + expected + ' but got ' + __response.code);
            }
          } else if (String(__response.status) !== String(expected)) {
            throw new Error('Expected response to have status ' + expected + ' but got ' + __response.status);
          }
        },
      },
    },
  } : undefined,
};
const postman = {
  setNextRequest(target) { pm.execution.setNextRequest(target); },
};
`;

/**
 * Executes a user or imported script inside an isolated QuickJS WebAssembly runtime
 * with CPU timeout, stack limit, memory limit, and no host/filesystem/network access.
 */
export async function executeSandboxedScript(
  input: ScriptExecutionInput,
): Promise<ScriptExecutionOutput> {
  const trimmed = input.code.trim();
  if (!trimmed) {
    return { assertions: [], consoleOutput: [], updatedVariables: {}, error: null };
  }
  if (!input.approved) {
    return {
      assertions: [],
      consoleOutput: [
        `[warn] Skipped unapproved (quarantined) ${input.phase} script.`,
      ],
      updatedVariables: {},
      error: null,
    };
  }

  const quickjs = await getQuickJS();
  const runtime = quickjs.newRuntime();
  runtime.setMemoryLimit(input.memoryLimitBytes ?? DEFAULT_MEMORY_LIMIT_BYTES);
  runtime.setMaxStackSize(512 * 1024);

  const deadline = Date.now() + (input.timeoutMs ?? DEFAULT_SCRIPT_TIMEOUT_MS);
  runtime.setInterruptHandler(() => Date.now() > deadline);

  const ctx = runtime.newContext();
  const hostCryptoFn = ctx.newFunction('__hostCrypto', (opH, aH, bH) => {
    const op = ctx.getString(opH);
    const a = ctx.getString(aH);
    const b = ctx.getString(bH);
    let out = '';
    if (op === 'sha256') out = createHash('sha256').update(a).digest('hex');
    else if (op === 'md5') out = createHash('md5').update(a).digest('hex');
    else if (op === 'hmacSha256') out = createHmac('sha256', b).update(a).digest('hex');
    else if (op === 'b64enc') out = Buffer.from(a, 'utf8').toString('base64');
    else if (op === 'b64dec') out = Buffer.from(a, 'base64').toString('utf8');
    else if (op === 'hexEnc') out = Buffer.from(a, 'utf8').toString('hex');
    return ctx.newString(out);
  });
  ctx.setProp(ctx.global, '__hostCrypto', hostCryptoFn);
  hostCryptoFn.dispose();

  try {
    const prelude = [
      `const __vars = ${JSON.stringify(input.variables)};`,
      `const __request = ${JSON.stringify(input.requestContext)};`,
      `const __response = ${JSON.stringify(input.responseContext ?? null)};`,
      `const __phase = ${JSON.stringify(input.phase)};`,
      PM_BOOTSTRAP,
    ].join('\n');

    const setupResult = ctx.evalCode(prelude, 'pm-prelude.js');
    if (setupResult.error) {
      const errVal = ctx.dump(setupResult.error) as { message?: string };
      setupResult.error.dispose();
      throw new Error(errVal?.message ?? 'Script prelude failure');
    }
    setupResult.value.dispose();

    const userResult = ctx.evalCode(trimmed, `${input.phase}.js`);
    if (userResult.error) {
      const errVal = ctx.dump(userResult.error) as { message?: string; name?: string } | string;
      userResult.error.dispose();
      const msg =
        typeof errVal === 'string'
          ? errVal
          : `${errVal?.name ? `${errVal.name}: ` : ''}${errVal?.message ?? 'Script execution failed'}`;
      return {
        assertions: [
          {
            id: `${input.phase}-error`,
            name: `${input.phase} script error`,
            passed: false,
            durationMs: 0,
            error: msg,
          },
        ],
        consoleOutput: [`[error] ${msg}`],
        updatedVariables: {},
        error: msg,
      };
    }
    userResult.value.dispose();

    if (input.sendRequest) {
      const pendingRes = ctx.evalCode('JSON.stringify(__pendingRequests)', 'pm-pending.js');
      if (!pendingRes.error) {
        const pendingRaw = ctx.getString(pendingRes.value);
        pendingRes.value.dispose();
        const pendingList = JSON.parse(pendingRaw) as Array<{
          id: number;
          req: { url?: string; method?: string; header?: Record<string, string>; headers?: Record<string, string>; body?: unknown };
        }>;
        for (const item of pendingList.slice(0, 5)) {
          const r = item.req;
          const bodyStr =
            typeof r.body === 'string'
              ? r.body
              : r.body && typeof r.body === 'object' && 'raw' in r.body
                ? String((r.body as { raw?: unknown }).raw ?? '')
                : undefined;
          try {
            const resp = await input.sendRequest({
              url: String(r.url ?? ''),
              method: r.method ? String(r.method) : 'GET',
              headers: (r.headers ?? r.header) as Record<string, string> | undefined,
              body: bodyStr,
            });
            const cbCall = ctx.evalCode(
              `if (typeof __requestCallbacks[${item.id}] === 'function') {
                const __r = ${JSON.stringify(resp)};
                __requestCallbacks[${item.id}](null, {
                  code: __r.code,
                  status: __r.status,
                  headers: __r.headers,
                  text() { return __r.bodyText || ''; },
                  json() { return JSON.parse(__r.bodyText || 'null'); }
                });
              }`,
              'pm-send-cb.js',
            );
            if (cbCall.error) cbCall.error.dispose();
            else cbCall.value.dispose();
          } catch (err) {
            const errMsg = err instanceof Error ? err.message : 'sendRequest failed';
            const cbCall = ctx.evalCode(
              `if (typeof __requestCallbacks[${item.id}] === 'function') { __requestCallbacks[${item.id}](new Error(${JSON.stringify(errMsg)}), null); }`,
              'pm-send-err.js',
            );
            if (cbCall.error) cbCall.error.dispose();
            else cbCall.value.dispose();
          }
        }
      } else {
        pendingRes.error.dispose();
      }
    }

    const extractRes = ctx.evalCode(
      'JSON.stringify({ assertions: __assertions, logs: __logs, updates: __envUpdates, colUpdates: __colUpdates, globalUpdates: __globalUpdates, envUnsets: __envUnsets, colUnsets: __colUnsets, globalUnsets: __globalUnsets, visualizer: __visualizer, nextRequest: __nextRequest === undefined ? undefined : __nextRequest, headerMutations: __headerMutations })',
      'pm-extract.js',
    );
    if (extractRes.error) {
      extractRes.error.dispose();
      return { assertions: [], consoleOutput: [], updatedVariables: {}, error: 'Failed to collect script output' };
    }
    const rawJson = ctx.getString(extractRes.value);
    extractRes.value.dispose();
    const parsed = JSON.parse(rawJson) as {
      assertions: AssertionResult[];
      logs: Array<{ level: 'log' | 'warn' | 'error'; message: string }>;
      updates: Record<string, string>;
      colUpdates?: Record<string, string>;
      globalUpdates?: Record<string, string>;
      envUnsets?: string[];
      colUnsets?: string[];
      globalUnsets?: string[];
      visualizer?: { template: string; data?: unknown } | null;
      nextRequest?: string | null;
      headerMutations?: Array<{ action: 'add' | 'upsert' | 'remove'; key: string; value?: string }>;
    };
    return {
      assertions: parsed.assertions ?? [],
      consoleOutput: (parsed.logs ?? []).map((l) => `[${l.level}] ${l.message}`),
      updatedVariables: { ...(parsed.updates ?? {}), ...(parsed.colUpdates ?? {}), ...(parsed.globalUpdates ?? {}) },
      collectionUpdates: parsed.colUpdates ?? {},
      globalUpdates: parsed.globalUpdates ?? {},
      environmentUnsets: parsed.envUnsets ?? [],
      collectionUnsets: parsed.colUnsets ?? [],
      globalUnsets: parsed.globalUnsets ?? [],
      nextRequest: parsed.nextRequest,
      headerMutations: parsed.headerMutations ?? [],
      visualizer: parsed.visualizer ?? undefined,
      error: null,
    };
  } finally {
    ctx.dispose();
    runtime.dispose();
  }
}

export function attachScriptResults(
  result: RunResult,
  assertions: AssertionResult[],
  consoleOutput: ConsoleEntry[],
  visualizer?: { template: string; data?: unknown },
): RunResult {
  if (assertions.length === 0 && consoleOutput.length === 0 && !visualizer) return result;
  return {
    ...result,
    assertions: [...result.assertions, ...assertions],
    consoleOutput: [...result.consoleOutput, ...consoleOutput],
    ...(visualizer ? { visualizer } : {}),
  };
}
