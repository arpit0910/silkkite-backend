import { randomInt, randomUUID } from 'node:crypto';
import type { SecretProvider, VariableEntry, VariableScope } from '../../contracts/index.js';

export const DYNAMIC_VARIABLE_CATALOG = [
  { token: '$timestamp', description: 'Unix epoch timestamp in seconds' },
  { token: '$isoTimestamp', description: 'ISO-8601 UTC timestamp' },
  { token: '$guid', description: 'Random UUID v4' },
  { token: '$uuid', description: 'Random UUID v4' },
  { token: '$randomUUID', description: 'Random UUID v4' },
  { token: '$randomInt', description: 'Random integer (0..1000)' },
  { token: '$randomEmail', description: 'Synthetic email address' },
  { token: '$randomBoolean', description: 'Random true or false' },
  { token: '$randomHexColor', description: 'Random 6-digit hex color' },
] as const;

function resolveDynamicVariable(varName: string): string | null {
  switch (varName) {
    case '$timestamp':
      return Math.floor(Date.now() / 1000).toString();
    case '$isoTimestamp':
      return new Date().toISOString();
    case '$guid':
    case '$uuid':
    case '$randomUUID':
      return randomUUID();
    case '$randomInt':
      return randomInt(0, 1001).toString();
    case '$randomEmail':
      return `user_${randomUUID().slice(0, 8)}@example.com`;
    case '$randomBoolean':
      return randomInt(0, 2) === 1 ? 'true' : 'false';
    case '$randomHexColor':
      return `#${randomUUID().replace(/-/g, '').slice(0, 6)}`;
    default:
      return null;
  }
}

export interface ScopedVariableMap {
  global?: VariableEntry[];
  collection?: VariableEntry[];
  environment?: VariableEntry[];
  iterationData?: Record<string, string>;
  localRuntime?: Record<string, string>;
}

export interface ResolvedVariable {
  key: string;
  value: string;
  scope: VariableScope;
  isSecret: boolean;
}

export class VariableResolutionError extends Error {
  readonly code: 'VARIABLE_CYCLE' | 'VARIABLE_UNRESOLVED' | 'SECRET_MISSING';
  readonly variableName: string;
  readonly chain: string[];

  constructor(
    code: 'VARIABLE_CYCLE' | 'VARIABLE_UNRESOLVED' | 'SECRET_MISSING',
    variableName: string,
    message: string,
    chain: string[] = [],
  ) {
    super(message);
    this.name = 'VariableResolutionError';
    this.code = code;
    this.variableName = variableName;
    this.chain = chain;
  }
}

const PRECEDENCE: VariableScope[] = [
  'global',
  'collection',
  'environment',
  'iterationData',
  'localRuntime',
];

const ESCAPED_OPEN = '\u0000POSTPECKER_ESCAPED_LBRACE\u0000';
const ESCAPED_CLOSE = '\u0000POSTPECKER_ESCAPED_RBRACE\u0000';

export interface BuiltVariableTable {
  entries: Map<string, ResolvedVariable>;
  secretValues: Set<string>;
}

export async function buildVariableTable(
  scopes: ScopedVariableMap,
  secretProvider?: SecretProvider,
): Promise<BuiltVariableTable> {
  const entries = new Map<string, ResolvedVariable>();
  const secretValues = new Set<string>();

  const applyList = async (list: VariableEntry[] | undefined, scope: VariableScope) => {
    if (!list) return;
    for (const item of list) {
      if (!item.enabled || !item.key) continue;
      let val =
        item.localOverride !== undefined && item.localOverride !== ''
          ? item.localOverride
          : item.value;
      if (item.isSecret && item.secretRef && secretProvider) {
        const secret = await secretProvider.getSecret(item.secretRef);
        if (secret === null) {
          throw new VariableResolutionError(
            'SECRET_MISSING',
            item.key,
            `Secret reference "${item.secretRef}" for variable "${item.key}" could not be resolved`,
          );
        }
        val = secret;
      }
      if (item.isSecret && val) {
        secretValues.add(val);
      }
      entries.set(item.key, {
        key: item.key,
        value: val,
        scope,
        isSecret: item.isSecret,
      });
    }
  };

  for (const scope of PRECEDENCE) {
    if (scope === 'global') await applyList(scopes.global, 'global');
    if (scope === 'collection') await applyList(scopes.collection, 'collection');
    if (scope === 'environment') await applyList(scopes.environment, 'environment');
    if (scope === 'iterationData' && scopes.iterationData) {
      for (const [key, value] of Object.entries(scopes.iterationData)) {
        entries.set(key, { key, value, scope: 'iterationData', isSecret: false });
      }
    }
    if (scope === 'localRuntime' && scopes.localRuntime) {
      for (const [key, value] of Object.entries(scopes.localRuntime)) {
        const existing = entries.get(key);
        entries.set(key, {
          key,
          value,
          scope: 'localRuntime',
          isSecret: existing?.isSecret ?? false,
        });
      }
    }
  }

  return { entries, secretValues };
}

export interface ResolveTemplateOptions {
  strictUnresolved?: boolean;
}

export function resolveTemplate(
  template: string,
  table: BuiltVariableTable,
  options: ResolveTemplateOptions = { strictUnresolved: true },
): string {
  const strict = options.strictUnresolved ?? true;

  const resolveString = (input: string, stack: string[]): string => {
    const protectedInput = input.replace(/\\\{\{/g, ESCAPED_OPEN).replace(/\\\}\}/g, ESCAPED_CLOSE);

    const replaced = protectedInput.replace(
      /\{\{\s*(\$?[a-zA-Z0-9_.-]+)\s*\}\}/g,
      (_match, varName: string) => {
        if (stack.includes(varName)) {
          const cycle = [...stack, varName];
          throw new VariableResolutionError(
            'VARIABLE_CYCLE',
            varName,
            `Cyclic variable reference detected: ${cycle.join(' -> ')}`,
            cycle,
          );
        }
        const found = table.entries.get(varName);
        if (!found) {
          const dynamicVal = resolveDynamicVariable(varName);
          if (dynamicVal !== null) {
            return dynamicVal;
          }
          if (strict) {
            throw new VariableResolutionError(
              'VARIABLE_UNRESOLVED',
              varName,
              `Unresolved variable "{{${varName}}}"`,
              stack,
            );
          }
          return `{{${varName}}}`;
        }
        const resolvedValue = resolveString(found.value, [...stack, varName]);
        if (found.isSecret && resolvedValue) {
          table.secretValues.add(resolvedValue);
        }
        return resolvedValue;
      },
    );

    return replaced.replaceAll(ESCAPED_OPEN, '{{').replaceAll(ESCAPED_CLOSE, '}}');
  };

  return resolveString(template, []);
}

const SENSITIVE_HEADER_NAMES = new Set([
  'authorization',
  'proxy-authorization',
  'cookie',
  'set-cookie',
  'x-api-key',
]);

export function redactText(input: string, secretValues: Iterable<string>): string {
  let output = input;
  for (const secret of secretValues) {
    if (secret && secret.length > 0) {
      output = output.split(secret).join('***REDACTED***');
    }
  }
  return output;
}

export function redactHeaders<T extends { key?: string; name?: string; value: string }>(
  headers: T[],
  secretValues: Iterable<string>,
): T[] {
  return headers.map((header) => {
    const headerName = (header.key ?? header.name ?? '').toLowerCase();
    if (SENSITIVE_HEADER_NAMES.has(headerName)) {
      return { ...header, value: '***REDACTED***' };
    }
    return { ...header, value: redactText(header.value, secretValues) };
  });
}
