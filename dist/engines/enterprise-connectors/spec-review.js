import { validateAndOutlineOpenApi } from './index.js';
export function reviewSpecChanges(saved, draft) {
    const before = validateAndOutlineOpenApi(saved), after = validateAndOutlineOpenApi(draft);
    if (!before.valid || !after.valid)
        return { comparable: false, changes: [], message: 'Both saved and draft specifications must pass validation before review.' };
    const key = (endpoint) => `${endpoint.method} ${endpoint.path}`;
    const previous = new Map(before.endpoints.map(endpoint => [key(endpoint), endpoint]));
    const next = new Map(after.endpoints.map(endpoint => [key(endpoint), endpoint]));
    const changes = [];
    for (const [endpoint, old] of previous) {
        const current = next.get(endpoint);
        if (!current) {
            changes.push({ endpoint, kind: 'removed', attention: true, details: ['Endpoint removed; existing callers may fail.'] });
            continue;
        }
        const details = [];
        let attention = false;
        for (const parameter of current.parameters) {
            const prior = old.parameters.find(item => item.name === parameter.name && item.in === parameter.in);
            if (parameter.required && (!prior || !prior.required)) {
                attention = true;
                details.push(`New required ${parameter.in} parameter: ${parameter.name}.`);
            }
            if (prior && prior.type !== parameter.type) {
                attention = true;
                details.push(`Parameter type changed: ${parameter.name}.`);
            }
        }
        const removedStatuses = old.responses.filter(item => !current.responses.some(response => response.status === item.status));
        if (removedStatuses.length) {
            attention = true;
            details.push(`Response statuses removed: ${removedStatuses.map(item => item.status).join(', ')}.`);
        }
        if (JSON.stringify(old.requestBodySchema) !== JSON.stringify(current.requestBodySchema)) {
            attention = true;
            details.push('Request body schema changed; review callers and examples.');
        }
        if (JSON.stringify(old.responses) !== JSON.stringify(current.responses))
            details.push('Response definitions changed; review assertions and consumers.');
        if (JSON.stringify(old.parameters) !== JSON.stringify(current.parameters) && !details.length)
            details.push('Parameter definitions changed.');
        if (old.summary !== current.summary || old.description !== current.description || JSON.stringify(old.tags) !== JSON.stringify(current.tags))
            details.push('Endpoint documentation changed.');
        if (details.length)
            changes.push({ endpoint, kind: 'changed', attention, details });
    }
    for (const endpoint of next.keys())
        if (!previous.has(endpoint))
            changes.push({ endpoint, kind: 'added', attention: false, details: ['New endpoint available.'] });
    if (JSON.stringify(before.servers) !== JSON.stringify(after.servers))
        changes.push({ endpoint: 'Servers', kind: 'changed', attention: true, details: ['Server URLs changed; review environment configuration.'] });
    return { comparable: true, changes, message: 'Compares endpoint outlines, parameters, body schemas, responses and servers. This is change guidance, not a complete OpenAPI compatibility check; security and advanced schema semantics require manual review.' };
}
//# sourceMappingURL=spec-review.js.map