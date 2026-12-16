import { Router } from 'express';
import crypto from 'node:crypto';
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
import { env } from '../config/env.js';

export const billingRouter = Router();

async function generateOrRefreshBill(tableSessionId: string) {
  const session = await prisma.tableSession.findUnique({
    where: { id: tableSessionId },
    include: {
      orders: {
        where: { status: { not: 'CANCELLED' } },
        include: { items: true },
      },
      bills: { include: { items: true, payments: true } },
    },
  });

  if (!session) return null;
  if (session.orders.length === 0) return null;

  const subtotal = Number(session.orders.reduce((s, o) => s + o.subtotal, 0).toFixed(2));
  const taxAmount = Number(session.orders.reduce((s, o) => s + o.taxAmount, 0).toFixed(2));
  const serviceCharge = Number(session.orders.reduce((s, o) => s + o.serviceCharge, 0).toFixed(2));
  const discountAmount = Number(session.orders.reduce((s, o) => s + o.discountAmount, 0).toFixed(2));
  const totalAmount = Number(session.orders.reduce((s, o) => s + o.totalAmount, 0).toFixed(2));

  return prisma.$transaction(async (tx) => {
    const existingBill = session.bills[0];
    if (existingBill) {
      // Rebuild bill items cleanly while keeping existing paid status/amount
      await tx.billItem.deleteMany({ where: { billId: existingBill.id } });
      for (const order of session.orders) {
        for (const oi of order.items) {
          await tx.billItem.create({
            data: {
              restaurantId: session.restaurantId,
              billId: existingBill.id,
              orderId: order.id,
              orderItemId: oi.id,
              description: `${oi.itemName} (${order.orderNumber})`,
              quantity: oi.quantity,
              unitPrice: oi.unitPrice + oi.customizationTotal / oi.quantity,
              lineTotal: oi.lineTotal,
            },
          });
        }
      }
      const nextStatus =
        existingBill.paidAmount >= totalAmount && totalAmount > 0
          ? 'PAID'
          : existingBill.paidAmount > 0
          ? 'PARTIAL'
          : 'OPEN';

      return tx.bill.update({
        where: { id: existingBill.id },
        data: { subtotal, taxAmount, serviceCharge, discountAmount, totalAmount, status: nextStatus },
        include: { items: true, payments: true, refunds: true },
      });
    }

    const bill = await tx.bill.create({
      data: {
        restaurantId: session.restaurantId,
        tableSessionId: session.id,
        billNumber: generateCode('INV'),
        subtotal,
        taxAmount,
        serviceCharge,
        discountAmount,
        totalAmount,
        paidAmount: 0,
        status: 'OPEN',
      },
    });

    for (const order of session.orders) {
      for (const oi of order.items) {
        await tx.billItem.create({
          data: {
            restaurantId: session.restaurantId,
            billId: bill.id,
            orderId: order.id,
            orderItemId: oi.id,
            description: `${oi.itemName} (${order.orderNumber})`,
            quantity: oi.quantity,
            unitPrice: oi.unitPrice + oi.customizationTotal / oi.quantity,
            lineTotal: oi.lineTotal,
          },
        });
      }
    }

    return tx.bill.findUnique({
      where: { id: bill.id },
      include: { items: true, payments: true, refunds: true },
    });
  }, { timeout: 20000, maxWait: 10000 });
}

/**
 * Customer requests or views consolidated bill for their table session.
 */
billingRouter.post('/customer/generate', authenticateTableSession, async (req, res) => {
  try {
    const ctx = req.tableSession!;
    const bill = await generateOrRefreshBill(ctx.sessionId);
    if (!bill) {
      res.status(400).json({ error: 'No active orders to bill yet' });
      return;
    }

    await syncTableDerivedStates(ctx.tableId);
    emitRestaurantEvent(ctx.restaurantId, 'bill:updated', bill);
    emitSessionEvent(ctx.sessionId, 'bill:updated', bill);
    await createNotification({
      restaurantId: ctx.restaurantId,
      targetRole: 'WAITER',
      title: `Bill Generated for ${ctx.tableLabel}`,
      body: `Invoice ${bill.billNumber} • Total ${bill.totalAmount.toFixed(2)}`,
      type: 'INFO',
    });

    res.json({ bill });
  } catch (err) {
    console.error('Generate bill error:', err);
    res.status(500).json({ error: 'Failed to generate bill' });
  }
});

/**
 * Customer splits & pays bill (Full, Equal, By Items, Custom) with idempotency & duplicate-payment protection.
 */
