import { prisma } from '../lib/prisma.js';
import { emitRestaurantEvent } from '../realtime/socket.js';

export async function recordAuditLog(params: {
  restaurantId?: string | null;
  userId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  details?: Record<string, unknown>;
  ipAddress?: string | null;
}) {
  try {
    await prisma.auditLog.create({
      data: {
        restaurantId: params.restaurantId ?? null,
        userId: params.userId ?? null,
        action: params.action,
        entityType: params.entityType,
        entityId: params.entityId ?? null,
        detailsJson: JSON.stringify(params.details ?? {}),
        ipAddress: params.ipAddress ?? null,
      },
    });
  } catch (err) {
    console.error('Audit log error:', err);
  }
}

export async function createNotification(params: {
  restaurantId: string;
  userId?: string | null;
  targetRole?: string | null;
  title: string;
  body: string;
  type?: 'INFO' | 'WARNING' | 'SUCCESS' | 'ALERT';
  metadata?: Record<string, unknown>;
}) {
  const notif = await prisma.notification.create({
    data: {
      restaurantId: params.restaurantId,
      userId: params.userId ?? null,
      targetRole: params.targetRole ?? null,
      title: params.title,
      body: params.body,
      type: params.type ?? 'INFO',
      metadataJson: JSON.stringify(params.metadata ?? {}),
    },
  });
  emitRestaurantEvent(params.restaurantId, 'notification:new', notif);
  return notif;
}
