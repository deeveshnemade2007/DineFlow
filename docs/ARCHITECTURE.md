# DineFlow Architecture Documentation

## 1. Multi-Restaurant SaaS & Data Isolation
Every domain entity (`Floor`, `RestaurantSection`, `RestaurantTable`, `TableQrCode`, `TableSession`, `MenuCategory`, `MenuItem`, `Ingredient`, `Order`, `Bill`, `Payment`, `ServiceRequest`, `Reservation`, `StaffProfile`, `Expense`, `AuditLog`) includes a mandatory `restaurantId` foreign key.
- Middleware `requireRestaurantAccess` enforces that authenticated staff (`OWNER`, `MANAGER`, `CHEF`, `WAITER`) can only read or mutate records matching `req.user.restaurantId`.
- Only `SUPER_ADMIN` can access `/api/operations/super-admin/*` cross-tenant management routes.

## 2. QR Session & Anti-Tampering Security
- Each table holds an active `TableQrCode` containing a 24-character base64url `token` and an HMAC-SHA256 `signature` over `${restaurantId}:${tableId}:${version}:${token}`.
- Customers never supply `tableId` or `restaurantId` directly; `POST /api/qr/resolve/:qrToken` verifies the HMAC signature and active flag, then issues a signed JWT (`dineflow_table_session`) bound strictly to `(sessionId, tableId, restaurantId)`.
- Regenerating a table's QR code deactivates all prior versions immediately.
- Multiple guests at the same table join the same active `TableSession`, enabling collaborative ordering and consolidated split billing.

## 3. Independent Table State Model
Tables track four orthogonal properties on `RestaurantTable`:
- `occupancyStatus`: `AVAILABLE` | `OCCUPIED` | `RESERVED`
- `prepStatus`: `NONE` | `NEW` | `PREPARING` | `READY` | `SERVED`
- `serviceStatus`: `NONE` | `PENDING` | `IN_PROGRESS`
- `paymentStatus`: `NONE` | `UNBILLED` | `BILL_PENDING` | `PAID`

`syncTableDerivedStates(tableId)` recomputes `prepStatus`, `serviceStatus`, and `paymentStatus` from live orders, service requests, and bills on every mutation and broadcasts `floor:table-updated` over Socket.IO.

## 4. Transactional Order, Inventory & Billing Integrity
- **Pricing**: Customer order endpoints accept only `{ menuItemId, quantity, customizationIds }`. Unit prices, add-on deltas, coupons, GST/tax, and service charges are calculated exclusively on the backend.
- **Inventory**: Inside the order creation `prisma.$transaction`, linked `Recipe` quantities are deducted once (`stockDeducted = true`). If an unstarted order (`NEW` / `ACCEPTED`) is cancelled, `stockRestored = true` guarantees at-most-once restoration.
- **Billing & Idempotency**: Consolidated `Bill` aggregates all non-cancelled orders in a `TableSession`. `Payment` requires a unique `idempotencyKey` to prevent duplicate charges. Tables can only be cleared (`POST /api/tables/:id/clear`) once the consolidated bill is `PAID`.

## 5. Real-Time Socket.IO Topology
- Staff rooms: `restaurant:<id>`, `restaurant:<id>:management`, `restaurant:<id>:kitchen`, `restaurant:<id>:waiters`, `restaurant:<id>:floor`.
- Guest rooms: `session:<sessionId>`, `restaurant:<id>:menu`.
- Events: `order:created`, `order:updated`, `floor:updated`, `floor:table-updated`, `service:created`, `service:updated`, `service:message`, `bill:updated`, `payment:completed`, `menu:updated`, `session:closed`, `notification:new`.