billingRouter.post('/customer/pay', authenticateTableSession, async (req, res) => {
  try {
    const schema = z.object({
      method: z.enum(['UPI', 'RAZORPAY', 'CARD', 'CASH']),
      splitMode: z.enum(['FULL', 'EQUAL', 'BY_ITEMS', 'CUSTOM']).default('FULL'),
      amount: z.number().positive(),
      payerLabel: z.string().max(50).default('Guest'),
      idempotencyKey: z.string().min(6).max(120),
      billItemIds: z.array(z.string()).optional(),
      razorpayOrderId: z.string().optional(),
      razorpayPaymentId: z.string().optional(),
      razorpaySignature: z.string().optional(),
      customerPhone: z.string().max(20).optional(),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid payment payload', details: parsed.error.flatten() });
      return;
    }

    const ctx = req.tableSession!;
    const data = parsed.data;

    // Duplicate payment prevention via idempotencyKey
    const existingPayment = await prisma.payment.findUnique({
      where: { idempotencyKey: data.idempotencyKey },
    });
    if (existingPayment) {
      const bill = await prisma.bill.findUnique({
        where: { id: existingPayment.billId },
        include: { items: true, payments: true },
      });
      res.json({ payment: existingPayment, bill, deduplicated: true });
      return;
    }

    const bill = await generateOrRefreshBill(ctx.sessionId);
    if (!bill) {
      res.status(400).json({ error: 'No billable orders in session' });
      return;
    }

    if (bill.status === 'PAID') {
      res.status(409).json({ error: 'Bill is already paid in full' });
      return;
    }

    const remaining = Number((bill.totalAmount - bill.paidAmount).toFixed(2));
    const payAmount = Number(data.amount.toFixed(2));

    if (payAmount <= 0 || payAmount > remaining + 0.05) {
      res.status(400).json({
        error: `Payment amount (${payAmount}) exceeds remaining balance (${remaining})`,
      });
      return;
    }

    // Verify Razorpay signature when live keys are configured
    const restaurant = await prisma.restaurant.findUnique({ where: { id: ctx.restaurantId } });
    if (data.method === 'RAZORPAY' && env.RAZORPAY_KEY_SECRET && restaurant?.paymentMode === 'LIVE') {
      if (!data.razorpayOrderId || !data.razorpayPaymentId || !data.razorpaySignature) {
        res.status(400).json({ error: 'Missing Razorpay verification fields' });
        return;
      }
      const expectedSig = crypto
        .createHmac('sha256', env.RAZORPAY_KEY_SECRET)
        .update(`${data.razorpayOrderId}|${data.razorpayPaymentId}`)
        .digest('hex');
      if (expectedSig !== data.razorpaySignature) {
        res.status(400).json({ error: 'Razorpay signature verification failed' });
        return;
      }
    }

    const result = await prisma.$transaction(async (tx) => {
      const payment = await tx.payment.create({
        data: {
          restaurantId: ctx.restaurantId,
          billId: bill.id,
          idempotencyKey: data.idempotencyKey,
          payerLabel: data.payerLabel,
          method: data.method,
          amount: payAmount,
          status: 'COMPLETED',
          providerOrderId: data.razorpayOrderId || `sandbox_ord_${generateCode('RZP')}`,
          providerPaymentId: data.razorpayPaymentId || `sandbox_pay_${generateCode('PAY')}`,
          providerSignature: data.razorpaySignature || 'sandbox_verified',
        },
      });

      if (data.billItemIds?.length) {
        await tx.billItem.updateMany({
          where: { billId: bill.id, id: { in: data.billItemIds } },
          data: { isPaid: true, paidByLabel: data.payerLabel },
        });
      }

      const newPaidAmount = Number((bill.paidAmount + payAmount).toFixed(2));
      const isFullyPaid = newPaidAmount >= bill.totalAmount - 0.05;

      const updatedBill = await tx.bill.update({
        where: { id: bill.id },
        data: {
          paidAmount: Math.min(bill.totalAmount, newPaidAmount),
          status: isFullyPaid ? 'PAID' : 'PARTIAL',
          splitMode: data.splitMode,
          paidAt: isFullyPaid ? new Date() : null,
        },
        include: { items: true, payments: true },
      });

      if (isFullyPaid) {
        await tx.order.updateMany({
          where: { tableSessionId: ctx.sessionId, status: { not: 'CANCELLED' } },
          data: { paymentStatus: 'PAID' },
        });
      }

      // Award loyalty points if customer phone provided (1 point per 10 currency units)
      if (data.customerPhone) {
        const points = Math.max(1, Math.floor(payAmount / 10));
        const customer = await tx.customer.upsert({
          where: { restaurantId_phone: { restaurantId: ctx.restaurantId, phone: data.customerPhone } },
          create: {
            restaurantId: ctx.restaurantId,
            phone: data.customerPhone,
            name: data.payerLabel,
            loyaltyPoints: points,
            totalVisits: 1,
            totalSpent: payAmount,
            referralCode: generateCode('REF'),
          },
          update: {
            loyaltyPoints: { increment: points },
            totalVisits: { increment: 1 },
            totalSpent: { increment: payAmount },
          },
        });
        const nextTier =
          customer.loyaltyPoints >= 500 ? 'PLATINUM' : customer.loyaltyPoints >= 200 ? 'GOLD' : 'BRONZE';
        if (nextTier !== customer.membershipTier) {
          await tx.customer.update({ where: { id: customer.id }, data: { membershipTier: nextTier } });
        }
        await tx.loyaltyTransaction.create({
          data: {
            restaurantId: ctx.restaurantId,
            customerId: customer.id,
            pointsDelta: points,
            type: 'EARN',
            description: `Payment for ${bill.billNumber}`,
          },
        });
      }

      return { payment, updatedBill };
    }, { timeout: 20000, maxWait: 10000 });

    await syncTableDerivedStates(ctx.tableId);
    emitRestaurantEvent(ctx.restaurantId, 'payment:completed', result);
    emitSessionEvent(ctx.sessionId, 'payment:completed', result);

    await createNotification({
      restaurantId: ctx.restaurantId,
      targetRole: 'OWNER',
      title: `Payment Received (${ctx.tableLabel})`,
      body: `${data.method} ${payAmount.toFixed(2)} • Bill ${result.updatedBill.status}`,
      type: 'SUCCESS',
    });

    res.status(201).json({ payment: result.payment, bill: result.updatedBill });
  } catch (err) {
    console.error('Payment error:', err);
    res.status(500).json({ error: 'Payment processing failed' });
  }
});

/**
 * Razorpay Webhook endpoint with HMAC verification.
 */
billingRouter.post('/razorpay/webhook', async (req, res) => {
  try {
    const signature = req.headers['x-razorpay-signature'] as string | undefined;
    if (!signature) {
      res.status(400).json({ error: 'Missing webhook signature' });
      return;
    }
    const expected = crypto
      .createHmac('sha256', env.RAZORPAY_WEBHOOK_SECRET)
      .update(JSON.stringify(req.body))
      .digest('hex');
    if (signature !== expected) {
      res.status(403).json({ error: 'Invalid webhook signature' });
      return;
    }
    res.json({ received: true });
  } catch (err) {
    console.error('Webhook error:', err);
    res.status(500).json({ error: 'Webhook processing failed' });
  }
});

/**
 * Owner / Manager / Waiter billing console: list bills, payments, refunds.
 */
billingRouter.get('/', authenticate, requireRestaurantAccess, requireRoles('OWNER', 'MANAGER', 'WAITER'), async (req, res) => {
  try {
    const restaurantId = req.user!.restaurantId!;
    const bills = await prisma.bill.findMany({
      where: { restaurantId },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: {
        tableSession: { include: { table: true } },
        items: true,
        payments: true,
        refunds: true,
      },
    });
    res.json({ bills });
  } catch (err) {
    console.error('List bills error:', err);
    res.status(500).json({ error: 'Failed to load bills' });
  }
});

billingRouter.post('/:billId/refund', authenticate, requireRestaurantAccess, requireRoles('OWNER', 'MANAGER'), async (req, res) => {
  try {
    const schema = z.object({
      paymentId: z.string().min(1),
      amount: z.number().positive(),
      reason: z.string().min(3).max(200),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid refund payload' });
      return;
    }

    const restaurantId = req.user!.restaurantId!;
    const payment = await prisma.payment.findFirst({
      where: { id: parsed.data.paymentId, billId: String(req.params.billId), restaurantId },
      include: { bill: true },
    });
    if (!payment) {
      res.status(404).json({ error: 'Payment not found' });
      return;
    }
    if (parsed.data.amount > payment.amount) {
      res.status(400).json({ error: 'Refund exceeds payment amount' });
      return;
    }

    const refund = await prisma.$transaction(async (tx) => {
      const created = await tx.refund.create({
        data: {
          restaurantId,
          billId: payment.billId,
          paymentId: payment.id,
          amount: parsed.data.amount,
          reason: parsed.data.reason,
          processedById: req.user!.id,
        },
      });
      await tx.payment.update({
        where: { id: payment.id },
        data: { status: parsed.data.amount >= payment.amount ? 'REFUNDED' : 'PARTIAL_REFUND' },
      });
      return created;
    });

    await recordAuditLog({
      restaurantId,
      userId: req.user!.id,
      action: 'REFUND_PROCESSED',
      entityType: 'Refund',
      entityId: refund.id,
      details: { amount: parsed.data.amount, reason: parsed.data.reason },
      ipAddress: req.ip,
    });

    res.status(201).json({ refund });
  } catch (err) {
    console.error('Refund error:', err);
    res.status(500).json({ error: 'Failed to process refund' });
  }
});
