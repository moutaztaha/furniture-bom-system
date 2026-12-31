# Furniture BOM Management System

A full-stack **Bill of Materials (BOM), Material Requirements Planning (MRP), CNC Optimization, and Purchase Order Management System** built specifically for **cabinet and furniture manufacturing companies**.

Part of a broader effort to connect every stage of the furniture factory — from materials, parametric cabinetry BOMs, and edge banding to cutting optimization, purchasing, scheduling, quality control, and cost variance.

---

## Key Features

### Engineering & Bill of Materials
- **Materials Catalog & Price History** — Manage panels, hardware, edge banding, and accessories with full historical price tracking.
- **BOM Library & Cabinet Models** — Build reusable cabinet/furniture BOMs, hardware assignments, bundles, and assembly instructions.
- **Edge Banding & Offcuts** — Track edge banding rules and reusable board offcuts to reduce waste.
- **CNC Optimization** — Route and optimize cutting lists and panel jobs.

### Planning, Purchasing & Inventory
- **MRP & Requisitions** — Calculate gross/net material requirements from customer orders and create material requisitions.
- **Purchase Orders & Suppliers** — Consolidate multi-order demand into supplier purchase orders and track reorder alerts.
- **Inventory & Bundles** — Stock tracking, reorder thresholds, and bulk operations.
- **Production Scheduling & Work Orders** — Schedule orders across departments and track shop-floor execution.

### Commercial, Finance & Quality
- **Customers, Quotations & Sales Invoices** — End-to-end commercial document flow.
- **Accounting, Cost Centers & Cost Variance** — Compare estimated BOM cost vs. actual production cost.
- **Quality Control & Warranty** — Track inspections and post-delivery warranty cases.
- **Excel/PDF Import & Export** — Import material sheets from Excel and export PDF purchase orders, BOMs, and reports.
- **Bilingual UI (English / Arabic)** — Built-in localization files (`client/src/locales/`).
- **Automated Backups, Audit Logs & Permissions** — Role-based permissions, audit trails, and scheduled backups.

---

## Tech Stack

| Layer | Technology |
|-------|------------|
| **Backend** | Node.js, Express 4, PostgreSQL (`pg`), JWT, Helmet, Rate Limiting, Winston |
| **Frontend** | React 18, Ant Design 6, Chart.js, Recharts, Three.js, React Router |
| **Documents** | ExcelJS, XLSX, jsPDF, PDFKit, Sharp |
| **Testing & CI** | Jest, Supertest, Playwright E2E, ESLint, GitHub Actions |

---

## Prerequisites

- **Node.js** >= 18.x (LTS recommended) and **npm** >= 9.x
- **PostgreSQL** >= 14.x

---

## Installation & Setup

### 1. Clone the repository

```bash
git clone https://github.com/moutaztaha/furniture-bom-system.git
cd furniture-bom-system
```

### 2. Install backend & frontend dependencies

```bash
npm run install-all
```

### 3. Configure environment variables

Copy `.env.example` to `.env` and fill in your PostgreSQL password and JWT secret:

```bash
cp .env.example .env
```

```env
PORT=3001
NODE_ENV=development
JWT_SECRET=change_me_to_a_strong_random_secret
POSTGRES_HOST=localhost
POSTGRES_PORT=5432
POSTGRES_USER=postgres
POSTGRES_PASSWORD=your_postgres_password
POSTGRES_DB=bom_system
```

### 4. Create the database & run initialization

Create an empty PostgreSQL database named `bom_system`, then initialize tables and seed the admin account:

```bash
createdb bom_system
node initialize_database.js
node seed_admin.js
```

> **Security note:** `database/init.js` creates a default local admin user (`admin` / `admin123`) for initial setup. Change this password immediately after first login!

### 5. Run the application

**Development mode (backend + React client):**

```bash
npm run dev
```

- Backend API: `http://localhost:3001`
- Frontend UI: `http://localhost:3000`

**Production build:**

```bash
npm run build
npm start
```

The production server serves the built frontend on `http://localhost:3001`.

---

## How to Use

1. **Sign In & Set Permissions** — Log in as `admin`, change your default password, and configure user roles under **Permissions / HR**.
2. **Load Your Materials & Suppliers** — Add sheet materials, hardware, and edge banding manually or import them via Excel. Supplier links and price changes are tracked automatically.
3. **Build Cabinet Models & BOMs** — Define cabinet/product templates with exact part formulas, hardware, and edge banding rules.
4. **Create Quotations & Orders** — Quote customers and convert accepted quotes into production orders.
5. **Run MRP & Purchasing** — Compute total material requirements across active orders, reuse available **Offcuts**, and generate consolidated **Purchase Orders** (exportable to PDF/Excel).
6. **Schedule Production & CNC** — Generate **Work Orders**, optimize cutting runs (**CNC Optimization**), and track completion and **Quality Control**.
7. **Review Analytics & Cost Variance** — Monitor cost trends, reorder alerts, and estimated vs. actual production costs.

---

## Testing & Linting

```bash
npm test              # Jest test suite
npm run test:unit     # Unit tests
npm run test:e2e      # End-to-end tests
npm run lint          # ESLint check
```

## Contributing

Contributions are welcome! See [CONTRIBUTING.md](CONTRIBUTING.md) for guidelines.

## License

MIT License — see [LICENSE](LICENSE) for details.
