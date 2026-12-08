import { parseOpenApiText } from '../import-export/openapi.js';
import { compareSchemas, lintApiDesign, record, canonical } from './schema-review.js';
import { validateAndOutlineOpenApi } from './index.js';
export function reviewSpecChanges(saved, draft, rules) {
    const before = validateAndOutlineOpenApi(saved), after = validateAndOutlineOpenApi(draft);
    if (!before.valid || !after.valid)
        return { comparable: false, changes: [], governance: [], gate: { passed: false, attentionCount: 0, errorCount: 1 }, message: 'Both saved and draft specifications must pass validation before review.' };
    const oldDoc = record(parseOpenApiText(saved)), nextDoc = record(parseOpenApiText(draft));
    const governance = lintApiDesign(nextDoc, rules);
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
        const oldOperation = record(record(record(oldDoc.paths)[old.path])[old.method.toLowerCase()]);
        const nextOperation = record(record(record(nextDoc.paths)[current.path])[current.method.toLowerCase()]);
        if (canonical(oldOperation.security ?? oldDoc.security) !== canonical(nextOperation.security ?? nextDoc.security) || canonical(record(oldDoc.components).securitySchemes) !== canonical(record(nextDoc.components).securitySchemes)) {
            attention = true;
            details.push('Authentication or authorization requirements changed.');
        }
        const schemaDetails = compareSchemas(old.requestBodySchema, current.requestBodySchema, oldDoc, nextDoc, 'request').map(detail => `Request ${detail}`);
        for (const response of old.responses) {
            const nextResponse = current.responses.find(item => item.status === response.status);
            if (nextResponse)
                schemaDetails.push(...compareSchemas(response.schema, nextResponse.schema, oldDoc, nextDoc, 'response').map(detail => `Response ${response.status} ${detail}`));
        }
        if (schemaDetails.length) {
            attention = true;
            details.push(...schemaDetails);
        }
        for (const media of ['requestBody', 'responses']) {
            // Outline comparison alone cannot represent every content type or encoding.
            if (canonical(oldOperation[media]) !== canonical(nextOperation[media]) && !schemaDetails.length) {
                attention = true;
                details.push(`${media === 'requestBody' ? 'Request media types or encoding' : 'Response content or headers'} changed; review all representations.`);
            }
        }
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
    return { comparable: true, changes, governance, gate: { passed: !changes.some(change => change.attention) && !governance.some(issue => issue.severity === 'error'), attentionCount: changes.filter(change => change.attention).length, errorCount: governance.filter(issue => issue.severity === 'error').length }, message: 'Conservative release review covers nested schemas, local references, required fields, enums, constraints, security and API design rules. Flagged changes require review. External references and advanced schema semantics are not a proof of compatibility.' };
}
export function affectedRequestsForSpec(changes, requests) {
    const changed = changes.map(change => change.endpoint);
    return requests.filter(request => changed.includes('Servers') || changed.some(endpoint => {
        const space = endpoint.indexOf(' ');
        if (space < 0 || endpoint.slice(0, space) !== request.method.toUpperCase())
            return false;
        const path = request.urlTemplate.replace(/^https?:\/\/[^/]+|^\{\{[^}]+\}\}/, '').split('?')[0] || '/';
        const pattern = endpoint.slice(space + 1).split('/').map(part => part.startsWith('{') && part.endsWith('}') ? '[^/]+' : part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('/');
        return new RegExp(`^${pattern}/?$`).test(path);
    })).map(request => ({ id: request.id, name: request.name, method: request.method, collectionId: request.collectionId, hasAssertions: Boolean(request.scripts.postResponse.code.trim()) }));
}
//# sourceMappingURL=spec-review.js.map