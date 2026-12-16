import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import {
  authenticate,
  authenticateTableSession,
  requireRestaurantAccess,
  requireRoles,
} from '../middleware/auth.js';
import { generateCode } from '../lib/security.js';
import { syncTableDerivedStates } from '../lib/tableState.js';
import { emitRestaurantEvent, emitSessionEvent } from '../realtime/socket.js';
import { createNotification, recordAuditLog } from '../lib/audit.js';

export const ordersRouter = Router();

const placeOrderSchema = z.object({
  guestLabel: z.string().max(40).default('Guest'),
  specialInstructions: z.string().max(500).optional(),
  couponCode: z.string().max(40).optional(),
  customerPhone: z.string().max(20).optional(),
  customerName: z.string().max(60).optional(),
  items: z
    .array(
      z.object({
        menuItemId: z.string().min(1),
        quantity: z.number().int().min(1).max(50),
        customizationIds: z.array(z.string()).default([]),
        specialNote: z.string().max(200).optional(),
      })
    )
    .min(1),
});

/**
 * Customer places a new order in their active QR TableSession.
 * Prices, taxes, discounts, and recipe ingredient deductions are computed strictly server-side.
 */
ordersRouter.post('/customer', authenticateTableSession, async (req, res) => {
  try {
    const parsed = placeOrderSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid order payload', details: parsed.error.flatten() });
      return;
    }

    const ctx = req.tableSession!;
    const data = parsed.data;

    const restaurant = await prisma.restaurant.findUnique({ where: { id: ctx.restaurantId } });
    if (!restaurant) {
      res.status(404).json({ error: 'Restaurant not found' });
      return;
    }

    const menuIds = [...new Set(data.items.map((i) => i.menuItemId))];
    const dbItems = await prisma.menuItem.findMany({
      where: { id: { in: menuIds }, restaurantId: ctx.restaurantId },
      include: {
        customizations: true,
        recipes: { include: { ingredient: true } },
      },
    });
    const itemMap = new Map(dbItems.map((m) => [m.id, m]));

    // Validate availability & build authoritative line items
    let subtotal = 0;
    const preparedItems: Array<{
      menuItemId: string;
      kitchenStationId: string | null;
      itemName: string;
      quantity: number;
      unitPrice: number;
      customizationsJson: string;
      customizationTotal: number;
      lineTotal: number;
      specialNote: string | null;
      prepTimeMinutes: number;
      recipes: Array<{ ingredientId: string; quantityRequired: number }>;
    }> = [];

    for (const reqItem of data.items) {
      const dbItem = itemMap.get(reqItem.menuItemId);
      if (!dbItem) {
        res.status(400).json({ error: 'Menu item does not belong to this restaurant' });
        return;
      }
      if (!dbItem.isAvailable) {
        res.status(409).json({ error: `${dbItem.name} is currently unavailable` });
        return;
      }

      const unitPrice = dbItem.isSpecialOffer && dbItem.offerPrice != null ? dbItem.offerPrice : dbItem.price;
      const selectedCustomizations = dbItem.customizations.filter((c) =>
        reqItem.customizationIds.includes(c.id)
      );
      const customizationTotal = selectedCustomizations.reduce((s, c) => s + c.priceDelta, 0);
      const lineTotal = Number(((unitPrice + customizationTotal) * reqItem.quantity).toFixed(2));
      subtotal += lineTotal;

      preparedItems.push({
        menuItemId: dbItem.id,
        kitchenStationId: dbItem.kitchenStationId,
        itemName: dbItem.name,
        quantity: reqItem.quantity,
        unitPrice,
        customizationsJson: JSON.stringify(
          selectedCustomizations.map((c) => ({
            id: c.id,
            groupName: c.groupName,
            optionName: c.optionName,
            priceDelta: c.priceDelta,
          }))
        ),
        customizationTotal,
        lineTotal,
        specialNote: reqItem.specialNote || null,
        prepTimeMinutes: dbItem.prepTimeMinutes,
        recipes: dbItem.recipes.map((r) => ({
          ingredientId: r.ingredientId,
          quantityRequired: r.quantityRequired * reqItem.quantity,
        })),
      });
    }

    subtotal = Number(subtotal.toFixed(2));

    // Validate coupon server-side if provided
    let discountAmount = 0;
    let appliedCouponId: string | null = null;
    if (data.couponCode) {
      const coupon = await prisma.coupon.findFirst({
        where: {
          restaurantId: ctx.restaurantId,
          code: data.couponCode.trim().toUpperCase(),
          isActive: true,
        },
      });
      if (!coupon) {
        res.status(400).json({ error: 'Invalid or inactive coupon code' });
        return;
      }
      if (coupon.expiresAt && coupon.expiresAt < new Date()) {
        res.status(400).json({ error: 'Coupon has expired' });
        return;
      }
      if (coupon.usageLimit != null && coupon.usedCount >= coupon.usageLimit) {
        res.status(400).json({ error: 'Coupon usage limit reached' });
        return;
      }
      if (subtotal < coupon.minOrderAmount) {
        res.status(400).json({ error: `Minimum order of ${restaurant.currencySymbol}${coupon.minOrderAmount} required` });
        return;
      }
      discountAmount =
        coupon.discountType === 'PERCENT'
          ? (subtotal * coupon.discountValue) / 100
          : coupon.discountValue;
      if (coupon.maxDiscount != null) {
        discountAmount = Math.min(discountAmount, coupon.maxDiscount);
      }
      discountAmount = Number(Math.min(discountAmount, subtotal).toFixed(2));
      appliedCouponId = coupon.id;
    }

    const taxableBase = Math.max(0, subtotal - discountAmount);
    const taxAmount = Number(((taxableBase * restaurant.taxRate) / 100).toFixed(2));
    const serviceCharge = Number(((taxableBase * restaurant.serviceChargeRate) / 100).toFixed(2));
    const totalAmount = Number((taxableBase + taxAmount + serviceCharge).toFixed(2));

    const order = await prisma.$transaction(async (tx) => {
      let customerId: string | null = null;
      if (data.customerPhone) {
        const cust = await tx.customer.upsert({
          where: { restaurantId_phone: { restaurantId: ctx.restaurantId, phone: data.customerPhone } },
          create: {
            restaurantId: ctx.restaurantId,
            phone: data.customerPhone,
            name: data.customerName || data.guestLabel,
            referralCode: generateCode('REF'),
          },
          update: {
            name: data.customerName || undefined,
          },
        });
        customerId = cust.id;
      }

      const createdOrder = await tx.order.create({
        data: {
          restaurantId: ctx.restaurantId,
          tableId: ctx.tableId,
          tableSessionId: ctx.sessionId,
          customerId,
          orderNumber: generateCode('ORD'),
          guestLabel: data.guestLabel,
          status: 'NEW',
          subtotal,
          taxAmount,
          serviceCharge,
          discountAmount,
          totalAmount,
          couponCode: data.couponCode?.trim().toUpperCase() || null,
          specialInstructions: data.specialInstructions || null,
          stockDeducted: true,
          items: {
            create: preparedItems.map((pi) => ({
              restaurantId: ctx.restaurantId,
              menuItemId: pi.menuItemId,
              kitchenStationId: pi.kitchenStationId,
              itemName: pi.itemName,
              quantity: pi.quantity,
              unitPrice: pi.unitPrice,
              customizationsJson: pi.customizationsJson,
              customizationTotal: pi.customizationTotal,
              lineTotal: pi.lineTotal,
              specialNote: pi.specialNote,
              prepTimeMinutes: pi.prepTimeMinutes,
            })),
          },
        },
        include: {
          items: { include: { kitchenStation: true } },
          table: true,
        },
      });

      if (appliedCouponId) {
        await tx.coupon.update({
          where: { id: appliedCouponId },
          data: { usedCount: { increment: 1 } },
        });
      }

      // Increment popularity and deduct recipe stock atomically (once per order!)
      for (const pi of preparedItems) {
        await tx.menuItem.update({
          where: { id: pi.menuItemId },
          data: { popularityScore: { increment: pi.quantity } },
        });

        for (const rec of pi.recipes) {
          const updatedIng = await tx.ingredient.update({
            where: { id: rec.ingredientId },
            data: { currentStock: { decrement: rec.quantityRequired } },
          });
          await tx.inventoryTransaction.create({
            data: {
              restaurantId: ctx.restaurantId,
              ingredientId: rec.ingredientId,
              orderId: createdOrder.id,
              type: 'ORDER_DEDUCTION',
              quantity: -rec.quantityRequired,
              unitCost: updatedIng.costPerUnit,
              reason: `Order ${createdOrder.orderNumber}`,
            },
          });
          if (updatedIng.currentStock <= updatedIng.minThreshold) {
            await tx.notification.create({
              data: {
                restaurantId: ctx.restaurantId,
                targetRole: 'OWNER',
                title: 'Low Stock Alert',
                body: `${updatedIng.name} is at ${updatedIng.currentStock.toFixed(1)} ${updatedIng.unit} (threshold: ${updatedIng.minThreshold})`,
                type: 'WARNING',
              },
            });
          }
        }
      }

      return createdOrder;
    }, { timeout: 20000, maxWait: 10000 });

    await syncTableDerivedStates(ctx.tableId);

    emitRestaurantEvent(ctx.restaurantId, 'order:created', order);
    emitSessionEvent(ctx.sessionId, 'order:created', order);

    await createNotification({
      restaurantId: ctx.restaurantId,
      targetRole: 'CHEF',
      title: `New Order ${order.orderNumber}`,
      body: `${ctx.tableLabel}: ${order.items.length} item(s) placed`,
      type: 'INFO',
      metadata: { orderId: order.id, tableId: ctx.tableId },
    });

    res.status(201).json({ order });
  } catch (err) {
    console.error('Place order error:', err);
    res.status(500).json({ error: 'Failed to place order' });
  }
});

