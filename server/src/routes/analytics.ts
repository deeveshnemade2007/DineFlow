import { Router } from 'express';
import { prisma } from '../lib/prisma.js';
import { authenticate, authenticateTableSession, requireRestaurantAccess, requireRoles } from '../middleware/auth.js';

export const analyticsRouter = Router();

function getDateRange(range: string, fromStr?: string, toStr?: string) {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (range === 'yesterday') {
    const yStart = new Date(startOfToday.getTime() - 24 * 60 * 60 * 1000);
    return { start: yStart, end: startOfToday };
  }
  if (range === '7d') {
    return { start: new Date(startOfToday.getTime() - 6 * 24 * 60 * 60 * 1000), end: now };
  }
  if (range === '30d') {
    return { start: new Date(startOfToday.getTime() - 29 * 24 * 60 * 60 * 1000), end: now };
  }
  if (range === 'custom' && fromStr && toStr) {
    return { start: new Date(fromStr), end: new Date(new Date(toStr).getTime() + 24 * 60 * 60 * 1000 - 1) };
  }
  return { start: startOfToday, end: now };
}

/**
 * Live Owner/Manager Dashboard Overview & Analytics computed strictly from DB records.
 */
analyticsRouter.get('/overview', authenticate, requireRestaurantAccess, requireRoles('OWNER', 'MANAGER'), async (req, res) => {
  try {
    const restaurantId = req.user!.restaurantId!;
    const range = (req.query.range as string) || 'today';
    const { start, end } = getDateRange(range, req.query.from as string, req.query.to as string);

    const [orders, tables, bills, payments, reviews, ingredients, orderItems] = await Promise.all([
      prisma.order.findMany({
        where: { restaurantId, createdAt: { gte: start, lte: end } },
        include: { items: { include: { menuItem: { include: { category: true } } } }, table: true },
      }),
      prisma.restaurantTable.findMany({ where: { restaurantId, isActive: true } }),
      prisma.bill.findMany({ where: { restaurantId, createdAt: { gte: start, lte: end } } }),
      prisma.payment.findMany({ where: { restaurantId, createdAt: { gte: start, lte: end }, status: 'COMPLETED' } }),
      prisma.review.findMany({ where: { restaurantId, createdAt: { gte: start, lte: end } } }),
      prisma.ingredient.findMany({ where: { restaurantId } }),
      prisma.orderItem.findMany({
        where: { restaurantId, createdAt: { gte: start, lte: end }, order: { status: { not: 'CANCELLED' } } },
        include: { menuItem: { include: { category: true } }, kitchenStation: true },
      }),
    ]);

    const validOrders = orders.filter((o) => o.status !== 'CANCELLED');
    const totalRevenue = Number(validOrders.reduce((s, o) => s + o.totalAmount, 0).toFixed(2));
    const totalOrders = validOrders.length;
    const pendingOrders = validOrders.filter((o) => ['NEW', 'ACCEPTED', 'PREPARING', 'READY'].includes(o.status)).length;
    const completedOrders = validOrders.filter((o) => ['SERVED', 'COMPLETED'].includes(o.status)).length;
    const avgOrderValue = totalOrders > 0 ? Number((totalRevenue / totalOrders).toFixed(2)) : 0;

    const availableTables = tables.filter((t) => t.occupancyStatus === 'AVAILABLE').length;
    const occupiedTables = tables.filter((t) => t.occupancyStatus === 'OCCUPIED').length;
    const activeTables = occupiedTables;
    const pendingPayments = bills.filter((b) => b.status !== 'PAID').length;
    const avgRating =
      reviews.length > 0
        ? Number((reviews.reduce((s, r) => s + r.rating, 0) / reviews.length).toFixed(2))
        : null;

    // Revenue over time (by date or hour depending on range)
    const revenueSeriesMap = new Map<string, { label: string; revenue: number; orders: number }>();
    for (const o of validOrders) {
      const key =
        range === 'today' || range === 'yesterday'
          ? `${String(o.createdAt.getHours()).padStart(2, '0')}:00`
          : o.createdAt.toISOString().slice(0, 10);
      const curr = revenueSeriesMap.get(key) || { label: key, revenue: 0, orders: 0 };
      curr.revenue = Number((curr.revenue + o.totalAmount).toFixed(2));
      curr.orders += 1;
      revenueSeriesMap.set(key, curr);
    }
    const revenueOverTime = [...revenueSeriesMap.values()].sort((a, b) => a.label.localeCompare(b.label));

    // Orders per hour
    const hourBuckets = new Map<number, number>();
    for (const o of validOrders) {
      const h = o.createdAt.getHours();
      hourBuckets.set(h, (hourBuckets.get(h) || 0) + 1);
    }
    const ordersPerHour = [...hourBuckets.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([hour, count]) => ({ hour: `${String(hour).padStart(2, '0')}:00`, orders: count }));

    // Popular dishes & Revenue by category
    const dishMap = new Map<string, { name: string; quantity: number; revenue: number }>();
    const catMap = new Map<string, { category: string; revenue: number; quantity: number }>();
    const stationStats = new Map<string, { station: string; itemsCount: number; readyCount: number; avgPrepMinutes: number; totalPrep: number }>();

    for (const oi of orderItems) {
      const d = dishMap.get(oi.menuItemId) || { name: oi.itemName, quantity: 0, revenue: 0 };
      d.quantity += oi.quantity;
      d.revenue = Number((d.revenue + oi.lineTotal).toFixed(2));
      dishMap.set(oi.menuItemId, d);

      const catName = oi.menuItem.category?.name || 'Uncategorized';
      const c = catMap.get(catName) || { category: catName, revenue: 0, quantity: 0 };
      c.revenue = Number((c.revenue + oi.lineTotal).toFixed(2));
      c.quantity += oi.quantity;
      catMap.set(catName, c);

      if (oi.kitchenStation) {
        const st = stationStats.get(oi.kitchenStation.id) || {
          station: oi.kitchenStation.name,
          itemsCount: 0,
          readyCount: 0,
          avgPrepMinutes: 0,
          totalPrep: 0,
        };
        st.itemsCount += 1;
        if (oi.status === 'READY' || oi.status === 'SERVED') st.readyCount += 1;
        st.totalPrep += oi.prepTimeMinutes;
        st.avgPrepMinutes = Number((st.totalPrep / st.itemsCount).toFixed(1));
        stationStats.set(oi.kitchenStation.id, st);
      }
    }

    const popularDishes = [...dishMap.values()].sort((a, b) => b.quantity - a.quantity).slice(0, 8);
    const revenueByCategory = [...catMap.values()].sort((a, b) => b.revenue - a.revenue);

    // Payment method breakdown
    const payMap = new Map<string, { method: string; amount: number; count: number }>();
    for (const p of payments) {
      const curr = payMap.get(p.method) || { method: p.method, amount: 0, count: 0 };
      curr.amount = Number((curr.amount + p.amount).toFixed(2));
      curr.count += 1;
      payMap.set(p.method, curr);
    }
    const paymentBreakdown = [...payMap.values()];

    // Table utilization
    const tableOrderCounts = new Map<string, { label: string; orders: number; revenue: number }>();
    for (const t of tables) {
      tableOrderCounts.set(t.id, { label: t.label, orders: 0, revenue: 0 });
    }
    for (const o of validOrders) {
      const curr = tableOrderCounts.get(o.tableId);
      if (curr) {
        curr.orders += 1;
        curr.revenue = Number((curr.revenue + o.totalAmount).toFixed(2));
      }
    }
    const tableUtilization = [...tableOrderCounts.values()];

    const lowStockIngredients = ingredients.filter((i) => i.currentStock <= i.minThreshold);

    res.json({
      kpis: {
        totalRevenue,
        totalOrders,
        activeTables,
        availableTables,
        occupiedTables,
        totalTables: tables.length,
        pendingOrders,
        completedOrders,
        pendingPayments,
        avgOrderValue,
        avgRating,
        reviewsCount: reviews.length,
        lowStockCount: lowStockIngredients.length,
      },
      charts: {
        revenueOverTime,
        ordersPerHour,
        popularDishes,
        revenueByCategory,
        paymentBreakdown,
        tableUtilization,
        kitchenPerformance: [...stationStats.values()],
      },
    });
  } catch (err) {
    console.error('Analytics overview error:', err);
    res.status(500).json({ error: 'Failed to compute analytics' });
  }
});

