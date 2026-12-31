/**
 * BOM Print Template Service
 * Generates customizable PDF templates for BOMs
 */

const { jsPDF } = require('jspdf');
require('jspdf-autotable');

// Default template configuration
const DEFAULT_TEMPLATE = {
    name: 'Standard',
    pageSize: 'a4',
    orientation: 'portrait',
    margins: { top: 20, right: 15, bottom: 20, left: 15 },
    header: {
        show: true,
        height: 40,
        companyName: 'Your Company',
        logo: null,
        showDate: true,
        showBOMName: true
    },
    table: {
        theme: 'striped',
        headerColor: [41, 128, 185],
        alternateRowColor: [245, 245, 245],
        fontSize: 10,
        headerFontSize: 11,
        showRowNumbers: true,
        columns: ['part_number', 'name', 'description', 'quantity', 'unit', 'cost', 'total']
    },
    footer: {
        show: true,
        showPageNumbers: true,
        showTotalCost: true,
        notes: ''
    },
    styles: {
        primaryColor: [41, 128, 185],
        textColor: [51, 51, 51],
        borderColor: [200, 200, 200]
    }
};

// Preset templates
const PRESET_TEMPLATES = {
    standard: { ...DEFAULT_TEMPLATE },
    minimal: {
        ...DEFAULT_TEMPLATE,
        name: 'Minimal',
        header: { ...DEFAULT_TEMPLATE.header, height: 25 },
        table: {
            ...DEFAULT_TEMPLATE.table,
            theme: 'plain',
            columns: ['name', 'quantity', 'unit', 'total']
        }
    },
    detailed: {
        ...DEFAULT_TEMPLATE,
        name: 'Detailed',
        orientation: 'landscape',
        table: {
            ...DEFAULT_TEMPLATE.table,
            theme: 'grid',
            columns: ['part_number', 'name', 'description', 'quantity', 'unit', 'cost', 'total', 'supplier', 'notes']
        }
    },
    production: {
        ...DEFAULT_TEMPLATE,
        name: 'Production',
        header: { ...DEFAULT_TEMPLATE.header, showDate: true },
        table: {
            ...DEFAULT_TEMPLATE.table,
            theme: 'striped',
            headerColor: [39, 174, 96],
            columns: ['part_number', 'name', 'quantity', 'unit', 'dimensions', 'material']
        },
        footer: { ...DEFAULT_TEMPLATE.footer, notes: 'For production use only' }
    }
};

/**
 * Generate PDF from BOM data using template
 */
