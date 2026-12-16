import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { prisma } from '../lib/prisma.js';

export type UserRole =
  | 'SUPER_ADMIN'
  | 'OWNER'
  | 'MANAGER'
  | 'CHEF'
  | 'WAITER'
  | 'CUSTOMER';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  roleName: UserRole;
  restaurantId: string | null;
}

export interface TableSessionContext {
  sessionId: string;
  tableId: string;
  restaurantId: string;
  tableNumber: number;
  tableLabel: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
      tableSession?: TableSessionContext;
    }
  }
}

export const AUTH_COOKIE = 'dineflow_auth';
export const TABLE_SESSION_COOKIE = 'dineflow_table_session';

export function signAuthToken(user: AuthUser): string {
  return jwt.sign(
    {
      sub: user.id,
      email: user.email,
      name: user.name,
      roleName: user.roleName,
      restaurantId: user.restaurantId,
    },
    env.JWT_SECRET,
    { expiresIn: '7d' }
  );
}

export function signTableSessionToken(ctx: TableSessionContext): string {
  return jwt.sign(ctx, env.JWT_SECRET, { expiresIn: '24h' });
}

export async function authenticate(req: Request, res: Response, next: NextFunction) {
  try {
    const bearer = req.headers.authorization?.startsWith('Bearer ')
      ? req.headers.authorization.slice(7)
      : undefined;
    const token = req.cookies?.[AUTH_COOKIE] || bearer;
    if (!token) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    const decoded = jwt.verify(token, env.JWT_SECRET) as { sub: string };
    const dbUser = await prisma.user.findUnique({
      where: { id: decoded.sub },
      select: {
        id: true,
        email: true,
        name: true,
        roleName: true,
        restaurantId: true,
        isActive: true,
      },
    });

    if (!dbUser || !dbUser.isActive) {
      res.status(401).json({ error: 'Invalid or inactive account' });
      return;
    }

    req.user = {
      id: dbUser.id,
      email: dbUser.email,
      name: dbUser.name,
      roleName: dbUser.roleName as UserRole,
      restaurantId: dbUser.restaurantId,
    };
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired authentication token' });
  }
}

export function requireRoles(...allowed: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    if (!allowed.includes(req.user.roleName)) {
      res.status(403).json({ error: 'Insufficient role permissions' });
      return;
    }
    next();
  };
}

export function requireRestaurantAccess(req: Request, res: Response, next: NextFunction) {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  const requestedId =
    (req.params.restaurantId as string | undefined) ||
    (req.body?.restaurantId as string | undefined) ||
    (req.query.restaurantId as string | undefined);

  if (req.user.roleName === 'SUPER_ADMIN') {
    next();
    return;
  }

  if (!req.user.restaurantId) {
    res.status(403).json({ error: 'User is not bound to a restaurant' });
    return;
  }

  if (requestedId && requestedId !== req.user.restaurantId) {
    res.status(403).json({ error: 'Cross-restaurant access denied' });
    return;
  }

  next();
}

export async function authenticateTableSession(req: Request, res: Response, next: NextFunction) {
  try {
    const headerToken = req.headers['x-table-session'] as string | undefined;
    const cookieToken = req.cookies?.[TABLE_SESSION_COOKIE];
    const token = headerToken || cookieToken;
    if (!token) {
      res.status(401).json({ error: 'Active table QR session required' });
      return;
    }

    const decoded = jwt.verify(token, env.JWT_SECRET) as TableSessionContext;
    const session = await prisma.tableSession.findUnique({
      where: { id: decoded.sessionId },
      include: { table: true },
    });

    if (!session || session.status !== 'ACTIVE' || session.expiresAt < new Date()) {
      res.status(401).json({ error: 'Table session expired or closed' });
      return;
    }

    if (session.tableId !== decoded.tableId || session.restaurantId !== decoded.restaurantId) {
      res.status(403).json({ error: 'Table session mismatch' });
      return;
    }

    req.tableSession = {
      sessionId: session.id,
      tableId: session.tableId,
      restaurantId: session.restaurantId,
      tableNumber: session.table.tableNumber,
      tableLabel: session.table.label,
    };
    next();
  } catch {
    res.status(401).json({ error: 'Invalid table session' });
  }
}
