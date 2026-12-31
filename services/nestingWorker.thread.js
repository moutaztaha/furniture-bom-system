/**
 * Nesting Worker Thread
 * Runs nesting algorithm in a separate thread for parallel processing
 * Used by nestingWorker.js for parallel algorithm comparison
 */

const { parentPort, workerData } = require('worker_threads');

// Re-import the algorithm implementations (self-contained for worker thread)
class Bin {
    constructor(width, height) {
        this.width = width;
        this.height = height;
        this.placements = [];
        this.freeRects = [{ x: 0, y: 0, w: width, h: height }];
    }
}

const canRotate = (grain) => {
    if (grain === 'vertical') return false;
    if (grain === 'horizontal') return true;
    return true;
};

const mustRotate = (grain) => {
    return grain === 'horizontal';
};

// Simplified FFD Packer for worker thread
const FFDPacker = {
    pack: (items, sheetW, sheetH, kerf) => {
        const sheets = [];
        const sortedItems = [...items].sort((a, b) => (b.width * b.height) - (a.width * a.height));

        for (const item of sortedItems) {
            let placed = false;
            for (const sheet of sheets) {
                const pos = FFDPacker.findFirstFit(sheet, item, kerf);
                if (pos) {
                    FFDPacker.placeItem(sheet, pos, item, kerf);
                    placed = true;
                    break;
                }
            }
            if (!placed) {
                const sheet = new Bin(sheetW, sheetH);
                const pos = FFDPacker.findFirstFit(sheet, item, kerf);
                if (pos) {
                    FFDPacker.placeItem(sheet, pos, item, kerf);
                    sheets.push(sheet);
                }
            }
        }
        return sheets;
    },

    findFirstFit: (sheet, item, kerf) => {
        if (!item) return null;
        const canRotatePart = canRotate(item.grain);
        const mustRotatePart = mustRotate(item.grain);

        for (let i = 0; i < sheet.freeRects.length; i++) {
            const rect = sheet.freeRects[i];
            if (!mustRotatePart && item.width + kerf <= rect.w && item.height + kerf <= rect.h) {
                return { rectIndex: i, rotated: false };
            }
            if ((canRotatePart || mustRotatePart) && item.height + kerf <= rect.w && item.width + kerf <= rect.h) {
                return { rectIndex: i, rotated: true };
            }
        }
        return null;
    },

    placeItem: (sheet, pos, item, kerf) => {
        const rect = sheet.freeRects[pos.rectIndex];
        const w = pos.rotated ? item.height : item.width;
        const h = pos.rotated ? item.width : item.height;

        sheet.placements.push({
            itemId: item.id,
            name: item.name,
            x: rect.x,
            y: rect.y,
            width: w,
            height: h,
            rotated: pos.rotated,
            grain: item.grain,
            cabinet_id: item.cabinet_id
        });

        const newRects = [];
        if (rect.w > w + kerf) {
            newRects.push({ x: rect.x + w + kerf, y: rect.y, w: rect.w - w - kerf, h: rect.h });
        }
        if (rect.h > h + kerf) {
            newRects.push({ x: rect.x, y: rect.y + h + kerf, w: w + kerf, h: rect.h - h - kerf });
        }
        sheet.freeRects.splice(pos.rectIndex, 1, ...newRects);
    }
};

// Simulated Annealing for worker
const SimulatedAnnealingPacker = {
    pack: (items, sheetW, sheetH, kerf) => {
        if (items.length === 0) return [];

        const initialTemp = 10000;
        const coolingRate = 0.9995;
        const minTemp = 0.01;
        const iterationsPerTemp = Math.max(5, Math.floor(items.length / 2));

        let currentOrder = [...items].sort((a, b) => (b.width * b.height) - (a.width * a.height));
        let currentFitness = SimulatedAnnealingPacker.evaluateFitness(currentOrder, sheetW, sheetH, kerf);
        let bestOrder = [...currentOrder];
        let bestFitness = currentFitness;
        let temp = initialTemp;

        while (temp > minTemp) {
            for (let iter = 0; iter < iterationsPerTemp; iter++) {
                const neighbor = SimulatedAnnealingPacker.generateNeighbor([...currentOrder]);
                const neighborFitness = SimulatedAnnealingPacker.evaluateFitness(neighbor, sheetW, sheetH, kerf);
                const delta = neighborFitness - currentFitness;

                if (delta < 0 || Math.random() < Math.exp(-delta / temp)) {
                    currentOrder = neighbor;
                    currentFitness = neighborFitness;
                    if (neighborFitness < bestFitness) {
                        bestOrder = [...neighbor];
                        bestFitness = neighborFitness;
                    }
                }
            }
            temp *= coolingRate;
        }

        return SimulatedAnnealingPacker.packWithOrder(bestOrder, sheetW, sheetH, kerf);
    },

    evaluateFitness: (order, sheetW, sheetH, kerf) => {
        const sheets = SimulatedAnnealingPacker.packWithOrder(order, sheetW, sheetH, kerf);
        const totalArea = sheets.length * sheetW * sheetH;
        let usedArea = 0;
        sheets.forEach(s => s.placements.forEach(p => usedArea += p.width * p.height));
        return (totalArea - usedArea) / totalArea;
    },

    packWithOrder: (items, sheetW, sheetH, kerf) => {
        return FFDPacker.pack(items, sheetW, sheetH, kerf);
    },

    generateNeighbor: (order) => {
        const method = Math.random();
        if (method < 0.4) {
            const i = Math.floor(Math.random() * order.length);
            const j = Math.floor(Math.random() * order.length);
            [order[i], order[j]] = [order[j], order[i]];
        } else if (method < 0.7) {
            const i = Math.floor(Math.random() * order.length);
            const j = Math.floor(Math.random() * order.length);
            const start = Math.min(i, j);
            const end = Math.max(i, j);
            const segment = order.slice(start, end + 1).reverse();
            order.splice(start, end - start + 1, ...segment);
        } else {
            const from = Math.floor(Math.random() * order.length);
            const to = Math.floor(Math.random() * order.length);
            const [item] = order.splice(from, 1);
            order.splice(to, 0, item);
        }
        return order;
    }
};

// Main worker execution
function runWorker() {
    const { algorithm, items, sheetW, sheetH, kerf } = workerData;

    let sheets = [];
    const startTime = Date.now();

    try {
        switch (algorithm) {
            case 'simulated_annealing':
                sheets = SimulatedAnnealingPacker.pack(items, sheetW, sheetH, kerf);
                break;
            case 'ffd':
            default:
                sheets = FFDPacker.pack(items, sheetW, sheetH, kerf);
                break;
        }

        // Calculate stats
        let totalArea = sheets.length * sheetW * sheetH;
        let usedArea = 0;
        sheets.forEach(s => s.placements.forEach(p => usedArea += p.width * p.height));
        const wastePct = totalArea > 0 ? ((totalArea - usedArea) / totalArea) * 100 : 0;

        const result = {
            algorithm,
            sheets: sheets.length,
            waste_pct: wastePct,
            duration_ms: Date.now() - startTime,
            success: true
        };

        parentPort.postMessage(result);
    } catch (error) {
        parentPort.postMessage({
            algorithm,
            success: false,
            error: error.message,
            duration_ms: Date.now() - startTime
        });
    }
}

runWorker();
