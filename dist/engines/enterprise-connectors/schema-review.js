import { DesignRulesSchema } from '../../contracts/design-rules.js';
const record = (value) => value && typeof value === 'object' && !Array.isArray(value) ? value : {};
const canonical = (value) => JSON.stringify(value, (_key, item) => item && typeof item === 'object' && !Array.isArray(item) ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b))) : item);
function resolve(value, doc) {
    const seen = new Set();
    let current = record(value);
    while (typeof current.$ref === 'string' && current.$ref.startsWith('#/') && !seen.has(current.$ref)) {
        seen.add(current.$ref);
        let target = doc;
        for (const part of current.$ref.slice(2).split('/'))
            target = record(target)[part.replace(/~1/g, '/').replace(/~0/g, '~')];
        current = { ...record(target), ...Object.fromEntries(Object.entries(current).filter(([key]) => key !== '$ref')) };
    }
    return current;
}
export function compareSchemas(before, after, beforeDoc, afterDoc, direction, path = '$', depth = 0, seen = new Set()) {
    if (before === undefined && after === undefined)
        return [];
    const refs = [record(before).$ref, record(after).$ref];
    if (refs.some(ref => typeof ref === 'string' && !ref.startsWith('#/')))
        return [`${path}: external reference requires manual review.`];
    if (refs.some(Boolean)) {
        const pair = refs.join('|');
        if (seen.has(pair))
            return [];
        seen = new Set(seen).add(pair);
    }
    if (depth >= 32)
        return [`${path}: nested schema changed beyond review depth; manual review required.`];
    const old = resolve(before, beforeDoc), next = resolve(after, afterDoc), messages = [];
    if (old.type !== next.type && canonical(old.type) !== canonical(next.type))
        messages.push(`${path}: type changed.`);
    if (old.nullable !== next.nullable && (direction === 'request' ? old.nullable && !next.nullable : !old.nullable && next.nullable))
        messages.push(`${path}: nullable behavior may break consumers.`);
    const oldRequired = new Set(Array.isArray(old.required) ? old.required : []), nextRequired = new Set(Array.isArray(next.required) ? next.required : []);
    for (const key of direction === 'request' ? nextRequired : oldRequired)
        if (!(direction === 'request' ? oldRequired : nextRequired).has(key))
            messages.push(`${path}.${String(key)}: ${direction === 'request' ? 'new required input' : 'response field no longer guaranteed'}.`);
    if (Array.isArray(old.enum) || Array.isArray(next.enum)) {
        const beforeValues = Array.isArray(old.enum) ? old.enum.map(canonical) : null, afterValues = Array.isArray(next.enum) ? next.enum.map(canonical) : null;
        const unsafe = direction === 'request' ? afterValues && (!beforeValues || beforeValues.some(value => !afterValues.includes(value))) : beforeValues && (!afterValues || afterValues.some(value => !beforeValues.includes(value)));
        if (unsafe)
            messages.push(`${path}: enum changed incompatibly for ${direction}s.`);
    }
    for (const key of ['minimum', 'exclusiveMinimum', 'minLength', 'minItems', 'minProperties', 'maximum', 'exclusiveMaximum', 'maxLength', 'maxItems', 'maxProperties', 'pattern', 'format', 'multipleOf', 'additionalProperties', 'uniqueItems', 'const', 'oneOf', 'anyOf', 'allOf', 'not', '$ref', 'if', 'then', 'else', 'unevaluatedProperties', 'dependentRequired']) {
        if (canonical(old[key]) !== canonical(next[key]))
            messages.push(`${path}: ${key} constraint changed; verify ${direction} compatibility.`);
    }
    const oldProperties = record(old.properties), nextProperties = record(next.properties);
    for (const [key, value] of Object.entries(oldProperties)) {
        if (!(key in nextProperties)) {
            if (direction === 'response' || next.additionalProperties === false)
                messages.push(`${path}.${key}: field removed.`);
        }
        else
            messages.push(...compareSchemas(value, nextProperties[key], beforeDoc, afterDoc, direction, `${path}.${key}`, depth + 1, seen));
    }
    if (old.items || next.items)
        messages.push(...compareSchemas(old.items, next.items, beforeDoc, afterDoc, direction, `${path}[]`, depth + 1, seen));
    return messages.slice(0, 100);
}
export function lintApiDesign(doc, rules = DesignRulesSchema.parse({})) {
    const issues = [], operationIds = new Set();
    for (const [path, item] of Object.entries(record(doc.paths)))
        for (const [method, raw] of Object.entries(record(item))) {
            if (!['get', 'post', 'put', 'patch', 'delete', 'head', 'options', 'trace'].includes(method))
                continue;
            const operation = record(raw), at = `${method.toUpperCase()} ${path}`;
            if (!operation.summary && rules.summarySeverity !== 'off')
                issues.push({ path: at, rule: 'operation-summary', severity: rules.summarySeverity, message: 'Add a concise operation summary.' });
            if (!operation.operationId && rules.operationIdSeverity !== 'off')
                issues.push({ path: at, rule: 'operation-id', severity: rules.operationIdSeverity, message: 'Add a stable operationId for generated clients.' });
            if (operation.operationId && operationIds.has(String(operation.operationId)))
                issues.push({ path: at, rule: 'unique-operation-id', severity: 'error', message: 'operationId must be unique.' });
            else if (operation.operationId)
                operationIds.add(String(operation.operationId));
            const security = operation.security ?? doc.security;
            if (rules.requireAuthentication && (!Array.isArray(security) || !security.length || security.some(requirement => Object.keys(record(requirement)).length === 0)))
                issues.push({ path: at, rule: 'authentication-required', severity: 'error', message: 'Declare an authentication requirement for this operation.' });
            if (rules.requireTags && (!Array.isArray(operation.tags) || !operation.tags.length))
                issues.push({ path: at, rule: 'tags-required', severity: 'error', message: 'Assign this operation to an API tag.' });
            const responses = record(operation.responses);
            for (const status of rules.requiredResponses)
                if (!(status in responses))
                    issues.push({ path: at, rule: 'required-response', severity: 'error', message: `Document the required HTTP ${status} response.` });
            if (!Object.keys(responses).some(status => /^2(?:\d{2}|XX)$/.test(status)))
                issues.push({ path: at, rule: 'success-response', severity: 'error', message: 'Define at least one successful response.' });
            for (const [status, response] of Object.entries(responses))
                if (!record(response).description && !record(response).$ref)
                    issues.push({ path: `${at} ${status}`, rule: 'response-description', severity: 'warning', message: 'Describe this response.' });
        }
    if (rules.requireHttps && Array.isArray(doc.servers))
        for (const server of doc.servers) {
            const url = record(server).url;
            if (typeof url !== 'string' || !url.startsWith('https://'))
                issues.push({ path: 'servers', rule: 'https-required', severity: 'error', message: 'Release server URLs must use HTTPS.' });
        }
    return issues;
}
export { record, canonical };
//# sourceMappingURL=schema-review.js.map