const ERROR_NAMES = new Set(['Error', 'TypeError', 'ReferenceError', 'RangeError', 'SyntaxError', 'URIError', 'AggregateError']);
export function safeErrorName(error) {
    return error instanceof Error && ERROR_NAMES.has(error.name) ? error.name : 'Error';
}
export function safeErrorFrames(error) {
    if (!(error instanceof Error))
        return [];
    // Drop messages, URL origins, paths and query strings; retain only code filenames and line locations.
    return (error.stack || '').split('\n').slice(1).flatMap(line => {
        const match = /(?:[/\\])([A-Za-z0-9_.-]{1,120}\.(?:[cm]?js|tsx?|jsx)):(\d{1,7}):(\d{1,5})(?:[)\s]|$)/.exec(line);
        return match ? [`${match[1]}:${match[2]}:${match[3]}`] : [];
    }).slice(0, 10);
}
//# sourceMappingURL=crash-report.js.map