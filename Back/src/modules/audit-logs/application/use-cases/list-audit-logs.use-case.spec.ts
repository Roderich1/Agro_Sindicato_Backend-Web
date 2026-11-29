import { AuditAction, UserRole } from '@prisma/client';
import { ListAuditLogsUseCase } from './list-audit-logs.use-case';

describe('ListAuditLogsUseCase', () => {
  const tenantId = 'tenant-1';
  const userId = 'user-1';

  function createUseCase(prismaOverrides: Record<string, unknown>) {
    const prisma = {
      auditLog: { findMany: jest.fn().mockResolvedValue([]) },
      ...prismaOverrides,
    };

    return {
      prisma,
      useCase: new ListAuditLogsUseCase(prisma as never),
    };
  }

  it('limits agriculturist audit query to own actor or owner logs', async () => {
    const { prisma, useCase } = createUseCase({});

    await useCase.execute(tenantId, userId, UserRole.AGRICULTOR, { ownerUserId: 'other-user' });

    expect(prisma.auditLog.findMany).toHaveBeenCalledWith({
      where: {
        tenantId,
        OR: [{ ownerUserId: userId }, { actorUserId: userId }],
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 300,
      include: expect.any(Object),
    });
  });

  // F10-SEC-02 (#45): replaces "lets directiva filter by campaign, owner,
  // entity and action"; the owner filter exposed farmers' private entries.
  it('lets directiva filter institutional entries by campaign, entity and action, never by owner', async () => {
    const { prisma, useCase } = createUseCase({});

    await useCase.execute(tenantId, 'directiva-1', UserRole.DIRECTIVA, {
      campaignId: 'campaign-1',
      ownerUserId: userId,
      entityName: 'Plot',
      action: AuditAction.ACTUALIZAR,
    });

    expect(prisma.auditLog.findMany).toHaveBeenCalledWith({
      where: {
        tenantId,
        ownerUserId: null,
        campaignId: 'campaign-1',
        action: AuditAction.ACTUALIZAR,
        entityName: 'Plot',
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 300,
      include: expect.any(Object),
    });
  });

  // RNF-05, F10-SEC-02: people are named, never identified by e-mail, for every role.
  it.each([UserRole.AGRICULTOR, UserRole.DIRECTIVA, UserRole.ADMINISTRADOR])('never selects e-mails of actor or owner (%s)', async (role) => {
    const { prisma, useCase } = createUseCase({});

    await useCase.execute(tenantId, userId, role);

    const { include } = (prisma.auditLog.findMany as jest.Mock).mock.calls[0][0];
    expect(include.actor).toEqual({ select: { id: true, name: true, role: true } });
    expect(include.owner).toEqual({ select: { id: true, name: true } });
    expect(JSON.stringify(include)).not.toContain('email');
  });

  it('supports limit and offset pagination for older audit entries', async () => {
    const { prisma, useCase } = createUseCase({});

    await useCase.execute(tenantId, 'admin-1', UserRole.ADMINISTRADOR, { limit: 51, offset: 300 });

    expect(prisma.auditLog.findMany).toHaveBeenCalledWith({
      where: {
        tenantId,
        ownerUserId: null,
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: 300,
      take: 51,
      include: expect.any(Object),
    });
  });

  it('clamps limit to 300 and omits skip when offset is 0', async () => {
    const { prisma, useCase } = createUseCase({});

    await useCase.execute(tenantId, 'admin-1', UserRole.ADMINISTRADOR, { limit: 500, offset: 0 });

    expect(prisma.auditLog.findMany).toHaveBeenCalledWith({
      where: {
        tenantId,
        ownerUserId: null,
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 300,
      include: expect.any(Object),
    });
  });
});
