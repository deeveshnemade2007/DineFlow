import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import {
  AUTH_COOKIE,
  authenticate,
  signAuthToken,
  type UserRole,
} from '../middleware/auth.js';
import { generateQrTokenAndSignature } from '../lib/security.js';
import { recordAuditLog } from '../lib/audit.js';

export const authRouter = Router();

const DEFAULT_CATEGORIES = [
  { name: 'Starters', sortOrder: 1 },
  { name: 'Main Course', sortOrder: 2 },
  { name: 'Indian Cuisine', sortOrder: 3 },
  { name: 'Chinese Cuisine', sortOrder: 4 },
  { name: 'Italian Cuisine', sortOrder: 5 },
  { name: 'Beverages', sortOrder: 6 },
  { name: 'Desserts', sortOrder: 7 },
  { name: 'Combos', sortOrder: 8 },
  { name: 'Special Offers', sortOrder: 9 },
];

const DEFAULT_STATIONS = [
  { name: 'Indian Kitchen', code: 'INDIAN', colorHex: '#F59E0B' },
  { name: 'Chinese Kitchen', code: 'CHINESE', colorHex: '#EF4444' },
  { name: 'Continental Kitchen', code: 'CONTINENTAL', colorHex: '#7C3AED' },
  { name: 'Beverage Counter', code: 'BEVERAGE', colorHex: '#22D3EE' },
  { name: 'Dessert Counter', code: 'DESSERT', colorHex: '#EC4899' },
];

const setupRestaurantSchema = z.object({
  restaurantName: z.string().min(2).max(100),
  slug: z.string().min(2).max(60).regex(/^[a-z0-9-]+$/),
  tagline: z.string().max(140).optional(),
  address: z.string().max(240).optional(),
  phone: z.string().max(30).optional(),
  currencySymbol: z.string().max(5).default('₹'),
  taxRate: z.number().min(0).max(50).default(5),
  serviceChargeRate: z.number().min(0).max(30).default(5),
  initialTables: z.number().int().min(0).max(50).default(0),
  ownerName: z.string().min(2).max(80),
  ownerEmail: z.string().email(),
  ownerPassword: z.string().min(6).max(100),
  ownerPhone: z.string().max(30).optional(),
});

