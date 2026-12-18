import { Body, Controller, Delete, Get, Header, Inject, NotFoundException, Param, Patch, Post, Query, Req, Res } from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { RequireRole, type AuthedRequest } from '../auth/auth.guard.js';
import { ControlPlaneStore } from '../storage/control-plane-store.js';
import { EmailSandboxService } from './email-sandbox.service.js';

const InboxName=z.object({name:z.string().trim().min(1).max(80)});
const CreateInbox=z.object({name:z.string().trim().min(1).max(80),workspaceId:z.string().min(1).max(160)});
@Controller('email-sandbox')
export class EmailSandboxController {
  constructor(@Inject(EmailSandboxService) private readonly emails: EmailSandboxService,@Inject(ControlPlaneStore) private readonly store:ControlPlaneStore) {}
  @Get('inboxes') list(@Req() req:AuthedRequest,@Query('workspaceId') workspaceId:string){const result=this.emails.listInboxes(req.authUser.organisationId,workspaceId);if(!result)throw new NotFoundException({code:'WORKSPACE_NOT_FOUND',message:'Workspace not found'});return result;}
  @Post('inboxes') @RequireRole('EDITOR') create(@Req() req:AuthedRequest,@Body() body:unknown){const input=CreateInbox.parse(body);if(!this.store.getWorkspaceForOrg(input.workspaceId,req.authUser.organisationId))throw new NotFoundException({code:'WORKSPACE_NOT_FOUND',message:'Workspace not found'});return this.emails.createInbox(req.authUser.organisationId,input.workspaceId,req.authUser.userId,input.name);}
  @Get('inboxes/:id/settings') settings(@Req() req:AuthedRequest,@Param('id') id:string){const result=this.emails.settings(req.authUser.organisationId,id);if(!result)throw new NotFoundException({code:'INBOX_NOT_FOUND',message:'Inbox not found'});return result;}
  @Patch('inboxes/:id') @RequireRole('EDITOR') rename(@Req() req:AuthedRequest,@Param('id') id:string,@Body() body:unknown){const input=InboxName.parse(body);if(!this.emails.renameInbox(req.authUser.organisationId,id,input.name))throw new NotFoundException({code:'INBOX_NOT_FOUND',message:'Inbox not found'});return {ok:true};}
  @Post('inboxes/:id/credentials/rotate') @RequireRole('EDITOR') async rotate(@Req() req:AuthedRequest,@Param('id') id:string){const result=await this.emails.rotateCredentials(req.authUser.organisationId,id);if(!result)throw new NotFoundException({code:'INBOX_NOT_FOUND',message:'Inbox not found'});return result;}
  @Delete('inboxes/:id') @RequireRole('EDITOR') remove(@Req() req:AuthedRequest,@Param('id') id:string){if(!this.emails.deleteInbox(req.authUser.organisationId,id))throw new NotFoundException({code:'INBOX_NOT_FOUND',message:'Inbox not found'});return {ok:true};}
  @Get('inboxes/:id/messages') messages(@Req() req:AuthedRequest,@Param('id') id:string,@Query('q') q=' ',@Query('limit') limit='25',@Query('offset') offset='0'){
    const safeLimit=Math.min(100,Math.max(1,Number.parseInt(limit,10)||25));const safeOffset=Math.max(0,Number.parseInt(offset,10)||0);
    const result=this.emails.listMessages(req.authUser.organisationId,id,q.trim(),safeLimit,safeOffset);if(!result)throw new NotFoundException({code:'INBOX_NOT_FOUND',message:'Inbox not found'});return result;
  }
  @Delete('inboxes/:id/messages') @RequireRole('EDITOR') clear(@Req() req:AuthedRequest,@Param('id') id:string){if(!this.emails.settings(req.authUser.organisationId,id))throw new NotFoundException({code:'INBOX_NOT_FOUND',message:'Inbox not found'});return {deleted:this.emails.clearMessages(req.authUser.organisationId,id)};}
  @Get('inboxes/:id/messages/:messageId') message(@Req() req:AuthedRequest,@Param('id') id:string,@Param('messageId') messageId:string){const result=this.emails.getMessage(req.authUser.organisationId,id,messageId);if(!result)throw new NotFoundException({code:'MESSAGE_NOT_FOUND',message:'Message not found'});return result;}
  @Delete('inboxes/:id/messages/:messageId') @RequireRole('EDITOR') removeMessage(@Req() req:AuthedRequest,@Param('id') id:string,@Param('messageId') messageId:string){if(!this.emails.deleteMessage(req.authUser.organisationId,id,messageId))throw new NotFoundException({code:'MESSAGE_NOT_FOUND',message:'Message not found'});return {ok:true};}
  @Get('inboxes/:id/messages/:messageId/source') @Header('Content-Type','message/rfc822') async source(@Req() req:AuthedRequest,@Param('id') id:string,@Param('messageId') messageId:string,@Res() res:Response){const source=this.emails.source(req.authUser.organisationId,id,messageId);if(!source)throw new NotFoundException({code:'MESSAGE_NOT_FOUND',message:'Message not found'});res.setHeader('Content-Disposition',`attachment; filename="${messageId}.eml"`);res.setHeader('X-Content-Type-Options','nosniff');res.send(source);}
  @Get('inboxes/:id/messages/:messageId/attachments/:attachmentId') async attachment(@Req() req:AuthedRequest,@Param('id') id:string,@Param('messageId') messageId:string,@Param('attachmentId') attachmentId:string,@Res() res:Response){const result=this.emails.attachment(req.authUser.organisationId,id,messageId,attachmentId);if(!result)throw new NotFoundException({code:'ATTACHMENT_NOT_FOUND',message:'Attachment not found'});res.setHeader('Content-Type',result.contentType);res.setHeader('Content-Disposition',`attachment; filename*=UTF-8''${encodeURIComponent(result.filename)}`);res.setHeader('X-Content-Type-Options','nosniff');res.send(result.data);}
}
