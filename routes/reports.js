/**
 * Reports API Routes
 * Handles purchase order generation and export functionality
 */

const express = require('express');
const rateLimit = require('express-rate-limit');
const { jsPDF } = require('jspdf');
const autoTable = require('jspdf-autotable').default || require('jspdf-autotable');
const xlsx = require('xlsx');
const path = require('path');
const fs = require('fs');
const { getDatabase } = require('../database/init');
const { authenticateToken, checkPermission } = require('./auth');
const { auditMiddleware } = require('../middleware/auditMiddleware');
const { RATE_LIMIT_EXPORT_MAX, RATE_LIMIT_EXPORT_WINDOW_MS } = require('../config');
const {
    convertUnits,
    calculatePurchaseQuantity,
    formatUnitName
} = require('../utils/unitConversion');

const router = express.Router();

// Limit heavy export endpoints
const exportLimiter = rateLimit({
    windowMs: RATE_LIMIT_EXPORT_WINDOW_MS,
    max: RATE_LIMIT_EXPORT_MAX,
    standardHeaders: true,
    legacyHeaders: false,
});

/**
 * Generate unique purchase order number
 */
function generatePONumber() {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    const ss = String(now.getSeconds()).padStart(2, '0');
    const ms = String(now.getMilliseconds()).padStart(3, '0');
    const rand = Math.floor(Math.random() * 1000).toString().padStart(3, '0');
    return `PO-${year}${month}${day}-${hh}${mm}${ss}${ms}-${rand}`;
}

/**
 * POST /api/reports/purchase-order
 * Generate a purchase order from an order or multiple orders
 */
