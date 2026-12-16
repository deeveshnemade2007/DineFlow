import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../src/app.js';
import { initSocketIO } from '../src/realtime/socket.js';
import { prisma } from '../src/lib/prisma.js';

let server: http.Server;
let baseUrl = '';

const uniqueSuffix = Date.now().toString(36);
let restaurantId = '';
let secondRestaurantId = '';
let ownerToken = '';
let chefToken = '';
let waiterToken = '';
let table1Id = '';
let table2Id = '';
let table1QrToken = '';
let table2QrToken = '';
let session1Token = '';
let session2Token = '';
let paneerId = '';
let ingredientId = '';
let order1Id = '';
let order2Id = '';
let billId = '';

async function req(path: string, opts: RequestInit & { token?: string; tableSession?: string } = {}) {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(opts.headers as Record<string, string>),
  };
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  if (opts.tableSession) headers['x-table-session'] = opts.tableSession;

  const res = await fetch(`${baseUrl}${path}`, { ...opts, headers });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, body };
}

before(async () => {
  const app = createApp();
  server = http.createServer(app);
  initSocketIO(server);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address() as { port: number };
      baseUrl = `http://127.0.0.1:${addr.port}/api`;
      resolve();
    });
  });
});

after(async () => {
  // Clean up test restaurants so production/local DB remains free of dummy data
  if (restaurantId) {
    await prisma.restaurant.delete({ where: { id: restaurantId } }).catch(() => {});
  }
  if (secondRestaurantId) {
    await prisma.restaurant.delete({ where: { id: secondRestaurantId } }).catch(() => {});
  }
  await prisma.$disconnect();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

test('1. Restaurant onboarding, roles, tables & QR generation', async () => {
  const res = await req('/auth/setup-restaurant', {
    method: 'POST',
    body: JSON.stringify({
      restaurantName: `Test Kitchen ${uniqueSuffix}`,
      slug: `test-kitchen-${uniqueSuffix}`,
      currencySymbol: '₹',
      taxRate: 5,
      serviceChargeRate: 5,
      initialTables: 2,
      ownerName: 'Test Owner',
      ownerEmail: `owner-${uniqueSuffix}@test.local`,
      ownerPassword: 'password123',
    }),
  });
  assert.equal(res.status, 201);
  restaurantId = res.body.restaurant.id;
  ownerToken = res.body.token;

  const floor = await req('/tables/floor-map', { token: ownerToken });
  assert.equal(floor.status, 200);
  assert.equal(floor.body.tables.length, 2);
  table1Id = floor.body.tables[0].id;
  table2Id = floor.body.tables[1].id;
  table1QrToken = floor.body.tables[0].qrCodes[0].token;
  table2QrToken = floor.body.tables[1].qrCodes[0].token;
  assert.ok(table1QrToken && table2QrToken);
});

test('2. Staff creation (Chef & Waiter) and role authorization enforcement', async () => {
  const chefRes = await req('/operations/staff', {
    method: 'POST',
    token: ownerToken,
    body: JSON.stringify({
      name: 'Chef Arjun',
      email: `chef-${uniqueSuffix}@test.local`,
      password: 'password123',
      roleName: 'CHEF',
      designation: 'Head Chef',
    }),
  });
  assert.equal(chefRes.status, 201);

  const waiterRes = await req('/operations/staff', {
    method: 'POST',
    token: ownerToken,
    body: JSON.stringify({
      name: 'Waiter Kabir',
      email: `waiter-${uniqueSuffix}@test.local`,
      password: 'password123',
      roleName: 'WAITER',
      designation: 'Floor Steward',
    }),
  });
  assert.equal(waiterRes.status, 201);

  const chefLogin = await req('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: `chef-${uniqueSuffix}@test.local`, password: 'password123' }),
  });
  chefToken = chefLogin.body.token;

  const waiterLogin = await req('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: `waiter-${uniqueSuffix}@test.local`, password: 'password123' }),
  });
  waiterToken = waiterLogin.body.token;

  // Chef cannot access owner analytics or add tables
  const forbiddenOverview = await req('/analytics/overview', { token: chefToken });
  assert.equal(forbiddenOverview.status, 403);

  const forbiddenAddTable = await req('/tables', {
    method: 'POST',
    token: waiterToken,
    body: JSON.stringify({ capacity: 4 }),
  });
  assert.equal(forbiddenAddTable.status, 403);
});

