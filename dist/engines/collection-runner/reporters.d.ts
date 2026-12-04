import type { CollectionRunSummary } from './index.js';
export declare function formatJsonReport(summary: CollectionRunSummary, secretValues?: string[]): string;
export declare function formatJunitReport(summary: CollectionRunSummary, suiteName?: string): string;
export declare function formatHtmlReport(summary: CollectionRunSummary, suiteName?: string): string;
