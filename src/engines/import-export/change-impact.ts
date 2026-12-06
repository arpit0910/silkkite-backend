import type { RequestDefinition } from '../../contracts/index.js';

export function getRequestChanges(previous: RequestDefinition, incoming: RequestDefinition): string[] {
  const changes: string[] = [];
  const fields = (entries: RequestDefinition['headers']) => entries.map((entry) => ({ key: entry.key, value: entry.value, enabled: entry.enabled, description: entry.description }));
  if (previous.name !== incoming.name) changes.push('name');
  if (previous.documentation !== incoming.documentation) changes.push('documentation');
  if (JSON.stringify(previous.body) !== JSON.stringify(incoming.body)) changes.push('body');
  if (JSON.stringify(fields(previous.queryParams)) !== JSON.stringify(fields(incoming.queryParams))) changes.push('query parameters');
  if (JSON.stringify(fields(previous.headers)) !== JSON.stringify(fields(incoming.headers))) changes.push('headers');
  return changes;
}