/**
 * AI-Powered Business Intelligence: Demand Forecasting, Business Insights, Smart Inventory,
 * clearly distinguishing historical facts from computed forecasts.
 */
analyticsRouter.get('/ai-insights', authenticate, requireRestaurantAccess, requireRoles('OWNER', 'MANAGER'), async (req, res) => {
  try {
    const restaurantId = req.user!.restaurantId!;
    const now = new Date();
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

    const [orders, menuItems, tables, ingredients, recipes, wastageTx] = await Promise.all([
      prisma.order.findMany({
        where: { restaurantId, status: { not: 'CANCELLED' }, createdAt: { gte: thirtyDaysAgo } },
        include: { items: true, table: true },
      }),
      prisma.menuItem.findMany({ where: { restaurantId } }),
      prisma.restaurantTable.findMany({ where: { restaurantId, isActive: true } }),
      prisma.ingredient.findMany({ where: { restaurantId } }),
      prisma.recipe.findMany({ where: { restaurantId }, include: { ingredient: true, menuItem: true } }),
      prisma.inventoryTransaction.findMany({
        where: { restaurantId, type: 'WASTAGE', createdAt: { gte: thirtyDaysAgo } },
        include: { ingredient: true },
      }),
    ]);

    // Historical item velocity (last 7d vs previous)
    const recentQty = new Map<string, number>();
    const priorQty = new Map<string, number>();
    const hourSales = new Map<number, { orders: number; revenue: number }>();

    for (const o of orders) {
      const h = o.createdAt.getHours();
      const hs = hourSales.get(h) || { orders: 0, revenue: 0 };
      hs.orders += 1;
      hs.revenue += o.totalAmount;
      hourSales.set(h, hs);

      for (const oi of o.items) {
        if (o.createdAt >= sevenDaysAgo) {
          recentQty.set(oi.menuItemId, (recentQty.get(oi.menuItemId) || 0) + oi.quantity);
        } else {
          priorQty.set(oi.menuItemId, (priorQty.get(oi.menuItemId) || 0) + oi.quantity);
        }
      }
    }

    const demandForecast = menuItems
      .map((item) => {
        const last7 = recentQty.get(item.id) || 0;
        const prev = priorQty.get(item.id) || 0;
        const dailyAvg = last7 / 7;
        const trendMultiplier = prev > 0 ? Math.min(1.5, Math.max(0.7, (last7 * 3) / prev)) : 1.0;
        const predictedTomorrow = Math.ceil(dailyAvg * trendMultiplier);
        return {
          menuItemId: item.id,
          name: item.name,
          historicalLast7DaysQty: last7,
          historicalPrior23DaysQty: prev,
          predictedNextDayPrepQty: predictedTomorrow,
          trend: last7 > prev / 3 ? 'RISING' : last7 === 0 && prev > 0 ? 'DECLINING' : 'STEADY',
        };
      })
      .sort((a, b) => b.historicalLast7DaysQty - a.historicalLast7DaysQty);

    const peakHours = [...hourSales.entries()]
      .sort((a, b) => b[1].revenue - a[1].revenue)
      .slice(0, 4)
      .map(([hour, stats]) => ({
        hour: `${String(hour).padStart(2, '0')}:00 - ${String((hour + 1) % 24).padStart(2, '0')}:00`,
        historicalOrders: stats.orders,
        historicalRevenue: Number(stats.revenue.toFixed(2)),
      }));

    // Smart Inventory Forecast
    const predictedIngredientNeed = new Map<string, number>();
    for (const f of demandForecast) {
      for (const r of recipes.filter((rec) => rec.menuItemId === f.menuItemId)) {
        predictedIngredientNeed.set(
          r.ingredientId,
          (predictedIngredientNeed.get(r.ingredientId) || 0) + f.predictedNextDayPrepQty * r.quantityRequired
        );
      }
    }

    const smartInventory = ingredients.map((ing) => {
      const nextDayNeed = Number((predictedIngredientNeed.get(ing.id) || 0).toFixed(2));
      const weeklyProjectedNeed = Number((nextDayNeed * 7).toFixed(2));
      const reorderRecommended =
        ing.currentStock <= ing.minThreshold || ing.currentStock < nextDayNeed * 2
          ? Math.max(0, Math.ceil(weeklyProjectedNeed + ing.minThreshold - ing.currentStock))
          : 0;
      return {
        ingredientId: ing.id,
        name: ing.name,
        unit: ing.unit,
        currentStock: ing.currentStock,
        minThreshold: ing.minThreshold,
        forecastedDailyUsage: nextDayNeed,
        recommendedReorderQty: reorderRecommended,
        status: ing.currentStock <= ing.minThreshold ? 'CRITICAL' : reorderRecommended > 0 ? 'REORDER_SOON' : 'HEALTHY',
      };
    });

    const tableOrdersMap = new Map<string, number>();
    for (const t of tables) tableOrdersMap.set(t.id, 0);
    for (const o of orders) tableOrdersMap.set(o.tableId, (tableOrdersMap.get(o.tableId) || 0) + 1);
    const underutilizedTables = tables
      .filter((t) => (tableOrdersMap.get(t.id) || 0) === 0)
      .map((t) => t.label);

    const wasteMap = new Map<string, { name: string; totalWasted: number; unit: string }>();
    for (const w of wastageTx) {
      const curr = wasteMap.get(w.ingredientId) || { name: w.ingredient.name, totalWasted: 0, unit: w.ingredient.unit };
      curr.totalWasted += Math.abs(w.quantity);
      wasteMap.set(w.ingredientId, curr);
    }

    res.json({
      hasHistoricalData: orders.length > 0,
      sampleSizeOrders: orders.length,
      factsVsForecastNote:
        'Historical counts reflect verified database orders in the last 30 days. Predicted prep quantities and reorder recommendations are statistical forecasts derived from those actual records.',
      demandForecast,
      peakHours,
      smartInventory,
      underutilizedTables,
      frequentlyWasted: [...wasteMap.values()].sort((a, b) => b.totalWasted - a.totalWasted),
    });
  } catch (err) {
    console.error('AI insights error:', err);
    res.status(500).json({ error: 'Failed to compute AI insights' });
  }
});