authRouter.post('/setup-restaurant', async (req, res) => {
  try {
    const parsed = setupRestaurantSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid input', details: parsed.error.flatten() });
      return;
    }

    const data = parsed.data;
    const existingSlug = await prisma.restaurant.findUnique({ where: { slug: data.slug } });
    if (existingSlug) {
      res.status(409).json({ error: 'Restaurant slug is already taken' });
      return;
    }
    const existingEmail = await prisma.user.findUnique({ where: { email: data.ownerEmail } });
    if (existingEmail) {
      res.status(409).json({ error: 'Email is already registered' });
      return;
    }

    const passwordHash = await bcrypt.hash(data.ownerPassword, 10);

    const result = await prisma.$transaction(async (tx) => {
      const restaurant = await tx.restaurant.create({
        data: {
          name: data.restaurantName,
          slug: data.slug,
          tagline: data.tagline || 'One Platform. Every Table. Complete Control.',
          address: data.address,
          phone: data.phone,
          email: data.ownerEmail,
          currencySymbol: data.currencySymbol,
          taxRate: data.taxRate,
          serviceChargeRate: data.serviceChargeRate,
        },
      });

      const ownerRole = await tx.role.create({
        data: {
          restaurantId: restaurant.id,
          name: 'OWNER',
          permissions: JSON.stringify(['ALL']),
        },
      });

      await tx.role.createMany({
        data: [
          { restaurantId: restaurant.id, name: 'MANAGER', permissions: JSON.stringify(['OPERATIONS', 'MENU', 'TABLES', 'STAFF', 'RESERVATIONS', 'BILLING']) },
          { restaurantId: restaurant.id, name: 'CHEF', permissions: JSON.stringify(['KDS', 'MENU_AVAILABILITY']) },
          { restaurantId: restaurant.id, name: 'WAITER', permissions: JSON.stringify(['TABLES', 'SERVICE_REQUESTS', 'BILLING_ASSIST']) },
        ],
      });

      const owner = await tx.user.create({
        data: {
          restaurantId: restaurant.id,
          roleId: ownerRole.id,
          roleName: 'OWNER',
          name: data.ownerName,
          email: data.ownerEmail,
          phone: data.ownerPhone,
          passwordHash,
        },
      });

      const floor = await tx.floor.create({
        data: {
          restaurantId: restaurant.id,
          name: 'Main Floor',
          levelOrder: 0,
          gridCols: 12,
          gridRows: 12,
        },
      });

      const section = await tx.restaurantSection.create({
        data: {
          restaurantId: restaurant.id,
          floorId: floor.id,
          name: 'Main Dining',
          colorHex: '#7C3AED',
        },
      });

      await tx.menuCategory.createMany({
        data: DEFAULT_CATEGORIES.map((cat) => ({
          restaurantId: restaurant.id,
          name: cat.name,
          sortOrder: cat.sortOrder,
        })),
      });

      await tx.kitchenStation.createMany({
        data: DEFAULT_STATIONS.map((st) => ({
          restaurantId: restaurant.id,
          name: st.name,
          code: st.code,
          colorHex: st.colorHex,
        })),
      });

      if (data.initialTables > 0) {
        const tableRows = [];
        for (let i = 1; i <= data.initialTables; i++) {
          const col = ((i - 1) % 4) * 3;
          const row = Math.floor((i - 1) / 4) * 3;
          tableRows.push({
            restaurantId: restaurant.id,
            floorId: floor.id,
            sectionId: section.id,
            tableNumber: i,
            label: `Table ${i}`,
            capacity: 4,
            posX: col,
            posY: row,
            widthUnits: 2,
            heightUnits: 2,
          });
        }
        await tx.restaurantTable.createMany({ data: tableRows });
        const createdTables = await tx.restaurantTable.findMany({
          where: { restaurantId: restaurant.id },
        });
        await tx.tableQrCode.createMany({
          data: createdTables.map((table) => {
            const qr = generateQrTokenAndSignature(restaurant.id, table.id, 1);
            return {
              restaurantId: restaurant.id,
              tableId: table.id,
              token: qr.token,
              signature: qr.signature,
              version: 1,
            };
          }),
        });
      }

      return { restaurant, owner };
    }, { timeout: 20000, maxWait: 10000 });

    await recordAuditLog({
      restaurantId: result.restaurant.id,
      userId: result.owner.id,
      action: 'RESTAURANT_CREATED',
      entityType: 'Restaurant',
      entityId: result.restaurant.id,
      details: { slug: result.restaurant.slug },
      ipAddress: req.ip,
    });

    const token = signAuthToken({
      id: result.owner.id,
      email: result.owner.email,
      name: result.owner.name,
      roleName: 'OWNER',
      restaurantId: result.restaurant.id,
    });

    res.cookie(AUTH_COOKIE, token, {
      httpOnly: true,
      sameSite: 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    res.status(201).json({
      token,
      user: {
        id: result.owner.id,
        name: result.owner.name,
        email: result.owner.email,
        roleName: result.owner.roleName,
        restaurantId: result.restaurant.id,
      },
      restaurant: result.restaurant,
    });
  } catch (err: any) {
    console.error('Setup restaurant error:', err);
    const code = err?.code ? ` (${err.code})` : '';
    const hint =
      err?.code === 'P1001'
        ? 'Database unreachable from Vercel — use Supabase IPv4 Session/Transaction Pooler URL in DATABASE_URL.'
        : err?.message?.split('\n')?.pop() || 'Failed to setup restaurant';
    res.status(500).json({ error: `Failed to setup restaurant${code}: ${hint}` });
  }
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

authRouter.post('/login', async (req, res) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid email and password required' });
      return;
    }

    const user = await prisma.user.findUnique({
      where: { email: parsed.data.email },
      include: { restaurant: true },
    });

    if (!user || !user.isActive) {
      res.status(401).json({ error: 'Invalid credentials' });
      return;
    }

    const valid = await bcrypt.compare(parsed.data.password, user.passwordHash);
    if (!valid) {
      res.status(401).json({ error: 'Invalid credentials' });
      return;
    }

    await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    const token = signAuthToken({
      id: user.id,
      email: user.email,
      name: user.name,
      roleName: user.roleName as UserRole,
      restaurantId: user.restaurantId,
    });

    res.cookie(AUTH_COOKIE, token, {
      httpOnly: true,
      sameSite: 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    res.json({
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        roleName: user.roleName,
        restaurantId: user.restaurantId,
      },
      restaurant: user.restaurant,
    });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Login failed' });
  }
});

authRouter.post('/super-admin/bootstrap', async (req, res) => {
  try {
    const schema = z.object({
      name: z.string().min(2),
      email: z.string().email(),
      password: z.string().min(6),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid payload' });
      return;
    }

    const existingSuperAdmin = await prisma.user.findFirst({ where: { roleName: 'SUPER_ADMIN' } });
    if (existingSuperAdmin) {
      res.status(403).json({ error: 'Super Admin already initialized' });
      return;
    }

    const passwordHash = await bcrypt.hash(parsed.data.password, 10);
    const admin = await prisma.user.create({
      data: {
        name: parsed.data.name,
        email: parsed.data.email,
        passwordHash,
        roleName: 'SUPER_ADMIN',
      },
    });

    const token = signAuthToken({
      id: admin.id,
      email: admin.email,
      name: admin.name,
      roleName: 'SUPER_ADMIN',
      restaurantId: null,
    });

    res.cookie(AUTH_COOKIE, token, { httpOnly: true, sameSite: 'lax', maxAge: 7 * 24 * 60 * 60 * 1000 });
    res.status(201).json({
      token,
      user: { id: admin.id, name: admin.name, email: admin.email, roleName: admin.roleName, restaurantId: null },
    });
  } catch (err) {
    console.error('Super admin bootstrap error:', err);
    res.status(500).json({ error: 'Failed to initialize Super Admin' });
  }
});

authRouter.post('/logout', (_req, res) => {
  res.clearCookie(AUTH_COOKIE);
  res.json({ ok: true });
});

authRouter.get('/me', authenticate, async (req, res) => {
  const user = await prisma.user.findUnique({
    where: { id: req.user!.id },
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      roleName: true,
      restaurantId: true,
      restaurant: true,
      staffProfile: {
        include: { assignedSection: true, assignedStation: true },
      },
    },
  });
  res.json({ user });
});
