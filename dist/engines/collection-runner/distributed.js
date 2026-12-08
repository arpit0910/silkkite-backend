import { z } from 'zod';
export function allocateLoadWorkers(workers, virtualUsers) {
    const allocations = workers.map(worker => ({ worker, virtualUsers: 0 }));
    for (let remaining = virtualUsers; remaining > 0;) {
        let added = false;
        for (const allocation of allocations) {
            if (!remaining)
                break;
            if (allocation.virtualUsers < Math.min(50, allocation.worker.maxVUs)) {
                allocation.virtualUsers++;
                remaining--;
                added = true;
            }
        }
        if (!added)
            throw new Error('Not enough online worker capacity for the requested virtual users. Register more workers or reduce virtual users.');
    }
    return allocations.filter(allocation => allocation.virtualUsers > 0);
}
export function aggregateLoadResults(results, durationMs, maxP95Ms, minPassRate) {
    const samples = results.flatMap(result => {
        if (!result.latencySamplesMs || result.latencySamplesMs.length !== result.totalRequests || result.latencySamplesMs.some(value => !Number.isFinite(value) || value < 0))
            throw new Error('A worker returned incomplete latency samples. Upgrade every worker to the current SilkKite version.');
        return result.latencySamplesMs;
    }).sort((a, b) => a - b);
    const totalRequests = results.reduce((sum, result) => sum + result.totalRequests, 0);
    const passedRequests = results.reduce((sum, result) => sum + result.passedRequests, 0);
    const failedRequests = results.reduce((sum, result) => sum + result.failedRequests, 0);
    if (passedRequests + failedRequests !== totalRequests)
        throw new Error('A worker returned inconsistent request counts.');
    const percentile = (percent) => samples.length ? Math.round(samples[Math.max(0, Math.ceil(samples.length * percent / 100) - 1)]) : 0;
    const latencyMs = { min: Math.round(samples[0] || 0), max: Math.round(samples.at(-1) || 0), avg: samples.length ? Math.round(samples.reduce((sum, value) => sum + value, 0) / samples.length) : 0, p50: percentile(50), p95: percentile(95), p99: percentile(99) };
    const passRate = totalRequests ? passedRequests / totalRequests * 100 : 100;
    const slaFailures = [maxP95Ms !== undefined && latencyMs.p95 > maxP95Ms ? `p95 latency ${latencyMs.p95}ms exceeded SLA ${maxP95Ms}ms` : '', minPassRate !== undefined && passRate < minPassRate ? `Pass rate ${passRate.toFixed(1)}% below SLA ${minPassRate}%` : ''].filter(Boolean);
    const statusBreakdown = {};
    for (const result of results)
        for (const [status, count] of Object.entries(result.statusBreakdown))
            statusBreakdown[status] = (statusBreakdown[status] || 0) + count;
    return { totalRequests, passedRequests, failedRequests, passRate, latencyMs, avgMs: latencyMs.avg, p95Ms: latencyMs.p95, durationMs, rps: Number((totalRequests / Math.max(1, durationMs) * 1000).toFixed(2)), statusBreakdown, rateLimitedCount: results.reduce((sum, result) => sum + result.rateLimitedCount, 0), slaPassed: !slaFailures.length, slaFailures };
}
export function validateWorkerResult(value, virtualUsers, maxRequests) {
    const count = z.number().int().nonnegative();
    const latency = z.number().finite().nonnegative();
    const result = z.object({ runId: z.string(), profile: z.enum(['steady', 'ramp-up', 'burst-spam', 'spike']), virtualUsers: count,
        totalRequests: count.max(maxRequests), passedRequests: count, failedRequests: count, rateLimitedCount: count,
        statusBreakdown: z.record(z.string(), count), durationMs: latency, rps: latency,
        latencyMs: z.object({ min: latency, avg: latency, p50: latency, p95: latency, p99: latency, max: latency }),
        latencySamplesMs: z.array(latency).max(maxRequests), slaPassed: z.boolean(), slaFailures: z.array(z.string()).max(10),
    }).parse(value);
    if (result.virtualUsers !== virtualUsers || result.totalRequests !== result.passedRequests + result.failedRequests || result.totalRequests !== result.latencySamplesMs.length || result.rateLimitedCount > result.totalRequests)
        throw new Error('Inconsistent worker totals');
    return result;
}
//# sourceMappingURL=distributed.js.map