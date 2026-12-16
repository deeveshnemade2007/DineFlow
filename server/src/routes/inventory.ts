import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { authenticate, requireRestaurantAccess, requireRoles } from '../middleware/auth.js';

export const inventoryRouter = Router();

inventoryRouter.use(authenticate, requireRestaurantAccess);

inventoryRouter.get('/', requireRoles('OWNER', 'MANAGER', 'CHEF'), async (req, res) => {
  try {
    const restaurantId = req.user!.restaurantId!;
    const [ingredients, suppliers, transactions] = await Promise.all([
      prisma.ingredient.findMany({
        where: { restaurantId },
        orderBy: { name: 'asc' },
        include: { supplier: true, recipes: { include: { menuItem: { select: { id: true, name: true } } } } },
      }),
      prisma.supplier.findMany({ where: { restaurantId }, orderBy: { name: 'asc' } }),
      prisma.inventoryTransaction.findMany({
        where: { restaurantId },
        orderBy: { createdAt: 'desc' },
        take: 100,
        include: { ingredient: { select: { name: true, unit: true } } },
      }),
    ]);

    res.json({ ingredients, suppliers, transactions });
  } catch (err) {
    console.error('Load inventory error:', err);
    res.status(500).json({ error: 'Failed to load inventory' });
  }
});

inventoryRouter.post('/suppliers', requireRoles('OWNER', 'MANAGER'), async (req, res) => {
  try {
    const schema = z.object({
      name: z.string().min(1).max(80),
      contactName: z.string().max(80).optional(),
      phone: z.string().max(30).optional(),
      email: z.string().email().optional().or(z.literal('')),
      address: z.string().max(200).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid supplier payload' });
      return;
    }
    const supplier = await prisma.supplier.create({
      data: {
        restaurantId: req.user!.restaurantId!,
        ...parsed.data,
        email: parsed.data.email || null,
      },
    });
    res.status(201).json({ supplier });
  } catch (err) {
    console.error('Create supplier error:', err);
    res.status(500).json({ error: 'Failed to create supplier' });
  }
});

inventoryRouter.post('/ingredients', requireRoles('OWNER', 'MANAGER'), async (req, res) => {
  try {
    const schema = z.object({
      name: z.string().min(1).max(80),
      unit: z.string().min(1).max(20),
      currentStock: z.number().min(0).default(0),
      minThreshold: z.number().min(0).default(10),
      costPerUnit: z.number().min(0).default(0),
      supplierId: z.string().optional().nullable(),
      expiryDate: z.string().optional().nullable(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid ingredient payload' });
      return;
    }

    const restaurantId = req.user!.restaurantId!;
    const ingredient = await prisma.$transaction(async (tx) => {
      const created = await tx.ingredient.create({
        data: {
          restaurantId,
          name: parsed.data.name,
          unit: parsed.data.unit,
          currentStock: parsed.data.currentStock,
          minThreshold: parsed.data.minThreshold,
          costPerUnit: parsed.data.costPerUnit,
          supplierId: parsed.data.supplierId || null,
          expiryDate: parsed.data.expiryDate ? new Date(parsed.data.expiryDate) : null,
        },
      });
      if (parsed.data.currentStock > 0) {
        await tx.inventoryTransaction.create({
          data: {
            restaurantId,
            ingredientId: created.id,
            type: 'INITIAL_STOCK',
            quantity: parsed.data.currentStock,
            unitCost: parsed.data.costPerUnit,
            reason: 'Initial inventory entry',
            createdById: req.user!.id,
          },
        });
      }
      return created;
    });

    res.status(201).json({ ingredient });
  } catch (err) {
    console.error('Create ingredient error:', err);
    res.status(500).json({ error: 'Failed to create ingredient' });
  }
});

inventoryRouter.post('/ingredients/:id/adjust', requireRoles('OWNER', 'MANAGER', 'CHEF'), async (req, res) => {
  try {
    const schema = z.object({
      type: z.enum(['PURCHASE', 'WASTAGE', 'ADJUSTMENT', 'UNAVAILABLE_REPORT']),
      quantityDelta: z.number(),
      unitCost: z.number().min(0).optional(),
      reason: z.string().min(2).max(200),
      isUnavailable: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid stock adjustment' });
      return;
    }

    const restaurantId = req.user!.restaurantId!;
    const existing = await prisma.ingredient.findFirst({
      where: { id: String(req.params.id), restaurantId },
    });
    if (!existing) {
      res.status(404).json({ error: 'Ingredient not found' });
      return;
    }

    const result = await prisma.$transaction(async (tx) => {
      const nextStock = Math.max(0, existing.currentStock + parsed.data.quantityDelta);
      const updated = await tx.ingredient.update({
        where: { id: existing.id },
        data: {
          currentStock: nextStock,
          costPerUnit: parsed.data.unitCost ?? existing.costPerUnit,
          isUnavailable: parsed.data.isUnavailable ?? existing.isUnavailable,
        },
      });

      const txLog = await tx.inventoryTransaction.create({
        data: {
          restaurantId,
          ingredientId: existing.id,
          type: parsed.data.type,
          quantity: parsed.data.quantityDelta,
          unitCost: parsed.data.unitCost ?? existing.costPerUnit,
          reason: parsed.data.reason,
          createdById: req.user!.id,
        },
      });

      if (parsed.data.type === 'PURCHASE' && parsed.data.quantityDelta > 0) {
        const purchaseCost = parsed.data.quantityDelta * (parsed.data.unitCost ?? existing.costPerUnit);
        if (purchaseCost > 0) {
          await tx.expense.create({
            data: {
              restaurantId,
              category: 'INGREDIENTS',
              description: `Stock purchase: ${existing.name} (+${parsed.data.quantityDelta} ${existing.unit})`,
              amount: Number(purchaseCost.toFixed(2)),
              recordedById: req.user!.id,
            },
          });
        }
      }

      return { updated, txLog };
    });

    res.json(result);
  } catch (err) {
    console.error('Adjust inventory error:', err);
    res.status(500).json({ error: 'Failed to adjust inventory' });
  }
});
