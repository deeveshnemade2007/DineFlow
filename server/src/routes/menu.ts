import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import {
  authenticate,
  authenticateTableSession,
  requireRestaurantAccess,
  requireRoles,
} from '../middleware/auth.js';
import { emitRestaurantEvent } from '../realtime/socket.js';
import { safeJsonParse } from '../lib/security.js';

export const menuRouter = Router();

/**
 * Customer QR-authenticated or public restaurant menu view.
 * Automatically disables/filters unavailable items cleanly while preserving all metadata.
 */
menuRouter.get('/customer', authenticateTableSession, async (req, res) => {
  try {
    const restaurantId = req.tableSession!.restaurantId;
    const [categories, items, stations, coupons] = await Promise.all([
      prisma.menuCategory.findMany({
        where: { restaurantId, isActive: true },
        orderBy: { sortOrder: 'asc' },
      }),
      prisma.menuItem.findMany({
        where: { restaurantId },
        orderBy: [{ popularityScore: 'desc' }, { name: 'asc' }],
        include: {
          category: true,
          kitchenStation: true,
          customizations: { where: { isAvailable: true } },
        },
      }),
      prisma.kitchenStation.findMany({ where: { restaurantId, isActive: true } }),
      prisma.coupon.findMany({
        where: {
          restaurantId,
          isActive: true,
          OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
        },
      }),
    ]);

    const formatted = items.map((item) => ({
      ...item,
      allergensList: safeJsonParse<string[]>(item.allergens, []),
      effectivePrice: item.isSpecialOffer && item.offerPrice != null ? item.offerPrice : item.price,
    }));

    res.json({ categories, items: formatted, stations, coupons });
  } catch (err) {
    console.error('Customer menu error:', err);
    res.status(500).json({ error: 'Failed to load menu' });
  }
});

/**
 * Staff/Owner/Manager full menu management endpoint.
 */
menuRouter.get('/manage', authenticate, requireRestaurantAccess, async (req, res) => {
  try {
    const restaurantId = req.user!.restaurantId!;
    const [categories, items, stations, ingredients] = await Promise.all([
      prisma.menuCategory.findMany({ where: { restaurantId }, orderBy: { sortOrder: 'asc' } }),
      prisma.menuItem.findMany({
        where: { restaurantId },
        orderBy: [{ category: { sortOrder: 'asc' } }, { name: 'asc' }],
        include: {
          category: true,
          kitchenStation: true,
          customizations: true,
          recipes: { include: { ingredient: true } },
        },
      }),
      prisma.kitchenStation.findMany({ where: { restaurantId } }),
      prisma.ingredient.findMany({ where: { restaurantId }, orderBy: { name: 'asc' } }),
    ]);

    const formatted = items.map((item) => ({
      ...item,
      allergensList: safeJsonParse<string[]>(item.allergens, []),
    }));

    res.json({ categories, items: formatted, stations, ingredients });
  } catch (err) {
    console.error('Manage menu error:', err);
    res.status(500).json({ error: 'Failed to load menu management data' });
  }
});

