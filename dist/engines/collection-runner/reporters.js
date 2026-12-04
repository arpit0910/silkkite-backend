import { redactText } from '../variable-engine/index.js';
function escapeXml(value) {
    return value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');
}
export function formatJsonReport(summary, secretValues = []) {
    const sanitized = {
        ...summary,
        items: summary.items.map((item) => ({
            ...item,
            result: {
                ...item.result,
                headers: item.result.headers.map((h) => h.name.toLowerCase() === 'set-cookie' ? { ...h, value: '***REDACTED***' } : h),
                cookies: item.result.cookies.map((c) => ({ ...c, value: '***REDACTED***' })),
                bodyText: item.result.bodyText ? redactText(item.result.bodyText, secretValues) : null,
            },
        })),
    };
    return JSON.stringify(sanitized, null, 2);
}
export function formatJunitReport(summary, suiteName = 'Postpecker Collection') {
    const totalMs = Math.max(0, new Date(summary.finishedAt).getTime() - new Date(summary.startedAt).getTime());
    const testCases = [];
    let totalTests = 0;
    let totalFailures = 0;
    for (const item of summary.items) {
        const timeSec = (item.result.timings.totalMs / 1000).toFixed(3);
        const caseName = `[Iter ${item.iteration}] ${item.method} ${item.requestName}`;
        if (item.result.assertions.length === 0) {
            totalTests += 1;
            if (item.result.status !== 'completed') {
                totalFailures += 1;
                const msg = item.result.error?.message ?? `Request ${item.result.status}`;
                testCases.push(`    <testcase classname="${escapeXml(suiteName)}" name="${escapeXml(caseName)}" time="${timeSec}">\n` +
                    `      <failure message="${escapeXml(msg)}" type="${escapeXml(item.result.error?.category ?? item.result.status)}"/>\n` +
                    `    </testcase>`);
            }
            else {
                testCases.push(`    <testcase classname="${escapeXml(suiteName)}" name="${escapeXml(caseName)}" time="${timeSec}"/>`);
            }
            continue;
        }
        for (const assertion of item.result.assertions) {
            totalTests += 1;
            const assertName = `${caseName} :: ${assertion.name}`;
            if (!assertion.passed) {
                totalFailures += 1;
                testCases.push(`    <testcase classname="${escapeXml(suiteName)}" name="${escapeXml(assertName)}" time="${timeSec}">\n` +
                    `      <failure message="${escapeXml(assertion.error ?? 'Assertion failed')}" type="assertion"/>\n` +
                    `    </testcase>`);
            }
            else {
                testCases.push(`    <testcase classname="${escapeXml(suiteName)}" name="${escapeXml(assertName)}" time="${timeSec}"/>`);
            }
        }
    }
    return (`<?xml version="1.0" encoding="UTF-8"?>\n` +
        `<testsuites tests="${totalTests}" failures="${totalFailures}" time="${(totalMs / 1000).toFixed(3)}">\n` +
        `  <testsuite name="${escapeXml(suiteName)}" tests="${totalTests}" failures="${totalFailures}" time="${(totalMs / 1000).toFixed(3)}">\n` +
        `${testCases.join('\n')}\n` +
        `  </testsuite>\n` +
        `</testsuites>\n`);
}
export function formatHtmlReport(summary, suiteName = 'SilkKite Collection') {
    const rows = summary.items
        .map((item) => {
        const ok = item.result.status === 'completed' && item.result.assertions.every((a) => a.passed);
        return `<tr>
        <td>#${item.iteration}</td>
        <td><code>${escapeXml(item.method)}</code></td>
        <td>${escapeXml(item.requestName)}</td>
        <td>${item.result.statusCode ?? escapeXml(item.result.status)}</td>
        <td>${Math.round(item.result.timings.totalMs)} ms</td>
        <td><span class="${ok ? 'pass' : 'fail'}">${ok ? 'PASS' : 'FAIL'}</span></td>
      </tr>`;
    })
        .join('\n');
    return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeXml(suiteName)} — Run Report</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; margin: 28px; background: #0f1117; color: #f3f4f6; }
    h1 { margin: 0 0 8px; font-size: 20px; }
    .meta { color: #9ca3af; font-size: 13px; margin-bottom: 18px; }
    table { width: 100%; border-collapse: collapse; background: #181b24; border: 1px solid #2a2f3d; border-radius: 8px; overflow: hidden; font-size: 13px; }
    th, td { padding: 10px 12px; border-bottom: 1px solid #2a2f3d; text-align: left; }
    th { color: #9ca3af; font-size: 11px; text-transform: uppercase; }
    .pass { color: #34d399; font-weight: 700; }
    .fail { color: #fb7185; font-weight: 700; }
  </style>
</head>
<body>
  <h1>${escapeXml(suiteName)} — Execution Report</h1>
  <div class="meta">
    Status: <strong>${escapeXml(summary.status.toUpperCase())}</strong> ·
    Requests: ${summary.passedRequests}/${summary.totalRequests} passed ·
    Assertions: ${summary.passedAssertions}/${summary.totalAssertions} passed ·
    Started: ${escapeXml(summary.startedAt)}
  </div>
  <table>
    <thead><tr><th>Iter</th><th>Method</th><th>Request</th><th>Status</th><th>Time</th><th>Result</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>
</body>
</html>`;
}
//# sourceMappingURL=reporters.js.map