router.post('/purchase-order', authenticateToken, checkPermission('reports', 'export'), exportLimiter, auditMiddleware('reports', 'export'), async (req, res) => {
    const { order_ids, notes } = req.body;

    if (!order_ids || !Array.isArray(order_ids) || order_ids.length === 0) {
        return res.status(400).json({ error: 'Order IDs array is required' });
    }

    const db = await getDatabase();
    const poNumber = generatePONumber();

    db.serialize(() => {
        db.run('BEGIN TRANSACTION');

        // Create purchase order
        const insertPO = `
            INSERT INTO purchase_orders (po_number, notes, status)
            VALUES (?, ?, 'draft')
        `;

        db.run(insertPO, [poNumber, notes || ''], function (err) {
            if (err) {
                console.error('Error creating purchase order:', err);
                db.run('ROLLBACK');
                res.status(500).json({ error: 'Failed to create purchase order' });
                db.close();
                return;
            }

            const poId = this.lastID;

            // Calculate consolidated material requirements from all orders
            const placeholders = order_ids.map(() => '?').join(',');
            const materialQuery = `
                SELECT 
                    m.id as material_id,
                    m.name as material_name,
                    m.current_cost as material_cost,
                    m.purchase_unit,
                    m.bom_unit,
                    m.purchase_to_stock,
                    m.bom_to_stock,
                    m.description as material_description,
                    SUM(bi.quantity * oi.quantity) as total_quantity_needed
                FROM order_items oi
                JOIN bom_items bi ON oi.bom_model_id = bi.bom_model_id
                JOIN materials m ON bi.material_id = m.id
                WHERE oi.order_id IN (${placeholders})
                GROUP BY m.id, m.name, m.current_cost, m.purchase_unit, m.bom_unit, m.purchase_to_stock, m.bom_to_stock, m.description
                ORDER BY m.name ASC
            `;

            db.all(materialQuery, order_ids, (err, materials) => {
                if (err) {
                    console.error('Error calculating material requirements:', err);
                    db.run('ROLLBACK');
                    res.status(500).json({ error: 'Failed to calculate material requirements' });
                    db.close();
                    return;
                }

                if (materials.length === 0) {
                    db.run('ROLLBACK');
                    res.status(400).json({ error: 'No materials found for the specified orders' });
                    db.close();
                    return;
                }

                let totalPOCost = 0;
                let itemsProcessed = 0;
                let hasError = false;

                // Insert purchase order items
                materials.forEach(material => {
                    if (hasError) return;

                    try {
                        const purchaseToStock = Number(material.purchase_to_stock) > 0 ? Number(material.purchase_to_stock) : 1;
                        const bomToStock = Number(material.bom_to_stock) > 0 ? Number(material.bom_to_stock) : 1;
                        const totalBomQty = Number(material.total_quantity_needed) || 0;

                        // Convert BOM quantity to purchase units via stock unit
                        const stockUnitsNeeded = totalBomQty * bomToStock;
                        const purchaseQuantity = stockUnitsNeeded / purchaseToStock;
                        const purchaseUnit = material.purchase_unit || material.bom_unit || 'unit';

                        // Cost = purchase units needed * price per purchase unit
                        const itemTotalCost = purchaseQuantity * (Number(material.material_cost) || 0);
                        totalPOCost += itemTotalCost;

                        const insertPOItem = `
                            INSERT INTO purchase_order_items 
                            (purchase_order_id, material_id, quantity_needed, purchase_quantity, purchase_unit, unit_cost, total_cost)
                            VALUES (?, ?, ?, ?, ?, ?, ?)
                        `;

                        db.run(insertPOItem, [
                            poId,
                            material.material_id,
                            material.total_quantity_needed,
                            purchaseQuantity,
                            purchaseUnit,
                            material.material_cost,
                            itemTotalCost
                        ], (err) => {
                            if (err || hasError) {
                                if (!hasError) {
                                    hasError = true;
                                    console.error('Error inserting PO item:', err);
                                    db.run('ROLLBACK');
                                    res.status(500).json({ error: 'Failed to create purchase order items' });
                                    db.close();
                                }
                                return;
                            }

                            itemsProcessed++;

                            // If all items processed, update PO total and commit
                            if (itemsProcessed === materials.length) {
                                const updateTotal = `
                                    UPDATE purchase_orders SET total_cost = ? WHERE id = ?
                                `;

                                db.run(updateTotal, [totalPOCost, poId], (err) => {
                                    if (err) {
                                        console.error('Error updating PO total:', err);
                                        db.run('ROLLBACK');
                                        res.status(500).json({ error: 'Failed to update purchase order total' });
                                        db.close();
                                        return;
                                    }

                                    db.run('COMMIT');

                                    // Return created purchase order with items
                                    const poQuery = `
                                        SELECT 
                                            po.*,
                                            COUNT(poi.id) as item_count
                                        FROM purchase_orders po
                                        LEFT JOIN purchase_order_items poi ON po.id = poi.purchase_order_id
                                        WHERE po.id = ?
                                        GROUP BY po.id
                                    `;

                                    db.get(poQuery, [poId], (err, purchaseOrder) => {
                                        if (err) {
                                            console.error('Error fetching created PO:', err);
                                            res.status(500).json({ error: 'Purchase order created but failed to fetch' });
                                        } else {
                                            res.status(201).json(purchaseOrder);
                                        }
                                        db.close();
                                    });
                                });
                            }
                        });
                    } catch (error) {
                        if (!hasError) {
                            hasError = true;
                            console.error('Error processing material:', error);
                            db.run('ROLLBACK');
                            res.status(500).json({ error: 'Failed to process material for purchase order' });
                            db.close();
                        }
                    }
                });
            });
        });
    });
});

/**
 * GET /api/reports/purchase-orders
 * Get all purchase orders
 */
router.get('/purchase-orders', async (req, res) => {
    const db = await getDatabase();

    const { status, limit } = req.query;
    const params = [];

    const whereClause = status ? 'WHERE po.status = ?' : '';
    if (status) params.push(String(status).toUpperCase());

    const limitClause = limit ? 'LIMIT ?' : '';
    if (limit) params.push(Number(limit));

    const query = `
        SELECT 
            po.*,
            COUNT(poi.id) as item_count
        FROM purchase_orders po
        LEFT JOIN purchase_order_items poi ON po.id = poi.purchase_order_id
        ${whereClause}
        GROUP BY po.id
        ORDER BY po.generated_date DESC
        ${limitClause}
    `;

    db.all(query, params, (err, rows) => {
        if (err) {
            console.error('Error fetching purchase orders:', err);
            res.status(500).json({ error: 'Failed to fetch purchase orders' });
        } else {
            res.json(rows);
        }
        db.close();
    });
});

/**
 * GET /api/reports/purchase-orders/:id
 * Get a specific purchase order with all items
 */
