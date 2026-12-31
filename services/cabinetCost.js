const cabinetCost = {
    /**
     * Computes the price breakdown for a cabinet instance.
     * @param {Object} parts - List of parts from explodeCabinet.
     * @param {Object} hardware - List of hardware from explodeCabinet.
     * @param {Number} edgeBandingLength - Total length of edge banding in mm.
     * @param {Object} rates - Cost rates (material cost per m2, labor rate, etc.)
     * @returns {Object} - Detailed price breakdown.
     */
    computePriceBreakdown: (parts, hardware, edgeBandingLength, rates) => {
        const {
            material_cost_per_m2 = 25, // Default $25/m2
            edge_banding_cost_per_m = 1.5, // Default $1.5/m
            labor_rate_per_hour = 45, // Default $45/hr
            overhead_percentage = 15, // 15%
            profit_margin = 25 // 25%
        } = rates || {};

        // 1. Material Cost
        let totalAreaM2 = 0;
        parts.forEach(part => {
            const area = (part.width * part.height) / 1000000; // mm2 to m2
            totalAreaM2 += area * part.qty;
        });
        // Add 20% waste factor
        const materialCost = totalAreaM2 * 1.2 * material_cost_per_m2;

        // 2. Edge Banding Cost
        const edgeBandingCost = (edgeBandingLength / 1000) * edge_banding_cost_per_m;

        // 3. Hardware Cost
        let hardwareCost = 0;
        hardware.forEach(item => {
            // Mock hardware prices
            let unitPrice = 0;
            if (item.type === 'Hinge') unitPrice = 3.50;
            else if (item.type === 'Handle') unitPrice = 5.00;
            else if (item.type === 'Leg Leveler') unitPrice = 1.25;
            else if (item.type === 'Shelf Support') unitPrice = 0.10;

            hardwareCost += item.qty * unitPrice;
        });

        // 4. Labor Cost
        // Estimate labor: 15 mins base + 5 mins per part + 2 mins per hardware
        const totalParts = parts.reduce((acc, p) => acc + p.qty, 0);
        const totalHardware = hardware.reduce((acc, h) => acc + h.qty, 0);
        const laborMinutes = 15 + (totalParts * 5) + (totalHardware * 2);
        const laborCost = (laborMinutes / 60) * labor_rate_per_hour;

        // 5. Overhead
        const subtotalDirect = materialCost + edgeBandingCost + hardwareCost + laborCost;
        const overheadCost = subtotalDirect * (overhead_percentage / 100);

        // 6. Total Cost & Price
        const totalCost = subtotalDirect + overheadCost;
        const profit = totalCost * (profit_margin / 100);
        const finalPrice = totalCost + profit;

        return {
            breakdown: {
                material: Number(materialCost.toFixed(2)),
                edge_banding: Number(edgeBandingCost.toFixed(2)),
                hardware: Number(hardwareCost.toFixed(2)),
                labor: Number(laborCost.toFixed(2)),
                overhead: Number(overheadCost.toFixed(2)),
                profit: Number(profit.toFixed(2))
            },
            total_cost: Number(totalCost.toFixed(2)),
            final_price: Number(finalPrice.toFixed(2)),
            metrics: {
                total_area_m2: Number(totalAreaM2.toFixed(3)),
                labor_hours: Number((laborMinutes / 60).toFixed(2))
            }
        };
    }
};

module.exports = cabinetCost;
