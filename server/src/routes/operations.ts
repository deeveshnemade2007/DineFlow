import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { authenticate, requireRestaurantAccess, requireRoles } from '../middleware/auth.js';
import { generateCode } from '../lib/security.js';
import { emitRestaurantEvent } from '../realtime/socket.js';
import { recordAuditLog } from '../lib/audit.js';

export const operationsRouter = Router();

// ==================== PUBLIC RESERVATIONS ====================
operationsRouter.get('/public/:slug/tables', async (req, res) => {
  try {
    const restaurant = await prisma.restaurant.findUnique({ where: { slug: req.params.slug } });
    if (!restaurant || !restaurant.isActive) {
      res.status(404).json({ error: 'Restaurant not found' });
      return;
    }
    const tables = await prisma.restaurantTable.findMany({
      where: { restaurantId: restaurant.id, isActive: true },
      include: { floor: true, section: true },
      orderBy: { tableNumber: 'asc' },
    });
    res.json({ restaurant, tables });
  } catch (err) {
    console.error('Public tables error:', err);
    res.status(500).json({ error: 'Failed to load restaurant tables' });
  }
});

operationsRouter.post('/public/:slug/reservations', async (req, res) => {
  try {
    const schema = z.object({
      customerName: z.string().min(2).max(80),
      customerPhone: z.string().min(6).max(20),
      customerEmail: z.string().email().optional().or(z.literal('')),
      guestCount: z.number().int().min(1).max(30),
      preferredSection: z.string().max(60).optional(),
      tableId: z.string().optional().nullable(),
      reservedAt: z.string().datetime(),
      durationMinutes: z.number().int().min(30).max(240).default(90),
      notes: z.string().max(300).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid reservation request', details: parsed.error.flatten() });
      return;
    }

    const restaurant = await prisma.restaurant.findUnique({ where: { slug: req.params.slug } });
    if (!restaurant || !restaurant.isActive) {
      res.status(404).json({ error: 'Restaurant not found' });
      return;
    }

    const start = new Date(parsed.data.reservedAt);
    const end = new Date(start.getTime() + parsed.data.durationMinutes * 60000);

    // Prevent overlapping reservations on selected table
    if (parsed.data.tableId) {
      const candidates = await prisma.reservation.findMany({
        where: {
          restaurantId: restaurant.id,
          tableId: parsed.data.tableId,
          status: { in: ['PENDING', 'CONFIRMED'] },
        },
      });
      const overlaps = candidates.some((r) => {
        const rStart = r.reservedAt;
        const rEnd = new Date(rStart.getTime() + r.durationMinutes * 60000);
        return start < rEnd && end > rStart;
      });
      if (overlaps) {
        res.status(409).json({ error: 'Selected table already has an overlapping reservation at that time' });
        return;
      }
    }

    const reservation = await prisma.reservation.create({
      data: {
        restaurantId: restaurant.id,
        tableId: parsed.data.tableId || null,
        customerName: parsed.data.customerName,
        customerPhone: parsed.data.customerPhone,
        customerEmail: parsed.data.customerEmail || null,
        guestCount: parsed.data.guestCount,
        preferredSection: parsed.data.preferredSection || null,
        reservedAt: start,
        durationMinutes: parsed.data.durationMinutes,
        notes: parsed.data.notes || null,
        bookingCode: generateCode('RES'),
      },
      include: { table: true },
    });

    emitRestaurantEvent(restaurant.id, 'reservation:created', reservation);
    res.status(201).json({ reservation });
  } catch (err) {
    console.error('Create reservation error:', err);
    res.status(500).json({ error: 'Failed to create reservation' });
  }
});

operationsRouter.post('/public/reservations/:bookingCode/cancel', async (req, res) => {
  try {
    const existing = await prisma.reservation.findUnique({
      where: { bookingCode: req.params.bookingCode },
    });
    if (!existing) {
      res.status(404).json({ error: 'Reservation not found' });
      return;
    }
    const updated = await prisma.reservation.update({
      where: { id: existing.id },
      data: { status: 'CANCELLED' },
    });
    emitRestaurantEvent(existing.restaurantId, 'reservation:updated', updated);
    res.json({ reservation: updated });
  } catch (err) {
    console.error('Cancel reservation error:', err);
    res.status(500).json({ error: 'Failed to cancel reservation' });
  }
});

// ==================== AUTHENTICATED OPERATIONS ====================
operationsRouter.use(authenticate);

// Reservations management
operationsRouter.get('/reservations', requireRestaurantAccess, requireRoles('OWNER', 'MANAGER', 'WAITER'), async (req, res) => {
  const reservations = await prisma.reservation.findMany({
    where: { restaurantId: req.user!.restaurantId! },
    orderBy: { reservedAt: 'asc' },
    include: { table: true },
  });
  res.json({ reservations });
});

operationsRouter.patch('/reservations/:id', requireRestaurantAccess, requireRoles('OWNER', 'MANAGER'), async (req, res) => {
  try {
    const schema = z.object({
      status: z.enum(['PENDING', 'CONFIRMED', 'REJECTED', 'SEATED', 'CANCELLED', 'NO_SHOW']).optional(),
      tableId: z.string().nullable().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid reservation update' });
      return;
    }

    const restaurantId = req.user!.restaurantId!;
    const existing = await prisma.reservation.findFirst({ where: { id: String(req.params.id), restaurantId } });
    if (!existing) {
      res.status(404).json({ error: 'Reservation not found' });
      return;
    }

    const targetTableId = parsed.data.tableId !== undefined ? parsed.data.tableId : existing.tableId;
    if (targetTableId && (parsed.data.status === 'CONFIRMED' || parsed.data.tableId)) {
      const start = existing.reservedAt;
      const end = new Date(start.getTime() + existing.durationMinutes * 60000);
      const others = await prisma.reservation.findMany({
        where: {
          restaurantId,
          tableId: targetTableId,
          id: { not: existing.id },
          status: { in: ['PENDING', 'CONFIRMED'] },
        },
      });
      const overlaps = others.some((r) => {
        const rStart = r.reservedAt;
        const rEnd = new Date(rStart.getTime() + r.durationMinutes * 60000);
        return start < rEnd && end > rStart;
      });
      if (overlaps) {
        res.status(409).json({ error: 'Table has an overlapping confirmed reservation' });
        return;
      }
    }

    const updated = await prisma.reservation.update({
      where: { id: existing.id },
      data: {
        status: parsed.data.status ?? existing.status,
        tableId: targetTableId,
      },
      include: { table: true },
    });

    if (updated.tableId && updated.status === 'CONFIRMED') {
      await prisma.restaurantTable.updateMany({
        where: { id: updated.tableId, occupancyStatus: 'AVAILABLE' },
        data: { occupancyStatus: 'RESERVED' },
      });
    }

    emitRestaurantEvent(restaurantId, 'reservation:updated', updated);
    res.json({ reservation: updated });
  } catch (err) {
    console.error('Update reservation error:', err);
    res.status(500).json({ error: 'Failed to update reservation' });
  }
});

// Staff & Shift Management
operationsRouter.get('/staff', requireRestaurantAccess, requireRoles('OWNER', 'MANAGER'), async (req, res) => {
  const restaurantId = req.user!.restaurantId!;
  const [staff, shifts, sections, stations] = await Promise.all([
    prisma.staffProfile.findMany({
      where: { restaurantId },
      include: {
        user: { select: { id: true, name: true, email: true, phone: true, roleName: true, isActive: true, lastLoginAt: true } },
        assignedSection: true,
        assignedStation: true,
        assignedTables: { select: { id: true, label: true, tableNumber: true } },
      },
    }),
    prisma.staffShift.findMany({
      where: { restaurantId },
      orderBy: { shiftDate: 'desc' },
      include: { staffProfile: { include: { user: { select: { name: true, roleName: true } } } } },
    }),
    prisma.restaurantSection.findMany({ where: { restaurantId } }),
    prisma.kitchenStation.findMany({ where: { restaurantId } }),
  ]);
  res.json({ staff, shifts, sections, stations });
});

operationsRouter.post('/staff', requireRestaurantAccess, requireRoles('OWNER', 'MANAGER'), async (req, res) => {
  try {
    const schema = z.object({
      name: z.string().min(2).max(80),
      email: z.string().email(),
      phone: z.string().max(30).optional(),
      password: z.string().min(6),
      roleName: z.enum(['MANAGER', 'CHEF', 'WAITER']),
      designation: z.string().min(2).max(60),
      salary: z.number().min(0).default(0),
      assignedSectionId: z.string().optional().nullable(),
      assignedStationId: z.string().optional().nullable(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid staff payload', details: parsed.error.flatten() });
      return;
    }

    const restaurantId = req.user!.restaurantId!;
    if (req.user!.roleName === 'MANAGER' && parsed.data.roleName === 'MANAGER') {
      // Managers can add chefs/waiters; owners can add anyone including managers
    }

    const existingEmail = await prisma.user.findUnique({ where: { email: parsed.data.email } });
    if (existingEmail) {
      res.status(409).json({ error: 'Email already registered' });
      return;
    }

    const passwordHash = await bcrypt.hash(parsed.data.password, 10);
    const created = await prisma.$transaction(async (tx) => {
      const role = await tx.role.findFirst({ where: { restaurantId, name: parsed.data.roleName } });
      const user = await tx.user.create({
        data: {
          restaurantId,
          roleId: role?.id || null,
          roleName: parsed.data.roleName,
          name: parsed.data.name,
          email: parsed.data.email,
          phone: parsed.data.phone || null,
          passwordHash,
        },
      });
      const profile = await tx.staffProfile.create({
        data: {
          restaurantId,
          userId: user.id,
          employeeCode: generateCode('EMP'),
          designation: parsed.data.designation,
          salary: parsed.data.salary,
          assignedSectionId: parsed.data.assignedSectionId || null,
          assignedStationId: parsed.data.assignedStationId || null,
        },
        include: { user: { select: { id: true, name: true, email: true, roleName: true } } },
      });
      return profile;
    });

    await recordAuditLog({
      restaurantId,
      userId: req.user!.id,
      action: 'STAFF_CREATED',
      entityType: 'StaffProfile',
      entityId: created.id,
      ipAddress: req.ip,
    });
    res.status(201).json({ staffProfile: created });
  } catch (err) {
    console.error('Create staff error:', err);
    res.status(500).json({ error: 'Failed to create staff member' });
  }
});

operationsRouter.patch('/staff/:id/attendance', requireRestaurantAccess, requireRoles('OWNER', 'MANAGER'), async (req, res) => {
  const schema = z.object({ attendanceStatus: z.enum(['ON_DUTY', 'BREAK', 'OFF_DUTY']) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid attendance status' });
    return;
  }
  const restaurantId = req.user!.restaurantId!;
  const updated = await prisma.staffProfile.updateMany({
    where: { id: String(req.params.id), restaurantId },
    data: { attendanceStatus: parsed.data.attendanceStatus },
  });
  res.json({ ok: updated.count > 0 });
});

operationsRouter.post('/staff/shifts', requireRestaurantAccess, requireRoles('OWNER', 'MANAGER'), async (req, res) => {
  try {
    const schema = z.object({
      staffProfileId: z.string().min(1),
      shiftDate: z.string(),
      startTime: z.string(),
      endTime: z.string(),
      roleLabel: z.string().min(1),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid shift payload' });
      return;
    }
    const restaurantId = req.user!.restaurantId!;
    const shift = await prisma.staffShift.create({
      data: {
        restaurantId,
        staffProfileId: parsed.data.staffProfileId,
        shiftDate: new Date(parsed.data.shiftDate),
        startTime: parsed.data.startTime,
        endTime: parsed.data.endTime,
        roleLabel: parsed.data.roleLabel,
      },
    });
    res.status(201).json({ shift });
  } catch (err) {
    console.error('Create shift error:', err);
    res.status(500).json({ error: 'Failed to schedule shift' });
  }
});

// Coupons & Loyalty & Customers
operationsRouter.get('/customers', requireRestaurantAccess, requireRoles('OWNER', 'MANAGER'), async (req, res) => {
  const customers = await prisma.customer.findMany({
    where: { restaurantId: req.user!.restaurantId! },
    orderBy: { totalSpent: 'desc' },
    include: { loyaltyTransactions: { orderBy: { createdAt: 'desc' }, take: 10 } },
  });
  res.json({ customers });
});

operationsRouter.get('/coupons', requireRestaurantAccess, requireRoles('OWNER', 'MANAGER'), async (req, res) => {
  const coupons = await prisma.coupon.findMany({
    where: { restaurantId: req.user!.restaurantId! },
    orderBy: { createdAt: 'desc' },
  });
  res.json({ coupons });
});

operationsRouter.post('/coupons', requireRestaurantAccess, requireRoles('OWNER', 'MANAGER'), async (req, res) => {
  const schema = z.object({
    code: z.string().min(2).max(30),
    description: z.string().max(200).optional(),
    discountType: z.enum(['PERCENT', 'FLAT']),
    discountValue: z.number().positive(),
    minOrderAmount: z.number().min(0).default(0),
    maxDiscount: z.number().positive().optional().nullable(),
    usageLimit: z.number().int().positive().optional().nullable(),
    isBirthday: z.boolean().default(false),
    expiresAt: z.string().optional().nullable(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid coupon payload' });
    return;
  }
  const coupon = await prisma.coupon.create({
    data: {
      restaurantId: req.user!.restaurantId!,
      code: parsed.data.code.trim().toUpperCase(),
      description: parsed.data.description,
      discountType: parsed.data.discountType,
      discountValue: parsed.data.discountValue,
      minOrderAmount: parsed.data.minOrderAmount,
      maxDiscount: parsed.data.maxDiscount ?? null,
      usageLimit: parsed.data.usageLimit ?? null,
      isBirthday: parsed.data.isBirthday,
      expiresAt: parsed.data.expiresAt ? new Date(parsed.data.expiresAt) : null,
    },
  });
  res.status(201).json({ coupon });
});

operationsRouter.patch('/coupons/:id', requireRestaurantAccess, requireRoles('OWNER', 'MANAGER'), async (req, res) => {
  const updated = await prisma.coupon.updateMany({
    where: { id: String(req.params.id), restaurantId: req.user!.restaurantId! },
    data: { isActive: Boolean(req.body?.isActive) },
  });
  res.json({ ok: updated.count > 0 });
});

// Feedback & Reviews
operationsRouter.get('/reviews', requireRestaurantAccess, requireRoles('OWNER', 'MANAGER'), async (req, res) => {
  const reviews = await prisma.review.findMany({
    where: { restaurantId: req.user!.restaurantId! },
    orderBy: { createdAt: 'desc' },
    include: { tableSession: { include: { table: true } } },
  });
  res.json({ reviews });
});

operationsRouter.patch('/reviews/:id/respond', requireRestaurantAccess, requireRoles('OWNER', 'MANAGER'), async (req, res) => {
  const schema = z.object({ staffResponse: z.string().min(1).max(400) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Response text required' });
    return;
  }
  const updated = await prisma.review.updateMany({
    where: { id: String(req.params.id), restaurantId: req.user!.restaurantId! },
    data: { staffResponse: parsed.data.staffResponse },
  });
  res.json({ ok: updated.count > 0 });
});

// Expenses & Financial Summary
operationsRouter.get('/expenses', requireRestaurantAccess, requireRoles('OWNER', 'MANAGER'), async (req, res) => {
  const restaurantId = req.user!.restaurantId!;
  const [expenses, orders, bills, inventoryTx] = await Promise.all([
    prisma.expense.findMany({ where: { restaurantId }, orderBy: { incurredAt: 'desc' } }),
    prisma.order.findMany({ where: { restaurantId, status: { not: 'CANCELLED' } } }),
    prisma.bill.findMany({ where: { restaurantId } }),
    prisma.inventoryTransaction.findMany({ where: { restaurantId, type: 'ORDER_DEDUCTION' } }),
  ]);

  const grossRevenue = Number(orders.reduce((s, o) => s + o.subtotal, 0).toFixed(2));
  const discounts = Number(orders.reduce((s, o) => s + o.discountAmount, 0).toFixed(2));
  const taxesCollected = Number(orders.reduce((s, o) => s + o.taxAmount, 0).toFixed(2));
  const netSales = Number((grossRevenue - discounts).toFixed(2));
  const cashReceived = Number(bills.reduce((s, b) => s + b.paidAmount, 0).toFixed(2));
  const estimatedFoodCost = Number(
    inventoryTx.reduce((s, t) => s + Math.abs(t.quantity) * t.unitCost, 0).toFixed(2)
  );
  const operatingExpenses = Number(expenses.reduce((s, e) => s + e.amount, 0).toFixed(2));
  const estimatedProfit = Number((netSales - estimatedFoodCost - operatingExpenses).toFixed(2));

  res.json({
    expenses,
    summary: {
      grossRevenue,
      discounts,
      taxesCollected,
      netSales,
      cashReceived,
      estimatedFoodCost,
      operatingExpenses,
      estimatedProfit,
    },
  });
});

operationsRouter.post('/expenses', requireRestaurantAccess, requireRoles('OWNER', 'MANAGER'), async (req, res) => {
  const schema = z.object({
    category: z.enum([
      'INGREDIENTS',
      'SALARIES',
      'ELECTRICITY',
      'WATER',
      'RENT',
      'MAINTENANCE',
      'MARKETING',
      'MISCELLANEOUS',
    ]),
    description: z.string().min(2).max(200),
    amount: z.number().positive(),
    incurredAt: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid expense payload' });
    return;
  }
  const expense = await prisma.expense.create({
    data: {
      restaurantId: req.user!.restaurantId!,
      category: parsed.data.category,
      description: parsed.data.description,
      amount: parsed.data.amount,
      incurredAt: parsed.data.incurredAt ? new Date(parsed.data.incurredAt) : new Date(),
      recordedById: req.user!.id,
    },
  });
  res.status(201).json({ expense });
});

// Settings & Notifications
operationsRouter.get('/settings', requireRestaurantAccess, requireRoles('OWNER', 'MANAGER'), async (req, res) => {
  const restaurant = await prisma.restaurant.findUnique({ where: { id: req.user!.restaurantId! } });
  res.json({ restaurant });
});

operationsRouter.patch('/settings', requireRestaurantAccess, requireRoles('OWNER', 'MANAGER'), async (req, res) => {
  const schema = z.object({
    name: z.string().min(2).max(100).optional(),
    tagline: z.string().max(140).optional(),
    logoUrl: z.string().max(2_000_000).optional().nullable(),
    address: z.string().max(240).optional().nullable(),
    phone: z.string().max(30).optional().nullable(),
    currencySymbol: z.string().max(5).optional(),
    taxRate: z.number().min(0).max(50).optional(),
    gstNumber: z.string().max(40).optional().nullable(),
    serviceChargeRate: z.number().min(0).max(30).optional(),
    paymentMode: z.enum(['SANDBOX', 'LIVE']).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid settings payload' });
    return;
  }
  const updated = await prisma.restaurant.update({
    where: { id: req.user!.restaurantId! },
    data: parsed.data,
  });
  res.json({ restaurant: updated });
});

operationsRouter.get('/notifications', requireRestaurantAccess, async (req, res) => {
  const notifications = await prisma.notification.findMany({
    where: { restaurantId: req.user!.restaurantId! },
    orderBy: { createdAt: 'desc' },
    take: 50,
  });
  res.json({ notifications });
});

operationsRouter.post('/notifications/read-all', requireRestaurantAccess, async (req, res) => {
  await prisma.notification.updateMany({
    where: { restaurantId: req.user!.restaurantId!, isRead: false },
    data: { isRead: true },
  });
  res.json({ ok: true });
});

// ==================== SUPER ADMIN SAAS CONSOLE ====================
operationsRouter.get('/super-admin/overview', requireRoles('SUPER_ADMIN'), async (_req, res) => {
  const restaurants = await prisma.restaurant.findMany({
    orderBy: { createdAt: 'desc' },
    include: {
      _count: {
        select: { tables: true, orders: true, users: true, menuItems: true },
      },
    },
  });
  res.json({ restaurants });
});

operationsRouter.patch('/super-admin/restaurants/:id', requireRoles('SUPER_ADMIN'), async (req, res) => {
  const schema = z.object({
    subscriptionPlan: z.enum(['STARTER', 'PRO', 'ENTERPRISE']).optional(),
    subscriptionStatus: z.enum(['ACTIVE', 'TRIAL', 'SUSPENDED']).optional(),
    maxTables: z.number().int().min(1).max(1000).optional(),
    isActive: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid restaurant SaaS update' });
    return;
  }
  const updated = await prisma.restaurant.update({
    where: { id: String(req.params.id) },
    data: parsed.data,
  });
  res.json({ restaurant: updated });
});
