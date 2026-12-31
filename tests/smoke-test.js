/**
 * Comprehensive API Smoke Test
 * Tests all GET endpoints to ensure none return 500 errors.
 * Run with: node tests/smoke-test.js
 */

const http = require('http');

const BASE = 'http://localhost:3001';

// All GET endpoints extracted from server.js route registrations
const endpoints = [
    // Health
    { path: '/api/health', label: 'Health Check' },

    // Materials
    { path: '/api/materials', label: 'Materials List' },

    // BOMs
    { path: '/api/boms', label: 'BOM Models List' },

    // Orders
    { path: '/api/orders', label: 'Orders List' },

    // Reports
    { path: '/api/reports/purchase-orders', label: 'Reports - Purchase Orders' },

    // Categories
    { path: '/api/categories', label: 'Categories' },

    // Bundles
    { path: '/api/bundles', label: 'Product Bundles' },

    // Audit
    { path: '/api/audit/logs', label: 'Audit Log' },

    // Analytics
    { path: '/api/analytics/dashboard', label: 'Analytics Dashboard' },

    // Suppliers
    { path: '/api/suppliers', label: 'Suppliers List' },

    // Inventory
    { path: '/api/inventory', label: 'Inventory' },

    // Reorder
    { path: '/api/reorder/reorder-rules', label: 'Reorder Alerts' },

    // Purchase
    { path: '/api/purchase/orders', label: 'Purchase Orders' },

    // Requisitions
    { path: '/api/requisitions', label: 'Requisitions' },

    // Cabinets
    { path: '/api/cabinets/templates', label: 'Cabinet Templates' },

    // Hardware
    { path: '/api/hardware', label: 'Hardware' },

    // Edge Banding
    { path: '/api/edge-banding', label: 'Edge Banding' },

    // Assembly Instructions
    { path: '/api/assembly-instructions/templates', label: 'Assembly Instructions' },

    // Production
    { path: '/api/production/jobs', label: 'Production Scheduling' },

    // Quality Control
    { path: '/api/quality/inspections', label: 'Quality Control' },

    // Cost Variance
    { path: '/api/cost-variance/summary/project', label: 'Cost Variance' },

    // Print Templates
    { path: '/api/print-templates/presets', label: 'Print Templates' },

    // CNC & Automation
    { path: '/api/cnc/hardware/rules', label: 'CNC Optimization' },
    { path: '/api/offcuts/offcuts', label: 'Offcuts Management' },
    { path: '/api/mrp/recommendations', label: 'MRP & Planning' },

    // Preferences
    { path: '/api/preferences/test', label: 'Preferences (test key)' },

    // Accounting
    { path: '/api/accounting/chart-of-accounts', label: 'Chart of Accounts' },
    { path: '/api/accounting/invoices', label: 'Invoices' },
    { path: '/api/accounting/journal-entries', label: 'Journal Entries' },

    // HR
    { path: '/api/hr/employees', label: 'HR - Employees' },
    { path: '/api/hr/departments', label: 'HR - Departments' },

    // Cache
    { path: '/api/cache/stats', label: 'Cache Stats' },

    // Backup
    { path: '/api/backup', label: 'Backup' },

    // Exports
    { path: '/api/exports/schedules', label: 'Export Schedules' },

    // Auth
    { path: '/api/auth/me', label: 'Auth - Current User' },

    // Messages
    { path: '/api/messages/conversations', label: 'Messages' },

    // Automation
    { path: '/api/automation/workflows', label: 'Automation Workflows' },

    // Permissions
    { path: '/api/permissions/roles', label: 'Permission Roles' },

    // Docs
    { path: '/api/docs', label: 'API Docs' },

    // Polyboard
    { path: '/api/polyboard/status', label: 'Polyboard Status' },

    // Bulk
    { path: '/api/bulk', label: 'Bulk Operations' },
];

function testEndpoint(endpoint) {
    return new Promise((resolve) => {
        const url = `${BASE}${endpoint.path}`;
        const req = http.get(url, { timeout: 10000 }, (res) => {
            let body = '';
            res.on('data', (chunk) => body += chunk);
            res.on('end', () => {
                resolve({
                    label: endpoint.label,
                    path: endpoint.path,
                    status: res.statusCode,
                    ok: res.statusCode < 500,
                    preview: body.slice(0, 120),
                });
            });
        });
        req.on('error', (err) => {
            resolve({
                label: endpoint.label,
                path: endpoint.path,
                status: 'ERR',
                ok: false,
                preview: err.message,
            });
        });
        req.on('timeout', () => {
            req.destroy();
            resolve({
                label: endpoint.label,
                path: endpoint.path,
                status: 'TIMEOUT',
                ok: false,
                preview: 'Request timed out after 10s',
            });
        });
    });
}

async function main() {
    console.log('=========================================');
    console.log('  BOM System - API Smoke Test');
    console.log(`  Testing ${endpoints.length} endpoints`);
    console.log(`  Server: ${BASE}`);
    console.log('=========================================\n');

    const results = [];
    for (const ep of endpoints) {
        const result = await testEndpoint(ep);
        const icon = result.ok ? '✅' : '❌';
        console.log(`${icon} [${String(result.status).padEnd(3)}] ${result.label.padEnd(30)} ${result.path}`);
        if (!result.ok) {
            console.log(`   └─ ${result.preview}`);
        }
        results.push(result);
    }

    const passed = results.filter(r => r.ok).length;
    const failed = results.filter(r => !r.ok).length;

    console.log('\n=========================================');
    console.log('  RESULTS');
    console.log(`  Total:  ${results.length}`);
    console.log(`  Passed: ${passed}`);
    console.log(`  Failed: ${failed}`);
    console.log('=========================================');

    if (failed > 0) {
        console.log('\n❌ FAILED ENDPOINTS:');
        results.filter(r => !r.ok).forEach(r => {
            console.log(`  [${r.status}] ${r.label}: ${r.path}`);
            console.log(`         ${r.preview}`);
        });
    } else {
        console.log('\n🎉 All endpoints passed!');
    }

    process.exit(failed > 0 ? 1 : 0);
}

main();
