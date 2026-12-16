<div align="center">

# ✦ DINEFLOW ✦
### **One Platform. Every Table. Complete Control.**

*AI-Powered Restaurant Management & Smart Dining Ecosystem*

[![Node.js](https://img.shields.io/badge/Node.js-v24-22D3EE?style=for-the-badge&logo=node.js&logoColor=0F172A)](https://nodejs.org/)
[![React](https://img.shields.io/badge/React-19-7C3AED?style=for-the-badge&logo=react&logoColor=EDE9FE)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-A78BFA?style=for-the-badge&logo=typescript&logoColor=0F172A)](https://www.typescriptlang.org/)
[![Prisma](https://img.shields.io/badge/Prisma-ORM-0F172A?style=for-the-badge&logo=prisma&logoColor=22D3EE)](https://www.prisma.io/)
[![Three.js](https://img.shields.io/badge/Three.js-WebGL_3D-7C3AED?style=for-the-badge&logo=threedotjs&logoColor=EDE9FE)](https://threejs.org/)
[![Socket.IO](https://img.shields.io/badge/Socket.IO-Realtime-22D3EE?style=for-the-badge&logo=socket.io&logoColor=0F172A)](https://socket.io/)

</div>

---

> **DineFlow** is a full-stack, real-time restaurant operating system that connects **Customers**, **Waiters**, **Chefs**, **Restaurant Managers**, **Owners**, and **Super Admins** through a single synchronized database. Every table scan, dish ticket, inventory deduction, service message, split payment, and AI forecast runs on real persistent records — **zero hardcoded dummy analytics**.

---

## 🧭 Table of Contents

1. [System Architecture](#-system-architecture)
2. [End-to-End Smart Dining Flow](#-end-to-end-smart-dining-flow)
3. [Independent Table State & Floor Map Logic](#-independent-table-state--floor-map-logic)
4. [Multi-Tenant Database Schema (ER Diagram)](#-multi-tenant-database-schema)
5. [Midnight Neon Bento UI & 3D Stack](#-midnight-neon-bento-ui--3d-stack)
6. [Role Portals & Capabilities](#-role-portals--capabilities)
7. [Project Structure](#-project-structure)
8. [Local Setup & Running](#-local-setup--running)
9. [Testing & Verification](#-testing--verification)
10. [Production Deployment](#-production-deployment)

---

## 🏗 System Architecture

Every action across the Customer QR app, Kitchen Display System (KDS), Waiter Desk, and Owner/Manager Command Center flows through an isolated, restaurant-scoped API and broadcasts immediately over Socket.IO rooms.

```mermaid
flowchart LR
    subgraph Clients["Frontend Apps (React 19 + Tailwind v4)"]
        C1["Customer QR App (/dine/:qrToken)"]
        C2["Chef KDS (/kitchen)"]
        C3["Waiter Desk (/waiter)"]
        C4["Owner & Manager (/dashboard)"]
        C5["3D Floor & Landing (Three.js + GSAP + Lenis)"]
    end

    subgraph Security["Express Gateway & Guards"]
        M1["Helmet + CORS + Rate Limit"]
        M2["JWT Cookie / Bearer Auth"]
        M3["HMAC QR Token & Session Guard"]
        M4["RBAC & Restaurant Scope"]
    end

    subgraph Core["Backend Services & Realtime"]
        API["REST APIs (/api/*)"]
        IO["Socket.IO Rooms (floor, kitchen, waiters, session)"]
        AI["Analytics & AI Forecast Engine"]
        INV["Recipe Inventory Engine"]
        PAY["Billing, Split Pay & Idempotency"]
    end

    subgraph Storage["Persistence Layer"]
        PRISMA["Prisma ORM"]
        DB[("SQLite (Local) / PostgreSQL (Neon)")]
    end

    C1 & C2 & C3 & C4 & C5 <--> M1
    M1 --> M2 & M3
    M2 & M3 --> M4 --> API
    API --> IO & AI & INV & PAY
    IO -. "Live Events" .-> C1 & C2 & C3 & C4
    AI & INV & PAY --> PRISMA --> DB
```

---

## 🔄 End-to-End Smart Dining Flow

From scanning a table QR code to clearing the table after split payment, every state transition is atomic and synchronized in real time:

```mermaid
sequenceDiagram
    autonumber
    actor Guest as Customer (Table N)
    participant QR as QR & Session API
    participant Order as Order & Inventory Tx
    participant KDS as Chef KDS (5 Stations)
    participant Waiter as Waiter Desk
    participant Bill as Billing & Payment

    Guest->>QR: Scan /dine/:qrToken (POST /api/qr/resolve/:qrToken)
    QR-->>Guest: Verify HMAC signature + issue TableSession cookie/token
    Note over Guest,QR: Multiple guests on the same table join the same TableSession

    Guest->>Order: Place Order (POST /api/orders/customer)
    Order->>Order: Lookup authoritative DB prices, apply coupon, calculate GST/service
    Order->>Order: Deduct Recipe ingredients once (stockDeducted = true)
    Order-->>KDS: Socket.IO "order:created" routed by Kitchen Station
    Order-->>Guest: Order #ORD-XXXXXX confirmed (Status: NEW)

    KDS->>Order: Accept -> Preparing -> Ready (PATCH /api/orders/:id/status)
    Order-->>Guest: Live status toast & tracker update
    Order-->>Waiter: Ready-to-serve alert

    Guest->>Order: Add more items to same TableSession
    Guest->>Waiter: Request Water / Cutlery / Comment Chat
    Waiter->>Guest: Reply & mark service request COMPLETED

    Guest->>Bill: Generate Consolidated Bill (POST /api/billing/customer/generate)
    Guest->>Bill: Split & Pay (FULL / EQUAL / BY_ITEMS / CUSTOM + idempotencyKey)
    Bill-->>Waiter: Bill marked PAID

    Waiter->>QR: Clear Table (POST /api/tables/:id/clear)
    Note over Waiter,QR: Blocked (409) until consolidated bill is PAID
    QR-->>Waiter: Session CLOSED -> Table status becomes AVAILABLE
```

---

## 🗺 Independent Table State & Floor Map Logic

In **DineFlow**, table occupancy, food preparation, service requests, and payment status are tracked as **independent properties** on `tables` (`RestaurantTable`), synchronized via `syncTableDerivedStates()` and rendered on both the **Square-Grid Interactive Map** and the **Three.js 3D Floor View**.

```mermaid
stateDiagram-v2
    direction LR
    [*] --> Available : Table Created / Cleared
    Available --> Reserved : Reservation Confirmed
    Available --> Occupied : Guest Scans Table QR
    Reserved --> Occupied : Guest Seated / QR Scanned

    state Occupied {
        direction TB
        state "Prep Dimension" as Prep {
            NONE --> NEW : Order Placed
            NEW --> PREPARING : Chef Starts Prep
            PREPARING --> READY : Dish Ready
            READY --> SERVED : Waiter Serves
        }
        state "Service Dimension" as Svc {
            S_NONE --> PENDING : Call Waiter / Water / Issue
            PENDING --> IN_PROGRESS : Waiter Accepted
            IN_PROGRESS --> S_NONE : Request Completed
        }
        state "Payment Dimension" as Pay {
            UNBILLED --> BILL_PENDING : Bill Generated
            BILL_PENDING --> PAID : Full / Split Payments Settled
        }
    }

    Occupied --> Available : Waiter Clears Table (Requires PAID)
```

### Floor Map Status Color Priority

| Visual Color | Priority | Trigger Condition | Meaning on Square Grid & 3D Map |
| :--- | :---: | :--- | :--- |
| **Purple** (`#A855F7`) | 1 | `serviceStatus` is `PENDING` or `IN_PROGRESS` | Guest requested assistance / waiter / manager |
| **Blue** (`#3B82F6`) | 2 | `paymentStatus` is `BILL_PENDING` | Consolidated invoice awaiting payment |
| **Yellow** (`#F59E0B`) | 3 | `prepStatus` is `PREPARING` or `NEW` | Kitchen is actively preparing dishes |
| **Red** (`#EF4444`) | 4 | `occupancyStatus` is `OCCUPIED` | Table seated with active `TableSession` |
| **Grey** (`#64748B`) | 5 | `occupancyStatus` is `RESERVED` | Confirmed upcoming reservation |
| **Green** (`#22C55E`) | 6 | `occupancyStatus` is `AVAILABLE` | Cleared and ready for new guests |

---

## 🗄 Multi-Tenant Database Schema

All **34 Prisma models** (`server/prisma/schema.prisma`) are scoped by `restaurantId` to enforce strict multi-restaurant SaaS tenant isolation.

```mermaid
erDiagram
    RESTAURANT ||--o{ USER : employs
    RESTAURANT ||--o{ FLOOR : contains
    RESTAURANT ||--o{ MENU_CATEGORY : organizes
    RESTAURANT ||--o{ KITCHEN_STATION : operates
    RESTAURANT ||--o{ INGREDIENT : tracks

    FLOOR ||--o{ RESTAURANT_SECTION : divides
    FLOOR ||--o{ RESTAURANT_TABLE : places
    RESTAURANT_TABLE ||--o{ TABLE_QR_CODE : secures
    RESTAURANT_TABLE ||--o{ TABLE_SESSION : hosts
    RESTAURANT_TABLE ||--o{ RESERVATION : books

    TABLE_SESSION ||--o{ ORDER : aggregates
    TABLE_SESSION ||--o{ SERVICE_REQUEST : logs
    TABLE_SESSION ||--o{ SERVICE_MESSAGE : chats
    TABLE_SESSION ||--o{ BILL : settles

    MENU_CATEGORY ||--o{ MENU_ITEM : groups
    KITCHEN_STATION ||--o{ MENU_ITEM : prepares
    MENU_ITEM ||--o{ MENU_CUSTOMIZATION : offers
    MENU_ITEM ||--o{ RECIPE : requires
    INGREDIENT ||--o{ RECIPE : supplies

    ORDER ||--o{ ORDER_ITEM : includes
    BILL ||--o{ BILL_ITEM : itemizes
    BILL ||--o{ PAYMENT : receives
    PAYMENT ||--o{ REFUND : reverses
```

---

## 🎨 Midnight Neon Bento UI & 3D Stack

| Layer | Design Choice | Implementation |
| :--- | :--- | :--- |
| **Theme Palette** | Midnight Neon Bento (with Dark/Light toggle) | `#0F172A` Primary · `#7C3AED` Secondary · `#22D3EE` Accent · `#A78BFA` Tertiary · `#EDE9FE` Light Surface |
| **Typography** | Architectural Headings + Crisp UI + Tabular Numbers | **Syne** (Display) · **Space Grotesk** (Subheadings) · **Plus Jakarta Sans** (Body) · **JetBrains Mono** (Prices, Timers, Codes) |
| **3D Scenes** | Interactive WebGL Bistro & Live 3D Floor | `ThreeHeroScene.tsx` (orbiting tables, QR beacons, neon particles) & `ThreeFloorMap.tsx` (raycast clickable live tables) |
| **Motion** | Smooth Scrolling & Choreographed Reveals | **Lenis** synced with **GSAP + ScrollTrigger** on `LandingPage.tsx` |
| **Charts** | Real-Time Database Visualizations | **Recharts** (`AreaChart`, `BarChart`, `PieChart`) fed strictly from `/api/analytics/overview` |

---

## 👥 Role Portals & Capabilities

| Role | Route | Core Capabilities |
| :--- | :--- | :--- |
| **Customer** | `/dine/:qrToken` | Scan QR (no login required), search/filter menu, customize dishes, add more items to session, live tracker, request services, comment chat, feedback, split & pay bill |
| **Chef** | `/kitchen` | 5-station KDS (`Indian`, `Chinese`, `Continental`, `Beverage`, `Dessert`), live timers, delayed order flags, item & order status updates, report unavailable dishes |
| **Waiter** | `/waiter` | Assigned/active tables, accept & complete service requests, reply to table guest chat, serve ready orders, enforce paid bill before table clearance |
| **Manager & Owner** | `/dashboard` | 16-module command center: Overview, Live Floor Map (2D + 3D), Orders, Kitchen, Editable Menu Card, Tables & QR Generator, Reservations, Staff & Attendance, Recipe Inventory, Billing, Loyalty, Feedback, Coupons, AI Forecast & Q&A, Expenses & P&L, Settings & Logo Upload |
| **Super Admin** | `/admin` | Multi-restaurant SaaS overview, subscription tiers (`STARTER`, `PRO`, `ENTERPRISE`), active/suspended tenant toggles |

---

## 📁 Project Structure

```text
DineFlow/
├── README.md
├── package.json                       # Monorepo scripts (build, dev, test, prisma)
├── docs/
│   ├── API.md                         # REST API endpoint specification
│   └── ARCHITECTURE.md                # Security, multi-tenancy, and socket topology
├── server/
│   ├── .env.example                   # Environment template
│   ├── prisma/
│   │   ├── schema.prisma              # SQLite schema (34 models)
│   │   └── schema.postgresql.prisma   # Neon / PostgreSQL production header
│   ├── src/
│   │   ├── app.ts                     # Express app, Helmet, CORS, rate limit, routes
│   │   ├── index.ts                   # HTTP + Socket.IO server entrypoint
│   │   ├── config/env.ts              # Environment configuration
│   │   ├── lib/
│   │   │   ├── audit.ts               # Audit logging & real-time notifications
│   │   │   ├── prisma.ts              # PrismaClient singleton
│   │   │   ├── security.ts            # HMAC QR signing & verification
│   │   │   └── tableState.ts          # Independent 4-axis table state sync
│   │   ├── middleware/auth.ts         # JWT cookie/Bearer, RBAC, QR session guard
│   │   ├── realtime/socket.ts         # Socket.IO room orchestration
│   │   └── routes/
│   │       ├── auth.ts                # Restaurant setup, login, super-admin bootstrap
│   │       ├── qr.ts                  # QR resolution & isolated TableSession hydration
│   │       ├── tables.ts              # Floor map, drag/drop, QR PNG/SVG, table clear
│   │       ├── menu.ts                # Editable menu items, categories, customizations
│   │       ├── orders.ts              # Customer orders, KDS routing, recipe stock sync
│   │       ├── service.ts             # Service requests, table chat, customer reviews
│   │       ├── billing.ts             # Consolidated bills, split pay, Razorpay webhook
│   │       ├── inventory.ts           # Ingredients, suppliers, purchase/wastage logs
│   │       ├── operations.ts          # Reservations, staff, coupons, expenses, settings, SaaS
│   │       └── analytics.ts           # Real DB KPIs, AI demand forecast & Q&A engine
│   └── tests/
│       └── api.test.ts                # 6-suite end-to-end API integration test suite
└── client/
    ├── index.html                     # Google Fonts (Syne, Space Grotesk, Jakarta, JetBrains)
    ├── vite.config.ts                 # Vite + Tailwind v4 + /api & /socket.io proxy
    └── src/
        ├── index.css                  # Midnight Neon Bento variables & glassmorphism
        ├── context/AuthContext.tsx     # Auth state, dark/light theme, Socket.IO staff join
        ├── lib/                       # API fetch wrapper & Socket.IO singleton
        ├── components/
        │   ├── DineFlowLogo.tsx       # Custom Midnight Neon SVG emblem + custom logo support
        │   ├── Navbar.tsx             # Role-aware sticky glass navigation bar
        │   ├── ThreeHeroScene.tsx     # Interactive Three.js WebGL bistro hero
        │   ├── ThreeFloorMap.tsx      # Interactive Three.js 3D live table floor view
        │   ├── InteractiveFloorMap.tsx# Square-grid drag-and-drop floor planner & inspector
        │   └── OwnerModulesPanel.tsx  # Reservations, Staff, Inventory, AI, Expenses, Settings
        └── pages/
            ├── LandingPage.tsx        # Three.js + Lenis + GSAP ScrollTrigger showcase
            ├── AuthPage.tsx           # Staff login, Create Restaurant wizard, Super Admin
            ├── ScanPage.tsx           # QR token / URL launcher
            ├── CustomerMenuPage.tsx   # Mobile-first QR menu, live orders, chat, split pay
            ├── KitchenDashboardPage.tsx # Multi-station Chef KDS
            ├── WaiterDashboardPage.tsx  # Service requests, chat replies, table clearance
            ├── OwnerDashboardPage.tsx   # 16-module Owner & Manager Command Center
            ├── ReservationPage.tsx      # Public overlap-guarded table booking portal
            └── SuperAdminPage.tsx       # Multi-restaurant SaaS control panel
```

---

## ⚡ Local Setup & Running

### 1. Install Dependencies

```bash
cd server && npm install
cd ../client && npm install
```

### 2. Configure Environment

Copy `server/.env.example` to `server/.env` (pre-configured for local SQLite development; leave `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` blank for labeled Sandbox verification mode).

### 3. Initialize Database

```bash
cd server
npx prisma generate
npx prisma db push
```

### 4. Start Development Servers

```bash
# Terminal 1 — Backend API & Socket.IO (http://localhost:4000)
cd server && npm run dev

# Terminal 2 — Frontend Vite App (http://localhost:5173)
cd client && npm run dev
```

### 5. First-Time Restaurant Onboarding

1. Open `http://localhost:5173/auth` and select **Create Restaurant**.
2. Enter your restaurant name, slug, currency, GST/tax rate, service charge %, and initial table count.
3. Add menu items with costs & kitchen stations under **Menu Management**.
4. Open **Tables & QR Codes** to download or launch any table's unique `/dine/:qrToken` QR menu!

---

## 🧪 Testing & Verification

Run the automated end-to-end backend integration tests (using `node:test`, cleaning up test records after completion):

```bash
cd server && npm test
```

Run the full production TypeScript & Vite build for both server and client:

```bash
npm run build
```

---

## 🚀 Production Deployment (Vercel + Render + Neon)

1. **Database (Neon PostgreSQL)**: Copy the PostgreSQL datasource header from `server/prisma/schema.postgresql.prisma` into `server/prisma/schema.prisma`, configure `DATABASE_URL`, and run `npx prisma migrate deploy`.
2. **Backend (Render)**: Root directory `server`, build command `npm install && npx prisma generate && npm run build`, start command `npm start`, with `CLIENT_ORIGIN` set to your frontend URL.
3. **Frontend (Vercel)**: Root directory `client`, build command `npm run build`, output directory `dist`, routing `/api/*` and `/socket.io/*` to your Render service.

---

<div align="center">

**DINEFLOW** — *One Platform. Every Table. Complete Control.*

</div>

## Developer

**Deevesh Nemade**

Electronics and Computer Engineering Student
