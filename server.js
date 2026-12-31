/**
 * BOM Management System - Main Server File
 * A comprehensive system for managing Bills of Materials for cabinet manufacturing
 */

const express = require('express');
const cors = require('cors');
const bodyParser = require('body-parser');
const path = require('path');
const fs = require('fs');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');

// Import route modules
const materialsRoutes = require('./routes/materials');
const bomsRoutes = require('./routes/boms');
const ordersRoutes = require('./routes/orders');
const reportsRoutes = require('./routes/reports');
const categoriesRoutes = require('./routes/categories');
const uploadRoutes = require('./routes/upload');
const bundlesRoutes = require('./routes/bundles');
const auditRoutes = require('./routes/audit');
const mrpRoutes = require('./routes/mrp');
const exportRoutes = require('./routes/exports');
const analyticsRoutes = require('./routes/analytics');
const backupRoutes = require('./routes/backup');
let authRoutes = null;
try {
    authRoutes = require('./routes/auth').router;
} catch (_) {
    authRoutes = express.Router();
}
const cacheRoutes = require('./routes/cache');
const purchaseRoutes = require('./routes/purchase');
const accountingRoutes = require('./routes/accounting');
const hrRoutes = require('./routes/hr');
const suppliersRoutes = require('./routes/suppliers');
const requisitionsRoutes = require('./routes/requisitions');
const customersRoutes = require('./routes/customers');
const salesInvoicesRoutes = require('./routes/salesInvoices');
const materialRequisitionsRoutes = require('./routes/materialRequisitions');
const reorderRoutes = require('./routes/reorder');
const inventoryRoutes = require('./routes/inventory');
const cabinetRoutes = require('./routes/cabinets');
const hardwareRoutes = require('./routes/hardware');
const edgeBandingRoutes = require('./routes/edgeBanding');
const assemblyInstructionsRoutes = require('./routes/assemblyInstructions');
const productionSchedulingRoutes = require('./routes/productionScheduling');
const qualityControlRoutes = require('./routes/qualityControl');
const bulkRoutes = require('./routes/bulk');
const costVarianceRoutes = require('./routes/costVariance');
const printTemplatesRoutes = require('./routes/printTemplates');
const cncOptimizationRoutes = require('./routes/cncOptimization');
const docsRoutes = require('./routes/docs');
const automationRoutes = require('./routes/automation');
const offcutsRoutes = require('./routes/offcuts');
const permissionsRoutes = require('./routes/permissions');
// const dbSeed = require('./database/db'); // Removed SQLite dependency
const { getDatabase, initializeDatabase } = require('./database/init');
const { getMigrationStatus, runMigrations } = require('./database/migrate');

// Import audit middleware
const { auditMiddleware, auditError } = require('./middleware/auditMiddleware');

// Import automation services
const workflowEngine = require('./services/workflowEngine');
const emailService = require('./services/emailService');

const app = express();
const {
    PORT,
    NODE_ENV,
    CORS_ALLOWED_ORIGINS,
    RATE_LIMIT_AUTH_MAX,
    RATE_LIMIT_AUTH_WINDOW_MS,
    RATE_LIMIT_EXPORT_MAX,
    RATE_LIMIT_EXPORT_WINDOW_MS,
} = require('./config');

const requestId = require('./middleware/requestId');

// Middleware configuration
// Security headers
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));

// Per-request correlation ID
app.use(requestId);

// CORS
// In development, enable CORS for localhost and configured origins.
// In production, skip CORS entirely (same-origin app serves the React build).
const corsOptions = {
    origin: function (origin, callback) {
        if (!origin) return callback(null, true);
        if (NODE_ENV !== 'production') {
            const localhostRegex = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i;
            if (localhostRegex.test(origin)) return callback(null, true);
            if (CORS_ALLOWED_ORIGINS.includes(origin)) return callback(null, true);
            console.warn(`[CORS] Origin not allowed: ${origin}`);
            return callback(null, false);
        }
        // Production: no cross-origin allowed/needed
        return callback(null, false);
    },
    credentials: true,
};
if (NODE_ENV !== 'production') {
    app.use(cors(corsOptions));
    app.options('*', cors(corsOptions));
    console.log('CORS enabled for development');
} else {
    console.log('CORS disabled in production (same-origin)');
}
app.use(bodyParser.json({
    limit: '50mb',
    verify: (req, res, buf) => {
        try { req.rawBody = buf ? buf.toString('utf8') : ''; } catch (_) { req.rawBody = ''; }
    }
}));
app.use(bodyParser.urlencoded({ extended: true, limit: '50mb' }));

app.use(auditMiddleware('system', 'request'));

// Create uploads directory if it doesn't exist
const uploadsDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
}

