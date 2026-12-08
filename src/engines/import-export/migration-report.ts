import type { ImportWarning } from './index.js';
export function inspectPostmanCompatibility(document: unknown): { warnings: ImportWarning[]; unsupportedFeatures: string[] } {
  const warnings: ImportWarning[] = [], unsupportedFeatures = new Set<string>();
  const add = (path: string, feature: string, message: string) => { unsupportedFeatures.add(feature); if (warnings.length < 200) warnings.push({ path, severity: 'warning', message }); };
  const walk = (node: unknown, path: string, depth = 0) => {
    if (!node || typeof node !== 'object' || depth > 50) return;
    const item = node as Record<string, unknown>;
    if (Array.isArray(item.event)) item.event.forEach((event: unknown, index) => {
      const script = event && typeof event === 'object' ? (event as { script?: { exec?: unknown } }).script?.exec : undefined;
      const code = Array.isArray(script) ? script.filter(line => typeof line === 'string').join('\n') : typeof script === 'string' ? script : '';
      for (const [expression, feature, message] of [
        [/pm\s*\.\s*vault\b/, 'scripts.pm.vault', 'Postman Vault script calls need migration to SilkKite runtime-secret references.'],
        [/pm\s*\.\s*execution\s*\.\s*runRequest\b/, 'scripts.pm.execution.runRequest', 'Review runRequest calls; use a saved collection workflow or supported pm.sendRequest calls.'],
        [/(?:pm\s*\.\s*require|\brequire)\s*\(/, 'scripts.packages', 'External script package imports are unavailable in the isolated runner. Replace them with supported assertions or plain JavaScript.'],
        [/pm\s*\.\s*cookies\s*\.\s*jar\s*\(/, 'scripts.cookie-jar', 'Review programmatic Postman cookie-jar operations and configure SilkKite request cookies.'],
      ] as const) if (expression.test(code)) add(`${path}.event[${index}]`, feature, message);
    });
    if (item.request && typeof item.request === 'object') {
      const request = item.request as Record<string, unknown>, body = request.body as Record<string, unknown> | undefined;
      if (request.proxy || request.certificate) add(path, 'request.transport-settings', 'Proxy and certificate settings require configuration for this deployment or the local agent.');
      if (body?.mode === 'formdata' && Array.isArray(body.formdata) && body.formdata.some((field: unknown) => field && typeof field === 'object' && (field as { type?: string }).type === 'file') || body?.mode === 'file') add(path, 'request.local-files', 'Imported file references do not include file contents. Select the files again in the Body editor before sending.');
    }
    if (Array.isArray(item.item)) item.item.forEach((child: unknown, index) => walk(child, `${path}.item[${index}]`, depth + 1));
  };
  walk(document, 'collection');
  return { warnings, unsupportedFeatures: [...unsupportedFeatures] };
}