router.get('/purchase-orders/:id', async (req, res) => {
    const poId = req.params.id;
    const db = await getDatabase();

    db.serialize(() => {
        // Get purchase order info
        db.get('SELECT * FROM purchase_orders WHERE id = ?', [poId], (err, po) => {
            if (err) {
                console.error('Error fetching purchase order:', err);
                res.status(500).json({ error: 'Failed to fetch purchase order' });
                db.close();
                return;
            }

            if (!po) {
                res.status(404).json({ error: 'Purchase order not found' });
                db.close();
                return;
            }

            // Get purchase order items
            const itemsQuery = `
                SELECT 
                    poi.*,
                    m.name as material_name,
                    m.consumption_unit as material_unit,
                    m.bom_unit,
                    m.purchase_unit,
                    m.purchase_pack_size,
                    m.unit_category,
                    m.custom_conversions,
                    m.description as material_description
                FROM purchase_order_items poi
                JOIN materials m ON poi.material_id = m.id
                WHERE poi.purchase_order_id = ?
                ORDER BY m.name ASC
            `;

            db.all(itemsQuery, [poId], (err, items) => {
                if (err) {
                    console.error('Error fetching PO items:', err);
                    res.status(500).json({ error: 'Failed to fetch purchase order items' });
                } else {
                    // Process items with unit conversion display
                    const processedItems = items.map(item => {
                        try {
                            const customConversions = JSON.parse(item.custom_conversions || '{}');

                            // Determine a clear display label for purchase unit, including pack size when applicable
                            let displayPurchaseUnit;
                            const formattedMaterialUnit = formatUnitName(item.material_unit, customConversions);
                            const formattedPurchaseUnit = formatUnitName(item.purchase_unit || item.material_unit, customConversions);

                            if (
                                item.purchase_quantity &&
                                item.purchase_pack_size &&
                                Number(item.purchase_pack_size) > 1 &&
                                (item.purchase_unit === item.material_unit)
                            ) {
                                // Quantity represents number of packs; show as PKT(4 PCS)
                                displayPurchaseUnit = `PKT(${Number(item.purchase_pack_size)} ${formattedMaterialUnit.toUpperCase()})`;
                            } else {
                                displayPurchaseUnit = formattedPurchaseUnit;
                            }

                            return {
                                ...item,
                                bom_unit_display: formatUnitName(item.bom_unit || item.material_unit, customConversions),
                                purchase_unit_display: formattedPurchaseUnit,
                                display_purchase_quantity: item.purchase_quantity || item.quantity_needed,
                                display_purchase_unit: displayPurchaseUnit
                            };
                        } catch (error) {
                            console.warn(`Error processing item ${item.material_name}:`, error.message);
                            return {
                                ...item,
                                bom_unit_display: item.material_unit,
                                purchase_unit_display: item.material_unit,
                                display_purchase_quantity: item.quantity_needed,
                                display_purchase_unit: item.material_unit
                            };
                        }
                    });

                    res.json({
                        ...po,
                        items: processedItems,
                        item_count: processedItems.length
                    });
                }
                db.close();
            });
        });
    });
});

/**
 * OPTIONS /api/reports/purchase-orders/:id/export/pdf
 * Handle CORS preflight for PDF export
 */
router.options('/purchase-orders/:id/export/pdf', async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader('Access-Control-Max-Age', '86400'); // 24 hours
    res.status(200).end();
});

/**
 * GET /api/reports/purchase-orders/:id/export/pdf
 * Export purchase order as PDF
 */
