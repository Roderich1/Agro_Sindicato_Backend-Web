import { api } from './http/axios';
import type { AuditLog, ListAuditLogsQuery } from '../types/audit-logs';

export const auditLogsService = {
  list: (params?: ListAuditLogsQuery, signal?: AbortSignal) =>
    api.get<AuditLog[]>('/audit-logs', { params, signal }).then((r) => r.data),
};
