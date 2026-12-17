import { fetchVault } from '../services/vault-fetch.js';
import { DesignRulesSchema } from '../contracts/design-rules.js';
import { sealSecret } from '../auth/encryption.js';
import { resolveManagedSecret, secretContext } from '../services/managed-vault.js';
import { createHash } from 'node:crypto';
import type { CollectionReview } from '../contracts/collection-review.js';
import { reviewSpecChanges, affectedRequestsForSpec } from '../engines/enterprise-connectors/spec-review.js';
import { getRequestChanges } from '../engines/import-export/change-impact.js';
import {
  BadRequestException,
  Body,
  Controller,
  ConflictException,
  Delete,
  Get,
  Header,
  HttpCode,
  ForbiddenException,
  Inject,
  NotFoundException,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import YAML from 'yaml';
import {
  CollectionSchema,
  EnvironmentSchema,
  FolderSchema,
  RequestDefinitionSchema,
  SavedExampleSchema,
  WorkspaceSchema,
  type Collection,
  type AuthConfig,
} from '../contracts/index.js';
import { z } from 'zod';
import { RequireRole, type AuthedRequest } from '../auth/auth.guard.js';
import { newId } from '../auth/session.js';
import { ControlPlaneStore } from '../storage/control-plane-store.js';
import { importOpenApi3, lintCollectionGovernance, parseOpenApiText } from '../engines/import-export/openapi.js';
import {
  exportOpenApi3Collection,
  exportPostmanV21Collection,
  importPostmanCollection,
} from '../engines/import-export/index.js';
import { generateCollectionSdk } from '../engines/sdk-generator/index.js';
import {
  buildAwsSigV4Headers,
  computeSimpleLineDiff,
  parseGitRepoCoordinates,
  validateAndOutlineOpenApi,
} from '../engines/enterprise-connectors/index.js';

const CreateWorkspaceBody = z.object({
  name: z.string().min(1).max(200),
  visibility: z.enum(['private', 'team', 'organisation']).default('team'),
});

@Controller()
export class WorkspaceController {
  constructor(@Inject(ControlPlaneStore) private readonly store: ControlPlaneStore) {}

  @Get('workspaces')
  listWorkspaces(@Req() req: AuthedRequest) {
    return { items: this.store.listWorkspacesForOrg(req.authUser.organisationId) };
  }

  @Post('workspaces')
  @RequireRole('EDITOR')
  createWorkspace(@Req() req: AuthedRequest, @Body() rawBody: unknown) {
    const input = CreateWorkspaceBody.parse(rawBody);
    const ws = WorkspaceSchema.parse({
      id: newId('ws'),
      organisationId: req.authUser.organisationId,
      projectId: `proj-${req.authUser.organisationId}`,
      name: input.name,
      visibility: input.visibility,
      defaultAuth: { type: 'none' },
      version: 1,
    });
    const saved = this.store.sqlite.upsertWorkspace(ws);
    this.store.workspaceOrgIndex.set(saved.id, saved.organisationId);
    return saved;
  }

  @Patch('workspaces/:id')
  @RequireRole('EDITOR')
  updateWorkspace(@Req() req: AuthedRequest, @Param('id') id: string, @Body() rawBody: unknown) {
    const existing = this.store.getWorkspaceForOrg(id, req.authUser.organisationId);
    if (!existing) {
      throw new NotFoundException({ code: 'WORKSPACE_NOT_FOUND', message: 'Workspace not found' });
    }
    const body = (rawBody ?? {}) as Partial<typeof existing>;
    const merged = WorkspaceSchema.parse({
      ...existing,
      ...body,
      id: existing.id,
      organisationId: existing.organisationId,
      projectId: existing.projectId,
      version: existing.version + 1,
    });
    const saved = this.store.sqlite.upsertWorkspace(merged);
    this.store.workspaceOrgIndex.set(saved.id, saved.organisationId);
    return saved;
  }

  @Get('workspaces/:id/backup')
  @RequireRole('ADMIN')
  exportWorkspaceBackup(@Req() req: AuthedRequest, @Param('id') id: string) {
    const ws = this.store.getWorkspaceForOrg(id, req.authUser.organisationId);
    if (!ws) {
      throw new NotFoundException({ code: 'WORKSPACE_NOT_FOUND', message: 'Workspace not found' });
    }
    const collections = this.store.sqlite.listCollections(ws.id);
    const folders = collections.flatMap((c) => this.store.sqlite.listFolders(c.id));
    const requests = this.store.sqlite.listWorkspaceRequests(ws.id);
    const environments = this.store.sqlite.listEnvironments(ws.id);
    const examples = requests.flatMap((r) => this.store.sqlite.listExamples(r.id));
    return {
      format: 'silkkite-workspace-backup-v1',
      exportedAt: new Date().toISOString(),
      workspace: ws,
      collections,
      folders,
      requests,
      environments,
      examples,
    };
  }

  @Get('collections')
  listCollections(@Req() req: AuthedRequest, @Query('workspaceId') workspaceId?: string) {
    if (!req.headers.authorization?.startsWith('Bearer ')) {
      throw new UnauthorizedException({
        code: 'AUTH_REQUIRED',
        message: 'Please sign in to access collections',
      });
    }
    const workspaces = this.store.listWorkspacesForOrg(req.authUser.organisationId);
    const targetWs = workspaceId ? workspaces.find((w) => w.id === workspaceId) : workspaces[0];
    if (!targetWs) {
      throw new NotFoundException({ code: 'WORKSPACE_NOT_FOUND', message: 'Workspace not found' });
    }
    const ownCollections = this.store.sqlite.listCollections(targetWs.id);
    const linkedCollections = this.store.sqlite.listLinkedCollectionsForUser(req.authUser.userId);
    const seenIds = new Set(ownCollections.map((c) => c.id));
    const collections: Array<Collection & { isJoined?: boolean }> = [...ownCollections];
    for (const c of linkedCollections) {
      if (!seenIds.has(c.id)) {
        seenIds.add(c.id);
        collections.push({ ...c, isJoined: true });
      }
    }
    const folders = collections.flatMap((c) => this.store.sqlite.listFolders(c.id));
    const requests = [...this.store.sqlite.listWorkspaceRequests(targetWs.id), ...collections.filter(c => c.workspaceId !== targetWs.id).flatMap(c => this.store.sqlite.listRequests(c.id))];
    const examples = requests.flatMap((r) => this.store.sqlite.listExamples(r.id));
    return { items: collections, folders, requests, examples };
  }

  @Get('collections/:id/code')
  getCollectionCode(@Req() req: AuthedRequest, @Param('id') id: string) {
    const owned = this.store.getCollectionForOrg(id, req.authUser.organisationId);
    const linked = !owned && this.store.sqlite.isUserLinkedToCollection(req.authUser.userId, id);
    if (!owned && !linked) {
      throw new NotFoundException({ code: 'COLLECTION_NOT_FOUND', message: 'Collection not found' });
    }
    return {
      collectionId: id,
      code: this.store.sqlite.getOrCreateCollectionCode(id),
    };
  }

  @Get('collections/:id/joined-members')
  listJoinedMembers(@Req() req: AuthedRequest, @Param('id') id: string) {
    const owned = this.store.getCollectionForOrg(id, req.authUser.organisationId);
    if (!owned) {
      throw new NotFoundException({ code: 'COLLECTION_NOT_FOUND', message: 'Collection not found' });
    }
    return {
      items: this.store.sqlite.listCollectionJoinedUsers(id),
    };
  }

  @Delete('collections/:id/joined-members/:userId')
  @RequireRole('EDITOR')
  removeJoinedMember(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Param('userId') userId: string,
  ) {
    const owned = this.store.getCollectionForOrg(id, req.authUser.organisationId);
    if (!owned) {
      throw new NotFoundException({ code: 'COLLECTION_NOT_FOUND', message: 'Collection not found' });
    }
    const removed = this.store.sqlite.unlinkUserFromCollection(userId, id);
    return { removed, userId };
  }

  @Post('collections/join')
  joinCollectionByCode(@Req() req: AuthedRequest, @Body() rawBody: unknown) {
    const body = z.object({ code: z.string().min(1).max(64) }).parse(rawBody);
    const col = this.store.sqlite.getCollectionByCode(body.code);
    if (!col) {
      throw new NotFoundException({ code: 'COLLECTION_CODE_NOT_FOUND', message: 'Invalid or unknown collection code' });
    }
    this.store.sqlite.linkUserToCollection(req.authUser.userId, col.id);
    this.store.recordAudit({
      organisationId: req.authUser.organisationId,
      actorId: req.authUser.userId,
      action: 'collection.joined_by_code',
      resourceType: 'collection',
      resourceId: col.id,
      metadata: { code: body.code.trim().toUpperCase() },
    });
    return {
      joined: true,
      collection: col,
      code: this.store.sqlite.getOrCreateCollectionCode(col.id),
    };
  }

  @Delete('collections/:id/leave')
  leaveJoinedCollection(@Req() req: AuthedRequest, @Param('id') id: string) {
    const removed = this.store.sqlite.unlinkUserFromCollection(req.authUser.userId, id);
    if (!removed) {
      throw new NotFoundException({
        code: 'COLLECTION_LINK_NOT_FOUND',
        message: 'Joined collection link not found for this account',
      });
    }
    this.store.recordAudit({
      organisationId: req.authUser.organisationId,
      actorId: req.authUser.userId,
      action: 'collection.left',
      resourceType: 'collection',
      resourceId: id,
      metadata: {},
    });
    return { removed: true, id };
  }

  @Post('collections/merge')
  @RequireRole('EDITOR')
  mergeCollections(@Req() req: AuthedRequest, @Body() rawBody: unknown) {
    const body = z
      .object({
        workspaceId: z.string().min(1),
        collectionIds: z.array(z.string().min(1)).min(2).max(20),
        name: z.string().min(1).max(200),
        deleteSources: z.boolean().default(false),
      })
      .parse(rawBody);

    const ws = this.store.getWorkspaceForOrg(body.workspaceId, req.authUser.organisationId);
    if (!ws) throw new NotFoundException({ code: 'WORKSPACE_NOT_FOUND', message: 'Workspace not found' });

    const sourceCols: Collection[] = [];
    for (const cid of body.collectionIds) {
      const owned = this.store.getCollectionForOrg(cid, req.authUser.organisationId);
      const linked =
        !owned && this.store.sqlite.isUserLinkedToCollection(req.authUser.userId, cid)
          ? this.store.sqlite.getCollection(cid)
          : null;
      const col = owned ?? linked;
      if (!col) {
        throw new NotFoundException({ code: 'COLLECTION_NOT_FOUND', message: `Collection "${cid}" not found` });
      }
      sourceCols.push(col);
    }

    const mergedVarMap = new Map<string, Collection['variables'][number]>();
    for (const col of sourceCols) {
      for (const v of col.variables ?? []) {
        mergedVarMap.set(v.key, { ...v, id: newId('cvar') });
      }
    }

    const mergedCol = this.store.sqlite.saveCollection({
      id: newId('col'),
      workspaceId: ws.id,
      name: body.name.trim(),
      description: sourceCols.map((c) => c.description).filter(Boolean).join('\n\n'),
      auth: sourceCols[0]?.auth ?? { type: 'none' },
      scripts: {
        preRequest: {
          code: sourceCols.map((c) => c.scripts?.preRequest?.code ?? '').filter(Boolean).join('\n\n'),
          approved: sourceCols.every((c) => c.scripts?.preRequest?.approved ?? true),
        },
        postResponse: {
          code: sourceCols.map((c) => c.scripts?.postResponse?.code ?? '').filter(Boolean).join('\n\n'),
          approved: sourceCols.every((c) => c.scripts?.postResponse?.approved ?? true),
        },
      },
      variables: [...mergedVarMap.values()],
      sortOrder: 0,
      version: 1,
    });

    let requestCount = 0;
    for (const col of sourceCols) {
      const folderMap = new Map<string, string>();
      const folders = this.store.sqlite.listFolders(col.id);
      for (const f of folders) folderMap.set(f.id, newId('fld'));
      for (const f of folders) {
        this.store.sqlite.saveFolder({
          ...f,
          id: folderMap.get(f.id)!,
          workspaceId: ws.id,
          collectionId: mergedCol.id,
          parentFolderId: f.parentFolderId ? (folderMap.get(f.parentFolderId) ?? null) : null,
          version: 1,
        });
      }
      const reqs = this.store.sqlite.listRequests(col.id);
      for (const r of reqs) {
        requestCount += 1;
        this.store.sqlite.saveRequest({
          ...r,
          id: newId('req'),
          workspaceId: ws.id,
          collectionId: mergedCol.id,
          folderId: r.folderId ? (folderMap.get(r.folderId) ?? null) : null,
          version: 1,
        });
      }
      // Never delete source collections automatically; users delete collections explicitly.
    }

    this.store.recordAudit({
      organisationId: req.authUser.organisationId,
      actorId: req.authUser.userId,
      action: 'collection.merged',
      resourceType: 'collection',
      resourceId: mergedCol.id,
      metadata: { sourceIds: body.collectionIds, requestCount },
    });

    return { collection: mergedCol, mergedCount: sourceCols.length, requestCount };
  }

  @Post('collections/:id/fork')
  @RequireRole('EDITOR')
  forkCollection(@Req() req: AuthedRequest, @Param('id') id: string, @Body() rawBody: unknown) {
    const body = z.object({ workspaceId: z.string().min(1) }).parse(rawBody);
    const targetWs = this.store.getWorkspaceForOrg(body.workspaceId, req.authUser.organisationId);
    if (!targetWs) {
      throw new NotFoundException({ code: 'WORKSPACE_NOT_FOUND', message: 'Workspace not found' });
    }
    const owned = this.store.getCollectionForOrg(id, req.authUser.organisationId);
    const linked = !owned && this.store.sqlite.isUserLinkedToCollection(req.authUser.userId, id);
    const sourceCol = owned ?? (linked ? this.store.sqlite.getCollection(id) : null);
    if (!sourceCol) {
      throw new NotFoundException({ code: 'COLLECTION_NOT_FOUND', message: 'Collection not found' });
    }

    const newColId = newId('col');
    const forkedCol = this.store.sqlite.saveCollection({
      ...sourceCol,
      id: newColId,
      workspaceId: targetWs.id,
      name: `${sourceCol.name} (Fork)`,
      version: 1,
    });

    const folderMap = new Map<string, string>();
    const sourceFolders = this.store.sqlite.listFolders(sourceCol.id);
    for (const f of sourceFolders) folderMap.set(f.id, newId('fol'));
    for (const f of sourceFolders) {
      this.store.sqlite.saveFolder({
        ...f,
        id: folderMap.get(f.id)!,
        workspaceId: targetWs.id,
        collectionId: newColId,
        parentFolderId: f.parentFolderId ? (folderMap.get(f.parentFolderId) ?? null) : null,
        version: 1,
      });
    }
    for (const r of this.store.sqlite.listRequests(sourceCol.id)) {
      this.store.sqlite.saveRequest({
        ...r,
        id: newId('req'),
        workspaceId: targetWs.id,
        collectionId: newColId,
        folderId: r.folderId ? (folderMap.get(r.folderId) ?? null) : null,
        version: 1,
      });
    }
    return forkedCol;
  }

  @Post('collections')
  @RequireRole('EDITOR')
  createCollection(@Req() req: AuthedRequest, @Body() rawBody: unknown) {
    const parsed = CollectionSchema.partial({ id: true }).parse(rawBody);
    const ws = this.store.getWorkspaceForOrg(parsed.workspaceId, req.authUser.organisationId);
    if (!ws) throw new NotFoundException({ code: 'WORKSPACE_NOT_FOUND', message: 'Workspace not found' });
    const existing = parsed.id ? this.store.sqlite.getCollection(parsed.id) : null;
    if (existing && existing.workspaceId !== ws.id) throw new NotFoundException({ code: 'COLLECTION_NOT_FOUND', message: 'Collection not found' });
    const saved = this.store.sqlite.saveCollection({ ...parsed, id: parsed.id || newId('col') });
    this.store.appendSyncEvent({
      organisationId: req.authUser.organisationId,
      workspaceId: ws.id,
      entityType: 'collection',
      entityId: saved.id,
      action: 'create',
      revision: saved.version,
      payload: saved as unknown as Record<string, unknown>,
      idempotencyKey: `col-create-${saved.id}-${saved.version}`,
      actorId: req.authUser.userId,
    });
    return saved;
  }

  @Patch('collections/:id')
  @RequireRole('EDITOR')
  updateCollection(@Req() req: AuthedRequest, @Param('id') id: string, @Body() rawBody: unknown) {
    const existing = this.store.getCollectionForOrg(id, req.authUser.organisationId);
    if (!existing) throw new NotFoundException({ code: 'COLLECTION_NOT_FOUND', message: 'Collection not found' });
    const bodyObj = (rawBody ?? {}) as Record<string, unknown>;
    if (bodyObj.workspaceId !== undefined && bodyObj.workspaceId !== existing.workspaceId) throw new BadRequestException({ code: 'WORKSPACE_MISMATCH', message: 'Collection workspace cannot change' });
    const expectedVersion = typeof bodyObj.expectedVersion === 'number' ? bodyObj.expectedVersion : undefined;
    const merged = CollectionSchema.parse({ ...existing, ...bodyObj, id: existing.id });
    return this.store.sqlite.saveCollection(merged, expectedVersion);
  }

  // Keep update validation and optimistic concurrency identical to PATCH.
  @Post('collections/:id/update')
  @HttpCode(200)
  @RequireRole('EDITOR')
  updateCollectionViaPost(@Req() req: AuthedRequest, @Param('id') id: string, @Body() rawBody: unknown) {
    return this.updateCollection(req, id, rawBody);
  }

  @Delete('collections/:id')
  @RequireRole('EDITOR')
  deleteCollection(@Req() req: AuthedRequest, @Param('id') id: string) {
    const existing = this.store.getCollectionForOrg(id, req.authUser.organisationId);
    if (!existing) throw new NotFoundException({ code: 'COLLECTION_NOT_FOUND', message: 'Collection not found' });
    this.store.sqlite.deleteCollection(id);
    const autoEnvName = `${existing.name} Env`;
    for (const env of this.store.sqlite.listEnvironments(existing.workspaceId)) {
      if (env.name === autoEnvName) {
        this.store.sqlite.deleteEnvironment(env.id);
      }
    }
    this.store.appendSyncEvent({
      organisationId: req.authUser.organisationId,
      workspaceId: existing.workspaceId,
      entityType: 'collection',
      entityId: id,
      action: 'delete',
      revision: existing.version + 1,
      payload: {},
      idempotencyKey: `col-del-${id}-${Date.now()}`,
      actorId: req.authUser.userId,
    });
    return { deleted: true, id };
  }

  @Post('folders')
  @RequireRole('EDITOR')
  createFolder(@Req() req: AuthedRequest, @Body() rawBody: unknown) {
    const parsed = FolderSchema.partial({ id: true }).parse(rawBody);
    const col = this.store.getCollectionForOrg(parsed.collectionId, req.authUser.organisationId);
    if (!col) throw new NotFoundException({ code: 'COLLECTION_NOT_FOUND', message: 'Collection not found' });
    return this.store.sqlite.saveFolder({ ...parsed, id: parsed.id || newId('fol'), workspaceId: col.workspaceId });
  }

  @Patch('folders/:id')
  @RequireRole('EDITOR')
  updateFolder(@Req() req: AuthedRequest, @Param('id') id: string, @Body() rawBody: unknown) {
    const existing = this.store.getFolderForOrg(id, req.authUser.organisationId);
    if (!existing) throw new NotFoundException({ code: 'FOLDER_NOT_FOUND', message: 'Folder not found' });
    const bodyObj = (rawBody ?? {}) as Record<string, unknown>;
    const expectedVersion = typeof bodyObj.expectedVersion === 'number' ? bodyObj.expectedVersion : undefined;
    const merged = FolderSchema.parse({ ...existing, ...bodyObj, id: existing.id });
    return this.store.sqlite.saveFolder(merged, expectedVersion);
  }

  @Delete('folders/:id')
  @RequireRole('EDITOR')
  deleteFolder(@Req() req: AuthedRequest, @Param('id') id: string) {
    const existing = this.store.getFolderForOrg(id, req.authUser.organisationId);
    if (!existing) throw new NotFoundException({ code: 'FOLDER_NOT_FOUND', message: 'Folder not found' });
    this.store.sqlite.deleteFolder(id);
    return { deleted: true, id };
  }

  @Post('requests')
  @RequireRole('EDITOR')
  createRequest(@Req() req: AuthedRequest, @Body() rawBody: unknown) {
    const parsed = RequestDefinitionSchema.partial({ id: true }).parse(rawBody);
    const ws = this.store.getWorkspaceForOrg(parsed.workspaceId, req.authUser.organisationId);
    if (!ws) throw new NotFoundException({ code: 'WORKSPACE_NOT_FOUND', message: 'Workspace not found' });
    const col = this.store.getCollectionForOrg(parsed.collectionId, req.authUser.organisationId);
    if (parsed.collectionId !== null && (!col || col.workspaceId !== ws.id)) throw new NotFoundException({ code: 'COLLECTION_NOT_FOUND', message: 'Collection not found' });
    if (parsed.folderId) {
      const folder = this.store.getFolderForOrg(parsed.folderId, req.authUser.organisationId);
      if (!col || !folder || folder.collectionId !== col.id || folder.workspaceId !== ws.id) throw new NotFoundException({ code: 'FOLDER_NOT_FOUND', message: 'Folder not found' });
    }
    const existing = parsed.id ? this.store.sqlite.getRequest(parsed.id) : null;
    if (existing && existing.workspaceId !== ws.id) throw new NotFoundException({ code: 'REQUEST_NOT_FOUND', message: 'Request not found' });
    if (existing) throw new BadRequestException({ code: 'REQUEST_EXISTS', message: 'This request already exists. Save changes using its update endpoint.' });
    const saved = this.store.sqlite.saveRequest({ ...parsed, id: parsed.id || newId('req'), workspaceId: ws.id });
    this.store.appendSyncEvent({
      organisationId: req.authUser.organisationId,
      workspaceId: ws.id,
      entityType: 'request',
      entityId: saved.id,
      action: 'create',
      revision: saved.version,
      payload: saved as unknown as Record<string, unknown>,
      idempotencyKey: `req-create-${saved.id}-${saved.version}`,
      actorId: req.authUser.userId,
    });
    return saved;
  }

  @Patch('requests/:id')
  @RequireRole('EDITOR')
  updateRequest(@Req() req: AuthedRequest, @Param('id') id: string, @Body() rawBody: unknown) {
    const existing = this.store.getRequestForOrg(id, req.authUser.organisationId);
    if (!existing) throw new NotFoundException({ code: 'REQUEST_NOT_FOUND', message: 'Request not found' });
    const bodyObj = (rawBody ?? {}) as Record<string, unknown>;
    if (bodyObj.workspaceId !== undefined && bodyObj.workspaceId !== existing.workspaceId) throw new BadRequestException({ code: 'WORKSPACE_MISMATCH', message: 'Request workspace cannot change' });
    const targetCollectionId = Object.hasOwn(bodyObj, 'collectionId') ? z.string().min(1).nullable().parse(bodyObj.collectionId) : existing.collectionId;
    const targetCollection = this.store.getCollectionForOrg(targetCollectionId, req.authUser.organisationId);
    if (targetCollectionId !== null && (!targetCollection || targetCollection.workspaceId !== existing.workspaceId)) throw new NotFoundException({ code: 'COLLECTION_NOT_FOUND', message: 'Collection not found' });
    const changingLocation = targetCollectionId !== existing.collectionId;
    const folderId = changingLocation && !Object.hasOwn(bodyObj, 'folderId') ? null : (bodyObj.folderId === undefined ? existing.folderId : z.string().min(1).nullable().parse(bodyObj.folderId));
    if (folderId) {
      const folder = this.store.getFolderForOrg(folderId, req.authUser.organisationId);
      if (!targetCollection || !folder || folder.collectionId !== targetCollectionId || folder.workspaceId !== existing.workspaceId) throw new NotFoundException({ code: 'FOLDER_NOT_FOUND', message: 'Folder not found' });
    }
    const expectedVersion = typeof bodyObj.expectedVersion === 'number' ? bodyObj.expectedVersion : undefined;
    if (changingLocation && expectedVersion === undefined) throw new BadRequestException({ code: 'EXPECTED_VERSION_REQUIRED', message: 'Refresh this request before moving it.' });
    const merged = RequestDefinitionSchema.parse({ ...existing, ...bodyObj, id: existing.id, collectionId: targetCollectionId, folderId });
    const saved = this.store.sqlite.saveRequest(merged, expectedVersion);
    this.store.sqlite.recordRevision({
      id: newId('rev'),
      workspaceId: existing.workspaceId,
      entityType: 'request',
      entityId: saved.id,
      version: saved.version,
      snapshotJson: JSON.stringify(saved),
      authorEmail: req.authUser.email,
      createdAt: new Date().toISOString(),
    });
    this.store.appendSyncEvent({
      organisationId: req.authUser.organisationId,
      workspaceId: existing.workspaceId,
      entityType: 'request',
      entityId: saved.id,
      action: 'update',
      revision: saved.version,
      payload: saved as unknown as Record<string, unknown>,
      idempotencyKey: `req-upd-${saved.id}-${saved.version}`,
      actorId: req.authUser.userId,
    });
    return saved;
  }

  @Post('requests/:id/update')
  @HttpCode(200)
  @RequireRole('EDITOR')
  updateRequestViaPost(@Req() req: AuthedRequest, @Param('id') id: string, @Body() rawBody: unknown) {
    return this.updateRequest(req, id, rawBody);
  }

  @Delete('requests/:id')
  @RequireRole('EDITOR')
  deleteRequest(@Req() req: AuthedRequest, @Param('id') id: string) {
    const existing = this.store.getRequestForOrg(id, req.authUser.organisationId);
    if (!existing) throw new NotFoundException({ code: 'REQUEST_NOT_FOUND', message: 'Request not found' });
    this.store.sqlite.deleteRequest(id);
    this.store.appendSyncEvent({
      organisationId: req.authUser.organisationId,
      workspaceId: existing.workspaceId,
      entityType: 'request',
      entityId: id,
      action: 'delete',
      revision: existing.version + 1,
      payload: {},
      idempotencyKey: `req-del-${id}-${Date.now()}`,
      actorId: req.authUser.userId,
    });
    return { deleted: true, id };
  }

  @Get('requests/:id/examples')
  listExamples(@Req() req: AuthedRequest, @Param('id') id: string) {
    const existing = this.store.getRequestForOrg(id, req.authUser.organisationId);
    if (!existing) throw new NotFoundException({ code: 'REQUEST_NOT_FOUND', message: 'Request not found' });
    return { items: this.store.sqlite.listExamples(id) };
  }

  @Post('examples')
  @RequireRole('EDITOR')
  saveExample(@Req() req: AuthedRequest, @Body() rawBody: unknown) {
    const parsed = SavedExampleSchema.partial({ id: true }).parse(rawBody);
    const existing = this.store.getRequestForOrg(parsed.requestId, req.authUser.organisationId);
    if (!existing) throw new NotFoundException({ code: 'REQUEST_NOT_FOUND', message: 'Request not found' });
    const previous = parsed.id ? this.store.sqlite.getExample(parsed.id) : null;
    if (previous && (previous.requestId !== existing.id || previous.workspaceId !== existing.workspaceId)) throw new NotFoundException({ code: 'EXAMPLE_NOT_FOUND', message: 'Example not found' });
    return this.store.sqlite.saveExample({ ...parsed, id: parsed.id || newId('ex'), workspaceId: existing.workspaceId });
  }

  @Patch('examples/:id')
  @RequireRole('EDITOR')
  updateExample(@Req() req: AuthedRequest, @Param('id') id: string, @Body() rawBody: unknown) {
    const existing = this.store.sqlite.getExample(id);
    if (!existing) throw new NotFoundException({ code: 'EXAMPLE_NOT_FOUND', message: 'Example not found' });
    const reqObj = this.store.getRequestForOrg(existing.requestId, req.authUser.organisationId);
    if (!reqObj) throw new NotFoundException({ code: 'EXAMPLE_NOT_FOUND', message: 'Example not found' });
    const patch = z
      .object({
        name: z.string().min(1).max(200).optional(),
        statusCode: z.number().int().min(100).max(599).optional(),
        statusText: z.string().optional(),
        body: z.string().optional(),
      })
      .parse(rawBody);
    return this.store.sqlite.saveExample({
      ...existing,
      ...patch,
      version: existing.version + 1,
    });
  }

  @Delete('examples/:id')
  @RequireRole('EDITOR')
  deleteExample(@Req() req: AuthedRequest, @Param('id') id: string) {
    const existing = this.store.sqlite.getExample(id);
    if (!existing) throw new NotFoundException({ code: 'EXAMPLE_NOT_FOUND', message: 'Example not found' });
    const reqObj = this.store.getRequestForOrg(existing.requestId, req.authUser.organisationId);
    if (!reqObj) throw new NotFoundException({ code: 'EXAMPLE_NOT_FOUND', message: 'Example not found' });
    this.store.sqlite.deleteExample(id);
    return { deleted: true, id };
  }

  @Post('collections/:id/refresh')
  @RequireRole('EDITOR')
  refreshCollection(@Req() req: AuthedRequest, @Param('id') id: string, @Body() rawBody: unknown) {
    const existingCol = this.store.getCollectionForOrg(id, req.authUser.organisationId);
    if (!existingCol) throw new NotFoundException({ code: 'COLLECTION_NOT_FOUND', message: 'Collection not found' });
    const body = z
      .object({
        content: z.string().min(1).max(5 * 1024 * 1024),
        apply: z.boolean().default(false),
        removeMissing: z.boolean().default(false),
      })
      .parse(rawBody);

    const parsed = importOpenApi3(body.content, existingCol.workspaceId);
    const existingReqs = this.store.sqlite.listRequests(existingCol.id);
    const keyOf = (r: { method: string; urlTemplate: string }) =>
      `${r.method.toUpperCase()} ${r.urlTemplate.replace(/^https?:\/\/[^/]+/, '{{baseUrl}}')}`;
    const existingByKey = new Map(existingReqs.map((r) => [keyOf(r), r]));
    const incomingByKey = new Map(parsed.requests.map((r) => [keyOf(r), r]));

    const added = parsed.requests.filter((r) => !existingByKey.has(keyOf(r)));
    const updated = parsed.requests.filter((r) => {
      const prev = existingByKey.get(keyOf(r));
      if (!prev) return false;
      return getRequestChanges(prev, r).length > 0;
    });
    const removed = existingReqs.filter((r) => !incomingByKey.has(keyOf(r)));
    const unchangedCount = parsed.requests.length - added.length - updated.length;

    if (body.apply) {
      for (const r of added) {
        this.store.sqlite.saveRequest({
          ...r,
          id: newId('req'),
          collectionId: existingCol.id,
          folderId: null,
          version: 1,
        });
      }
      for (const r of updated) {
        const prev = existingByKey.get(keyOf(r))!;
        this.store.sqlite.saveRequest({
          ...prev,
          name: r.name,
          body: r.body,
          queryParams: r.queryParams,
          headers: r.headers,
          documentation: r.documentation,
          version: prev.version + 1,
        });
      }
      if (body.removeMissing) {
        for (const r of removed) {
          this.store.sqlite.deleteRequest(r.id);
        }
      }
    }

    return {
      applied: body.apply,
      added: added.map((r) => ({ name: r.name, method: r.method, urlTemplate: r.urlTemplate })),
      updated: updated.map((r) => { const previous = existingByKey.get(keyOf(r))!; return { id: previous.id, name: r.name, method: r.method, urlTemplate: r.urlTemplate, changes: getRequestChanges(previous, r), hasPostResponseScript: Boolean(previous.scripts.postResponse.code.trim()), exampleCount: this.store.sqlite.listExamples(previous.id).length }; }),
      removed: removed.map((r) => ({ id: r.id, name: r.name, method: r.method, urlTemplate: r.urlTemplate })),
      unchangedCount,
      warnings: parsed.warnings,
    };
  }

  @Get('environments')
  listEnvironments(@Req() req: AuthedRequest, @Query('workspaceId') workspaceId?: string) {
    const workspaces = this.store.listWorkspacesForOrg(req.authUser.organisationId);
    const targetWs = workspaceId ? workspaces.find((w) => w.id === workspaceId) : workspaces[0];
    if (!targetWs) throw new NotFoundException({ code: 'WORKSPACE_NOT_FOUND', message: 'Workspace not found' });
    return { items: this.store.sqlite.listEnvironments(targetWs.id) };
  }

  @Post('environments')
  @RequireRole('EDITOR')
  saveEnvironment(@Req() req: AuthedRequest, @Body() rawBody: unknown) {
    const parsed = EnvironmentSchema.partial({ id: true }).extend({ expectedVersion: z.number().int().min(1).optional() }).parse(rawBody);
    const ws = this.store.getWorkspaceForOrg(parsed.workspaceId, req.authUser.organisationId);
    if (!ws) throw new NotFoundException({ code: 'WORKSPACE_NOT_FOUND', message: 'Workspace not found' });
    const existing = parsed.id ? this.store.sqlite.getEnvironment(parsed.id) : null;
    if (existing && existing.workspaceId !== ws.id) throw new NotFoundException({ code: 'ENVIRONMENT_NOT_FOUND', message: 'Environment not found' });
    return this.store.sqlite.saveEnvironment({ ...parsed, id: parsed.id || newId('env') }, parsed.expectedVersion);
  }

  @Delete('environments/:id')
  @RequireRole('EDITOR')
  deleteEnvironment(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Query('workspaceId') workspaceId?: string,
  ) {
    let env = workspaceId
      ? this.store.getEnvironmentForOrg(id, workspaceId, req.authUser.organisationId)
      : null;
    if (!env && !workspaceId) {
      for (const ws of this.store.listWorkspacesForOrg(req.authUser.organisationId)) {
        const found = this.store.sqlite.listEnvironments(ws.id).find((e) => e.id === id);
        if (found) {
          env = found;
          break;
        }
      }
    }
    if (!env) throw new NotFoundException({ code: 'ENVIRONMENT_NOT_FOUND', message: 'Environment not found' });
    this.store.sqlite.deleteEnvironment(id);
    return { deleted: true, id };
  }

  @Post('collections/:id/governance-lint')
  lintCollection(@Req() req: AuthedRequest, @Param('id') id: string) {
    const col = this.store.getCollectionForOrg(id, req.authUser.organisationId);
    if (!col) throw new NotFoundException({ code: 'COLLECTION_NOT_FOUND', message: 'Collection not found' });
    const requests = this.store.sqlite.listRequests(col.id);
    return lintCollectionGovernance(col, requests);
  }

  @Get('collections/:id/pull-requests')
  listCollectionPrs(@Req() req: AuthedRequest, @Param('id') id: string) {
    const col = this.store.getCollectionForOrg(id, req.authUser.organisationId);
    if (!col) throw new NotFoundException({ code: 'COLLECTION_NOT_FOUND', message: 'Collection not found' });
    const items = this.store.sqlite.listCollectionReviews(req.authUser.organisationId, id);
    return { items };
  }

  @Post('collections/:id/pull-requests')
  @RequireRole('EDITOR')
  createCollectionPr(@Req() req: AuthedRequest, @Param('id') sourceId: string, @Body() rawBody: unknown) {
    return this.store.sqlite.transaction(() => {
    const body = z
      .object({
        targetCollectionId: z.string().min(1),
        title: z.string().min(1).max(200),
      })
      .parse(rawBody);
    const sourceCol = this.store.getCollectionForOrg(sourceId, req.authUser.organisationId);
    const targetCol = this.store.getCollectionForOrg(body.targetCollectionId, req.authUser.organisationId);
    if (sourceId === body.targetCollectionId) throw new BadRequestException({ code: 'DISTINCT_COLLECTIONS_REQUIRED', message: 'Choose a different source and target collection.' });
    if (!sourceCol || !targetCol) {
      throw new NotFoundException({ code: 'COLLECTION_NOT_FOUND', message: 'Source or target collection not found' });
    }
    const sourceReqs = this.store.sqlite.listRequests(sourceCol.id);
    const targetReqs = this.store.sqlite.listRequests(targetCol.id);
    const keyOf = (r: { method: string; urlTemplate: string }) => `${r.method.toUpperCase()} ${r.urlTemplate}`;
    const targetMap = new Map(targetReqs.map((r) => [keyOf(r), r]));
    const sourceMap = new Map(sourceReqs.map((r) => [keyOf(r), r]));

    const added = sourceReqs.filter((r) => !targetMap.has(keyOf(r))).map((r) => ({ name: r.name, method: r.method, urlTemplate: r.urlTemplate }));
    const modified = sourceReqs
      .filter((r) => {
        const t = targetMap.get(keyOf(r));
        return t && (getRequestChanges(t, r).length > 0 || JSON.stringify(t.auth) !== JSON.stringify(r.auth) || JSON.stringify(t.scripts) !== JSON.stringify(r.scripts) || JSON.stringify(t.settings) !== JSON.stringify(r.settings));
      })
      .map((r) => ({ name: r.name, method: r.method, urlTemplate: r.urlTemplate, changes: [...getRequestChanges(targetMap.get(keyOf(r))!, r), ...(JSON.stringify(targetMap.get(keyOf(r))!.auth) !== JSON.stringify(r.auth) ? ['authentication'] : []), ...(JSON.stringify(targetMap.get(keyOf(r))!.scripts) !== JSON.stringify(r.scripts) ? ['scripts'] : [])] }));
    const removed = targetReqs.filter((r) => !sourceMap.has(keyOf(r))).map((r) => ({ name: r.name, method: r.method, urlTemplate: r.urlTemplate }));

    const pr: CollectionReview = {
      id: newId('pr'),
      organisationId: req.authUser.organisationId,
      sourceCollectionId: sourceCol.id,
      targetCollectionId: targetCol.id,
      title: body.title.trim(),
      status: 'open' as const,
      createdBy: req.authUser.email,
      createdById: req.authUser.userId,
      sourceFingerprint: this.reviewFingerprint(sourceCol.id), targetFingerprint: this.reviewFingerprint(targetCol.id),
      approvals: [], comments: [], ci: { status: 'not-run' },
      createdAt: new Date().toISOString(),
      diff: { added, modified, removed },
    };
    this.store.sqlite.saveCollectionReview(pr);
    return pr;
    });
  }

  private reviewFingerprint(collectionId: string) {
    return createHash('sha256').update(JSON.stringify({ collection: this.store.sqlite.getCollection(collectionId), requests: this.store.sqlite.listRequests(collectionId), folders: this.store.sqlite.listFolders(collectionId) })).digest('hex');
  }
  private ownedReview(req: AuthedRequest, id: string) {
    const review = this.store.sqlite.getCollectionReview(id);
    if (!review || review.organisationId !== req.authUser.organisationId || !this.store.getCollectionForOrg(review.sourceCollectionId, req.authUser.organisationId) || !this.store.getCollectionForOrg(review.targetCollectionId, req.authUser.organisationId)) throw new NotFoundException({ code: 'PR_NOT_FOUND', message: 'Review or collection not found' });
    return review;
  }
  private assertReviewCurrent(review: CollectionReview) {
    if (this.reviewFingerprint(review.sourceCollectionId) !== review.sourceFingerprint || this.reviewFingerprint(review.targetCollectionId) !== review.targetFingerprint) throw new ConflictException({ code: 'REVIEW_STALE', message: 'The source or target changed. Create a new review and obtain approval for the current changes.' });
  }

  @Post('pull-requests/:prId/comments')
  @RequireRole('EDITOR')
  commentCollectionPr(@Req() req: AuthedRequest, @Param('prId') id: string, @Body() rawBody: unknown) {
    return this.store.sqlite.transaction(() => {
    const review = this.ownedReview(req, id), body = z.object({ text: z.string().trim().min(1).max(4000) }).parse(rawBody);
    if (review.comments.length >= 200) throw new BadRequestException({ code: 'REVIEW_COMMENT_LIMIT', message: 'This review has reached its comment limit.' });
    review.comments.push({ id: newId('comment'), userId: req.authUser.userId, email: req.authUser.email, text: body.text, createdAt: new Date().toISOString() });
    this.store.sqlite.saveCollectionReview(review); return review;
    });
  }

  @Post('pull-requests/:prId/approve')
  @RequireRole('EDITOR')
  approveCollectionPr(@Req() req: AuthedRequest, @Param('prId') id: string) {
    return this.store.sqlite.transaction(() => {
      const review = this.ownedReview(req, id); this.assertReviewCurrent(review);
      if (review.status !== 'open' || review.createdById === req.authUser.userId) throw new BadRequestException({ code: 'INDEPENDENT_REVIEW_REQUIRED', message: 'An open review needs approval from a different team member.' });
      review.approvals = [...review.approvals.filter(approval => approval.userId !== req.authUser.userId), { userId: req.authUser.userId, email: req.authUser.email, approvedAt: new Date().toISOString() }];
      this.store.sqlite.saveCollectionReview(review); return review;
    });
  }

  @Post('pull-requests/:prId/ci')
  @RequireRole('EDITOR')
  recordCollectionPrCi(@Req() req: AuthedRequest, @Param('prId') id: string, @Body() rawBody: unknown) {
    const body = z.object({ status: z.enum(['pending', 'passed', 'failed']), url: z.string().url().max(2000).refine(value => new URL(value).protocol === 'https:', 'Use an HTTPS CI report URL').optional() }).parse(rawBody);
    return this.store.sqlite.transaction(() => { const review = this.ownedReview(req, id); this.assertReviewCurrent(review); review.ci = { ...body, recordedBy: req.authUser.email }; this.store.sqlite.saveCollectionReview(review); return review; });
  }

  @Post('pull-requests/:prId/merge')
  @RequireRole('EDITOR')
  mergeCollectionPr(@Req() req: AuthedRequest, @Param('prId') prId: string) {
    return this.store.sqlite.transaction(() => {
      const review = this.ownedReview(req, prId);
      if (review.status === 'merged') return review;
      this.assertReviewCurrent(review);
      if (!review.approvals.some(approval => ['OWNER', 'ADMIN', 'EDITOR'].includes(this.store.getMemberRole(req.authUser.organisationId, approval.userId) || ''))) throw new ConflictException({ code: 'REVIEW_APPROVAL_REQUIRED', message: 'Obtain an independent team approval before merging.' });
      if (review.ci.status === 'failed' || review.ci.status === 'pending') throw new ConflictException({ code: 'CI_NOT_PASSED', message: 'Resolve the recorded CI result before merging.' });
      const target = this.store.getCollectionForOrg(review.targetCollectionId, req.authUser.organisationId)!;
      const sourceRequests = this.store.sqlite.listRequests(review.sourceCollectionId), targetRequests = this.store.sqlite.listRequests(review.targetCollectionId);
      const key = (request: { method: string; urlTemplate: string }) => `${request.method.toUpperCase()} ${request.urlTemplate}`;
      const targets = new Map(targetRequests.map(request => [key(request), request]));
      for (const request of sourceRequests) {
        const existing = targets.get(key(request));
        if (existing && !getRequestChanges(existing, request).length && JSON.stringify(existing.auth) === JSON.stringify(request.auth) && JSON.stringify(existing.scripts) === JSON.stringify(request.scripts) && JSON.stringify(existing.settings) === JSON.stringify(request.settings)) continue;
        const script = (phase: 'preRequest' | 'postResponse') => ({ ...request.scripts[phase], approved: existing?.scripts[phase].code === request.scripts[phase].code ? existing.scripts[phase].approved : false });
        this.store.sqlite.saveRequest({ ...request, id: existing?.id ?? newId('req'), workspaceId: target.workspaceId, collectionId: target.id, folderId: existing?.folderId ?? null, scripts: { preRequest: script('preRequest'), postResponse: script('postResponse') }, version: (existing?.version ?? 0) + 1 }, existing?.version);
      }
      // Target-only requests remain available; the diff lists removals for manual review.
      review.status = 'merged'; this.store.sqlite.saveCollectionReview(review); return review;
    });
  }

  @Get('catalog')
  listCatalog(@Req() req: AuthedRequest) {
    return { items: this.store.sqlite.listCatalogEntries(req.authUser.organisationId), imports: this.store.sqlite.listCatalogUpdates(req.authUser.organisationId) };
  }

  @Post('catalog/:id/import')
  @RequireRole('EDITOR')
  importCatalogEntry(@Req() req: AuthedRequest, @Param('id') id: string, @Body() rawBody: unknown) {
    const body = z.object({ workspaceId: z.string() }).parse(rawBody);
    const publication = this.store.sqlite.listCatalogEntries(req.authUser.organisationId).find(entry => entry.collectionId === id);
    if (!publication) throw new NotFoundException({ code: 'CATALOG_NOT_FOUND', message: 'Published API not found' });
    return this.store.sqlite.transaction(() => { const collection = this.forkCollection(req, id, body); this.store.sqlite.recordCatalogImport(collection.id, id, req.authUser.organisationId, publication.version, publication.publishedAt); return collection; });
  }

  @Get('catalog/:id')
  previewCatalog(@Req() req: AuthedRequest, @Param('id') id: string) {
    const entry = this.store.sqlite.listCatalogEntries(req.authUser.organisationId).find(item => item.collectionId === id);
    const collection = entry && this.store.getCollectionForOrg(id, req.authUser.organisationId);
    if (!entry || !collection) throw new NotFoundException({ code: 'CATALOG_NOT_FOUND', message: 'Published API not found' });
    return { ...entry, requests: this.store.sqlite.listRequests(id).map(item => ({ name: item.name, method: item.method, protocol: item.protocol, bodyMode: item.body.mode, authType: item.auth.type })), variables: collection.variables.map(item => ({ key: item.key, isSecret: item.isSecret })) };
  }

  @Post('collections/:id/publish-catalog')
  @RequireRole('EDITOR')
  publishToCatalog(@Req() req: AuthedRequest, @Param('id') id: string, @Body() rawBody?: unknown) {
    const col = this.store.getCollectionForOrg(id, req.authUser.organisationId);
    if (!col) throw new NotFoundException({ code: 'COLLECTION_NOT_FOUND', message: 'Collection not found' });
    const metadata = rawBody === undefined ? undefined : z.object({ owner: z.string().trim().max(200).default(req.authUser.email), lifecycle: z.enum(['draft', 'active', 'deprecated']).default('active'), version: z.string().trim().min(1).max(50).default('1.0.0'), tags: z.array(z.string().trim().min(1).max(40)).max(20).default([]) }).parse(rawBody);
    this.store.sqlite.publishCatalogEntry(id, req.authUser.organisationId, req.authUser.email, metadata);
    return this.store.sqlite.listCatalogEntries(req.authUser.organisationId).find(item => item.collectionId === id)!;
  }

  @Delete('catalog/:id')
  @RequireRole('EDITOR')
  unpublishCatalog(@Req() req: AuthedRequest, @Param('id') id: string) {
    if (!this.store.getCollectionForOrg(id, req.authUser.organisationId)) throw new NotFoundException({ code: 'COLLECTION_NOT_FOUND', message: 'Collection not found' });
    return { deleted: this.store.sqlite.unpublishCatalogEntry(id, req.authUser.organisationId) };
  }

  @Get('workspaces/:id/vault')
  @Header('Cache-Control', 'no-store')
  listManagedSecrets(@Req() req: AuthedRequest, @Param('id') workspaceId: string) {
    if (!this.store.getWorkspaceForOrg(workspaceId, req.authUser.organisationId)) throw new NotFoundException({ code: 'WORKSPACE_NOT_FOUND', message: 'Workspace not found' });
    return { configured: Boolean(process.env.MASTER_KEY_ENCRYPTION_KEY), items: this.store.sqlite.listManagedSecrets(workspaceId, req.authUser.userId).map(secret => ({ id: secret.id, name: secret.name, scope: secret.ownerId ? 'personal' : 'team', reference: `vault://${secret.ownerId ? 'personal' : 'team'}/${secret.name}`, origins: JSON.parse(secret.originsJson) as string[], version: secret.version, updatedAt: secret.updatedAt })) };
  }

  @Post('workspaces/:id/vault')
  @RequireRole('TESTER')
  saveManagedSecret(@Req() req: AuthedRequest, @Param('id') workspaceId: string, @Body() rawBody: unknown) {
    if (!this.store.getWorkspaceForOrg(workspaceId, req.authUser.organisationId)) throw new NotFoundException({ code: 'WORKSPACE_NOT_FOUND', message: 'Workspace not found' });
    const body = z.object({ name: z.string().regex(/^[A-Za-z0-9_.-]{1,100}$/), scope: z.enum(['personal', 'team']), value: z.string().min(1).max(16384), origins: z.array(z.string().url().refine(value => { try { const url = new URL(value); return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password && !url.search && !url.hash && url.pathname === '/'; } catch { return false; } }, 'Enter an exact HTTP or HTTPS origin without a path or credentials.')).min(1).max(20) }).parse(rawBody);
    if (body.scope === 'team' && !['OWNER', 'ADMIN', 'EDITOR'].includes(req.authUser.role)) throw new ForbiddenException({ code: 'TEAM_SECRET_ROLE_REQUIRED', message: 'Editors manage shared team secrets.' });
    if (!process.env.MASTER_KEY_ENCRYPTION_KEY) throw new BadRequestException({ code: 'VAULT_NOT_CONFIGURED', message: 'Configure MASTER_KEY_ENCRYPTION_KEY on the backend before saving secrets.' });
    const ownerId = body.scope === 'personal' ? req.authUser.userId : '';
    this.store.sqlite.saveManagedSecret({ id: newId('secret'), workspaceId, ownerId, name: body.name, ciphertext: sealSecret(body.value, secretContext(workspaceId, ownerId, body.name)), origins: [...new Set(body.origins.map(origin => new URL(origin).origin))] });
    this.store.recordAudit({ organisationId: req.authUser.organisationId, actorId: req.authUser.userId, action: 'vault.secret.rotated', resourceType: 'workspace', resourceId: workspaceId, metadata: {} });
    return { saved: true };
  }

  @Delete('workspaces/:id/vault/:secretId')
  @RequireRole('TESTER')
  deleteManagedSecret(@Req() req: AuthedRequest, @Param('id') workspaceId: string, @Param('secretId') id: string) {
    if (!this.store.getWorkspaceForOrg(workspaceId, req.authUser.organisationId)) throw new NotFoundException({ code: 'WORKSPACE_NOT_FOUND', message: 'Workspace not found' });
    const secret = this.store.sqlite.listManagedSecrets(workspaceId, req.authUser.userId).find(item => item.id === id);
    if (!secret) throw new NotFoundException({ code: 'SECRET_NOT_FOUND', message: 'Secret not found' });
    if (!secret.ownerId && !['OWNER', 'ADMIN', 'EDITOR'].includes(req.authUser.role)) throw new ForbiddenException({ code: 'TEAM_SECRET_ROLE_REQUIRED', message: 'Editors manage shared team secrets.' });
    return { deleted: this.store.sqlite.deleteManagedSecret(id, workspaceId) };
  }

  @Post('workspaces/:id/vault/resolve')
  @RequireRole('TESTER')
  @Header('Cache-Control', 'no-store')
  resolveManagedSecrets(@Req() req: AuthedRequest, @Param('id') workspaceId: string, @Body() rawBody: unknown) {
    if (!this.store.getWorkspaceForOrg(workspaceId, req.authUser.organisationId)) throw new NotFoundException({ code: 'WORKSPACE_NOT_FOUND', message: 'Workspace not found' });
    const body = z.object({ references: z.array(z.string().max(200)).max(100), targetUrl: z.string().url().max(8192) }).parse(rawBody);
    const target = new URL(body.targetUrl);
    if (!['http:', 'https:'].includes(target.protocol) || target.username || target.password) throw new BadRequestException({ code: 'INVALID_TARGET', message: 'Use an HTTP or HTTPS target without URL credentials.' });
    const values = [...new Set(body.references)].map(reference => { const secret = resolveManagedSecret(this.store.sqlite, workspaceId, req.authUser.userId, reference); if (!secret.origins.includes(target.origin)) throw new ForbiddenException({ code: 'SECRET_ORIGIN_BLOCKED', message: 'A runtime secret is restricted to another API origin.' }); return { reference, value: secret.value }; });
    return { values };
  }

  @Post('workspaces/:id/vault/sync')
  @RequireRole('EDITOR')
  async syncExternalVault(
    @Req() req: AuthedRequest,
    @Param('id') workspaceId: string,
    @Body() rawBody: unknown,
  ) {
    const ws = this.store.getWorkspaceForOrg(workspaceId, req.authUser.organisationId);
    if (!ws) throw new NotFoundException({ code: 'WORKSPACE_NOT_FOUND', message: 'Workspace not found' });
    const body = z
      .object({
        provider: z
          .enum([
            'hashicorp-kv2',
            'aws-secrets-manager',
            'azure-key-vault',
            'gcp-secret-manager',
            'custom-json',
          ])
          .default('hashicorp-kv2'),
        url: z.string().optional(),
        token: z.string().optional(),
        region: z.string().optional(),
        secretName: z.string().optional(),
        accessKeyId: z.string().optional(),
        secretAccessKey: z.string().optional(),
        sessionToken: z.string().optional(),
        vaultName: z.string().optional(),
        projectId: z.string().optional(),
        targetEnvironmentId: z.string().optional(),
        storeAsReferences: z.boolean().default(false),
        targetOrigins: z.array(z.string().url().refine(value => { try { const url = new URL(value); return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password && !url.search && !url.hash && url.pathname === '/'; } catch { return false; } })).max(20).default([]),
      })
      .parse(rawBody);

    if (body.storeAsReferences && (!body.targetOrigins.length || !process.env.MASTER_KEY_ENCRYPTION_KEY)) throw new BadRequestException({ code: 'VAULT_REFERENCE_CONFIG', message: 'Configure the backend encryption key and at least one allowed API origin before syncing references.' });
    let rawKv: Record<string, unknown> = {};

    if (body.provider === 'aws-secrets-manager') {
      const region = body.region?.trim() || 'us-east-1';
      const secretId = body.secretName?.trim();
      if (!secretId || !body.accessKeyId || !body.secretAccessKey) {
        throw new BadRequestException({
          code: 'INVALID_AWS_VAULT_CONFIG',
          message: 'AWS Secrets Manager requires secretName, accessKeyId, and secretAccessKey',
        });
      }
      const host = body.url ? new URL(body.url).host : `secretsmanager.${region}.amazonaws.com`;
      const endpoint = body.url || `https://${host}/`;
      const payload = JSON.stringify({ SecretId: secretId });
      const headers = buildAwsSigV4Headers({
        method: 'POST',
        host,
        path: '/',
        service: 'secretsmanager',
        region,
        accessKeyId: body.accessKeyId,
        secretAccessKey: body.secretAccessKey,
        sessionToken: body.sessionToken,
        target: 'secretsmanager.GetSecretValue',
        body: payload,
      });
      const res = await fetchVault(endpoint, { method: 'POST', headers, body: payload });
      if (!res.ok) {
        throw new NotFoundException({ code: 'VAULT_FETCH_FAILED', message: `AWS Secrets Manager returned HTTP ${res.status}` });
      }
      const json = (await res.json()) as { SecretString?: string; Name?: string };
      if (json.SecretString) {
        try {
          rawKv = JSON.parse(json.SecretString) as Record<string, unknown>;
        } catch {
          rawKv = { [secretId]: json.SecretString };
        }
      }
    } else if (body.provider === 'azure-key-vault') {
      const vaultName = body.vaultName?.trim();
      const secretName = body.secretName?.trim();
      if ((!body.url && (!vaultName || !secretName)) || !body.token) {
        throw new BadRequestException({
          code: 'INVALID_AZURE_VAULT_CONFIG',
          message: 'Azure Key Vault requires vaultName, secretName (or URL), and bearer token',
        });
      }
      const endpoint =
        body.url ||
        `https://${encodeURIComponent(vaultName!)}.vault.azure.net/secrets/${encodeURIComponent(secretName!)}?api-version=7.4`;
      const res = await fetchVault(endpoint, {
        headers: { Authorization: `Bearer ${body.token}`, Accept: 'application/json' },
      });
      if (!res.ok) {
        throw new NotFoundException({ code: 'VAULT_FETCH_FAILED', message: `Azure Key Vault returned HTTP ${res.status}` });
      }
      const json = (await res.json()) as { value?: string; id?: string };
      if (json.value !== undefined) {
        try {
          const parsed = JSON.parse(json.value) as unknown;
          rawKv = parsed && typeof parsed === 'object' && !Array.isArray(parsed)
            ? (parsed as Record<string, unknown>)
            : { [secretName || 'AZURE_SECRET']: json.value };
        } catch {
          rawKv = { [secretName || 'AZURE_SECRET']: json.value };
        }
      }
    } else if (body.provider === 'gcp-secret-manager') {
      const projectId = body.projectId?.trim();
      const secretName = body.secretName?.trim();
      if ((!body.url && (!projectId || !secretName)) || !body.token) {
        throw new BadRequestException({
          code: 'INVALID_GCP_VAULT_CONFIG',
          message: 'GCP Secret Manager requires projectId, secretName (or URL), and bearer token',
        });
      }
      const endpoint =
        body.url ||
        `https://secretmanager.googleapis.com/v1/projects/${encodeURIComponent(projectId!)}/secrets/${encodeURIComponent(secretName!)}/versions/latest:access`;
      const res = await fetchVault(endpoint, {
        headers: { Authorization: `Bearer ${body.token}`, Accept: 'application/json' },
      });
      if (!res.ok) {
        throw new NotFoundException({ code: 'VAULT_FETCH_FAILED', message: `GCP Secret Manager returned HTTP ${res.status}` });
      }
      const json = (await res.json()) as { payload?: { data?: string } };
      const decoded = json.payload?.data
        ? Buffer.from(json.payload.data, 'base64').toString('utf8')
        : '';
      if (decoded) {
        try {
          const parsed = JSON.parse(decoded) as unknown;
          rawKv = parsed && typeof parsed === 'object' && !Array.isArray(parsed)
            ? (parsed as Record<string, unknown>)
            : { [secretName || 'GCP_SECRET']: decoded };
        } catch {
          rawKv = { [secretName || 'GCP_SECRET']: decoded };
        }
      }
    } else {
      if (!body.url) {
        throw new BadRequestException({ code: 'INVALID_VAULT_URL', message: 'Vault URL is required' });
      }
      const parsedUrl = new URL(body.url);
      if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
        throw new NotFoundException({ code: 'INVALID_VAULT_URL', message: 'Vault URL must be HTTP(S)' });
      }
      const headers: Record<string, string> = { Accept: 'application/json' };
      if (body.token) headers['X-Vault-Token'] = body.token;
      const res = await fetchVault(parsedUrl.toString(), { headers });
      if (!res.ok) {
        throw new NotFoundException({ code: 'VAULT_FETCH_FAILED', message: `Vault returned HTTP ${res.status}` });
      }
      const json = (await res.json()) as Record<string, unknown>;
      rawKv =
        body.provider === 'hashicorp-kv2' && json.data && typeof json.data === 'object'
          ? ((json.data as Record<string, unknown>).data as Record<string, unknown>) ?? (json.data as Record<string, unknown>)
          : json;
    }

    const existingEnvs = this.store.sqlite.listEnvironments(ws.id);
    const targetEnv =
      (body.targetEnvironmentId ? existingEnvs.find((e) => e.id === body.targetEnvironmentId) : null) ??
      existingEnvs.find((e) => e.name === 'Vault Secrets');

    return this.store.sqlite.transaction(() => {
    const vars = targetEnv ? [...targetEnv.variables] : [];
    const syncedKeys: string[] = [];
    for (const [k, v] of Object.entries(rawKv ?? {})) {
      if (v === null || v === undefined || typeof v === 'object') continue;
      syncedKeys.push(k);
      const idx = vars.findIndex((item) => item.key === k);
      const referenceName = `imported_${k.replace(/[^A-Za-z0-9_.-]/g, '_').slice(0, 60)}_${createHash('sha256').update(`${body.provider}:${k}`).digest('hex').slice(0, 12)}`;
      if (body.storeAsReferences) this.saveManagedSecret(req, ws.id, { name: referenceName, scope: 'team', value: String(v), origins: body.targetOrigins });
      const nextEntry = { id: idx >= 0 ? vars[idx]!.id : newId('evar'), key: k, value: body.storeAsReferences ? '' : String(v), enabled: true, isSecret: true, ...(body.storeAsReferences ? { secretRef: `vault://team/${referenceName}` } : {}) };
      if (idx >= 0) vars[idx] = nextEntry;
      else vars.push(nextEntry);
    }
    const saved = this.store.sqlite.saveEnvironment({
      id: targetEnv?.id ?? newId('env'),
      workspaceId: ws.id,
      name: targetEnv?.name ?? 'Vault Secrets',
      isActive: targetEnv?.isActive ?? false,
      variables: vars,
      version: (targetEnv?.version ?? 0) + 1,
    });
    return { provider: body.provider, environmentId: saved.id, syncedKeys, storedAsReferences: body.storeAsReferences };
    });
  }

  // --- P8-01: OpenAPI Spec Designer ---
  @Get('workspaces/:id/design-rules')
  getDesignRules(@Req() req: AuthedRequest, @Param('id') id: string) {
    if (!this.store.getWorkspaceForOrg(id, req.authUser.organisationId)) throw new NotFoundException({ code: 'WORKSPACE_NOT_FOUND', message: 'Workspace not found' });
    return { rules: this.store.sqlite.getDesignRules(id) };
  }
  @Put('workspaces/:id/design-rules')
  @RequireRole('ADMIN')
  saveDesignRules(@Req() req: AuthedRequest, @Param('id') id: string, @Body() rawBody: unknown) {
    if (!this.store.getWorkspaceForOrg(id, req.authUser.organisationId)) throw new NotFoundException({ code: 'WORKSPACE_NOT_FOUND', message: 'Workspace not found' });
    const rules = DesignRulesSchema.parse(rawBody); this.store.sqlite.saveDesignRules(id, rules); return { rules };
  }

  @Get('specs')
  listSpecs(@Req() req: AuthedRequest, @Query('workspaceId') workspaceId?: string) {
    const wsId = workspaceId ?? 'ws-default';
    const ws = this.store.getWorkspaceForOrg(wsId, req.authUser.organisationId);
    if (!ws) throw new NotFoundException({ code: 'WORKSPACE_NOT_FOUND', message: 'Workspace not found' });
    return { items: this.store.sqlite.listApiSpecs(ws.id) };
  }

  @Post('specs')
  @RequireRole('EDITOR')
  createSpec(@Req() req: AuthedRequest, @Body() rawBody: unknown) {
    const body = z
      .object({
        workspaceId: z.string().default('ws-default'),
        name: z.string().min(1).max(200),
        format: z.enum(['yaml', 'json']).default('yaml'),
        content: z.string().min(1),
      })
      .parse(rawBody);
    const ws = this.store.getWorkspaceForOrg(body.workspaceId, req.authUser.organisationId);
    if (!ws) throw new NotFoundException({ code: 'WORKSPACE_NOT_FOUND', message: 'Workspace not found' });
    return this.store.sqlite.upsertApiSpec({
      id: newId('spec'),
      workspaceId: ws.id,
      name: body.name,
      format: body.format,
      content: body.content,
      version: 1,
      updatedAt: new Date().toISOString(),
      updatedBy: req.authUser.email,
    });
  }

  @Patch('specs/:id')
  @RequireRole('EDITOR')
  updateSpec(@Req() req: AuthedRequest, @Param('id') id: string, @Body() rawBody: unknown) {
    const existing = this.store.sqlite.getApiSpec(id);
    if (!existing) throw new NotFoundException({ code: 'SPEC_NOT_FOUND', message: 'Spec not found' });
    const ws = this.store.getWorkspaceForOrg(existing.workspaceId, req.authUser.organisationId);
    if (!ws) throw new NotFoundException({ code: 'SPEC_NOT_FOUND', message: 'Spec not found' });
    const body = z
      .object({
        name: z.string().min(1).max(200).optional(),
        format: z.enum(['yaml', 'json']).optional(),
        content: z.string().min(1).optional(),
        expectedVersion: z.number().int().positive().optional(),
      })
      .parse(rawBody);
    if (body.expectedVersion !== undefined && body.expectedVersion !== existing.version) throw new ConflictException({ code: 'SPEC_VERSION_CONFLICT', message: 'This specification changed on the server. Reopen the saved design and review your changes before saving again.' });
    return this.store.sqlite.upsertApiSpec({
      ...existing,
      name: body.name ?? existing.name,
      format: body.format ?? existing.format,
      content: body.content ?? existing.content,
      version: existing.version + 1,
      updatedAt: new Date().toISOString(),
      updatedBy: req.authUser.email,
    });
  }

  @Delete('specs/:id')
  @RequireRole('EDITOR')
  deleteSpec(@Req() req: AuthedRequest, @Param('id') id: string) {
    const existing = this.store.sqlite.getApiSpec(id);
    if (!existing) throw new NotFoundException({ code: 'SPEC_NOT_FOUND', message: 'Spec not found' });
    const ws = this.store.getWorkspaceForOrg(existing.workspaceId, req.authUser.organisationId);
    if (!ws) throw new NotFoundException({ code: 'SPEC_NOT_FOUND', message: 'Spec not found' });
    return { deleted: this.store.sqlite.deleteApiSpec(id) };
  }

  @Post('specs/validate')
  validateSpec(@Body() rawBody: unknown) {
    const body = z.object({ content: z.string() }).parse(rawBody);
    return validateAndOutlineOpenApi(body.content);
  }

  @Post('specs/format')
  formatSpec(@Body() rawBody: unknown) {
    const body = z.object({ content: z.string().max(2_000_000), format: z.enum(['yaml', 'json']) }).parse(rawBody);
    try {
      const doc = parseOpenApiText(body.content);
      return { content: body.format === 'json' ? JSON.stringify(doc, null, 2) : YAML.stringify(doc), format: body.format };
    } catch { throw new BadRequestException({ code: 'INVALID_SPEC', message: 'Fix YAML or JSON syntax before converting the specification.' }); }
  }

  @Post('specs/:id/review')
  reviewSpec(@Req() req: AuthedRequest, @Param('id') id: string, @Body() rawBody: unknown) {
    const spec = this.store.sqlite.getApiSpec(id);
    if (!spec || !this.store.getWorkspaceForOrg(spec.workspaceId, req.authUser.organisationId)) throw new NotFoundException({ code: 'SPEC_NOT_FOUND', message: 'Spec not found' });
    const body = z.object({ content: z.string().max(2_000_000) }).parse(rawBody);
    const baseline = this.store.sqlite.getSpecBaseline(spec.id);
    const review = reviewSpecChanges(baseline?.content ?? spec.content, body.content, this.store.sqlite.getDesignRules(spec.workspaceId));
    const requests = this.store.sqlite.listWorkspaceRequests(spec.workspaceId);
    const affectedRequests = affectedRequestsForSpec(review.changes, requests);
    return { ...review, baseline: baseline ? { kind: 'approved', version: baseline.version, approvedBy: baseline.approvedBy } : { kind: 'saved', version: spec.version }, affectedRequests };
  }

  @Get('specs/:id/baseline')
  getSpecBaseline(@Req() req: AuthedRequest, @Param('id') id: string) {
    const spec = this.store.sqlite.getApiSpec(id);
    if (!spec || !this.store.getWorkspaceForOrg(spec.workspaceId, req.authUser.organisationId)) throw new NotFoundException({ code: 'SPEC_NOT_FOUND', message: 'Spec not found' });
    return { baseline: this.store.sqlite.getSpecBaseline(id) ?? null };
  }

  @Post('specs/:id/baseline')
  @RequireRole('ADMIN')
  approveSpecBaseline(@Req() req: AuthedRequest, @Param('id') id: string, @Body() rawBody: unknown) {
    const spec = this.store.sqlite.getApiSpec(id);
    if (!spec || !this.store.getWorkspaceForOrg(spec.workspaceId, req.authUser.organisationId)) throw new NotFoundException({ code: 'SPEC_NOT_FOUND', message: 'Spec not found' });
    const body = z.object({ expectedVersion: z.number().int().positive() }).parse(rawBody);
    if (body.expectedVersion !== spec.version) throw new ConflictException({ code: 'SPEC_VERSION_CONFLICT', message: 'Reload the specification before approving its baseline.' });
    if (!validateAndOutlineOpenApi(spec.content).valid) throw new BadRequestException({ code: 'INVALID_SPEC', message: 'Fix validation errors before approving a release baseline.' });
    if (!reviewSpecChanges(spec.content, spec.content, this.store.sqlite.getDesignRules(spec.workspaceId)).gate.passed) throw new BadRequestException({ code: 'DESIGN_RULES_FAILED', message: 'Resolve workspace design-rule errors before approving this baseline.' });
    this.store.recordAudit({ organisationId: req.authUser.organisationId, actorId: req.authUser.userId, action: 'spec.baseline.approved', resourceType: 'spec', resourceId: id, metadata: { version: spec.version } });
    return this.store.sqlite.approveSpecBaseline(spec, req.authUser.email);
  }

  @Post('specs/:id/sync-collection')
  @RequireRole('EDITOR')
  syncSpecToCollection(@Req() req: AuthedRequest, @Param('id') id: string) {
    const spec = this.store.sqlite.getApiSpec(id);
    if (!spec) throw new NotFoundException({ code: 'SPEC_NOT_FOUND', message: 'Spec not found' });
    const ws = this.store.getWorkspaceForOrg(spec.workspaceId, req.authUser.organisationId);
    if (!ws) throw new NotFoundException({ code: 'SPEC_NOT_FOUND', message: 'Spec not found' });
    const validation = validateAndOutlineOpenApi(spec.content);
    if (!validation.valid) throw new BadRequestException({ code: 'INVALID_SPEC', message: 'Fix specification validation errors before creating a collection.' });
    const imported = importOpenApi3(spec.content, ws.id);
    const col = imported.collection;
    if (!col) throw new BadRequestException({ code: 'EMPTY_SPEC', message: 'Spec produced no collection' });
    const savedCol = this.store.sqlite.saveCollection({ ...col, name: spec.name });
    for (const f of imported.folders) this.store.sqlite.saveFolder(f);
    for (const r of imported.requests) this.store.sqlite.saveRequest(r);
    return {
      collection: savedCol,
      folderCount: imported.folders.length,
      requestCount: imported.requests.length,
    };
  }

  @Post('collections/:id/generate-spec')
  @RequireRole('EDITOR')
  generateSpecFromCollection(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() rawBody: unknown,
  ) {
    const col = this.store.getCollectionForOrg(id, req.authUser.organisationId);
    if (!col) throw new NotFoundException({ code: 'COLLECTION_NOT_FOUND', message: 'Collection not found' });
    const body = z.object({ format: z.enum(['yaml', 'json']).default('yaml') }).parse(rawBody ?? {});
    const folders = this.store.sqlite.listFolders(col.id);
    const requests = this.store.sqlite.listRequests(col.id);
    const openApiObj = exportOpenApi3Collection({ collection: col, folders, requests, examples: [] });
    const content =
      body.format === 'yaml'
        ? YAML.stringify(openApiObj)
        : JSON.stringify(openApiObj, null, 2);
    return this.store.sqlite.upsertApiSpec({
      id: newId('spec'),
      workspaceId: col.workspaceId,
      name: `${col.name} OpenAPI`,
      format: body.format,
      content,
      version: 1,
      updatedAt: new Date().toISOString(),
      updatedBy: req.authUser.email,
    });
  }

  // --- P8-03: Full Client SDK Generation ---
  @Post('collections/:id/generate-sdk')
  generateSdkForCollection(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() rawBody: unknown,
  ) {
    const col = this.store.getCollectionForOrg(id, req.authUser.organisationId);
    if (!col) throw new NotFoundException({ code: 'COLLECTION_NOT_FOUND', message: 'Collection not found' });
    const body = z
      .object({
        language: z.enum(['typescript', 'python', 'go']).default('typescript'),
        packageName: z.string().optional(),
      })
      .parse(rawBody ?? {});
    const requests = this.store.sqlite.listRequests(col.id);
    return generateCollectionSdk(col, requests, body.language, body.packageName);
  }

  // --- P8-05: Two-Way Git Sync ---
  @Get('git-sync')
  listGitSyncConnections(@Req() req: AuthedRequest, @Query('workspaceId') workspaceId?: string) {
    const wsId = workspaceId ?? 'ws-default';
    const ws = this.store.getWorkspaceForOrg(wsId, req.authUser.organisationId);
    if (!ws) throw new NotFoundException({ code: 'WORKSPACE_NOT_FOUND', message: 'Workspace not found' });
    const items = this.store.sqlite.listGitConnections(ws.id).map((c) => ({
      ...c,
      token: undefined,
      hasToken: Boolean(c.token),
    }));
    return { items };
  }

  @Post('git-sync/connect')
  @RequireRole('EDITOR')
  connectGitSync(@Req() req: AuthedRequest, @Body() rawBody: unknown) {
    const body = z
      .object({
        workspaceId: z.string().default('ws-default'),
        collectionId: z.string().min(1),
        provider: z.enum(['github', 'gitlab', 'bitbucket']),
        repoUrl: z.string().url(),
        branch: z.string().min(1).default('main'),
        filePath: z.string().min(1).default('postpecker-collection.json'),
        token: z.string().default(''),
      })
      .parse(rawBody);
    const col = this.store.getCollectionForOrg(body.collectionId, req.authUser.organisationId);
    if (!col) throw new NotFoundException({ code: 'COLLECTION_NOT_FOUND', message: 'Collection not found' });
    parseGitRepoCoordinates(body.provider, body.repoUrl);
    const saved = this.store.sqlite.upsertGitConnection({
      id: newId('git'),
      workspaceId: col.workspaceId,
      collectionId: col.id,
      provider: body.provider,
      repoUrl: body.repoUrl,
      branch: body.branch,
      filePath: body.filePath,
      token: body.token,
      createdAt: new Date().toISOString(),
    });
    return { ...saved, token: undefined, hasToken: Boolean(saved.token) };
  }

  @Delete('git-sync/:id')
  @RequireRole('EDITOR')
  deleteGitSync(@Req() req: AuthedRequest, @Param('id') id: string) {
    const conn = this.store.sqlite.getGitConnection(id);
    if (!conn) throw new NotFoundException({ code: 'GIT_CONN_NOT_FOUND', message: 'Git connection not found' });
    const ws = this.store.getWorkspaceForOrg(conn.workspaceId, req.authUser.organisationId);
    if (!ws) throw new NotFoundException({ code: 'GIT_CONN_NOT_FOUND', message: 'Git connection not found' });
    return { deleted: this.store.sqlite.deleteGitConnection(id) };
  }

  private serializeCollectionForGit(collectionId: string, filePath: string): string {
    const col = this.store.sqlite.getCollection(collectionId);
    if (!col) throw new NotFoundException({ code: 'COLLECTION_NOT_FOUND', message: 'Collection not found' });
    const folders = this.store.sqlite.listFolders(col.id);
    const requests = this.store.sqlite.listRequests(col.id);
    if (filePath.endsWith('.yaml') || filePath.endsWith('.yml')) {
      return YAML.stringify(exportOpenApi3Collection({ collection: col, folders, requests, examples: [] }));
    }
    return JSON.stringify(exportPostmanV21Collection({ collection: col, folders, requests, examples: [] }), null, 2);
  }

  @Post('git-sync/:id/diff')
  diffGitSync(@Req() req: AuthedRequest, @Param('id') id: string) {
    const conn = this.store.sqlite.getGitConnection(id);
    if (!conn) throw new NotFoundException({ code: 'GIT_CONN_NOT_FOUND', message: 'Git connection not found' });
    const ws = this.store.getWorkspaceForOrg(conn.workspaceId, req.authUser.organisationId);
    if (!ws) throw new NotFoundException({ code: 'GIT_CONN_NOT_FOUND', message: 'Git connection not found' });
    const localContent = this.serializeCollectionForGit(conn.collectionId, conn.filePath);
    const baseContent = conn.lastSyncedContent ?? '';
    return {
      connectionId: conn.id,
      filePath: conn.filePath,
      branch: conn.branch,
      diff: computeSimpleLineDiff(baseContent, localContent),
    };
  }

  private async fetchGitRemote(url: string, init: RequestInit): Promise<Response> {
    try {
      return await fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(15_000) });
    } catch {
      throw new BadRequestException({
        code: 'GIT_REMOTE_UNAVAILABLE',
        message: 'Could not reach the Git provider. Check the repository URL and try again.',
      });
    }
  }

  @Post('git-sync/:id/push')
  @RequireRole('EDITOR')
  async pushGitSync(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() rawBody: unknown,
  ) {
    const conn = this.store.sqlite.getGitConnection(id);
    if (!conn) throw new NotFoundException({ code: 'GIT_CONN_NOT_FOUND', message: 'Git connection not found' });
    const ws = this.store.getWorkspaceForOrg(conn.workspaceId, req.authUser.organisationId);
    if (!ws) throw new NotFoundException({ code: 'GIT_CONN_NOT_FOUND', message: 'Git connection not found' });
    const body = z.object({ commitMessage: z.string().default('Sync collection from SilkKite') }).parse(rawBody ?? {});
    const content = this.serializeCollectionForGit(conn.collectionId, conn.filePath);
    const coords = parseGitRepoCoordinates(conn.provider, conn.repoUrl);
    if (!conn.token.trim()) {
      throw new BadRequestException({ code: 'GIT_TOKEN_REQUIRED', message: 'Add a Git provider access token to push this collection.' });
    }
    let commitSha: string | undefined;
    let remoteStatus: string;

    if (conn.token && conn.provider === 'github') {
      const apiUrl = `${coords.apiBase}/repos/${coords.owner}/${coords.repo}/contents/${encodeURIComponent(conn.filePath).replace(/%2F/g, '/')}`;
      const headers: Record<string, string> = {
        Authorization: `Bearer ${conn.token}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
        'User-Agent': 'SilkKite-GitSync',
      };
      let existingSha: string | undefined;
      const getRes = await this.fetchGitRemote(`${apiUrl}?ref=${encodeURIComponent(conn.branch)}`, { headers });
      if (getRes.ok) {
        const existingJson = (await getRes.json()) as { sha?: string };
        existingSha = existingJson.sha;
      }
      const putRes = await this.fetchGitRemote(apiUrl, {
        method: 'PUT',
        headers,
        body: JSON.stringify({
          message: body.commitMessage,
          branch: conn.branch,
          content: Buffer.from(content, 'utf8').toString('base64'),
          ...(existingSha ? { sha: existingSha } : {}),
        }),
      });
      if (!putRes.ok) {
        throw new BadRequestException({
          code: 'GIT_PUSH_FAILED',
          message: `GitHub push failed: HTTP ${putRes.status}`,
        });
      }
      const putJson = (await putRes.json()) as { commit?: { sha?: string } };
      commitSha = putJson.commit?.sha ?? commitSha;
      remoteStatus = 'pushed-to-github';
    } else if (conn.token && conn.provider === 'gitlab') {
      const projectId = encodeURIComponent(`${coords.owner}/${coords.repo}`);
      const filePathEnc = encodeURIComponent(conn.filePath);
      const apiUrl = `${coords.apiBase}/projects/${projectId}/repository/files/${filePathEnc}`;
      const headers = {
        'PRIVATE-TOKEN': conn.token,
        'Content-Type': 'application/json',
      };
      const checkRes = await this.fetchGitRemote(`${apiUrl}?ref=${encodeURIComponent(conn.branch)}`, { headers });
      const method = checkRes.ok ? 'PUT' : 'POST';
      const pushRes = await this.fetchGitRemote(apiUrl, {
        method,
        headers,
        body: JSON.stringify({
          branch: conn.branch,
          content,
          commit_message: body.commitMessage,
        }),
      });
      if (!pushRes.ok) {
        throw new BadRequestException({ code: 'GIT_PUSH_FAILED', message: `GitLab push failed: HTTP ${pushRes.status}` });
      }
      remoteStatus = 'pushed-to-gitlab';
    } else if (conn.provider === 'bitbucket') {
      const apiUrl = `${coords.apiBase}/repositories/${encodeURIComponent(coords.owner)}/${encodeURIComponent(coords.repo)}/src`;
      const form = new FormData();
      form.append('branch', conn.branch);
      form.append('message', body.commitMessage);
      form.append(`/${conn.filePath.replace(/^\/+/, '')}`, new Blob([content], { type: 'application/octet-stream' }), conn.filePath.split('/').at(-1) ?? 'collection.json');
      const pushRes = await this.fetchGitRemote(apiUrl, {
        method: 'POST',
        headers: { Authorization: `Bearer ${conn.token}`, Accept: 'application/json' },
        body: form,
      });
      if (!pushRes.ok) {
        throw new BadRequestException({ code: 'GIT_PUSH_FAILED', message: `Bitbucket push failed: HTTP ${pushRes.status}` });
      }
      if (pushRes.headers.get('content-type')?.includes('application/json')) {
        const pushed = (await pushRes.json()) as { hash?: string };
        commitSha = pushed.hash;
      }
      remoteStatus = 'pushed-to-bitbucket';
    } else {
      throw new BadRequestException({ code: 'GIT_PROVIDER_UNSUPPORTED', message: 'This Git provider is not supported.' });
    }

    const syncedAt = new Date().toISOString();
    this.store.sqlite.upsertGitConnection({
      ...conn,
      lastSyncedAt: syncedAt,
      lastCommitSha: commitSha,
      lastSyncedContent: content,
    });
    return { syncedAt, commitSha, remoteStatus };
  }

  @Post('git-sync/:id/pull')
  @RequireRole('EDITOR')
  async pullGitSync(@Req() req: AuthedRequest, @Param('id') id: string) {
    const conn = this.store.sqlite.getGitConnection(id);
    if (!conn) throw new NotFoundException({ code: 'GIT_CONN_NOT_FOUND', message: 'Git connection not found' });
    const ws = this.store.getWorkspaceForOrg(conn.workspaceId, req.authUser.organisationId);
    if (!ws) throw new NotFoundException({ code: 'GIT_CONN_NOT_FOUND', message: 'Git connection not found' });
    const coords = parseGitRepoCoordinates(conn.provider, conn.repoUrl);
    if (!conn.token.trim()) {
      throw new BadRequestException({ code: 'GIT_TOKEN_REQUIRED', message: 'Add a Git provider access token to pull this collection.' });
    }
    let remoteText = '';

    if (conn.provider === 'github' && conn.token) {
      const apiUrl = `${coords.apiBase}/repos/${coords.owner}/${coords.repo}/contents/${encodeURIComponent(conn.filePath).replace(/%2F/g, '/')}?ref=${encodeURIComponent(conn.branch)}`;
      const res = await this.fetchGitRemote(apiUrl, {
        headers: {
          Authorization: `Bearer ${conn.token}`,
          Accept: 'application/vnd.github+json',
          'User-Agent': 'SilkKite-GitSync',
        },
      });
      if (!res.ok) {
        throw new BadRequestException({ code: 'GIT_PULL_FAILED', message: `GitHub pull failed: HTTP ${res.status}` });
      }
      const json = (await res.json()) as { content?: string };
      if (json.content) {
        remoteText = Buffer.from(json.content, 'base64').toString('utf8');
      }
    } else if (conn.provider === 'gitlab' && conn.token) {
      const projectId = encodeURIComponent(`${coords.owner}/${coords.repo}`);
      const filePathEnc = encodeURIComponent(conn.filePath);
      const apiUrl = `${coords.apiBase}/projects/${projectId}/repository/files/${filePathEnc}/raw?ref=${encodeURIComponent(conn.branch)}`;
      const res = await this.fetchGitRemote(apiUrl, { headers: { 'PRIVATE-TOKEN': conn.token } });
      if (!res.ok) {
        throw new BadRequestException({ code: 'GIT_PULL_FAILED', message: `GitLab pull failed: HTTP ${res.status}` });
      }
      remoteText = await res.text();
    } else if (conn.provider === 'bitbucket') {
      const filePath = conn.filePath.replace(/^\/+/, '').split('/').map(encodeURIComponent).join('/');
      const apiUrl = `${coords.apiBase}/repositories/${encodeURIComponent(coords.owner)}/${encodeURIComponent(coords.repo)}/src/${encodeURIComponent(conn.branch)}/${filePath}`;
      const res = await this.fetchGitRemote(apiUrl, { headers: { Authorization: `Bearer ${conn.token}` } });
      if (!res.ok) {
        throw new BadRequestException({ code: 'GIT_PULL_FAILED', message: `Bitbucket pull failed: HTTP ${res.status}` });
      }
      remoteText = await res.text();
    }

    if (!remoteText.trim()) {
      throw new BadRequestException({ code: 'NO_REMOTE_CONTENT', message: 'No remote content available to pull' });
    }

    let imported: ReturnType<typeof importPostmanCollection>;
    try {
      imported = conn.filePath.endsWith('.yaml') || conn.filePath.endsWith('.yml')
        ? importOpenApi3(remoteText, ws.id)
        : importPostmanCollection(JSON.parse(remoteText), ws.id);
    } catch {
      throw new BadRequestException({ code: 'GIT_CONTENT_INVALID', message: 'The remote file is not a valid Postman collection or OpenAPI document. Check the file path and format.' });
    }

    const existingCol = this.store.getCollectionForOrg(conn.collectionId, req.authUser.organisationId);
    if (!existingCol || existingCol.workspaceId !== ws.id) {
      throw new NotFoundException({ code: 'COLLECTION_NOT_FOUND', message: 'Collection not found' });
    }
    // Importer IDs derive from remote names and can be shared across organisations.
    // Match within this collection and allocate local IDs for new remote items.
    const preserveAuth = (remote: AuthConfig, local?: AuthConfig): AuthConfig => {
      const next = { ...remote } as Record<string, unknown>;
      const previous = local && local.type === remote.type ? local as unknown as Record<string, unknown> : {};
      for (const [key, value] of Object.entries(next)) if (value === '***REDACTED***') {
        if (!previous[key] || previous[key] === '***REDACTED***') throw new BadRequestException({ code: 'GIT_SECRET_REQUIRED', message: 'A remote credential was redacted and has no matching local value. Configure the credential locally before merging.' });
        next[key] = previous[key];
      }
      return next as AuthConfig;
    };
    let updatedRequests = 0;
    const syncedAt = new Date().toISOString();
    this.store.sqlite.transaction(() => {
      if (imported.collection) {
        const variables = new Map(existingCol.variables.map(variable => [variable.key, variable]));
        for (const variable of imported.collection.variables) {
          const local = variables.get(variable.key);
          variables.set(variable.key, { ...variable, id: local?.id ?? newId('var'), isSecret: local?.isSecret || variable.isSecret, value: local?.isSecret && !variable.value ? local.value : variable.value });
        }
        this.store.sqlite.saveCollection({ ...existingCol, auth: preserveAuth(imported.collection.auth, existingCol.auth), variables: [...variables.values()] }, existingCol.version);
      }
      const existingFolders = this.store.sqlite.listFolders(existingCol.id);
      const folderIds = new Map<string, string>();
      const usedFolders = new Set<string>();
      for (const folder of imported.folders) {
        const parentFolderId = folder.parentFolderId ? folderIds.get(folder.parentFolderId) ?? null : null;
        const existing = existingFolders.find((f) => !usedFolders.has(f.id) && f.parentFolderId === parentFolderId && f.name === folder.name);
        const localId = existing?.id ?? newId('fol');
        usedFolders.add(localId);
        folderIds.set(folder.id, localId);
        this.store.sqlite.saveFolder({ ...folder, auth: preserveAuth(folder.auth, existing?.auth), id: localId, collectionId: existingCol.id, workspaceId: ws.id, parentFolderId }, existing?.version);
      }
      const existingRequests = this.store.sqlite.listRequests(existingCol.id);
      const usedRequests = new Set<string>();
      for (const r of imported.requests) {
        const folderId = r.folderId ? folderIds.get(r.folderId) ?? null : null;
        const candidates = existingRequests.filter((item) => !usedRequests.has(item.id) && item.folderId === folderId && item.name === r.name);
        const existing = candidates.find((item) => item.method === r.method && item.urlTemplate === r.urlTemplate) ?? candidates[0];
        const localId = existing?.id ?? newId('req');
        usedRequests.add(localId);
        this.store.sqlite.saveRequest({ ...r, auth: preserveAuth(r.auth, existing?.auth), id: localId, collectionId: existingCol.id, workspaceId: ws.id, folderId }, existing?.version);
        updatedRequests += 1;
      }
      this.store.sqlite.upsertGitConnection({
        ...conn,
        lastSyncedAt: syncedAt,
        lastSyncedContent: remoteText,
    });
    });
    return { syncedAt, updatedRequests };
  }

  @Post('git-sync/:id/pull-request')
  @RequireRole('EDITOR')
  async createGitPullRequest(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() rawBody: unknown,
  ) {
    const conn = this.store.sqlite.getGitConnection(id);
    if (!conn) throw new NotFoundException({ code: 'GIT_CONN_NOT_FOUND', message: 'Git connection not found' });
    const ws = this.store.getWorkspaceForOrg(conn.workspaceId, req.authUser.organisationId);
    if (!ws) throw new NotFoundException({ code: 'GIT_CONN_NOT_FOUND', message: 'Git connection not found' });
    const body = z
      .object({
        title: z.string().min(1),
        baseBranch: z.string().default('main'),
        description: z.string().default('Automated API sync from SilkKite'),
      })
      .parse(rawBody);
    const coords = parseGitRepoCoordinates(conn.provider, conn.repoUrl);
    if (conn.provider === 'github' && conn.token) {
      const res = await fetch(`${coords.apiBase}/repos/${coords.owner}/${coords.repo}/pulls`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${conn.token}`,
          Accept: 'application/vnd.github+json',
          'Content-Type': 'application/json',
          'User-Agent': 'SilkKite-GitSync',
        },
        body: JSON.stringify({
          title: body.title,
          head: conn.branch,
          base: body.baseBranch,
          body: body.description,
        }),
      });
      if (!res.ok) {
        throw new BadRequestException({ code: 'GIT_PR_FAILED', message: `GitHub PR failed: HTTP ${res.status}` });
      }
      const pr = (await res.json()) as { html_url?: string; number?: number };
      return { url: pr.html_url, number: pr.number, provider: 'github' };
    }
    throw new BadRequestException({
      code: 'GIT_TOKEN_REQUIRED',
      message: 'A valid GitHub token on a feature branch is required to open a remote PR',
    });
  }

  // --- P8-08: Per-Domain mTLS Client Certificates ---
  @Get('certificates')
  listCertificates(@Req() req: AuthedRequest, @Query('workspaceId') workspaceId?: string) {
    const wsId = workspaceId ?? 'ws-default';
    const ws = this.store.getWorkspaceForOrg(wsId, req.authUser.organisationId);
    if (!ws) throw new NotFoundException({ code: 'WORKSPACE_NOT_FOUND', message: 'Workspace not found' });
    const items = this.store.sqlite.listClientCertificates(ws.id).map((c) => ({
      ...c,
      keyPem: c.keyPem ? '***REDACTED***' : undefined,
      pfxBase64: c.pfxBase64 ? '***REDACTED***' : undefined,
      passphrase: c.passphrase ? '***' : undefined,
    }));
    return { items };
  }

  @Post('certificates')
  @RequireRole('EDITOR')
  createCertificate(@Req() req: AuthedRequest, @Body() rawBody: unknown) {
    const body = z
      .object({
        workspaceId: z.string().default('ws-default'),
        hostPattern: z.string().min(1).max(200),
        certPem: z.string().optional(),
        keyPem: z.string().optional(),
        caPem: z.string().optional(),
        pfxBase64: z.string().optional(),
        passphrase: z.string().optional(),
        enabled: z.boolean().default(true),
      })
      .parse(rawBody);
    const ws = this.store.getWorkspaceForOrg(body.workspaceId, req.authUser.organisationId);
    if (!ws) throw new NotFoundException({ code: 'WORKSPACE_NOT_FOUND', message: 'Workspace not found' });
    const saved = this.store.sqlite.upsertClientCertificate({
      id: newId('cert'),
      workspaceId: ws.id,
      hostPattern: body.hostPattern.trim(),
      certPem: body.certPem,
      keyPem: body.keyPem,
      caPem: body.caPem,
      pfxBase64: body.pfxBase64,
      passphrase: body.passphrase,
      enabled: body.enabled,
      createdAt: new Date().toISOString(),
    });
    return {
      ...saved,
      keyPem: saved.keyPem ? '***REDACTED***' : undefined,
      pfxBase64: saved.pfxBase64 ? '***REDACTED***' : undefined,
      passphrase: saved.passphrase ? '***' : undefined,
    };
  }

  @Delete('certificates/:id')
  @RequireRole('EDITOR')
  deleteCertificate(@Req() req: AuthedRequest, @Param('id') id: string, @Query('workspaceId') workspaceId?: string) {
    const wsId = workspaceId ?? 'ws-default';
    const ws = this.store.getWorkspaceForOrg(wsId, req.authUser.organisationId);
    if (!ws) throw new NotFoundException({ code: 'WORKSPACE_NOT_FOUND', message: 'Workspace not found' });
    return { deleted: this.store.sqlite.deleteClientCertificate(id) };
  }

  // --- P8-09: Org-Wide Governance Policy & Analytics Dashboard ---
  @Get('organisations/:id/governance-policy')
  getOrgGovernancePolicy(@Req() req: AuthedRequest, @Param('id') orgId: string) {
    if (req.authUser.organisationId !== orgId) {
      throw new NotFoundException({ code: 'ORG_NOT_FOUND', message: 'Organisation not found' });
    }
    return this.store.sqlite.getOrgGovernancePolicy(orgId);
  }

  @Put('organisations/:id/governance-policy')
  @RequireRole('ADMIN')
  updateOrgGovernancePolicy(
    @Req() req: AuthedRequest,
    @Param('id') orgId: string,
    @Body() rawBody: unknown,
  ) {
    if (req.authUser.organisationId !== orgId) {
      throw new NotFoundException({ code: 'ORG_NOT_FOUND', message: 'Organisation not found' });
    }
    const body = z
      .object({
        requireAuth: z.boolean().default(true),
        requireDescriptions: z.boolean().default(true),
        requireHttps: z.boolean().default(true),
        namingConvention: z.enum(['any', 'kebab-case', 'Title Case']).default('any'),
        minScore: z.number().int().min(0).max(100).default(75),
      })
      .parse(rawBody);
    return this.store.sqlite.upsertOrgGovernancePolicy(orgId, body);
  }

  @Get('organisations/:id/analytics')
  getOrgAnalytics(@Req() req: AuthedRequest, @Param('id') orgId: string) {
    if (req.authUser.organisationId !== orgId) {
      throw new NotFoundException({ code: 'ORG_NOT_FOUND', message: 'Organisation not found' });
    }
    const policy = this.store.sqlite.getOrgGovernancePolicy(orgId);
    const workspaces = this.store.listWorkspacesForOrg(orgId);
    const members = this.store.members.get(orgId) ?? [];

    let totalCollections = 0;
    let totalRequests = 0;
    let totalEnvironments = 0;
    let totalMonitors = 0;
    let totalSpecs = 0;
    let totalRuns = 0;
    let passedRuns = 0;
    let failedRuns = 0;
    let totalDurationMs = 0;

    const collectionScores: Array<{
      collectionId: string;
      collectionName: string;
      workspaceName: string;
      requestCount: number;
      score: number;
      compliant: boolean;
      issueCount: number;
    }> = [];

    for (const ws of workspaces) {
      const cols = this.store.sqlite.listCollections(ws.id);
      const envs = this.store.sqlite.listEnvironments(ws.id);
      const monitors = this.store.sqlite.listMonitors(ws.id);
      const specs = this.store.sqlite.listApiSpecs(ws.id);
      const runs = this.store.sqlite.listRunHistory(ws.id, 200);

      totalRequests += this.store.sqlite.listWorkspaceRequests(ws.id).length;
      totalCollections += cols.length;
      totalEnvironments += envs.length;
      totalMonitors += monitors.length;
      totalSpecs += specs.length;

      for (const run of runs) {
        totalRuns += 1;
        totalDurationMs += run.timings?.totalMs ?? 0;
        if (run.error || (run.statusCode !== null && run.statusCode !== undefined && run.statusCode >= 400)) {
          failedRuns += 1;
        } else {
          passedRuns += 1;
        }
      }

      for (const col of cols) {
        const reqs = this.store.sqlite.listRequests(col.id);

        const lint = lintCollectionGovernance(col, reqs);
        collectionScores.push({
          collectionId: col.id,
          collectionName: col.name,
          workspaceName: ws.name,
          requestCount: reqs.length,
          score: lint.score,
          compliant: lint.score >= policy.minScore,
          issueCount: lint.findings.length,
        });
      }
    }

    const avgGovernanceScore =
      collectionScores.length > 0
        ? Math.round(collectionScores.reduce((acc, c) => acc + c.score, 0) / collectionScores.length)
        : 100;

    return {
      organisationId: orgId,
      policy,
      totals: {
        workspaces: workspaces.length,
        members: members.length,
        collections: totalCollections,
        requests: totalRequests,
        environments: totalEnvironments,
        monitors: totalMonitors,
        specs: totalSpecs,
        runs: totalRuns,
        passedRuns,
        failedRuns,
        avgLatencyMs: totalRuns > 0 ? Math.round(totalDurationMs / totalRuns) : 0,
        avgGovernanceScore,
      },
      collectionScores,
    };
  }
}