function generateBOMPDF(bomData, items, templateConfig = {}) {
    const template = { ...DEFAULT_TEMPLATE, ...templateConfig };

    const doc = new jsPDF({
        orientation: template.orientation,
        unit: 'mm',
        format: template.pageSize
    });

    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const margins = template.margins;
    let yPos = margins.top;

    // --- HEADER ---
    if (template.header.show) {
        // Company name / Logo
        if (template.header.companyName) {
            doc.setFontSize(16);
            doc.setTextColor(...template.styles.primaryColor);
            doc.text(template.header.companyName, margins.left, yPos);
        }

        // Date
        if (template.header.showDate) {
            doc.setFontSize(10);
            doc.setTextColor(...template.styles.textColor);
            const dateStr = new Date().toLocaleDateString();
            doc.text(`Date: ${dateStr}`, pageWidth - margins.right, yPos, { align: 'right' });
        }

        yPos += 8;

        // BOM Name
        if (template.header.showBOMName && bomData.name) {
            doc.setFontSize(14);
            doc.setTextColor(...template.styles.textColor);
            doc.text(bomData.name, margins.left, yPos);
            yPos += 6;
        }

        // Version & Description
        if (bomData.version) {
            doc.setFontSize(10);
            doc.text(`Version: ${bomData.version}`, margins.left, yPos);
            yPos += 5;
        }
        if (bomData.description) {
            doc.setFontSize(9);
            doc.setTextColor(100, 100, 100);
            doc.text(bomData.description.substring(0, 100), margins.left, yPos);
            yPos += 5;
        }

        yPos += 5;
    }

    // --- TABLE ---
    const columnConfig = {
        part_number: { header: '#', dataKey: 'part_number', width: 20 },
        name: { header: 'Name', dataKey: 'name', width: 45 },
        description: { header: 'Description', dataKey: 'description', width: 50 },
        quantity: { header: 'Qty', dataKey: 'quantity', width: 15 },
        unit: { header: 'Unit', dataKey: 'unit', width: 15 },
        cost: { header: 'Cost', dataKey: 'cost_per_unit', width: 20 },
        total: { header: 'Total', dataKey: 'line_total', width: 25 },
        supplier: { header: 'Supplier', dataKey: 'supplier_name', width: 35 },
        material: { header: 'Material', dataKey: 'material_name', width: 35 },
        dimensions: { header: 'Dimensions', dataKey: 'dimensions', width: 30 },
        notes: { header: 'Notes', dataKey: 'notes', width: 40 }
    };

    const columns = template.table.columns
        .filter(col => columnConfig[col])
        .map(col => columnConfig[col]);

    const tableData = items.map((item, idx) => {
        const row = { ...item };
        row.part_number = item.part_number || (idx + 1).toString();
        row.line_total = `$${((item.quantity || 0) * (item.cost_per_unit || 0)).toFixed(2)}`;
        row.cost_per_unit = item.cost_per_unit ? `$${item.cost_per_unit.toFixed(2)}` : '-';
        row.dimensions = item.width && item.height ? `${item.width}x${item.height}` : '-';
        return row;
    });

    doc.autoTable({
        startY: yPos,
        head: [columns.map(c => c.header)],
        body: tableData.map(row => columns.map(c => row[c.dataKey] || '-')),
        theme: template.table.theme,
        headStyles: {
            fillColor: template.table.headerColor,
            fontSize: template.table.headerFontSize,
            fontStyle: 'bold'
        },
        bodyStyles: {
            fontSize: template.table.fontSize
        },
        alternateRowStyles: {
            fillColor: template.table.alternateRowColor
        },
        margin: { left: margins.left, right: margins.right },
        tableWidth: 'auto'
    });

    yPos = doc.lastAutoTable.finalY + 10;

    // --- FOOTER ---
    if (template.footer.show) {
        // Total cost
        if (template.footer.showTotalCost) {
            const totalCost = items.reduce((sum, item) =>
                sum + ((item.quantity || 0) * (item.cost_per_unit || 0)), 0
            );
            doc.setFontSize(12);
            doc.setFont(undefined, 'bold');
            doc.text(`Total Cost: $${totalCost.toFixed(2)}`, pageWidth - margins.right, yPos, { align: 'right' });
            yPos += 8;
        }

        // Notes
        if (template.footer.notes) {
            doc.setFontSize(9);
            doc.setFont(undefined, 'normal');
            doc.setTextColor(100, 100, 100);
            doc.text(template.footer.notes, margins.left, yPos);
        }

        // Page numbers
        if (template.footer.showPageNumbers) {
            const pageCount = doc.internal.getNumberOfPages();
            for (let i = 1; i <= pageCount; i++) {
                doc.setPage(i);
                doc.setFontSize(9);
                doc.setTextColor(150, 150, 150);
                doc.text(
                    `Page ${i} of ${pageCount}`,
                    pageWidth / 2,
                    pageHeight - 10,
                    { align: 'center' }
                );
            }
        }
    }

    return doc;
}

/**
 * Export PDF to blob or file
 */
function exportBOMPDF(bomData, items, template, filename) {
    const doc = generateBOMPDF(bomData, items, template);
    const safeName = (bomData.name || 'BOM').replace(/[^a-zA-Z0-9]/g, '_');
    doc.save(filename || `${safeName}_BOM.pdf`);
}

/**
 * Get PDF as blob for preview
 */
function getBOMPDFBlob(bomData, items, template) {
    const doc = generateBOMPDF(bomData, items, template);
    return doc.output('blob');
}

module.exports = {
    DEFAULT_TEMPLATE,
    PRESET_TEMPLATES,
    generateBOMPDF,
    exportBOMPDF,
    getBOMPDFBlob
};