menuRouter.post('/categories', authenticate, requireRestaurantAccess, requireRoles('OWNER', 'MANAGER'), async (req, res) => {
  try {
    const schema = z.object({
      name: z.string().min(1).max(60),
      description: z.string().max(200).optional(),
      sortOrder: z.number().int().min(0).default(0),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid category payload' });
      return;
    }
    const restaurantId = req.user!.restaurantId!;
    const category = await prisma.menuCategory.create({
      data: { restaurantId, ...parsed.data },
    });
    emitRestaurantEvent(restaurantId, 'menu:updated', { category });
    res.status(201).json({ category });
  } catch (err) {
    console.error('Create category error:', err);
    res.status(500).json({ error: 'Failed to create category' });
  }
});

const menuItemSchema = z.object({
  categoryId: z.string().min(1),
  kitchenStationId: z.string().optional().nullable(),
  name: z.string().min(1).max(100),
  description: z.string().max(500).default(''),
  price: z.number().min(0),
  imageUrl: z.string().optional().nullable(),
  dietaryType: z.enum(['VEG', 'NON_VEG', 'VEGAN', 'EGG']).default('VEG'),
  spicyLevel: z.number().int().min(0).max(3).default(0),
  prepTimeMinutes: z.number().int().min(1).max(180).default(15),
  isAvailable: z.boolean().default(true),
  isSpecialOffer: z.boolean().default(false),
  offerPrice: z.number().min(0).optional().nullable(),
  allergens: z.array(z.string()).default([]),
  ingredientsText: z.string().default(''),
  customizations: z
    .array(
      z.object({
        groupName: z.string().min(1),
        optionName: z.string().min(1),
        priceDelta: z.number().default(0),
        isAddon: z.boolean().default(false),
      })
    )
    .optional(),
  recipes: z
    .array(
      z.object({
        ingredientId: z.string().min(1),
        quantityRequired: z.number().positive(),
      })
    )
    .optional(),
});

menuRouter.post('/items', authenticate, requireRestaurantAccess, requireRoles('OWNER', 'MANAGER'), async (req, res) => {
  try {
    const parsed = menuItemSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid menu item payload', details: parsed.error.flatten() });
      return;
    }
    const restaurantId = req.user!.restaurantId!;
    const data = parsed.data;

    const category = await prisma.menuCategory.findFirst({
      where: { id: data.categoryId, restaurantId },
    });
    if (!category) {
      res.status(404).json({ error: 'Category not found' });
      return;
    }

    const item = await prisma.$transaction(async (tx) => {
      const created = await tx.menuItem.create({
        data: {
          restaurantId,
          categoryId: data.categoryId,
          kitchenStationId: data.kitchenStationId || null,
          name: data.name,
          description: data.description,
          price: data.price,
          imageUrl: data.imageUrl || null,
          dietaryType: data.dietaryType,
          spicyLevel: data.spicyLevel,
          prepTimeMinutes: data.prepTimeMinutes,
          isAvailable: data.isAvailable,
          isSpecialOffer: data.isSpecialOffer,
          offerPrice: data.offerPrice ?? null,
          allergens: JSON.stringify(data.allergens),
          ingredientsText: data.ingredientsText,
        },
      });

      if (data.customizations?.length) {
        await tx.menuCustomization.createMany({
          data: data.customizations.map((c) => ({
            restaurantId,
            menuItemId: created.id,
            groupName: c.groupName,
            optionName: c.optionName,
            priceDelta: c.priceDelta,
            isAddon: c.isAddon,
          })),
        });
      }

      if (data.recipes?.length) {
        await tx.recipe.createMany({
          data: data.recipes.map((r) => ({
            restaurantId,
            menuItemId: created.id,
            ingredientId: r.ingredientId,
            quantityRequired: r.quantityRequired,
          })),
        });
      }

      return tx.menuItem.findUnique({
        where: { id: created.id },
        include: { category: true, kitchenStation: true, customizations: true, recipes: { include: { ingredient: true } } },
      });
    });

    emitRestaurantEvent(restaurantId, 'menu:updated', { item });
    res.status(201).json({ item });
  } catch (err) {
    console.error('Create menu item error:', err);
    res.status(500).json({ error: 'Failed to create menu item' });
  }
});