router.get('/purchase-orders/:id/export/pdf', exportLimiter, async (req, res) => {
    const poId = req.params.id;
    const db = await getDatabase();

    // Get purchase order with items
    db.serialize(() => {
        db.get('SELECT * FROM purchase_orders WHERE id = ?', [poId], (err, po) => {
            if (err) {
                console.error('Error fetching purchase order:', err);
                res.status(500).json({ error: 'Failed to fetch purchase order' });
                db.close();
                return;
            }

            if (!po) {
                res.status(404).json({ error: 'Purchase order not found' });
                db.close();
                return;
            }

            const itemsQuery = `
                SELECT 
                    poi.*,
                    m.name as material_name,
                    m.consumption_unit as material_unit,
                    m.bom_unit,
                    m.purchase_unit,
                    m.purchase_pack_size,
                    m.unit_category,
                    m.custom_conversions,
                    m.description as material_description
                FROM purchase_order_items poi
                JOIN materials m ON poi.material_id = m.id
                WHERE poi.purchase_order_id = ?
                ORDER BY m.name ASC
            `;

            db.all(itemsQuery, [poId], (err, items) => {
                if (err) {
                    console.error('Error fetching PO items:', err);
                    res.status(500).json({ error: 'Failed to fetch purchase order items' });
                    db.close();
                    return;
                }

                try {
                    // Create PDF
                    const doc = new jsPDF();

                    // Header
                    doc.setFontSize(20);
                    doc.text('Purchase Order', 20, 30);

                    doc.setFontSize(12);
                    doc.text(`PO Number: ${po.po_number}`, 20, 45);
                    doc.text(`Date: ${new Date(po.generated_date).toLocaleDateString()}`, 20, 55);
                    doc.text(`Status: ${po.status.toUpperCase()}`, 20, 65);

                    if (po.notes) {
                        doc.text(`Notes: ${po.notes}`, 20, 75);
                    }

                    // Table data with unit conversion display
                    const tableData = items.map(item => {
                        try {
                            const customConversions = JSON.parse(item.custom_conversions || '{}');
                            const purchaseQuantity = item.purchase_quantity || item.quantity_needed;
                            const purchaseUnit = formatUnitName(item.purchase_unit || item.material_unit, customConversions);

                            return [
                                item.material_name,
                                item.material_description || '',
                                purchaseQuantity.toFixed(2),
                                purchaseUnit,
                                `$${item.unit_cost.toFixed(2)}`,
                                `$${item.total_cost.toFixed(2)}`
                            ];
                        } catch (error) {
                            console.warn(`Error processing item ${item.material_name} for PDF:`, error.message);
                            return [
                                item.material_name,
                                item.material_description || '',
                                item.quantity_needed.toFixed(2),
                                item.material_unit,
                                `$${item.unit_cost.toFixed(2)}`,
                                `$${item.total_cost.toFixed(2)}`
                            ];
                        }
                    });

                    // Add table
                    autoTable(doc, {
                        startY: 85,
                        head: [['Material', 'Description', 'Quantity', 'Unit', 'Unit Cost', 'Total']],
                        body: tableData,
                        foot: [['', '', '', '', 'TOTAL:', `$${po.total_cost.toFixed(2)}`]],
                        theme: 'striped',
                        headStyles: { fillColor: [66, 139, 202] },
                        footStyles: { fillColor: [240, 240, 240], fontStyle: 'bold' }
                    });

                    // Footer
                    const finalY = doc.lastAutoTable.finalY + 20;
                    doc.setFontSize(10);
                    doc.text('Generated by BOM Management System', 20, finalY);
                    doc.text(`Generated on: ${new Date().toLocaleString()}`, 20, finalY + 10);

                    // Send PDF
                    const pdfBuffer = Buffer.from(doc.output('arraybuffer'));

                    res.setHeader('Content-Type', 'application/pdf');
                    res.setHeader('Content-Disposition', `attachment; filename="PO_${po.po_number}.pdf"`);
                    res.setHeader('Access-Control-Allow-Origin', '*');
                    res.setHeader('Access-Control-Allow-Methods', 'GET');
                    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
                    res.send(pdfBuffer);

                } catch (error) {
                    console.error('Error generating PDF:', error);
                    res.status(500).json({ error: 'Failed to generate PDF' });
                }

                db.close();
            });
        });
    });
});

/**
 * GET /api/reports/purchase-orders/:id/export/excel
 * Export purchase order as Excel
 */