// Serve uploaded files statically
app.use('/uploads', express.static(uploadsDir, { setHeaders: (res) => { res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin'); } }));

// Debug middleware to log all requests (development only)
if (NODE_ENV !== 'production') {
    app.use((req, res, next) => {
        console.log(`${new Date().toISOString()} [${req.id}] - ${req.method} ${req.path}`);
        next();
    });
}

// API Routes
console.log('Loading API routes...');
// Routes
// Mount auth routes without global limiter; limiter applied selectively inside routes/auth.js
// Add mock auth routes for development/testing first
const faviconRoutes = require('./routes/favicon');
app.use('/', faviconRoutes);
app.use('/api/auth', authRoutes);
const messagesRoutes = require('./routes/messages');
app.use('/api/messages', messagesRoutes);

// Simple health check endpoint
app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString(), port: PORT });
});

app.use('/api/materials', materialsRoutes);
app.use('/api/boms', bomsRoutes);
app.use('/api/orders', ordersRoutes);
// Rate limit heavy export/report endpoints
const exportLimiter = rateLimit({
    windowMs: RATE_LIMIT_EXPORT_WINDOW_MS,
    max: RATE_LIMIT_EXPORT_MAX,
    standardHeaders: true,
    legacyHeaders: false,
});
app.use('/api/reports', reportsRoutes);
app.use('/api/categories', categoriesRoutes);
app.use('/api/upload', uploadRoutes);
app.use('/api/bundles', bundlesRoutes);
app.use('/api/audit', auditRoutes);
app.use('/api/exports', exportRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/backup', backupRoutes);
app.use('/api/mrp', mrpRoutes);
app.use('/api/suppliers', suppliersRoutes);
app.use('/api/inventory', inventoryRoutes);
app.use('/api/reorder', reorderRoutes);
app.use('/api/requisitions', requisitionsRoutes);
app.use('/api/purchase', purchaseRoutes);
app.use('/api/accounting', accountingRoutes);
app.use('/api/hr', hrRoutes);
app.use('/api/cache', cacheRoutes);
app.use('/api/cabinets', cabinetRoutes);
app.use('/api/hardware', hardwareRoutes);
app.use('/api/edge-banding', edgeBandingRoutes);
app.use('/api/assembly-instructions', assemblyInstructionsRoutes);
app.use('/api/production', productionSchedulingRoutes);
app.use('/api/work-orders', require('./routes/workOrders'));
app.use('/api/scheduling', require('./routes/scheduling'));
app.use('/api/delivery', require('./routes/delivery'));
app.use('/api/maintenance', require('./routes/maintenance'));
app.use('/api/warranty', require('./routes/warranty'));
app.use('/api/quality', qualityControlRoutes);
app.use('/api/bulk', bulkRoutes);
app.use('/api/cost-variance', costVarianceRoutes);
app.use('/api/print-templates', printTemplatesRoutes);
app.use('/api/cnc', cncOptimizationRoutes);
app.use('/api/docs', docsRoutes);
app.use('/api/automation', automationRoutes);
app.use('/api/offcuts', offcutsRoutes);
app.use('/api/permissions', permissionsRoutes);
app.use('/api/preferences', require('./routes/preferences'));
app.use('/api/polyboard', require('./routes/polyboard'));
app.use('/api/customers', customersRoutes);
app.use('/api/quotations', require('./routes/quotations'));
app.use('/api/sales-invoices', salesInvoicesRoutes);
app.use('/api/material-requisitions', materialRequisitionsRoutes);
app.use('/api/cost-centers', require('./routes/costCenters'));
console.log('API routes loaded successfully');

// Initialize database seed
getDatabase().then(db => {
    db.get('SELECT COUNT(*) as c FROM cabinet_templates').then(row => {
        if (!row || !row.c || row.c == 0) {
            const tpl = {
                name: 'Base Cabinet',
                description: 'Standard base box',
                owner_id: 1,
                params_schema: {
                    width_mm: { min: 400, max: 1200, default: 600 },
                    height_mm: { min: 400, max: 800, default: 720 },
                    depth_mm: { min: 300, max: 600, default: 580 },
                    thickness_mm: { default: 18 },
                    shelf_count: { min: 0, max: 5, default: 1 },
                    door_count: { min: 1, max: 3, default: 1 }
                }
            };
            // Use run with callback/context compatible with wrapper
            db.run(
                'INSERT INTO cabinet_templates (name, description, owner_id, params_schema, render_glb_path) VALUES (?,?,?,?,NULL)',
                [tpl.name, tpl.description, tpl.owner_id, JSON.stringify(tpl.params_schema)],
                function (err) {
                    if (err) console.error('Error seeding cabinet template:', err);
                    else console.log('Seeded default cabinet template');
                }
            );
        }
    }).catch(e => {
        console.warn('Could not check cabinet templates table (might be first run):', e.message);
    });
}).catch(console.error);

// Serve uploaded images statically
app.use('/uploads', express.static(path.join(__dirname, 'uploads'), { setHeaders: (res) => { res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin'); } }));

// Serve backups statically for download/verification
app.use('/backups', express.static(path.join(__dirname, 'backups')));

// Serve exports (including OCR results) statically
app.use('/exports', express.static(path.join(__dirname, 'exports')));

// Health check endpoint
app.get('/api/health', async (req, res) => {
    const now = new Date().toISOString();
    let dbOk = false;
    let migration = null;
    let dbFileSize = null;
    let routeCount = null;
    try {
        const db = await getDatabase();
        dbOk = true;
        db.close();
    } catch (e) {
        dbOk = false;
    }
    try {
        migration = await getMigrationStatus();
    } catch (_) { }
    try {
        const dbPath = path.join(__dirname, 'database', 'bom_system.db');
        const stat = fs.statSync(dbPath);
        dbFileSize = stat.size;
    } catch (_) { }
    try {
        routeCount = app?._router?.stack?.length || null;
    } catch (_) { }
    res.json({
        status: 'OK',
        message: 'BOM Management System is running',
        timestamp: now,
        diagnostics: {
            db: dbOk ? 'connected' : 'error',
            migrations: migration ? {
                total: migration.total,
                executed: migration.executed.length,
                pending: migration.pending.length
            } : null,
            database: { path: 'database/bom_system.db', size_bytes: dbFileSize },
            routes: routeCount
        }
    });
});

// Dev convenience: avoid proxy error for missing favicon in development
app.get('/favicon.ico', (req, res) => {
    res.status(204).end();
});

// Serve static files from React build
app.use(express.static(path.join(__dirname, 'client/build')));

// Serve React app for all non-API routes
app.get('*', (req, res) => {
    if (!req.path.startsWith('/api/')) {
        res.sendFile(path.join(__dirname, 'client/build', 'index.html'));
    }
});

// Error handling middleware
app.use((err, req, res, next) => {
    if (err instanceof SyntaxError && err.type === 'entity.parse.failed') {
        auditError(req, err);
        return res.status(400).json({
            error: 'Invalid JSON body',
            message: err.message,
            request_id: req.id,
            raw_body_preview: (req.rawBody || '').slice(0, 200),
            content_type: req.headers['content-type']
        });
    }
    console.error('Error:', err.stack);
    auditError(req, err);
    res.status(500).json({
        error: 'Something went wrong!',
        message: err.message,
        request_id: req.id
    });
});

// 404 handler for all other routes (should be last)
app.use((req, res) => {
    if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'API endpoint not found', request_id: req.id });
    } else {
        res.status(404).send('Page not found');
    }
});

const { logger } = require('./utils/logger');
const wsService = require('./services/websocketService');
const http = require('http');

// Initialize database and start server
async function startServer() {
    try {
        if (NODE_ENV !== 'production') {
            logger.info('Initializing database...');
        }
        await initializeDatabase();
        if (NODE_ENV !== 'production') {
            logger.info('Database initialized successfully');
        }
        // Run pending migrations after base init so schema stays current
        if (NODE_ENV !== 'production') {
            logger.info('Running pending database migrations...');
        }
        await runMigrations();
        if (NODE_ENV !== 'production') {
            logger.info('Database migrations completed');
        }

        // Create HTTP server
        const server = http.createServer(app);

        // Initialize WebSocket service
        wsService.initialize(server);

        // Make wsService available globally for other modules
        app.set('wsService', wsService);

        // Initialize automation services
        await emailService.initialize();
        await workflowEngine.initialize();

        server.listen(PORT, '0.0.0.0', () => {
            logger.info(`\n🚀 BOM Management System Server Started`);
            logger.info(`📍 Local: http://localhost:${PORT}`);
            logger.info(`🌐 Network: http://0.0.0.0:${PORT}`);
            logger.info(`📊 API Health: http://localhost:${PORT}/api/health`);
            logger.info(`🔌 WebSocket: ws://localhost:${PORT}/ws`);
            logger.info(`📄 API Docs: http://localhost:${PORT}/api/docs`);
            logger.info(`⏰ Started at: ${new Date().toLocaleString()}\n`);
        });
    } catch (error) {
        logger.error('Failed to start server:', error);
        process.exit(1);
    }
}

// Graceful shutdown
process.on('SIGINT', () => {
    console.log('\n🛑 Shutting down server gracefully...');
    process.exit(0);
});

process.on('SIGTERM', () => {
    console.log('\n🛑 Shutting down server gracefully...');
    process.exit(0);
});

startServer();
