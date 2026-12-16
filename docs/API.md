# DineFlow REST API Reference

Base URL: `/api`

## Authentication (`/api/auth`)
- `POST /auth/setup-restaurant` — Initialize new restaurant tenant, owner account, 5 kitchen stations, 9 menu categories, and initial tables + QR codes.
- `POST /auth/login` — Authenticate Owner/Manager/Chef/Waiter/Super Admin; sets HTTP-only cookie & returns Bearer token.
- `POST /auth/super-admin/bootstrap` — One-time Super Admin creation.
- `POST /auth/logout` — Clear auth cookie.
- `GET /auth/me` — Current user & restaurant profile.

## QR & Customer Session (`/api/qr`)
- `POST /qr/resolve/:qrToken` — Verify HMAC QR signature and start/join active `TableSession` (returns `sessionToken` + `restaurant` + `table`).
- `GET /qr/session/state` — Hydrate current table session orders, service requests, messages, bill, and reviews (requires `x-table-session` or session cookie).

## Tables & Floor Map (`/api/tables`) — Owner / Manager / Waiter
- `GET /tables/floor-map` — Full floor plan, sections, live table states, active session totals, and waiters.
- `POST /tables` — Create table + signed QR code.
- `PATCH /tables/:id` — Update grid coordinates (`posX`, `posY`), size (`widthUnits`, `heightUnits`), waiter assignment, capacity, or occupancy.
- `DELETE /tables/:id` — Remove table (blocked if active dining session exists).
- `POST /tables/:id/regenerate-qr` — Rotate QR token version and invalidate previous QR.
- `GET /tables/:id/qr-image` — Return PNG data URL & SVG for table QR.
- `POST /tables/:id/clear` — Close table session & mark table `AVAILABLE` (enforces paid bill).

## Menu Management (`/api/menu`)
- `GET /menu/customer` — Customer QR menu with categories, customizations, and availability.
- `GET /menu/manage` — Staff full menu, customizations, stations, and recipes.
- `POST /menu/items` / `PATCH /menu/items/:id` / `DELETE /menu/items/:id` — Owner & Manager CRUD (Chefs may toggle `isAvailable`).

## Orders & KDS (`/api/orders`)
- `POST /orders/customer` — Place customer order (authoritative server pricing + single-deduction recipe stock).
- `GET /orders` — List orders filtered by status or kitchen station.
- `PATCH /orders/:id/status` — Update order status (`NEW`, `ACCEPTED`, `PREPARING`, `READY`, `SERVED`, `COMPLETED`, `CANCELLED`).
- `PATCH /orders/items/:itemId/status` — Update individual KDS dish status.

## Service & Communication (`/api/service`)
- `POST /service/customer/request` — Submit waiter/water/cutlery/cleaning/bill/manager/food-issue request.
- `POST /service/customer/message` / `POST /service/staff/message` — Real-time table comment thread.
- `POST /service/customer/feedback` — Submit dining rating & review.
- `GET /service/requests` / `PATCH /service/requests/:id/status` — Waiter/Manager request workflow.

## Billing & Payments (`/api/billing`)
- `POST /billing/customer/generate` — Generate/refresh consolidated session bill across all orders.
- `POST /billing/customer/pay` — Split (`FULL`, `EQUAL`, `BY_ITEMS`, `CUSTOM`) & pay (`UPI`, `RAZORPAY`, `CARD`, `CASH`) with idempotency protection.
- `POST /billing/razorpay/webhook` — HMAC-verified Razorpay webhook receiver.
- `GET /billing` / `POST /billing/:billId/refund` — Owner/Manager invoices & refund processing.

## Inventory, Operations & Analytics
- `GET /inventory`, `POST /inventory/ingredients`, `POST /inventory/ingredients/:id/adjust`, `POST /inventory/suppliers`
- `GET /operations/reservations`, `POST /operations/public/:slug/reservations`, `PATCH /operations/reservations/:id`
- `GET /operations/staff`, `POST /operations/staff`, `PATCH /operations/staff/:id/attendance`, `POST /operations/staff/shifts`
- `GET /operations/expenses`, `POST /operations/expenses`, `GET/PATCH /operations/settings`
- `GET /analytics/overview`, `GET /analytics/ai-insights`, `POST /analytics/ai-ask`, `POST /analytics/customer/recommendations`