/**
 * Staff / Kitchen / Owner order listing with optional station and status filters.
 */
ordersRouter.get('/', authenticate, requireRestaurantAccess, async (req, res) => {
  try {
    const restaurantId = req.user!.restaurantId!;
    const status = req.query.status as string | undefined;
    const stationId = req.query.stationId as string | undefined;

    const orders = await prisma.order.findMany({
      where: {
        restaurantId,
        ...(status && status !== 'ALL' ? { status } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
      include: {
        table: { include: { section: true, floor: true } },
        items: {
          where: stationId && stationId !== 'ALL' ? { kitchenStationId: stationId } : undefined,
          include: { kitchenStation: true },
        },
      },
    });

    const filtered = stationId && stationId !== 'ALL'
      ? orders.filter((o) => o.items.length > 0)
      : orders;

    const stations = await prisma.kitchenStation.findMany({ where: { restaurantId } });
    res.json({ orders: filtered, stations });
  } catch (err) {
    console.error('List orders error:', err);
    res.status(500).json({ error: 'Failed to load orders' });
  }
});

/**
 * Update individual order item status in KDS (NEW -> PREPARING -> READY -> SERVED).
 */
ordersRouter.patch('/items/:itemId/status', authenticate, requireRestaurantAccess, requireRoles('OWNER', 'MANAGER', 'CHEF', 'WAITER'), async (req, res) => {
  try {
    const schema = z.object({
      status: z.enum(['NEW', 'ACCEPTED', 'PREPARING', 'READY', 'SERVED']),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid item status' });
      return;
    }

    const restaurantId = req.user!.restaurantId!;
    const item = await prisma.orderItem.findFirst({
      where: { id: String(req.params.itemId), restaurantId },
      include: { order: true },
    });
    if (!item) {
      res.status(404).json({ error: 'Order item not found' });
      return;
    }

    const updatedItem = await prisma.orderItem.update({
      where: { id: item.id },
      data: {
        status: parsed.data.status,
        readyAt: parsed.data.status === 'READY' ? new Date() : item.readyAt,
      },
    });

    // If all items in order are READY, auto-mark order READY
    const siblingItems = await prisma.orderItem.findMany({ where: { orderId: item.orderId } });
    if (siblingItems.every((s) => s.status === 'READY' || s.status === 'SERVED')) {
      await prisma.order.update({
        where: { id: item.orderId },
        data: {
          status: siblingItems.every((s) => s.status === 'SERVED') ? 'SERVED' : 'READY',
          readyAt: new Date(),
        },
      });
    } else if (parsed.data.status === 'PREPARING' && (item.order.status === 'NEW' || item.order.status === 'ACCEPTED')) {
      await prisma.order.update({
        where: { id: item.orderId },
        data: { status: 'PREPARING', preparingAt: new Date() },
      });
    }

    await syncTableDerivedStates(item.order.tableId);
    const fullOrder = await prisma.order.findUnique({
      where: { id: item.orderId },
      include: { table: true, items: { include: { kitchenStation: true } } },
    });

    emitRestaurantEvent(restaurantId, 'order:updated', fullOrder);
    emitSessionEvent(item.order.tableSessionId, 'order:updated', fullOrder);
    res.json({ item: updatedItem, order: fullOrder });
  } catch (err) {
    console.error('Update order item status error:', err);
    res.status(500).json({ error: 'Failed to update order item status' });
  }
});

/**
 * Update overall order status (accept, prepare, ready, serve, complete, cancel with inventory restoration).
 */
ordersRouter.patch('/:id/status', authenticate, requireRestaurantAccess, requireRoles('OWNER', 'MANAGER', 'CHEF', 'WAITER'), async (req, res) => {
  try {
    const schema = z.object({
      status: z.enum(['NEW', 'ACCEPTED', 'PREPARING', 'READY', 'SERVED', 'COMPLETED', 'CANCELLED']),
      isDelayed: z.boolean().optional(),
      delayReason: z.string().max(200).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid order status payload' });
      return;
    }

    const restaurantId = req.user!.restaurantId!;
    const existing = await prisma.order.findFirst({
      where: { id: String(req.params.id), restaurantId },
      include: {
        table: true,
        items: { include: { menuItem: { include: { recipes: true } } } },
      },
    });
    if (!existing) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }

    const nextStatus = parsed.data.status;
    const now = new Date();

    const updatedOrder = await prisma.$transaction(async (tx) => {
      const updated = await tx.order.update({
        where: { id: existing.id },
        data: {
          status: nextStatus,
          isDelayed: parsed.data.isDelayed ?? existing.isDelayed,
          delayReason: parsed.data.delayReason ?? existing.delayReason,
          acceptedAt: nextStatus === 'ACCEPTED' && !existing.acceptedAt ? now : existing.acceptedAt,
          preparingAt: nextStatus === 'PREPARING' && !existing.preparingAt ? now : existing.preparingAt,
          readyAt: nextStatus === 'READY' && !existing.readyAt ? now : existing.readyAt,
          servedAt: nextStatus === 'SERVED' && !existing.servedAt ? now : existing.servedAt,
          completedAt: nextStatus === 'COMPLETED' && !existing.completedAt ? now : existing.completedAt,
          cancelledAt: nextStatus === 'CANCELLED' && !existing.cancelledAt ? now : existing.cancelledAt,
        },
      });

      if (['ACCEPTED', 'PREPARING', 'READY', 'SERVED'].includes(nextStatus)) {
        await tx.orderItem.updateMany({
          where: { orderId: existing.id },
          data: {
            status: nextStatus,
            readyAt: nextStatus === 'READY' ? now : undefined,
          },
        });
      }

      // Restore recipe inventory once if cancelled before preparation starts
      if (
        nextStatus === 'CANCELLED' &&
        existing.stockDeducted &&
        !existing.stockRestored &&
        (existing.status === 'NEW' || existing.status === 'ACCEPTED')
      ) {
        for (const oi of existing.items) {
          for (const rec of oi.menuItem.recipes) {
            const restoreQty = rec.quantityRequired * oi.quantity;
            const ing = await tx.ingredient.update({
              where: { id: rec.ingredientId },
              data: { currentStock: { increment: restoreQty } },
            });
            await tx.inventoryTransaction.create({
              data: {
                restaurantId,
                ingredientId: rec.ingredientId,
                orderId: existing.id,
                type: 'CANCEL_RESTORATION',
                quantity: restoreQty,
                unitCost: ing.costPerUnit,
                reason: `Cancelled ${existing.orderNumber}`,
                createdById: req.user!.id,
              },
            });
          }
        }
        await tx.order.update({
          where: { id: existing.id },
          data: { stockRestored: true },
        });
      }

      return tx.order.findUnique({
        where: { id: existing.id },
        include: { table: true, items: { include: { kitchenStation: true } } },
      });
    }, { timeout: 20000, maxWait: 10000 });

    await syncTableDerivedStates(existing.tableId);

    emitRestaurantEvent(restaurantId, 'order:updated', updatedOrder);
    emitSessionEvent(existing.tableSessionId, 'order:updated', updatedOrder);

    await createNotification({
      restaurantId,
      targetRole: nextStatus === 'READY' ? 'WAITER' : 'CUSTOMER',
      title: `Order ${existing.orderNumber} ${nextStatus}`,
      body: `${existing.table.label} order status updated to ${nextStatus}`,
      type: nextStatus === 'READY' ? 'SUCCESS' : 'INFO',
      metadata: { orderId: existing.id, tableSessionId: existing.tableSessionId },
    });

    await recordAuditLog({
      restaurantId,
      userId: req.user!.id,
      action: `ORDER_${nextStatus}`,
      entityType: 'Order',
      entityId: existing.id,
      ipAddress: req.ip,
    });

    res.json({ order: updatedOrder });
  } catch (err) {
    console.error('Update order status error:', err);
    res.status(500).json({ error: 'Failed to update order status' });
  }
});