menuRouter.patch('/items/:id', authenticate, requireRestaurantAccess, requireRoles('OWNER', 'MANAGER', 'CHEF'), async (req, res) => {
  try {
    const restaurantId = req.user!.restaurantId!;
    const existing = await prisma.menuItem.findFirst({
      where: { id: String(req.params.id), restaurantId },
    });
    if (!existing) {
      res.status(404).json({ error: 'Menu item not found' });
      return;
    }

    // Chefs are only allowed to toggle availability
    if (req.user!.roleName === 'CHEF') {
      const schema = z.object({ isAvailable: z.boolean() });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(403).json({ error: 'Chefs can only update item availability' });
        return;
      }
      const updated = await prisma.menuItem.update({
        where: { id: existing.id },
        data: { isAvailable: parsed.data.isAvailable },
      });
      emitRestaurantEvent(restaurantId, 'menu:updated', { item: updated });
      res.json({ item: updated });
      return;
    }

    const partialSchema = menuItemSchema.partial();
    const parsed = partialSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid menu item update', details: parsed.error.flatten() });
      return;
    }

    const d = parsed.data;
    const updated = await prisma.$transaction(async (tx) => {
      await tx.menuItem.update({
        where: { id: existing.id },
        data: {
          categoryId: d.categoryId,
          kitchenStationId: d.kitchenStationId,
          name: d.name,
          description: d.description,
          price: d.price,
          imageUrl: d.imageUrl,
          dietaryType: d.dietaryType,
          spicyLevel: d.spicyLevel,
          prepTimeMinutes: d.prepTimeMinutes,
          isAvailable: d.isAvailable,
          isSpecialOffer: d.isSpecialOffer,
          offerPrice: d.offerPrice,
          allergens: d.allergens ? JSON.stringify(d.allergens) : undefined,
          ingredientsText: d.ingredientsText,
        },
      });

      if (d.customizations) {
        await tx.menuCustomization.deleteMany({ where: { menuItemId: existing.id } });
        if (d.customizations.length) {
          await tx.menuCustomization.createMany({
            data: d.customizations.map((c) => ({
              restaurantId,
              menuItemId: existing.id,
              groupName: c.groupName,
              optionName: c.optionName,
              priceDelta: c.priceDelta,
              isAddon: c.isAddon,
            })),
          });
        }
      }

      if (d.recipes) {
        await tx.recipe.deleteMany({ where: { menuItemId: existing.id } });
        if (d.recipes.length) {
          await tx.recipe.createMany({
            data: d.recipes.map((r) => ({
              restaurantId,
              menuItemId: existing.id,
              ingredientId: r.ingredientId,
              quantityRequired: r.quantityRequired,
            })),
          });
        }
      }

      return tx.menuItem.findUnique({
        where: { id: existing.id },
        include: { category: true, kitchenStation: true, customizations: true, recipes: { include: { ingredient: true } } },
      });
    });

    emitRestaurantEvent(restaurantId, 'menu:updated', { item: updated });
    res.json({ item: updated });
  } catch (err) {
    console.error('Update menu item error:', err);
    res.status(500).json({ error: 'Failed to update menu item' });
  }
});

menuRouter.delete('/items/:id', authenticate, requireRestaurantAccess, requireRoles('OWNER', 'MANAGER'), async (req, res) => {
  try {
    const restaurantId = req.user!.restaurantId!;
    const existing = await prisma.menuItem.findFirst({
      where: { id: String(req.params.id), restaurantId },
      include: { orderItems: { take: 1 } },
    });
    if (!existing) {
      res.status(404).json({ error: 'Menu item not found' });
      return;
    }

    if (existing.orderItems.length > 0) {
      // Soft-disable if referenced by historical orders
      const disabled = await prisma.menuItem.update({
        where: { id: existing.id },
        data: { isAvailable: false },
      });
      emitRestaurantEvent(restaurantId, 'menu:updated', { item: disabled });
      res.json({ ok: true, softDisabled: true });
      return;
    }

    await prisma.menuItem.delete({ where: { id: existing.id } });
    emitRestaurantEvent(restaurantId, 'menu:updated', { deletedItemId: existing.id });
    res.json({ ok: true });
  } catch (err) {
    console.error('Delete menu item error:', err);
    res.status(500).json({ error: 'Failed to delete menu item' });
  }
});
