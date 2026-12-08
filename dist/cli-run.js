#!/usr/bin/env node
import { DesignRulesSchema } from './contracts/design-rules.js';
import { reviewSpecChanges, affectedRequestsForSpec } from './engines/enterprise-connectors/spec-review.js';
import { watchCollectionFiles } from './engines/collection-runner/watch.js';
import { readFileSync, writeFileSync } from 'node:fs';
import { extname, resolve } from 'node:path';
import { Command } from 'commander';
import { CollectionSchema, EnvironmentSchema, RequestDefinitionSchema, } from './contracts/index.js';
import { parseIterationData, runCollection } from './engines/collection-runner/index.js';
import { formatJsonReport, formatJunitReport } from './engines/collection-runner/reporters.js';
import { importPostmanCollection, importPostmanEnvironment } from './engines/import-export/index.js';
export async function runCli(argv) {
    let exitCode = 0;
    const program = new Command();
    program
        .name('postpecker')
        .description('Postpecker non-interactive collection runner CLI')
        .version('0.1.0');
    program.command('check-spec').argument('<draft>', 'Draft OpenAPI YAML or JSON file')
        .requiredOption('--baseline <file>', 'Previously approved specification file')
        .option('--out-json <file>', 'Write a machine-readable change review')
        .option('--rules <file>', 'Workspace design rules JSON')
        .option('--collection <file>', 'Exported collection to identify affected saved requests')
        .option('--fail-on-warnings', 'Treat governance warnings as release failures', false)
        .action((draft, options) => {
        try {
            const review = reviewSpecChanges(readFileSync(resolve(options.baseline), 'utf8'), readFileSync(resolve(draft), 'utf8'), options.rules ? DesignRulesSchema.parse(JSON.parse(readFileSync(resolve(options.rules), 'utf8'))) : undefined);
            const passed = review.gate.passed && (!options.failOnWarnings || !review.governance.length);
            let requests = [];
            if (options.collection) {
                const input = JSON.parse(readFileSync(resolve(options.collection), 'utf8'));
                requests = Array.isArray(input.requests) ? input.requests.map(request => RequestDefinitionSchema.parse(request)) : importPostmanCollection(input, 'ws-cli').requests;
            }
            const report = { ...review, passed, affectedRequests: affectedRequestsForSpec(review.changes, requests) };
            if (options.outJson)
                writeFileSync(resolve(options.outJson), JSON.stringify(report, null, 2));
            process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
            exitCode = passed ? 0 : 1;
        }
        catch (error) {
            process.stderr.write(`Specification check failed: ${error instanceof Error ? error.message : 'Invalid input'}\n`);
            exitCode = 2;
        }
    });
    program
        .command('run')
        .argument('<collection>', 'Path to exported Postpecker or Postman v2.1 collection JSON')
        .option('-e, --environment <file>', 'Path to environment JSON file')
        .option('-d, --data <file>', 'Path to CSV or JSON iteration data file')
        .option('--out-json <file>', 'Write redacted JSON report to file')
        .option('--out-junit <file>', 'Write JUnit XML report to file')
        .option('--watch', 'Rerun when collection, environment or data files change; Ctrl+C stops', false)
        .option('--stop-on-error', 'Stop execution on first error or failed assertion', false)
        .option('--approve-scripts', 'Approve imported scripts for non-interactive CI runs', false)
        .option('--max-p95 <ms>', 'Fail CLI run if p95 request latency exceeds threshold (ms)')
        .option('--min-pass-rate <pct>', 'Fail CLI run if request pass rate falls below percentage')
        .action(async (collectionPath, opts) => {
        const watchController = new AbortController();
        const execute = async () => {
            try {
                const rawCollection = JSON.parse(readFileSync(resolve(collectionPath), 'utf8'));
                let requests = [];
                let collectionName = 'Postpecker Collection';
                let collection;
                if (Array.isArray(rawCollection.requests)) {
                    requests = rawCollection.requests.map((r) => RequestDefinitionSchema.parse(r));
                    if (rawCollection.collection)
                        collection = CollectionSchema.parse({ id: 'col-cli', workspaceId: 'ws-cli', ...rawCollection.collection });
                    const colObj = rawCollection.collection;
                    if (colObj?.name)
                        collectionName = colObj.name;
                }
                else {
                    const imported = importPostmanCollection(rawCollection, 'ws-cli');
                    requests = imported.requests;
                    collection = imported.collection;
                    collectionName = imported.collection?.name ?? collectionName;
                }
                if (opts.approveScripts) {
                    requests = requests.map((r) => ({
                        ...r,
                        scripts: {
                            preRequest: { ...r.scripts.preRequest, approved: true },
                            postResponse: { ...r.scripts.postResponse, approved: true },
                        },
                    }));
                }
                if (requests.some((request) => Object.values(request.scripts).some((script) => script.code.trim() && !script.approved)))
                    throw new Error('Review imported scripts before running. Use --approve-scripts only for code you trust.');
                let envVars = [];
                if (opts.environment) {
                    const rawEnv = JSON.parse(readFileSync(resolve(opts.environment), 'utf8'));
                    if (Array.isArray(rawEnv.variables)) {
                        envVars = EnvironmentSchema.parse({
                            id: 'env-cli',
                            workspaceId: 'ws-cli',
                            name: typeof rawEnv.name === 'string' ? rawEnv.name : 'CLI Env',
                            variables: rawEnv.variables,
                        }).variables;
                    }
                    else {
                        const importedEnv = importPostmanEnvironment(rawEnv, 'ws-cli');
                        envVars = importedEnv.environment?.variables ?? [];
                    }
                }
                let iterations = [{}];
                if (opts.data) {
                    const ext = extname(opts.data).toLowerCase() === '.csv' ? 'csv' : 'json';
                    iterations = parseIterationData(ext, readFileSync(resolve(opts.data), 'utf8'));
                }
                const summary = await runCollection({
                    runId: `cli-${Date.now()}`,
                    requests,
                    signal: opts.watch ? watchController.signal : undefined,
                    scopes: { environment: envVars, collection: collection?.variables ?? [] },
                    collectionAuth: collection?.auth,
                    iterations,
                    stopOnError: opts.stopOnError,
                });
                const secretValues = [...envVars, ...(collection?.variables ?? [])].filter((v) => v.isSecret && v.value).map((v) => v.value);
                const jsonReport = formatJsonReport(summary, secretValues);
                const junitReport = formatJunitReport(summary, collectionName);
                if (opts.outJson)
                    writeFileSync(resolve(opts.outJson), jsonReport, 'utf8');
                if (opts.outJunit)
                    writeFileSync(resolve(opts.outJunit), junitReport, 'utf8');
                if (!opts.outJson && !opts.outJunit) {
                    process.stdout.write(`${jsonReport}\n`);
                }
                const latencies = summary.items.map((it) => it.result.timings.totalMs).sort((a, b) => a - b);
                const p95 = latencies.length > 0 ? latencies[Math.min(latencies.length - 1, Math.ceil(0.95 * latencies.length) - 1)] : 0;
                const passRate = summary.totalRequests > 0 ? (summary.passedRequests / summary.totalRequests) * 100 : 100;
                const slaOk = (opts.maxP95 === undefined || p95 <= Number(opts.maxP95)) &&
                    (opts.minPassRate === undefined || passRate >= Number(opts.minPassRate));
                exitCode =
                    summary.status === 'completed' && summary.failedRequests === 0 && summary.failedAssertions === 0 && slaOk
                        ? 0
                        : 1;
            }
            catch (err) {
                process.stderr.write(`Postpecker CLI error: ${err instanceof Error ? err.message : String(err)}\n`);
                exitCode = 2;
            }
        };
        if (!opts.watch) {
            await execute();
            return;
        }
        const stop = () => watchController.abort();
        process.once('SIGINT', stop);
        process.once('SIGTERM', stop);
        try {
            process.stderr.write('Watching collection inputs. Requests rerun on file changes; Ctrl+C stops.\n');
            await watchCollectionFiles([collectionPath, opts.environment, opts.data].filter((path) => Boolean(path)), execute, watchController.signal);
        }
        catch (error) {
            process.stderr.write(`Postpecker watch error: ${error instanceof Error ? error.message : String(error)}\n`);
            exitCode = 2;
        }
        finally {
            process.off('SIGINT', stop);
            process.off('SIGTERM', stop);
        }
    });
    await program.parseAsync(argv);
    return exitCode;
}
if (import.meta.url === `file://${process.argv[1]}`) {
    runCli(process.argv).then((code) => process.exit(code));
}
//# sourceMappingURL=cli-run.js.map