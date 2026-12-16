import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import {
  authenticate,
  authenticateTableSession,
  requireRestaurantAccess,
  requireRoles,
} from '../middleware/auth.js';
import { syncTableDerivedStates } from '../lib/tableState.js';
import { emitRestaurantEvent, emitSessionEvent } from '../realtime/socket.js';
import { createNotification } from '../lib/audit.js';

export const serviceRouter = Router();

const createRequestSchema = z.object({
  category: z.enum([
    'CALL_WAITER',
    'WATER',
    'CUTLERY',
    'EXTRA_PLATES',
    'TABLE_CLEANING',
    'REQUEST_MANAGER',
    'REQUEST_BILL',
    'FOOD_ISSUE',
    'GENERAL_COMMENT',
  ]),
  message: z.string().max(500).optional(),
  priority: z.enum(['LOW', 'NORMAL', 'HIGH', 'URGENT']).default('NORMAL'),
});

/**
 * Customer submits a service request or comment/complaint from their active table session.
 */
serviceRouter.post('/customer/request', authenticateTableSession, async (req, res) => {
  try {
    const parsed = createRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid service request' });
      return;
    }

    const ctx = req.tableSession!;
    const table = await prisma.restaurantTable.findUnique({ where: { id: ctx.tableId } });
    if (!table) {
      res.status(404).json({ error: 'Table not found' });
      return;
    }

    const priority =
      parsed.data.category === 'FOOD_ISSUE' || parsed.data.category === 'REQUEST_MANAGER'
        ? 'HIGH'
        : parsed.data.priority;

    const request = await prisma.$transaction(async (tx) => {
      const created = await tx.serviceRequest.create({
        data: {
          restaurantId: ctx.restaurantId,
          tableId: ctx.tableId,
          tableSessionId: ctx.sessionId,
          assignedWaiterId: table.assignedWaiterId,
          category: parsed.data.category,
          message: parsed.data.message || null,
          priority,
          status: table.assignedWaiterId ? 'ASSIGNED' : 'PENDING',
        },
        include: {
          table: true,
          assignedWaiter: { include: { user: { select: { name: true } } } },
        },
      });

      if (parsed.data.message) {
        await tx.serviceMessage.create({
          data: {
            restaurantId: ctx.restaurantId,
            tableSessionId: ctx.sessionId,
            serviceRequestId: created.id,
            senderRole: 'CUSTOMER',
            senderName: ctx.tableLabel,
            body: parsed.data.message,
          },
        });
      }
      return created;
    });

    await syncTableDerivedStates(ctx.tableId);
    emitRestaurantEvent(ctx.restaurantId, 'service:created', request);
    emitSessionEvent(ctx.sessionId, 'service:created', request);

    await createNotification({
      restaurantId: ctx.restaurantId,
      targetRole: parsed.data.category === 'REQUEST_MANAGER' ? 'MANAGER' : 'WAITER',
      title: `${ctx.tableLabel}: ${parsed.data.category.replace(/_/g, ' ')}`,
      body: parsed.data.message || 'Customer requested assistance',
      type: priority === 'HIGH' ? 'ALERT' : 'INFO',
      metadata: { serviceRequestId: request.id, tableId: ctx.tableId },
    });

    res.status(201).json({ request });
  } catch (err) {
    console.error('Create service request error:', err);
    res.status(500).json({ error: 'Failed to submit service request' });
  }
});

/**
 * Customer sends a comment/chat message to staff in their table session.
 */
