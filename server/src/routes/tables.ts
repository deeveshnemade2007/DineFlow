import { Router } from 'express';
import QRCode from 'qrcode';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { authenticate, requireRestaurantAccess, requireRoles } from '../middleware/auth.js';
import { generateQrTokenAndSignature } from '../lib/security.js';
import { emitRestaurantEvent, emitSessionEvent } from '../realtime/socket.js';
import { recordAuditLog } from '../lib/audit.js';
import { env } from '../config/env.js';

export const tablesRouter = Router();

tablesRouter.use(authenticate, requireRestaurantAccess);

tablesRouter.get('/floor-map', requireRoles('OWNER', 'MANAGER', 'WAITER', 'CHEF'), async (req, res) => {
  try {
    const restaurantId = req.user!.restaurantId!;
    const [floors, sections, tables, waiters] = await Promise.all([
      prisma.floor.findMany({ where: { restaurantId }, orderBy: { levelOrder: 'asc' } }),
      prisma.restaurantSection.findMany({ where: { restaurantId }, orderBy: { createdAt: 'asc' } }),
      prisma.restaurantTable.findMany({
        where: { restaurantId, isActive: true },
        orderBy: { tableNumber: 'asc' },
        include: {
          section: true,
          assignedWaiter: { include: { user: { select: { id: true, name: true, email: true } } } },
          qrCodes: { where: { isActive: true }, take: 1 },
          sessions: {
            where: { status: 'ACTIVE' },
            orderBy: { startedAt: 'desc' },
            take: 1,
            include: {
              orders: {
                orderBy: { createdAt: 'desc' },
                include: { items: true },
              },
              serviceRequests: {
                orderBy: { createdAt: 'desc' },
              },
              serviceMessages: {
                orderBy: { createdAt: 'asc' },
              },
              bills: {
                include: { payments: true },
              },
            },
          },
        },
      }),
      prisma.staffProfile.findMany({
        where: { restaurantId, user: { roleName: 'WAITER', isActive: true } },
        include: { user: { select: { id: true, name: true, email: true } } },
      }),
    ]);

    const enrichedTables = tables.map((table) => {
      const activeSession = table.sessions[0] ?? null;
      const nonCancelledOrders = activeSession
        ? activeSession.orders.filter((o) => o.status !== 'CANCELLED')
        : [];
      const currentAmount = nonCancelledOrders.reduce((sum, o) => sum + o.totalAmount, 0);
      const pendingRequestsCount = activeSession
        ? activeSession.serviceRequests.filter((r) => r.status !== 'COMPLETED').length
        : 0;

      return {
        ...table,
        activeSession,
        currentOrderAmount: Number(currentAmount.toFixed(2)),
        activeOrdersCount: nonCancelledOrders.length,
        pendingRequestsCount,
        qrUrl: table.qrCodes[0]
          ? `${env.CLIENT_ORIGIN}/dine/${table.qrCodes[0].token}`
          : null,
      };
    });

    res.json({ floors, sections, tables: enrichedTables, waiters });
  } catch (err) {
    console.error('Floor map error:', err);
    res.status(500).json({ error: 'Failed to load floor map' });
  }
});