router.get('/purchase-orders/:id/export/excel', exportLimiter, async (req, res) => {
    const poId = req.params.id;
    const db = await getDatabase();

    // Get purchase order with items
    db.serialize(() => {
        db.get('SELECT * FROM purchase_orders WHERE id = ?', [poId], (err, po) => {
            if (err) {
                console.error('Error fetching purchase order:', err);
                res.status(500).json({ error: 'Failed to fetch purchase order' });
                db.close();
                return;
            }

            if (!po) {
                res.status(404).json({ error: 'Purchase order not found' });
                db.close();
                return;
            }

            const itemsQuery = `
                SELECT 
                    poi.*,
                    m.name as material_name,
                    m.consumption_unit as material_unit,
                    m.bom_unit,
                    m.purchase_unit,
                    m.purchase_pack_size,
                    m.unit_category,
                    m.custom_conversions,
                    m.description as material_description
                FROM purchase_order_items poi
                JOIN materials m ON poi.material_id = m.id
                WHERE poi.purchase_order_id = ?
                ORDER BY m.name ASC
            `;

            db.all(itemsQuery, [poId], (err, items) => {
                if (err) {
                    console.error('Error fetching PO items:', err);
                    res.status(500).json({ error: 'Failed to fetch purchase order items' });
                    db.close();
                    return;
                }

                try {
                    // Create workbook
                    const wb = xlsx.utils.book_new();

                    // Header information
                    const headerData = [
                        ['Purchase Order'],
                        [''],
                        ['PO Number:', po.po_number],
                        ['Date:', new Date(po.generated_date).toLocaleDateString()],
                        ['Status:', po.status.toUpperCase()],
                        ['Notes:', po.notes || ''],
                        [''],
                        ['Material', 'Description', 'Quantity', 'Unit', 'Unit Cost', 'Total Cost']
                    ];

                    // Items data with unit conversion display
                    const itemsData = items.map(item => {
                        try {
                            const customConversions = JSON.parse(item.custom_conversions || '{}');
                            const purchaseQuantity = item.purchase_quantity || item.quantity_needed;
                            const purchaseUnit = formatUnitName(item.purchase_unit || item.material_unit, customConversions);

                            return [
                                item.material_name,
                                item.material_description || '',
                                purchaseQuantity,
                                purchaseUnit,
                                item.unit_cost,
                                item.total_cost
                            ];
                        } catch (error) {
                            console.warn(`Error processing item ${item.material_name} for Excel:`, error.message);
                            return [
                                item.material_name,
                                item.material_description || '',
                                item.quantity_needed,
                                item.material_unit,
                                item.unit_cost,
                                item.total_cost
                            ];
                        }
                    });

                    // Total row
                    const totalRow = ['', '', '', '', 'TOTAL:', po.total_cost];

                    // Combine all data
                    const allData = [...headerData, ...itemsData, [''], totalRow];

                    // Create worksheet
                    const ws = xlsx.utils.aoa_to_sheet(allData);

                    // Set column widths
                    ws['!cols'] = [
                        { width: 25 }, // Material
                        { width: 30 }, // Description
                        { width: 12 }, // Quantity
                        { width: 10 }, // Unit
                        { width: 12 }, // Unit Cost
                        { width: 12 }  // Total Cost
                    ];

                    // Add worksheet to workbook
                    xlsx.utils.book_append_sheet(wb, ws, 'Purchase Order');

                    // Generate Excel buffer
                    const excelBuffer = xlsx.write(wb, { type: 'buffer', bookType: 'xlsx' });

                    // Send Excel file
                    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
                    res.setHeader('Content-Disposition', `attachment; filename="PO_${po.po_number}.xlsx"`);
                    res.send(excelBuffer);

                } catch (error) {
                    console.error('Error generating Excel:', error);
                    res.status(500).json({ error: 'Failed to generate Excel file' });
                }

                db.close();
            });
        });
    });
});

/**
 * GET /api/reports/materials-usage
 * Get materials usage report across all orders
 */
router.get('/materials-usage', async (req, res) => {
    const { start_date, end_date } = req.query;
    const db = await getDatabase();

    let query = `
        SELECT 
            m.id as material_id,
            m.name as material_name,
            m.current_cost as material_cost,
            m.consumption_unit as material_unit,
            COUNT(DISTINCT o.id) as orders_count,
            SUM(bi.quantity * oi.quantity) as total_quantity_used,
            SUM(bi.quantity * oi.quantity * m.current_cost) as total_value
        FROM materials m
        LEFT JOIN bom_items bi ON m.id = bi.material_id
        LEFT JOIN order_items oi ON bi.bom_model_id = oi.bom_model_id
        LEFT JOIN orders o ON oi.order_id = o.id
    `;

    const params = [];

    if (start_date || end_date) {
        query += ' WHERE ';
        const conditions = [];

        if (start_date) {
            conditions.push('o.order_date >= ?');
            params.push(start_date);
        }

        if (end_date) {
            conditions.push('o.order_date <= ?');
            params.push(end_date);
        }

        query += conditions.join(' AND ');
    }

    query += `
        GROUP BY m.id, m.name, m.current_cost, m.consumption_unit
        ORDER BY total_quantity_used DESC, m.name ASC
    `;

    db.all(query, params, (err, rows) => {
        if (err) {
            console.error('Error generating materials usage report:', err);
            res.status(500).json({ error: 'Failed to generate materials usage report' });
        } else {
            const totalValue = rows.reduce((sum, row) => sum + (row.total_value || 0), 0);

            res.json({
                report_type: 'materials_usage',
                date_range: {
                    start_date: start_date || null,
                    end_date: end_date || null
                },
                materials: rows,
                total_materials: rows.length,
                total_value: totalValue,
                generated_at: new Date().toISOString()
            });
        }
        db.close();
    });
});

module.exports = router;