serviceRouter.post('/customer/message', authenticateTableSession, async (req, res) => {
  try {
    const schema = z.object({
      body: z.string().min(1).max(600),
      senderName: z.string().max(40).optional(),
      serviceRequestId: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Message body required' });
      return;
    }
    const ctx = req.tableSession!;
    const msg = await prisma.serviceMessage.create({
      data: {
        restaurantId: ctx.restaurantId,
        tableSessionId: ctx.sessionId,
        serviceRequestId: parsed.data.serviceRequestId || null,
        senderRole: 'CUSTOMER',
        senderName: parsed.data.senderName || ctx.tableLabel,
        body: parsed.data.body,
      },
    });
    emitRestaurantEvent(ctx.restaurantId, 'service:message', msg);
    emitSessionEvent(ctx.sessionId, 'service:message', msg);
    res.status(201).json({ message: msg });
  } catch (err) {
    console.error('Customer message error:', err);
    res.status(500).json({ error: 'Failed to send message' });
  }
});

/**
 * Customer submits dining feedback & rating.
 */
serviceRouter.post('/customer/feedback', authenticateTableSession, async (req, res) => {
  try {
    const schema = z.object({
      customerName: z.string().max(60).default('Guest'),
      rating: z.number().int().min(1).max(5),
      foodRating: z.number().int().min(1).max(5).optional(),
      serviceRating: z.number().int().min(1).max(5).optional(),
      comment: z.string().max(600).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid feedback payload' });
      return;
    }

    const ctx = req.tableSession!;
    const review = await prisma.review.create({
      data: {
        restaurantId: ctx.restaurantId,
        tableSessionId: ctx.sessionId,
        customerName: parsed.data.customerName,
        rating: parsed.data.rating,
        foodRating: parsed.data.foodRating ?? parsed.data.rating,
        serviceRating: parsed.data.serviceRating ?? parsed.data.rating,
        comment: parsed.data.comment || null,
      },
    });

    emitRestaurantEvent(ctx.restaurantId, 'review:created', review);
    emitSessionEvent(ctx.sessionId, 'review:created', review);
    res.status(201).json({ review });
  } catch (err) {
    console.error('Feedback error:', err);
    res.status(500).json({ error: 'Failed to submit feedback' });
  }
});

/**
 * Staff views all service requests & table session threads.
 */
serviceRouter.get('/requests', authenticate, requireRestaurantAccess, requireRoles('OWNER', 'MANAGER', 'WAITER'), async (req, res) => {
  try {
    const restaurantId = req.user!.restaurantId!;
    const requests = await prisma.serviceRequest.findMany({
      where: { restaurantId },
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
      include: {
        table: { include: { section: true } },
        assignedWaiter: { include: { user: { select: { id: true, name: true } } } },
        messages: { orderBy: { createdAt: 'asc' } },
      },
    });
    res.json({ requests });
  } catch (err) {
    console.error('List service requests error:', err);
    res.status(500).json({ error: 'Failed to load service requests' });
  }
});

serviceRouter.patch('/requests/:id/status', authenticate, requireRestaurantAccess, requireRoles('OWNER', 'MANAGER', 'WAITER'), async (req, res) => {
  try {
    const schema = z.object({
      status: z.enum(['PENDING', 'ASSIGNED', 'ACCEPTED', 'IN_PROGRESS', 'COMPLETED']),
      assignedWaiterId: z.string().optional().nullable(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid status payload' });
      return;
    }

    const restaurantId = req.user!.restaurantId!;
    const existing = await prisma.serviceRequest.findFirst({
      where: { id: String(req.params.id), restaurantId },
    });
    if (!existing) {
      res.status(404).json({ error: 'Service request not found' });
      return;
    }

    const now = new Date();
    const updated = await prisma.serviceRequest.update({
      where: { id: existing.id },
      data: {
        status: parsed.data.status,
        assignedWaiterId: parsed.data.assignedWaiterId !== undefined ? parsed.data.assignedWaiterId : existing.assignedWaiterId,
        acceptedAt: parsed.data.status === 'ACCEPTED' && !existing.acceptedAt ? now : existing.acceptedAt,
        completedAt: parsed.data.status === 'COMPLETED' && !existing.completedAt ? now : existing.completedAt,
      },
      include: {
        table: true,
        assignedWaiter: { include: { user: { select: { name: true } } } },
      },
    });

    if (parsed.data.status === 'COMPLETED' && req.user!.roleName === 'WAITER') {
      await prisma.staffProfile.updateMany({
        where: { userId: req.user!.id },
        data: { requestsResolved: { increment: 1 } },
      });
    }

    await syncTableDerivedStates(existing.tableId);
    emitRestaurantEvent(restaurantId, 'service:updated', updated);
    emitSessionEvent(existing.tableSessionId, 'service:updated', updated);
    res.json({ request: updated });
  } catch (err) {
    console.error('Update service request error:', err);
    res.status(500).json({ error: 'Failed to update service request' });
  }
});

serviceRouter.post('/staff/message', authenticate, requireRestaurantAccess, requireRoles('OWNER', 'MANAGER', 'WAITER'), async (req, res) => {
  try {
    const schema = z.object({
      tableSessionId: z.string().min(1),
      serviceRequestId: z.string().optional(),
      body: z.string().min(1).max(600),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid message payload' });
      return;
    }
    const restaurantId = req.user!.restaurantId!;
    const session = await prisma.tableSession.findFirst({
      where: { id: parsed.data.tableSessionId, restaurantId },
    });
    if (!session) {
      res.status(404).json({ error: 'Table session not found' });
      return;
    }

    const msg = await prisma.serviceMessage.create({
      data: {
        restaurantId,
        tableSessionId: session.id,
        serviceRequestId: parsed.data.serviceRequestId || null,
        senderRole: req.user!.roleName,
        senderName: req.user!.name,
        body: parsed.data.body,
      },
    });
    emitRestaurantEvent(restaurantId, 'service:message', msg);
    emitSessionEvent(session.id, 'service:message', msg);
    res.status(201).json({ message: msg });
  } catch (err) {
    console.error('Staff message error:', err);
    res.status(500).json({ error: 'Failed to send message' });
  }
});
