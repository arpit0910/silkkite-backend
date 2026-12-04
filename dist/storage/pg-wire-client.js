import { createHash } from 'node:crypto';
import net from 'node:net';
function writeInt32BE(buf, val, offset) {
    buf.writeInt32BE(val, offset);
}
function buildStartupPacket(user, database) {
    const params = Buffer.from(`user\0${user}\0database\0${database}\0\0`, 'utf8');
    const pkt = Buffer.alloc(8 + params.length);
    pkt.writeInt32BE(8 + params.length, 0);
    pkt.writeInt32BE(196608, 4); // protocol 3.0
    params.copy(pkt, 8);
    return pkt;
}
function frameMsg(typeChar, payload) {
    const out = Buffer.alloc(5 + payload.length);
    out.writeUInt8(typeChar.charCodeAt(0), 0);
    writeInt32BE(out, 4 + payload.length, 1);
    payload.copy(out, 5);
    return out;
}
/**
 * Minimal zero-dependency PostgreSQL v3 wire-protocol client over TCP,
 * supporting simple queries (DDL/migrations) and extended parameterized queries ($1..$n).
 */
export class PgWireClient {
    config;
    socket = null;
    rxBuf = Buffer.alloc(0);
    waiters = [];
    msgQueue = [];
    constructor(config) {
        this.config = config;
    }
    async connect() {
        if (this.socket)
            return;
        await new Promise((resolve, reject) => {
            const sock = net.createConnection({ host: this.config.host, port: this.config.port }, () => {
                sock.write(buildStartupPacket(this.config.user, this.config.database));
                resolve();
            });
            sock.on('data', (chunk) => {
                this.rxBuf = Buffer.concat([this.rxBuf, chunk]);
                this.drainFrames();
            });
            sock.on('error', reject);
            this.socket = sock;
        });
        while (true) {
            const msg = await this.nextMessage();
            if (msg.type === 'R') {
                const authType = msg.payload.readInt32BE(0);
                if (authType === 0)
                    continue;
                if (authType === 3) {
                    this.socket.write(frameMsg('p', Buffer.from(`${this.config.password ?? ''}\0`, 'utf8')));
                }
                else if (authType === 5) {
                    const salt = msg.payload.subarray(4, 8);
                    const inner = createHash('md5').update(`${this.config.password ?? ''}${this.config.user}`).digest('hex');
                    const outer = createHash('md5').update(Buffer.concat([Buffer.from(inner, 'utf8'), salt])).digest('hex');
                    this.socket.write(frameMsg('p', Buffer.from(`md5${outer}\0`, 'utf8')));
                }
                else {
                    throw new Error(`Unsupported PostgreSQL auth method: ${authType}`);
                }
            }
            else if (msg.type === 'E') {
                throw new Error(this.parseError(msg.payload));
            }
            else if (msg.type === 'Z') {
                break;
            }
        }
    }
    async close() {
        if (!this.socket)
            return;
        try {
            this.socket.write(frameMsg('X', Buffer.alloc(0)));
        }
        catch {
            // ignore
        }
        this.socket.destroy();
        this.socket = null;
    }
    drainFrames() {
        while (this.rxBuf.length >= 5) {
            const type = String.fromCharCode(this.rxBuf.readUInt8(0));
            const len = this.rxBuf.readInt32BE(1);
            const total = 1 + len;
            if (this.rxBuf.length < total)
                break;
            const payload = this.rxBuf.subarray(5, total);
            this.rxBuf = this.rxBuf.subarray(total);
            const msg = { type, payload };
            const waiter = this.waiters.shift();
            if (waiter)
                waiter(msg);
            else
                this.msgQueue.push(msg);
        }
    }
    nextMessage() {
        const queued = this.msgQueue.shift();
        if (queued)
            return Promise.resolve(queued);
        return new Promise((resolve) => {
            this.waiters.push(resolve);
        });
    }
    parseError(payload) {
        const parts = [];
        let i = 0;
        while (i < payload.length) {
            const code = payload.readUInt8(i);
            if (code === 0)
                break;
            const end = payload.indexOf(0, i + 1);
            if (end === -1)
                break;
            const val = payload.subarray(i + 1, end).toString('utf8');
            if (code === 77 || code === 67)
                parts.push(val); // M = message, C = code
            i = end + 1;
        }
        return parts.join(': ') || 'PostgreSQL error';
    }
    async query(sql, params = []) {
        await this.connect();
        if (params.length === 0) {
            const qBuf = Buffer.from(`${sql}\0`, 'utf8');
            this.socket.write(frameMsg('Q', qBuf));
        }
        else {
            const sqlBuf = Buffer.from(`\0${sql}\0`, 'utf8');
            const parsePayload = Buffer.alloc(sqlBuf.length + 2);
            sqlBuf.copy(parsePayload, 0);
            parsePayload.writeInt16BE(0, sqlBuf.length);
            const paramBuffers = params.map((p) => p === null || p === undefined ? null : Buffer.from(String(p), 'utf8'));
            const bindParts = [
                Buffer.from('\0\0', 'utf8'), // portal "", stmt ""
                Buffer.from([0, 0]), // 0 param format codes (all text)
                Buffer.from([(paramBuffers.length >> 8) & 0xff, paramBuffers.length & 0xff]),
            ];
            for (const pb of paramBuffers) {
                const lenBuf = Buffer.alloc(4);
                if (pb === null) {
                    lenBuf.writeInt32BE(-1, 0);
                    bindParts.push(lenBuf);
                }
                else {
                    lenBuf.writeInt32BE(pb.length, 0);
                    bindParts.push(lenBuf, pb);
                }
            }
            bindParts.push(Buffer.from([0, 0])); // 0 result format codes (all text)
            const describePayload = Buffer.from('P\0', 'utf8');
            const execPayload = Buffer.from('\0\0\0\0\0', 'utf8'); // portal "", maxRows 0
            this.socket.write(Buffer.concat([
                frameMsg('P', parsePayload),
                frameMsg('B', Buffer.concat(bindParts)),
                frameMsg('D', describePayload),
                frameMsg('E', execPayload),
                frameMsg('S', Buffer.alloc(0)),
            ]));
        }
        let columns = [];
        const rows = [];
        let rowCount = null;
        let errMsg = null;
        while (true) {
            const msg = await this.nextMessage();
            if (msg.type === 'T') {
                const count = msg.payload.readInt16BE(0);
                columns = [];
                let offset = 2;
                for (let i = 0; i < count; i += 1) {
                    const end = msg.payload.indexOf(0, offset);
                    const name = msg.payload.subarray(offset, end).toString('utf8');
                    const oid = msg.payload.readInt32BE(end + 7);
                    columns.push({ name, oid });
                    offset = end + 19;
                }
            }
            else if (msg.type === 'D') {
                const count = msg.payload.readInt16BE(0);
                const row = {};
                let offset = 2;
                for (let i = 0; i < count; i += 1) {
                    const len = msg.payload.readInt32BE(offset);
                    offset += 4;
                    const col = columns[i];
                    if (len === -1) {
                        row[col.name] = null;
                    }
                    else {
                        const raw = msg.payload.subarray(offset, offset + len).toString('utf8');
                        offset += len;
                        // OID 20/21/23 = int8/int2/int4; OID 114/3802 = json/jsonb
                        if (col.oid === 23 || col.oid === 21 || col.oid === 20)
                            row[col.name] = Number(raw);
                        else if (col.oid === 114 || col.oid === 3802)
                            row[col.name] = JSON.parse(raw);
                        else
                            row[col.name] = raw;
                    }
                }
                rows.push(row);
            }
            else if (msg.type === 'C') {
                const tag = msg.payload.subarray(0, msg.payload.length - 1).toString('utf8');
                const m = /(\d+)$/.exec(tag);
                rowCount = m ? Number(m[1]) : rows.length;
            }
            else if (msg.type === 'E') {
                errMsg = this.parseError(msg.payload);
            }
            else if (msg.type === 'Z') {
                if (errMsg)
                    throw new Error(errMsg);
                return { rows, rowCount: rowCount ?? rows.length };
            }
        }
    }
}
//# sourceMappingURL=pg-wire-client.js.map