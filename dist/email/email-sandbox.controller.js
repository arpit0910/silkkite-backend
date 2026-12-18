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
import { Body, Controller, Delete, Get, Header, Inject, NotFoundException, Param, Patch, Post, Query, Req, Res } from '@nestjs/common';
import { z } from 'zod';
import { RequireRole } from '../auth/auth.guard.js';
import { ControlPlaneStore } from '../storage/control-plane-store.js';
import { EmailSandboxService } from './email-sandbox.service.js';
const InboxName = z.object({ name: z.string().trim().min(1).max(80) });
const CreateInbox = z.object({ name: z.string().trim().min(1).max(80), workspaceId: z.string().min(1).max(160) });
let EmailSandboxController = class EmailSandboxController {
    emails;
    store;
    constructor(emails, store) {
        this.emails = emails;
        this.store = store;
    }
    list(req, workspaceId) { const result = this.emails.listInboxes(req.authUser.organisationId, workspaceId); if (!result)
        throw new NotFoundException({ code: 'WORKSPACE_NOT_FOUND', message: 'Workspace not found' }); return result; }
    create(req, body) { const input = CreateInbox.parse(body); if (!this.store.getWorkspaceForOrg(input.workspaceId, req.authUser.organisationId))
        throw new NotFoundException({ code: 'WORKSPACE_NOT_FOUND', message: 'Workspace not found' }); return this.emails.createInbox(req.authUser.organisationId, input.workspaceId, req.authUser.userId, input.name); }
    settings(req, id) { const result = this.emails.settings(req.authUser.organisationId, id); if (!result)
        throw new NotFoundException({ code: 'INBOX_NOT_FOUND', message: 'Inbox not found' }); return result; }
    rename(req, id, body) { const input = InboxName.parse(body); if (!this.emails.renameInbox(req.authUser.organisationId, id, input.name))
        throw new NotFoundException({ code: 'INBOX_NOT_FOUND', message: 'Inbox not found' }); return { ok: true }; }
    async rotate(req, id) { const result = await this.emails.rotateCredentials(req.authUser.organisationId, id); if (!result)
        throw new NotFoundException({ code: 'INBOX_NOT_FOUND', message: 'Inbox not found' }); return result; }
    remove(req, id) { if (!this.emails.deleteInbox(req.authUser.organisationId, id))
        throw new NotFoundException({ code: 'INBOX_NOT_FOUND', message: 'Inbox not found' }); return { ok: true }; }
    messages(req, id, q = ' ', limit = '25', offset = '0') {
        const safeLimit = Math.min(100, Math.max(1, Number.parseInt(limit, 10) || 25));
        const safeOffset = Math.max(0, Number.parseInt(offset, 10) || 0);
        const result = this.emails.listMessages(req.authUser.organisationId, id, q.trim(), safeLimit, safeOffset);
        if (!result)
            throw new NotFoundException({ code: 'INBOX_NOT_FOUND', message: 'Inbox not found' });
        return result;
    }
    clear(req, id) { if (!this.emails.settings(req.authUser.organisationId, id))
        throw new NotFoundException({ code: 'INBOX_NOT_FOUND', message: 'Inbox not found' }); return { deleted: this.emails.clearMessages(req.authUser.organisationId, id) }; }
    message(req, id, messageId) { const result = this.emails.getMessage(req.authUser.organisationId, id, messageId); if (!result)
        throw new NotFoundException({ code: 'MESSAGE_NOT_FOUND', message: 'Message not found' }); return result; }
    removeMessage(req, id, messageId) { if (!this.emails.deleteMessage(req.authUser.organisationId, id, messageId))
        throw new NotFoundException({ code: 'MESSAGE_NOT_FOUND', message: 'Message not found' }); return { ok: true }; }
    async source(req, id, messageId, res) { const source = this.emails.source(req.authUser.organisationId, id, messageId); if (!source)
        throw new NotFoundException({ code: 'MESSAGE_NOT_FOUND', message: 'Message not found' }); res.setHeader('Content-Disposition', `attachment; filename="${messageId}.eml"`); res.setHeader('X-Content-Type-Options', 'nosniff'); res.send(source); }
    async attachment(req, id, messageId, attachmentId, res) { const result = this.emails.attachment(req.authUser.organisationId, id, messageId, attachmentId); if (!result)
        throw new NotFoundException({ code: 'ATTACHMENT_NOT_FOUND', message: 'Attachment not found' }); res.setHeader('Content-Type', result.contentType); res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(result.filename)}`); res.setHeader('X-Content-Type-Options', 'nosniff'); res.send(result.data); }
};
__decorate([
    Get('inboxes'),
    __param(0, Req()),
    __param(1, Query('workspaceId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", void 0)
], EmailSandboxController.prototype, "list", null);
__decorate([
    Post('inboxes'),
    RequireRole('EDITOR'),
    __param(0, Req()),
    __param(1, Body()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", void 0)
], EmailSandboxController.prototype, "create", null);
__decorate([
    Get('inboxes/:id/settings'),
    __param(0, Req()),
    __param(1, Param('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", void 0)
], EmailSandboxController.prototype, "settings", null);
__decorate([
    Patch('inboxes/:id'),
    RequireRole('EDITOR'),
    __param(0, Req()),
    __param(1, Param('id')),
    __param(2, Body()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, Object]),
    __metadata("design:returntype", void 0)
], EmailSandboxController.prototype, "rename", null);
__decorate([
    Post('inboxes/:id/credentials/rotate'),
    RequireRole('EDITOR'),
    __param(0, Req()),
    __param(1, Param('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", Promise)
], EmailSandboxController.prototype, "rotate", null);
__decorate([
    Delete('inboxes/:id'),
    RequireRole('EDITOR'),
    __param(0, Req()),
    __param(1, Param('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", void 0)
], EmailSandboxController.prototype, "remove", null);
__decorate([
    Get('inboxes/:id/messages'),
    __param(0, Req()),
    __param(1, Param('id')),
    __param(2, Query('q')),
    __param(3, Query('limit')),
    __param(4, Query('offset')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, Object, Object, Object]),
    __metadata("design:returntype", void 0)
], EmailSandboxController.prototype, "messages", null);
__decorate([
    Delete('inboxes/:id/messages'),
    RequireRole('EDITOR'),
    __param(0, Req()),
    __param(1, Param('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", void 0)
], EmailSandboxController.prototype, "clear", null);
__decorate([
    Get('inboxes/:id/messages/:messageId'),
    __param(0, Req()),
    __param(1, Param('id')),
    __param(2, Param('messageId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, String]),
    __metadata("design:returntype", void 0)
], EmailSandboxController.prototype, "message", null);
__decorate([
    Delete('inboxes/:id/messages/:messageId'),
    RequireRole('EDITOR'),
    __param(0, Req()),
    __param(1, Param('id')),
    __param(2, Param('messageId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, String]),
    __metadata("design:returntype", void 0)
], EmailSandboxController.prototype, "removeMessage", null);
__decorate([
    Get('inboxes/:id/messages/:messageId/source'),
    Header('Content-Type', 'message/rfc822'),
    __param(0, Req()),
    __param(1, Param('id')),
    __param(2, Param('messageId')),
    __param(3, Res()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, String, Object]),
    __metadata("design:returntype", Promise)
], EmailSandboxController.prototype, "source", null);
__decorate([
    Get('inboxes/:id/messages/:messageId/attachments/:attachmentId'),
    __param(0, Req()),
    __param(1, Param('id')),
    __param(2, Param('messageId')),
    __param(3, Param('attachmentId')),
    __param(4, Res()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, String, String, Object]),
    __metadata("design:returntype", Promise)
], EmailSandboxController.prototype, "attachment", null);
EmailSandboxController = __decorate([
    Controller('email-sandbox'),
    __param(0, Inject(EmailSandboxService)),
    __param(1, Inject(ControlPlaneStore)),
    __metadata("design:paramtypes", [EmailSandboxService, ControlPlaneStore])
], EmailSandboxController);
export { EmailSandboxController };
//# sourceMappingURL=email-sandbox.controller.js.map