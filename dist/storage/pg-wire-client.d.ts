import type { PgClientLike, PgQueryResult } from './postgres-storage.js';
/**
 * Minimal zero-dependency PostgreSQL v3 wire-protocol client over TCP,
 * supporting simple queries (DDL/migrations) and extended parameterized queries ($1..$n).
 */
export declare class PgWireClient implements PgClientLike {
    private readonly config;
    private socket;
    private rxBuf;
    private waiters;
    private msgQueue;
    constructor(config: {
        host: string;
        port: number;
        user: string;
        database: string;
        password?: string;
    });
    connect(): Promise<void>;
    close(): Promise<void>;
    private drainFrames;
    private nextMessage;
    private parseError;
    query<R = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<PgQueryResult<R>>;
}
