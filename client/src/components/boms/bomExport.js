/**
 * BOM Export Utilities
 * PDF and Excel export functionality extracted from BOMs.js
 */

// Lazy load heavy libraries
const loadXLSX = () => import('xlsx');
const loadJSPDF = async () => {
    const { jsPDF } = await import('jspdf');
    await import('jspdf-autotable');
    return jsPDF;
};

/**
 * Export BOM items to Excel
 */
export const exportToExcel = async (bomData, items) => {
    const XLSX = await loadXLSX();

    const wsData = [
        ['BOM Export: ' + bomData.name],
        ['Version: ' + (bomData.version || 1), 'Total Cost: $' + (bomData.total_cost || 0).toFixed(2)],
        [],
        ['Part Number', 'Name', 'Description', 'Quantity', 'Unit', 'Cost Per Unit', 'Line Total']
    ];

    items.forEach((item, idx) => {
        wsData.push([
            item.part_number || (idx + 1).toString(),
            item.name || item.material_name || '',
            item.description || '',
            item.quantity || 0,
            item.unit || 'pcs',
            item.cost_per_unit || 0,
            ((item.quantity || 0) * (item.cost_per_unit || 0)).toFixed(2)
        ]);
    });

    wsData.push([]);
    wsData.push(['', '', '', '', '', 'Total:', bomData.total_cost?.toFixed(2) || '0.00']);

    const ws = XLSX.utils.aoa_to_sheet(wsData);

    // Set column widths
    ws['!cols'] = [
        { wch: 12 }, { wch: 25 }, { wch: 30 },
        { wch: 10 }, { wch: 8 }, { wch: 12 }, { wch: 12 }
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'BOM');

    XLSX.writeFile(wb, `${bomData.name.replace(/[^a-zA-Z0-9]/g, '_')}_BOM.xlsx`);
};

/**
 * Export BOM to PDF
 */
export const exportToPDF = async (bomData, items, options = {}) => {
    const { includeImages = false, includeNotes = true } = options;
    const jsPDF = await loadJSPDF();

    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.getWidth();

    // Header
    doc.setFontSize(18);
    doc.text(bomData.name || 'Bill of Materials', pageWidth / 2, 20, { align: 'center' });

    doc.setFontSize(10);
    doc.text(`Version: ${bomData.version || 1}`, 14, 30);
    doc.text(`Date: ${new Date().toLocaleDateString()}`, 14, 35);
    doc.text(`Total Cost: $${(bomData.total_cost || 0).toFixed(2)}`, pageWidth - 14, 30, { align: 'right' });
    doc.text(`Items: ${items.length}`, pageWidth - 14, 35, { align: 'right' });

    // Table data
    const tableData = items.map((item, idx) => [
        item.part_number || (idx + 1).toString(),
        item.name || item.material_name || '',
        item.quantity || 0,
        item.unit || 'pcs',
        `$${(item.cost_per_unit || 0).toFixed(2)}`,
        `$${((item.quantity || 0) * (item.cost_per_unit || 0)).toFixed(2)}`
    ]);

    // Add table
    doc.autoTable({
        startY: 45,
        head: [['#', 'Name', 'Qty', 'Unit', 'Cost/Unit', 'Line Total']],
        body: tableData,
        theme: 'striped',
        headStyles: { fillColor: [41, 128, 185] },
        footStyles: { fillColor: [189, 195, 199] },
        foot: [['', '', '', '', 'Total:', `$${(bomData.total_cost || 0).toFixed(2)}`]]
    });

    // Notes section
    if (includeNotes && bomData.notes) {
        const finalY = doc.lastAutoTable.finalY || 100;
        doc.setFontSize(10);
        doc.text('Notes:', 14, finalY + 10);
        doc.setFontSize(9);
        doc.text(bomData.notes, 14, finalY + 15, { maxWidth: pageWidth - 28 });
    }

    doc.save(`${bomData.name.replace(/[^a-zA-Z0-9]/g, '_')}_BOM.pdf`);
};

/**
 * Bulk export multiple BOMs
 */
export const bulkExportBOMs = async (boms, format = 'excel') => {
    if (format === 'excel') {
        const XLSX = await loadXLSX();
        const wb = XLSX.utils.book_new();

        boms.forEach((bom) => {
            const wsData = [
                [bom.name],
                ['Version: ' + (bom.version || 1)],
                [],
                ['Name', 'Quantity', 'Unit', 'Cost/Unit', 'Total']
            ];

            (bom.items || []).forEach((item) => {
                wsData.push([
                    item.name || '',
                    item.quantity || 0,
                    item.unit || 'pcs',
                    item.cost_per_unit || 0,
                    ((item.quantity || 0) * (item.cost_per_unit || 0)).toFixed(2)
                ]);
            });

            const sheetName = (bom.name || 'BOM').substring(0, 31).replace(/[\\\/\?\*\[\]]/g, '');
            const ws = XLSX.utils.aoa_to_sheet(wsData);
            XLSX.utils.book_append_sheet(wb, ws, sheetName);
        });

        XLSX.writeFile(wb, `BOMs_Export_${new Date().toISOString().split('T')[0]}.xlsx`);
    }
};

export default { exportToExcel, exportToPDF, bulkExportBOMs };