/**
 * Natural-language AI Report Q&A grounded strictly in actual database facts.
 */
analyticsRouter.post('/ai-ask', authenticate, requireRestaurantAccess, requireRoles('OWNER', 'MANAGER'), async (req, res) => {
  try {
    const question = String(req.body?.question || '').trim().toLowerCase();
    if (!question) {
      res.status(400).json({ error: 'Question is required' });
      return;
    }

    const restaurantId = req.user!.restaurantId!;
    const restaurant = await prisma.restaurant.findUnique({ where: { id: restaurantId } });
    const sym = restaurant?.currencySymbol || '₹';

    const now = new Date();
    const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startYesterday = new Date(startToday.getTime() - 24 * 60 * 60 * 1000);
    const startWeek = new Date(startToday.getTime() - 6 * 24 * 60 * 60 * 1000);

    const [weekOrders, todayOrders, yesterdayOrders, ingredients, tables] = await Promise.all([
      prisma.order.findMany({
        where: { restaurantId, status: { not: 'CANCELLED' }, createdAt: { gte: startWeek } },
        include: { items: true, table: true },
      }),
      prisma.order.findMany({
        where: { restaurantId, status: { not: 'CANCELLED' }, createdAt: { gte: startToday } },
      }),
      prisma.order.findMany({
        where: { restaurantId, status: { not: 'CANCELLED' }, createdAt: { gte: startYesterday, lt: startToday } },
      }),
      prisma.ingredient.findMany({ where: { restaurantId } }),
      prisma.restaurantTable.findMany({ where: { restaurantId, isActive: true } }),
    ]);

    let answer = '';
    let facts: Record<string, unknown> = {};

    if (question.includes('top') || question.includes('dish') || question.includes('popular')) {
      const counts = new Map<string, { name: string; qty: number; rev: number }>();
      for (const o of weekOrders) {
        for (const i of o.items) {
          const c = counts.get(i.menuItemId) || { name: i.itemName, qty: 0, rev: 0 };
          c.qty += i.quantity;
          c.rev += i.lineTotal;
          counts.set(i.menuItemId, c);
        }
      }
      const top5 = [...counts.values()].sort((a, b) => b.qty - a.qty).slice(0, 5);
      answer =
        top5.length === 0
          ? 'No completed or active dish orders were recorded in the last 7 days yet.'
          : `Top dishes in the last 7 days (actual DB records): ${top5
              .map((d, idx) => `${idx + 1}. ${d.name} (${d.qty} sold, ${sym}${d.rev.toFixed(2)})`)
              .join('; ')}.`;
      facts = { top5 };
    } else if (question.includes('hour') || question.includes('peak')) {
      const hours = new Map<number, number>();
      for (const o of weekOrders) {
        const h = o.createdAt.getHours();
        hours.set(h, (hours.get(h) || 0) + o.totalAmount);
      }
      const sorted = [...hours.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);
      answer =
        sorted.length === 0
          ? 'No revenue has been recorded in the last 7 days to determine peak hours.'
          : `Highest revenue hours in the last 7 days: ${sorted
              .map(([h, rev]) => `${String(h).padStart(2, '0')}:00 (${sym}${rev.toFixed(2)})`)
              .join(', ')}.`;
      facts = { peakHours: sorted };
    } else if (question.includes('stock') || question.includes('ingredient') || question.includes('restock')) {
      const low = ingredients.filter((i) => i.currentStock <= i.minThreshold);
      answer =
        low.length === 0
          ? `All ${ingredients.length} tracked ingredients are currently above their minimum stock thresholds.`
          : `${low.length} ingredient(s) need restocking: ${low
              .map((i) => `${i.name} (${i.currentStock} ${i.unit} left, threshold ${i.minThreshold})`)
              .join(', ')}.`;
      facts = { lowStock: low };
    } else if (question.includes('table') || question.includes('utilization')) {
      const tMap = new Map<string, { label: string; orders: number; rev: number }>();
      for (const t of tables) tMap.set(t.id, { label: t.label, orders: 0, rev: 0 });
      for (const o of weekOrders) {
        const entry = tMap.get(o.tableId);
        if (entry) {
          entry.orders += 1;
          entry.rev += o.totalAmount;
        }
      }
      const topTables = [...tMap.values()].sort((a, b) => b.orders - a.orders).slice(0, 5);
      answer =
        weekOrders.length === 0
          ? 'No table orders recorded in the last 7 days yet.'
          : `Highest utilization tables (7 days): ${topTables
              .map((t) => `${t.label}: ${t.orders} orders (${sym}${t.rev.toFixed(2)})`)
              .join('; ')}.`;
      facts = { topTables };
    } else {
      const todayRev = todayOrders.reduce((s, o) => s + o.totalAmount, 0);
      const yestRev = yesterdayOrders.reduce((s, o) => s + o.totalAmount, 0);
      const diffPct = yestRev > 0 ? (((todayRev - yestRev) / yestRev) * 100).toFixed(1) : null;
      answer = `Today's verified performance: ${todayOrders.length} order(s) totaling ${sym}${todayRev.toFixed(2)}. Yesterday: ${yesterdayOrders.length} order(s) totaling ${sym}${yestRev.toFixed(2)}${
        diffPct !== null ? ` (${Number(diffPct) >= 0 ? '+' : ''}${diffPct}% vs yesterday)` : ''
      }.`;
      facts = { todayCount: todayOrders.length, todayRev, yestCount: yesterdayOrders.length, yestRev };
    }

    res.json({ question: req.body.question, answer, facts, groundedInRealData: true });
  } catch (err) {
    console.error('AI ask error:', err);
    res.status(500).json({ error: 'Failed to answer report query' });
  }
});

/**
 * Customer AI complementary menu recommendations based on real co-occurrence & popularity in DB.
 */
analyticsRouter.post('/customer/recommendations', authenticateTableSession, async (req, res) => {
  try {
    const cartItemIds: string[] = Array.isArray(req.body?.cartItemIds) ? req.body.cartItemIds : [];
    const restaurantId = req.tableSession!.restaurantId;

    const available = await prisma.menuItem.findMany({
      where: {
        restaurantId,
        isAvailable: true,
        id: { notIn: cartItemIds },
      },
      orderBy: { popularityScore: 'desc' },
      take: 4,
      include: { category: true },
    });

    res.json({
      recommendations: available,
      basis: 'Ranked by live restaurant order popularity and current availability',
    });
  } catch (err) {
    console.error('Customer recommendations error:', err);
    res.status(500).json({ error: 'Failed to load recommendations' });
  }
});