tablesRouter.post('/floors', requireRoles('OWNER', 'MANAGER'), async (req, res) => {
  try {
    const schema = z.object({
      name: z.string().min(1).max(60),
      gridCols: z.number().int().min(6).max(24).default(12),
      gridRows: z.number().int().min(6).max(24).default(12),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid floor payload' });
      return;
    }
    const restaurantId = req.user!.restaurantId!;
    const count = await prisma.floor.count({ where: { restaurantId } });
    const floor = await prisma.floor.create({
      data: {
        restaurantId,
        name: parsed.data.name,
        gridCols: parsed.data.gridCols,
        gridRows: parsed.data.gridRows,
        levelOrder: count,
      },
    });
    emitRestaurantEvent(restaurantId, 'floor:updated', { floor });
    res.status(201).json({ floor });
  } catch (err) {
    console.error('Create floor error:', err);
    res.status(500).json({ error: 'Failed to create floor' });
  }
});

tablesRouter.post('/sections', requireRoles('OWNER', 'MANAGER'), async (req, res) => {
  try {
    const schema = z.object({
      floorId: z.string().min(1),
      name: z.string().min(1).max(60),
      colorHex: z.string().regex(/^#[0-9A-Fa-f]{6}$/).default('#7C3AED'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid section payload' });
      return;
    }
    const restaurantId = req.user!.restaurantId!;
    const floor = await prisma.floor.findFirst({ where: { id: parsed.data.floorId, restaurantId } });
    if (!floor) {
      res.status(404).json({ error: 'Floor not found' });
      return;
    }

    const section = await prisma.restaurantSection.create({
      data: {
        restaurantId,
        floorId: floor.id,
        name: parsed.data.name,
        colorHex: parsed.data.colorHex,
      },
    });
    emitRestaurantEvent(restaurantId, 'floor:updated', { section });
    res.status(201).json({ section });
  } catch (err) {
    console.error('Create section error:', err);
    res.status(500).json({ error: 'Failed to create section' });
  }
});

tablesRouter.post('/', requireRoles('OWNER', 'MANAGER'), async (req, res) => {
  try {
    const schema = z.object({
      floorId: z.string().optional(),
      sectionId: z.string().optional(),
      tableNumber: z.number().int().min(1).max(999).optional(),
      label: z.string().min(1).max(40).optional(),
      capacity: z.number().int().min(1).max(30).default(4),
      posX: z.number().int().min(0).max(24).default(0),
      posY: z.number().int().min(0).max(24).default(0),
      widthUnits: z.number().int().min(1).max(6).default(2),
      heightUnits: z.number().int().min(1).max(6).default(2),
      shape: z.enum(['SQUARE', 'RECTANGLE', 'ROUND']).default('SQUARE'),
      assignedWaiterId: z.string().optional().nullable(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid table payload', details: parsed.error.flatten() });
      return;
    }

    const restaurantId = req.user!.restaurantId!;
    const floor = parsed.data.floorId
      ? await prisma.floor.findFirst({ where: { id: parsed.data.floorId, restaurantId } })
      : await prisma.floor.findFirst({ where: { restaurantId }, orderBy: { levelOrder: 'asc' } });

    if (!floor) {
      res.status(404).json({ error: 'No floor configured for restaurant' });
      return;
    }

    const maxTable = await prisma.restaurantTable.findFirst({
      where: { restaurantId },
      orderBy: { tableNumber: 'desc' },
    });
    const tableNumber = parsed.data.tableNumber ?? (maxTable ? maxTable.tableNumber + 1 : 1);

    const duplicate = await prisma.restaurantTable.findUnique({
      where: { restaurantId_tableNumber: { restaurantId, tableNumber } },
    });
    if (duplicate) {
      res.status(409).json({ error: `Table ${tableNumber} already exists` });
      return;
    }

    const created = await prisma.$transaction(async (tx) => {
      const table = await tx.restaurantTable.create({
        data: {
          restaurantId,
          floorId: floor.id,
          sectionId: parsed.data.sectionId || null,
          assignedWaiterId: parsed.data.assignedWaiterId || null,
          tableNumber,
          label: parsed.data.label || `Table ${tableNumber}`,
          capacity: parsed.data.capacity,
          posX: parsed.data.posX,
          posY: parsed.data.posY,
          widthUnits: parsed.data.widthUnits,
          heightUnits: parsed.data.heightUnits,
          shape: parsed.data.shape,
        },
      });
      const qr = generateQrTokenAndSignature(restaurantId, table.id, 1);
      const qrRecord = await tx.tableQrCode.create({
        data: {
          restaurantId,
          tableId: table.id,
          token: qr.token,
          signature: qr.signature,
          version: 1,
        },
      });
      return { table, qrRecord };
    });

    await recordAuditLog({
      restaurantId,
      userId: req.user!.id,
      action: 'TABLE_CREATED',
      entityType: 'RestaurantTable',
      entityId: created.table.id,
      details: { tableNumber },
      ipAddress: req.ip,
    });

    emitRestaurantEvent(restaurantId, 'floor:updated', { table: created.table });
    res.status(201).json({
      table: created.table,
      qrCode: created.qrRecord,
      qrUrl: `${env.CLIENT_ORIGIN}/dine/${created.qrRecord.token}`,
    });
  } catch (err) {
    console.error('Create table error:', err);
    res.status(500).json({ error: 'Failed to create table' });
  }
});

tablesRouter.patch('/:id', requireRoles('OWNER', 'MANAGER'), async (req, res) => {
  try {
    const schema = z.object({
      label: z.string().min(1).max(40).optional(),
      capacity: z.number().int().min(1).max(30).optional(),
      posX: z.number().int().min(0).max(24).optional(),
      posY: z.number().int().min(0).max(24).optional(),
      widthUnits: z.number().int().min(1).max(6).optional(),
      heightUnits: z.number().int().min(1).max(6).optional(),
      shape: z.enum(['SQUARE', 'RECTANGLE', 'ROUND']).optional(),
      floorId: z.string().optional(),
      sectionId: z.string().nullable().optional(),
      assignedWaiterId: z.string().nullable().optional(),
      occupancyStatus: z.enum(['AVAILABLE', 'OCCUPIED', 'RESERVED']).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid table update' });
      return;
    }
    const restaurantId = req.user!.restaurantId!;
    const existing = await prisma.restaurantTable.findFirst({
      where: { id: String(req.params.id), restaurantId },
    });
    if (!existing) {
      res.status(404).json({ error: 'Table not found' });
      return;
    }

    const updated = await prisma.restaurantTable.update({
      where: { id: existing.id },
      data: parsed.data,
    });

    emitRestaurantEvent(restaurantId, 'floor:table-updated', updated);
    res.json({ table: updated });
  } catch (err) {
    console.error('Update table error:', err);
    res.status(500).json({ error: 'Failed to update table' });
  }
});

tablesRouter.delete('/:id', requireRoles('OWNER', 'MANAGER'), async (req, res) => {
  try {
    const restaurantId = req.user!.restaurantId!;
    const existing = await prisma.restaurantTable.findFirst({
      where: { id: String(req.params.id), restaurantId },
      include: { sessions: { where: { status: 'ACTIVE' } } },
    });
    if (!existing) {
      res.status(404).json({ error: 'Table not found' });
      return;
    }
    if (existing.sessions.length > 0) {
      res.status(409).json({ error: 'Cannot delete a table with an active dining session' });
      return;
    }

    await prisma.restaurantTable.delete({ where: { id: existing.id } });
    await recordAuditLog({
      restaurantId,
      userId: req.user!.id,
      action: 'TABLE_DELETED',
      entityType: 'RestaurantTable',
      entityId: existing.id,
      details: { tableNumber: existing.tableNumber },
      ipAddress: req.ip,
    });
    emitRestaurantEvent(restaurantId, 'floor:updated', { deletedTableId: existing.id });
    res.json({ ok: true });
  } catch (err) {
    console.error('Delete table error:', err);
    res.status(500).json({ error: 'Failed to delete table' });
  }
});

tablesRouter.post('/:id/regenerate-qr', requireRoles('OWNER', 'MANAGER'), async (req, res) => {
  try {
    const restaurantId = req.user!.restaurantId!;
    const table = await prisma.restaurantTable.findFirst({
      where: { id: String(req.params.id), restaurantId },
    });
    if (!table) {
      res.status(404).json({ error: 'Table not found' });
      return;
    }

    const latest = await prisma.tableQrCode.findFirst({
      where: { tableId: table.id },
      orderBy: { version: 'desc' },
    });
    const nextVersion = (latest?.version ?? 0) + 1;
    const qr = generateQrTokenAndSignature(restaurantId, table.id, nextVersion);

    const qrCode = await prisma.$transaction(async (tx) => {
      await tx.tableQrCode.updateMany({
        where: { tableId: table.id, isActive: true },
        data: { isActive: false },
      });
      return tx.tableQrCode.create({
        data: {
          restaurantId,
          tableId: table.id,
          token: qr.token,
          signature: qr.signature,
          version: nextVersion,
          isActive: true,
        },
      });
    });

    await recordAuditLog({
      restaurantId,
      userId: req.user!.id,
      action: 'QR_REGENERATED',
      entityType: 'TableQrCode',
      entityId: qrCode.id,
      details: { tableNumber: table.tableNumber, version: nextVersion },
      ipAddress: req.ip,
    });

    emitRestaurantEvent(restaurantId, 'floor:updated', { tableId: table.id });
    res.json({
      qrCode,
      qrUrl: `${env.CLIENT_ORIGIN}/dine/${qrCode.token}`,
    });
  } catch (err) {
    console.error('Regenerate QR error:', err);
    res.status(500).json({ error: 'Failed to regenerate QR code' });
  }
});

tablesRouter.get('/:id/qr-image', requireRoles('OWNER', 'MANAGER', 'WAITER'), async (req, res) => {
  try {
    const restaurantId = req.user!.restaurantId!;
    const table = await prisma.restaurantTable.findFirst({
      where: { id: String(req.params.id), restaurantId },
      include: { qrCodes: { where: { isActive: true }, take: 1 } },
    });
    if (!table || !table.qrCodes[0]) {
      res.status(404).json({ error: 'Active QR code not found' });
      return;
    }

    const origin = (req.query.origin as string) || env.CLIENT_ORIGIN;
    const targetUrl = `${origin}/dine/${table.qrCodes[0].token}`;
    const [dataUrl, svg] = await Promise.all([
      QRCode.toDataURL(targetUrl, {
        width: 512,
        margin: 2,
        color: { dark: '#0F172A', light: '#FFFFFF' },
      }),
      QRCode.toString(targetUrl, { type: 'svg', margin: 2 }),
    ]);

    res.json({
      tableId: table.id,
      tableNumber: table.tableNumber,
      label: table.label,
      token: table.qrCodes[0].token,
      version: table.qrCodes[0].version,
      targetUrl,
      dataUrl,
      svg,
    });
  } catch (err) {
    console.error('QR image error:', err);
    res.status(500).json({ error: 'Failed to render QR code' });
  }
});

tablesRouter.post('/:id/clear', requireRoles('OWNER', 'MANAGER', 'WAITER'), async (req, res) => {
  try {
    const restaurantId = req.user!.restaurantId!;
    const table = await prisma.restaurantTable.findFirst({
      where: { id: String(req.params.id), restaurantId },
      include: {
        sessions: {
          where: { status: 'ACTIVE' },
          include: {
            orders: { where: { status: { not: 'CANCELLED' } } },
            bills: true,
          },
        },
      },
    });
    if (!table) {
      res.status(404).json({ error: 'Table not found' });
      return;
    }

    const activeSession = table.sessions[0];
    if (activeSession) {
      const hasOrders = activeSession.orders.length > 0;
      const bill = activeSession.bills[0];
      if (hasOrders && (!bill || bill.status !== 'PAID')) {
        res.status(409).json({
          error: 'Table cannot be cleared until all orders are billed and paid in full',
        });
        return;
      }
    }

    await prisma.$transaction(async (tx) => {
      if (activeSession) {
        await tx.tableSession.update({
          where: { id: activeSession.id },
          data: {
            status: 'CLOSED',
            closedAt: new Date(),
            clearedByStaffId: req.user!.id,
          },
        });
        await tx.order.updateMany({
          where: { tableSessionId: activeSession.id, status: { notIn: ['CANCELLED', 'COMPLETED'] } },
          data: { status: 'COMPLETED', completedAt: new Date() },
        });
      }
      await tx.restaurantTable.update({
        where: { id: table.id },
        data: {
          occupancyStatus: 'AVAILABLE',
          prepStatus: 'NONE',
          serviceStatus: 'NONE',
          paymentStatus: 'NONE',
        },
      });
    });

    if (activeSession) {
      emitSessionEvent(activeSession.id, 'session:closed', { sessionId: activeSession.id });
    }
    emitRestaurantEvent(restaurantId, 'floor:updated', { clearedTableId: table.id });

    await recordAuditLog({
      restaurantId,
      userId: req.user!.id,
      action: 'TABLE_CLEARED',
      entityType: 'RestaurantTable',
      entityId: table.id,
      details: { tableNumber: table.tableNumber },
      ipAddress: req.ip,
    });

    res.json({ ok: true });
  } catch (err) {
    console.error('Clear table error:', err);
    res.status(500).json({ error: 'Failed to clear table' });
  }
});
