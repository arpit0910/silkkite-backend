var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
import { Inject, Injectable } from '@nestjs/common';
import { chmod, mkdir, readdir, rename, stat, unlink } from 'node:fs/promises';
import { join, dirname, resolve } from 'node:path';
import { ControlPlaneStore } from '../storage/control-plane-store.js';
let BackupService = class BackupService {
    store;
    timer;
    active = null;
    lastSuccess = null;
    lastFailure = null;
    constructor(store) {
        this.store = store;
    }
    get directory() { return resolve(process.env.BACKUP_DIR || join(dirname(process.env.SQLITE_DB_PATH || './.postpecker-data/postpecker.sqlite'), 'backups')); }
    onModuleInit() {
        if (process.env.SQLITE_DB_PATH === ':memory:' || process.env.NODE_ENV === 'test' || process.env.BACKUP_ENABLED === 'false')
            return;
        const minutes = Number(process.env.BACKUP_INTERVAL_MINUTES || 1440);
        if (!Number.isFinite(minutes) || minutes < 1)
            throw new Error('BACKUP_INTERVAL_MINUTES must be at least 1.');
        this.timer = setInterval(() => { void this.create().catch(() => { }); }, minutes * 60_000);
        this.timer.unref();
        void this.create().catch(() => { });
    }
    async onModuleDestroy() { clearInterval(this.timer); await this.active?.catch(() => { }); }
    async list() {
        try {
            const names = (await readdir(this.directory)).filter(name => /^silkkite-[\dTZ-]+\.sqlite$/.test(name)).sort().reverse();
            return Promise.all(names.map(async (name) => ({ name, bytes: (await stat(join(this.directory, name))).size })));
        }
        catch {
            return [];
        }
    }
    create() {
        if (this.active)
            return this.active;
        this.active = (async () => {
            await mkdir(this.directory, { recursive: true, mode: 0o700 });
            const name = `silkkite-${new Date().toISOString().replace(/[:.]/g, '-')}.sqlite`;
            const target = join(this.directory, name);
            await this.store.sqlite.backupTo(target + '.tmp');
            await chmod(target + '.tmp', 0o600);
            await rename(target + '.tmp', target);
            this.lastSuccess = new Date().toISOString();
            this.lastFailure = null;
            const keep = Math.max(1, Math.min(100, Number(process.env.BACKUP_KEEP || 7) || 7));
            for (const old of (await this.list()).slice(keep))
                await unlink(join(this.directory, old.name));
            return name;
        })().catch(error => { this.lastFailure = new Date().toISOString(); throw error; }).finally(() => { this.active = null; });
        return this.active;
    }
};
BackupService = __decorate([
    Injectable(),
    __param(0, Inject(ControlPlaneStore)),
    __metadata("design:paramtypes", [ControlPlaneStore])
], BackupService);
export { BackupService };
//# sourceMappingURL=backup.service.js.map