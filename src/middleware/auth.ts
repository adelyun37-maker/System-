import type { NextFunction, Request, Response } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';
import { getOrCreateUser } from '../db/users.ts';
import { createAuditLog, getEmployeeById } from '../db/hrmsRepository.ts';
import type { ServerEmployeeRow, ServerUserContext } from './rbacPolicy.ts';
import { hasServerCapability } from './rbacPolicy.ts';

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  dbUser?: ServerUserContext;
  dbEmployee?: ServerEmployeeRow | null;
}

export async function recordServerSecurityAudit(params: {
  actorUid?: string | null;
  actorName: string;
  action: string;
  entity: string;
  entityId: string;
  outcome: 'allowed' | 'denied';
  detailsAr: string;
  detailsEn: string;
  changes?: Record<string, unknown> | null;
}) {
  try {
    await createAuditLog({
      id: `aud_srv_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      actorUid: params.actorUid ?? null,
      actorName: params.actorName || 'System',
      action: params.action,
      entity: params.entity,
      entityId: params.entityId,
      outcome: params.outcome,
      changesJson: params.changes ? JSON.stringify(params.changes) : null,
      detailsAr: params.detailsAr,
      detailsEn: params.detailsEn,
    });
  } catch (err) {
    console.error('Audit persistence error:', err);
  }
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized: Missing token' });
  }

  const token = authHeader.split('Bearer ')[1];
  try {
    const decodedToken = await adminAuth.verifyIdToken(token);
    req.user = decodedToken;

    if (decodedToken.uid) {
      const dbUser = await getOrCreateUser(
        decodedToken.uid,
        decodedToken.email || '',
        decodedToken.name || undefined
      );
      req.dbUser = dbUser;
      if (dbUser.employeeId) {
        req.dbEmployee = await getEmployeeById(dbUser.employeeId);
      } else {
        req.dbEmployee = null;
      }
    }

    next();
  } catch (error) {
    console.error('Error verifying request auth or syncing user:', error);
    return res.status(401).json({ error: 'Unauthorized: Invalid token' });
  }
};

export const requireActiveAccount = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const dbUser = req.dbUser;
  if (!dbUser) {
    return res.status(401).json({ error: 'Unauthorized: User account missing' });
  }
  if (dbUser.isLocked) {
    await recordServerSecurityAudit({
      actorUid: dbUser.uid,
      actorName: dbUser.displayName || dbUser.email,
      action: 'ACCESS_DENIED_LOCKED_ACCOUNT',
      entity: 'api_route',
      entityId: req.path,
      outcome: 'denied',
      detailsAr: `رفض وصول حساب مقفل إلى ${req.path}`,
      detailsEn: `Locked account blocked from ${req.path}`,
    });
    return res.status(403).json({ error: 'Account is locked' });
  }
  if (!dbUser.isActive || dbUser.approvalStatus === 'pending_approval') {
    await recordServerSecurityAudit({
      actorUid: dbUser.uid,
      actorName: dbUser.displayName || dbUser.email,
      action: 'ACCESS_DENIED_PENDING_APPROVAL',
      entity: 'api_route',
      entityId: req.path,
      outcome: 'denied',
      detailsAr: `رفض وصول حساب غير مفعل أو بانتظار الاعتماد إلى ${req.path}`,
      detailsEn: `Inactive or pending-approval account blocked from ${req.path}`,
    });
    return res.status(403).json({
      error: 'Account pending administrator approval',
      code: 'PENDING_APPROVAL',
    });
  }
  return next();
};

export const requireCapability = (moduleKey: string, action: string) => {
  return async (req: AuthRequest, res: Response, next: NextFunction) => {
    const dbUser = req.dbUser;
    if (!dbUser) {
      return res.status(401).json({ error: 'Unauthorized' });
    }
    if (!hasServerCapability(dbUser, moduleKey, action)) {
      await recordServerSecurityAudit({
        actorUid: dbUser.uid,
        actorName: dbUser.displayName || dbUser.email,
        action: 'API_PERMISSION_DENIED',
        entity: moduleKey,
        entityId: req.params?.id || req.path,
        outcome: 'denied',
        detailsAr: `محاولة غير مصرح بها (${action}) على ${moduleKey} بواسطة الدور ${dbUser.roleCode}`,
        detailsEn: `Unauthorized ${action} attempt on ${moduleKey} by role ${dbUser.roleCode}`,
      });
      return res.status(403).json({
        error: `Forbidden: Missing ${moduleKey}:${action} permission`,
      });
    }
    return next();
  };
};
