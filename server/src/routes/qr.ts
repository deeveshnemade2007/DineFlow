import { Router } from 'express';
import { prisma } from '../lib/prisma.js';
import { generateOpaqueToken, verifyQrSignature } from '../lib/security.js';
import {
  TABLE_SESSION_COOKIE,
  authenticateTableSession,
  signTableSessionToken,
} from '../middleware/auth.js';
import { emitRestaurantEvent } from '../realtime/socket.js';

export const qrRouter = Router();

/**
 * Resolves a table QR token, validates HMAC signature & active status,
 * and starts or joins the active TableSession without requiring user login.
 */
qrRouter.post('/resolve/:qrToken', async (req, res) => {
  try {
    const { qrToken } = req.params;
    const guestCount = Number(req.body?.guestCount || 1);

    const qrRecord = await prisma.tableQrCode.findUnique({
      where: { token: qrToken },
      include: {
        restaurant: true,
        table: { include: { floor: true, section: true } },
      },
    });

    if (!qrRecord || !qrRecord.isActive || !qrRecord.table.isActive || !qrRecord.restaurant.isActive) {
      res.status(404).json({ error: 'Invalid or deactivated QR code' });
      return;
    }

    const sigValid = verifyQrSignature(
      qrRecord.restaurantId,
      qrRecord.tableId,
      qrRecord.version,
      qrRecord.token,
      qrRecord.signature
    );
    if (!sigValid) {
      res.status(403).json({ error: 'QR signature verification failed' });
      return;
    }

    let session = await prisma.tableSession.findFirst({
      where: {
        tableId: qrRecord.tableId,
        restaurantId: qrRecord.restaurantId,
        status: 'ACTIVE',
        expiresAt: { gt: new Date() },
      },
    });

    const isNewSession = !session;
    if (!session) {
      session = await prisma.$transaction(async (tx) => {
        const created = await tx.tableSession.create({
          data: {
            restaurantId: qrRecord.restaurantId,
            tableId: qrRecord.tableId,
            sessionToken: generateOpaqueToken(24),
            guestCount: Math.max(1, Math.min(20, guestCount)),
            status: 'ACTIVE',
            expiresAt: new Date(Date.now() + 12 * 60 * 60 * 1000),
          },
        });
        await tx.restaurantTable.update({
          where: { id: qrRecord.tableId },
          data: { occupancyStatus: 'OCCUPIED' },
        });
        return created;
      });
    }

    if (isNewSession) {
      emitRestaurantEvent(qrRecord.restaurantId, 'floor:updated', { tableId: qrRecord.tableId });
    }

    const signedToken = signTableSessionToken({
      sessionId: session.id,
      tableId: qrRecord.tableId,
      restaurantId: qrRecord.restaurantId,
      tableNumber: qrRecord.table.tableNumber,
      tableLabel: qrRecord.table.label,
    });

    res.cookie(TABLE_SESSION_COOKIE, signedToken, {
      httpOnly: true,
      sameSite: 'lax',
      maxAge: 24 * 60 * 60 * 1000,
    });

    res.json({
      sessionToken: signedToken,
      session: {
        id: session.id,
        tableId: session.tableId,
        tableNumber: qrRecord.table.tableNumber,
        tableLabel: qrRecord.table.label,
        guestCount: session.guestCount,
        startedAt: session.startedAt,
        expiresAt: session.expiresAt,
      },
      restaurant: {
        id: qrRecord.restaurant.id,
        name: qrRecord.restaurant.name,
        slug: qrRecord.restaurant.slug,
        tagline: qrRecord.restaurant.tagline,
        logoUrl: qrRecord.restaurant.logoUrl,
        currencySymbol: qrRecord.restaurant.currencySymbol,
        taxRate: qrRecord.restaurant.taxRate,
        serviceChargeRate: qrRecord.restaurant.serviceChargeRate,
      },
      table: {
        id: qrRecord.table.id,
        tableNumber: qrRecord.table.tableNumber,
        label: qrRecord.table.label,
        floorName: qrRecord.table.floor.name,
        sectionName: qrRecord.table.section?.name ?? null,
      },
    });
  } catch (err) {
    console.error('QR resolve error:', err);
    res.status(500).json({ error: 'Failed to open table session' });
  }
});

/**
 * Returns the live authenticated table session's orders, service requests, messages, and bill.
 * Strictly isolated to the verified session cookie/header — cannot view any other table.
 */
qrRouter.get('/session/state', authenticateTableSession, async (req, res) => {
  try {
    const ctx = req.tableSession!;
    const session = await prisma.tableSession.findUnique({
      where: { id: ctx.sessionId },
      include: {
        table: { include: { floor: true, section: true } },
        restaurant: true,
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
          include: {
            items: true,
            payments: true,
          },
        },
        reviews: true,
      },
    });

    if (!session) {
      res.status(404).json({ error: 'Session not found' });
      return;
    }

    res.json({ session });
  } catch (err) {
    console.error('Session state error:', err);
    res.status(500).json({ error: 'Failed to load table session' });
  }
});