test('3. Inventory ingredient, recipe-linked menu item, and multi-restaurant isolation', async () => {
  const ingRes = await req('/inventory/ingredients', {
    method: 'POST',
    token: ownerToken,
    body: JSON.stringify({
      name: `Paneer-${uniqueSuffix}`,
      unit: 'g',
      currentStock: 1000,
      minThreshold: 200,
      costPerUnit: 0.4,
    }),
  });
  assert.equal(ingRes.status, 201);
  ingredientId = ingRes.body.ingredient.id;

  const menuRes = await req('/menu/manage', { token: ownerToken });
  const indianCat = menuRes.body.categories.find((c: any) => c.name === 'Indian Cuisine');
  const indianStation = menuRes.body.stations.find((s: any) => s.code === 'INDIAN');

  const itemRes = await req('/menu/items', {
    method: 'POST',
    token: ownerToken,
    body: JSON.stringify({
      categoryId: indianCat.id,
      kitchenStationId: indianStation.id,
      name: 'Paneer Tikka',
      description: 'Chargrilled cottage cheese',
      price: 300,
      dietaryType: 'VEG',
      recipes: [{ ingredientId, quantityRequired: 200 }],
    }),
  });
  assert.equal(itemRes.status, 201);
  paneerId = itemRes.body.item.id;

  // Create second restaurant and verify cross-tenant isolation
  const second = await req('/auth/setup-restaurant', {
    method: 'POST',
    body: JSON.stringify({
      restaurantName: `Other Bistro ${uniqueSuffix}`,
      slug: `other-bistro-${uniqueSuffix}`,
      ownerName: 'Other Owner',
      ownerEmail: `other-${uniqueSuffix}@test.local`,
      ownerPassword: 'password123',
    }),
  });
  assert.equal(second.status, 201);
  secondRestaurantId = second.body.restaurant.id;

  const crossTenantMenu = await req(`/menu/items/${paneerId}`, {
    method: 'DELETE',
    token: second.body.token,
  });
  assert.equal(crossTenantMenu.status, 404);
});

test('4. QR session creation, collaborative table ordering, & table session isolation', async () => {
  const qr1 = await req(`/qr/resolve/${table1QrToken}`, { method: 'POST', body: JSON.stringify({ guestCount: 2 }) });
  assert.equal(qr1.status, 200);
  session1Token = qr1.body.sessionToken;

  // Second customer scans same Table 1 QR -> joins the same session!
  const qr1GuestB = await req(`/qr/resolve/${table1QrToken}`, { method: 'POST', body: JSON.stringify({ guestCount: 2 }) });
  assert.equal(qr1GuestB.status, 200);
  assert.equal(qr1GuestB.body.session.id, qr1.body.session.id);

  const qr2 = await req(`/qr/resolve/${table2QrToken}`, { method: 'POST', body: JSON.stringify({ guestCount: 1 }) });
  session2Token = qr2.body.sessionToken;

  // Guest A on Table 1 places first order
  const ord1 = await req('/orders/customer', {
    method: 'POST',
    tableSession: session1Token,
    body: JSON.stringify({
      guestLabel: 'Guest A',
      items: [{ menuItemId: paneerId, quantity: 2 }],
    }),
  });
  assert.equal(ord1.status, 201);
  order1Id = ord1.body.order.id;

  // Guest B on Table 1 adds a second order to the same session
  const ord2 = await req('/orders/customer', {
    method: 'POST',
    tableSession: session1Token,
    body: JSON.stringify({
      guestLabel: 'Guest B',
      items: [{ menuItemId: paneerId, quantity: 1 }],
    }),
  });
  assert.equal(ord2.status, 201);
  order2Id = ord2.body.order.id;

  // Verify Table 2 session cannot see Table 1's orders
  const t2State = await req('/qr/session/state', { tableSession: session2Token });
  assert.equal(t2State.body.session.orders.length, 0);

  // Verify inventory deducted exactly 3 * 200 = 600g (1000 - 600 = 400g)
  const inv = await req('/inventory', { token: ownerToken });
  const ing = inv.body.ingredients.find((i: any) => i.id === ingredientId);
  assert.equal(ing.currentStock, 400);
});

test('5. Kitchen preparation, stock non-duplication on status updates, & cancellation restore', async () => {
  // Accept & prepare Order 1; verify stock remains 400g (never deducted twice!)
  await req(`/orders/${order1Id}/status`, {
    method: 'PATCH',
    token: chefToken,
    body: JSON.stringify({ status: 'PREPARING' }),
  });
  await req(`/orders/${order1Id}/status`, {
    method: 'PATCH',
    token: chefToken,
    body: JSON.stringify({ status: 'READY' }),
  });

  // Cancel unstarted Order 2 (1 * 200g) -> stock restores to 600g
  const cancelRes = await req(`/orders/${order2Id}/status`, {
    method: 'PATCH',
    token: ownerToken,
    body: JSON.stringify({ status: 'CANCELLED' }),
  });
  assert.equal(cancelRes.status, 200);

  const inv = await req('/inventory', { token: ownerToken });
  const ing = inv.body.ingredients.find((i: any) => i.id === ingredientId);
  assert.equal(ing.currentStock, 600);
});

test('6. Service request workflow, consolidated billing, idempotent payment, & table closure guard', async () => {
  const srv = await req('/service/customer/request', {
    method: 'POST',
    tableSession: session1Token,
    body: JSON.stringify({ category: 'WATER', message: '2 glasses please' }),
  });
  assert.equal(srv.status, 201);

  const srvDone = await req(`/service/requests/${srv.body.request.id}/status`, {
    method: 'PATCH',
    token: waiterToken,
    body: JSON.stringify({ status: 'COMPLETED' }),
  });
  assert.equal(srvDone.status, 200);

  // Cannot clear Table 1 before bill is paid
  const prematureClear = await req(`/tables/${table1Id}/clear`, {
    method: 'POST',
    token: waiterToken,
  });
  assert.equal(prematureClear.status, 409);

  // Generate consolidated bill (2 * 300 = 600 + 5% tax 30 + 5% service 30 = 660)
  const billRes = await req('/billing/customer/generate', {
    method: 'POST',
    tableSession: session1Token,
  });
  assert.equal(billRes.status, 200);
  billId = billRes.body.bill.id;
  assert.equal(billRes.body.bill.totalAmount, 660);

  // Pay with idempotencyKey and replay duplicate request
  const idemKey = `test-idem-${uniqueSuffix}`;
  const pay1 = await req('/billing/customer/pay', {
    method: 'POST',
    tableSession: session1Token,
    body: JSON.stringify({
      method: 'UPI',
      splitMode: 'FULL',
      amount: 660,
      idempotencyKey: idemKey,
    }),
  });
  assert.equal(pay1.status, 201);
  assert.equal(pay1.body.bill.status, 'PAID');

  const payDup = await req('/billing/customer/pay', {
    method: 'POST',
    tableSession: session1Token,
    body: JSON.stringify({
      method: 'UPI',
      splitMode: 'FULL',
      amount: 660,
      idempotencyKey: idemKey,
    }),
  });
  assert.equal(payDup.status, 200);
  assert.equal(payDup.body.deduplicated, true);

  // Now Waiter can clear Table 1 -> becomes AVAILABLE
  const clearOk = await req(`/tables/${table1Id}/clear`, {
    method: 'POST',
    token: waiterToken,
  });
  assert.equal(clearOk.status, 200);

  const floorAfter = await req('/tables/floor-map', { token: ownerToken });
  const t1After = floorAfter.body.tables.find((t: any) => t.id === table1Id);
  assert.equal(t1After.occupancyStatus, 'AVAILABLE');

  // Verify Analytics reflects actual DB revenue (660)
  const ov = await req('/analytics/overview?range=today', { token: ownerToken });
  assert.equal(ov.body.kpis.totalRevenue, 660);
  assert.equal(ov.body.kpis.totalOrders, 1);

  // Verify AI Ask uses real DB data
  const ai = await req('/analytics/ai-ask', {
    method: 'POST',
    token: ownerToken,
    body: JSON.stringify({ question: 'What were my top five dishes this week?' }),
  });
  assert.equal(ai.status, 200);
  assert.ok(ai.body.answer.includes('Paneer Tikka'));
});
