const fs = require('fs');
const path = require('path');
const { Worker } = require('worker_threads');

// --- Algorithms ---

class Bin {
  constructor(width, height) {
    this.width = width;
    this.height = height;
    this.placements = [];
    this.freeRects = [{ x: 0, y: 0, w: width, h: height }];
  }
}

// Helper to determine rotation based on grain
// grain: 'vertical', 'horizontal', or undefined/null/'none'
// 'vertical' -> Part length (height) must align with sheet length (height). NO ROTATION.
// 'horizontal' -> Part length (height) must align with sheet width (width). FORCE ROTATION.
const canRotate = (grain) => {
  if (grain === 'vertical') return false;
  if (grain === 'horizontal') return true; // logic handling below will force rotation
  return true; // if no grain, can rotate
};

const mustRotate = (grain) => {
  return grain === 'horizontal';
}

// 1. Guillotine Packer
// Strategy: Best Area Fit (BAF) with Shorter Axis Split (SAS)
const GuillotinePacker = {
  pack: (items, sheetW, sheetH, kerf) => {
    const sheets = [];
    let itemsToPack = [...items];

    // Sort by Area Descending
    itemsToPack.sort((a, b) => (b.width * b.height) - (a.width * a.height));

    while (itemsToPack.length > 0) {
      const sheet = new Bin(sheetW, sheetH);
      sheets.push(sheet);
      const packedIndices = [];

      for (let i = 0; i < itemsToPack.length; i++) {
        const item = itemsToPack[i];
        const bestNode = GuillotinePacker.findBestNode(sheet, item.width, item.height, kerf, item);

        if (bestNode) {
          GuillotinePacker.placeItem(sheet, bestNode, item, kerf);
          packedIndices.push(i);
        }
      }

      // Remove packed items
      itemsToPack = itemsToPack.filter((_, index) => !packedIndices.includes(index));
    }

    return sheets;
  },

  findBestNode: (sheet, w, h, kerf, item) => {
    let bestNode = null;
    let bestAreaFit = Number.MAX_VALUE;

    for (let i = 0; i < sheet.freeRects.length; i++) {
      const rect = sheet.freeRects[i];

      // Constraints
      const canRotatePart = !item || canRotate(item.grain);
      const mustRotatePart = item && mustRotate(item.grain);

      // Try normal (Not rotated)
      if (!mustRotatePart && w <= rect.w && h <= rect.h) {
        const areaFit = rect.w * rect.h - w * h;
        if (areaFit < bestAreaFit) {
          bestNode = { rectIndex: i, rotated: false, score: areaFit };
          bestAreaFit = areaFit;
        }
      }

      // Try rotated
      if ((canRotatePart || mustRotatePart) && h <= rect.w && w <= rect.h) {
        const areaFit = rect.w * rect.h - h * w;
        if (areaFit < bestAreaFit) {
          bestNode = { rectIndex: i, rotated: true, score: areaFit };
          bestAreaFit = areaFit;
        }
      }
    }
    return bestNode;
  },

  placeItem: (sheet, node, item, kerf) => {
    const rect = sheet.freeRects[node.rectIndex];
    const w = node.rotated ? item.height : item.width;
    const h = node.rotated ? item.width : item.height;

    // Add placement
    sheet.placements.push({
      itemId: item.id,
      name: item.name,
      x: rect.x,
      y: rect.y,
      width: w,
      height: h,
      rotated: node.rotated,
      grain: item.grain,
      cabinet_id: item.cabinet_id
    });

    // Remove used rect
    sheet.freeRects.splice(node.rectIndex, 1);

    // Split remaining space (Guillotine Split - Shorter Axis Split)
    // Add kerf to dimension for splitting to reserve space
    const placedW = w + kerf;
    const placedH = h + kerf;

    const freeW = rect.w - placedW;
    const freeH = rect.h - placedH;

    if (freeW < 0) freeW = 0;
    if (freeH < 0) freeH = 0;

    // Split horizontally (cut along width)
    if (freeW > 0) {
      sheet.freeRects.push({
        x: rect.x + placedW,
        y: rect.y,
        w: freeW,
        h: rect.h
      });
    }
    // Split vertically (cut remaining height)
    if (freeH > 0) {
      sheet.freeRects.push({
        x: rect.x,
        y: rect.y + placedH,
        w: placedW, // Only width of placed item
        h: freeH
      });
    }
  }
};

// 2. Maximal Rectangles Packer
// Strategy: Best Short Side Fit (BSSF)
const MaxRectsPacker = {
  pack: (items, sheetW, sheetH, kerf) => {
    const sheets = [];
    let itemsToPack = [...items];
    itemsToPack.sort((a, b) => Math.max(b.width, b.height) - Math.max(a.width, a.height));

    while (itemsToPack.length > 0) {
      const sheet = new Bin(sheetW, sheetH);
      sheets.push(sheet);
      const packedIndices = [];

      for (let i = 0; i < itemsToPack.length; i++) {
        const item = itemsToPack[i];
        const bestNode = MaxRectsPacker.findBestNode(sheet, item.width, item.height, kerf, item);

        if (bestNode) {
          MaxRectsPacker.placeItem(sheet, bestNode, item, kerf);
          packedIndices.push(i);
        }
      }
      itemsToPack = itemsToPack.filter((_, index) => !packedIndices.includes(index));
    }
    return sheets;
  },

  findBestNode: (sheet, w, h, kerf, item) => {
    let bestNode = null;
    let bestShortSideFit = Number.MAX_VALUE;

    for (let i = 0; i < sheet.freeRects.length; i++) {
      const rect = sheet.freeRects[i];

      // Constraints
      const canRotatePart = !item || canRotate(item.grain);
      const mustRotatePart = item && mustRotate(item.grain);

      // Try normal
      if (!mustRotatePart && w <= rect.w && h <= rect.h) {
        const leftoverHoriz = Math.abs(rect.w - w);
        const leftoverVert = Math.abs(rect.h - h);
        const shortSideFit = Math.min(leftoverHoriz, leftoverVert);

        if (shortSideFit < bestShortSideFit) {
          bestNode = { rectIndex: i, rotated: false };
          bestShortSideFit = shortSideFit;
        }
      }

      // Try rotated
      if ((canRotatePart || mustRotatePart) && h <= rect.w && w <= rect.h) {
        const leftoverHoriz = Math.abs(rect.w - h);
        const leftoverVert = Math.abs(rect.h - w);
        const shortSideFit = Math.min(leftoverHoriz, leftoverVert);

        if (shortSideFit < bestShortSideFit) {
          bestNode = { rectIndex: i, rotated: true };
          bestShortSideFit = shortSideFit;
        }
      }
    }
    return bestNode;
  },

  placeItem: (sheet, node, item, kerf) => {
    const rect = sheet.freeRects[node.rectIndex];
    const w = node.rotated ? item.height : item.width;
    const h = node.rotated ? item.width : item.height;

    sheet.placements.push({
      itemId: item.id,
      name: item.name,
      x: rect.x,
      y: rect.y,
      width: w,
      height: h,
      rotated: node.rotated,
      grain: item.grain,
      cabinet_id: item.cabinet_id
    });

    // MaxRects split logic
    const placedRect = { x: rect.x, y: rect.y, w: w + kerf, h: h + kerf };
    const newFreeRects = [];

    for (let i = 0; i < sheet.freeRects.length; i++) {
      const free = sheet.freeRects[i];
      if (MaxRectsPacker.intersects(placedRect, free)) {
        // Generate splits
        if (placedRect.x < free.x + free.w && placedRect.x + placedRect.w > free.x) {
          // New rect above?
          if (placedRect.y > free.y && placedRect.y < free.y + free.h) {
            newFreeRects.push({ x: free.x, y: free.y, w: free.w, h: placedRect.y - free.y });
          }
          // New rect below?
          if (placedRect.y + placedRect.h < free.y + free.h) {
            newFreeRects.push({ x: free.x, y: placedRect.y + placedRect.h, w: free.w, h: (free.y + free.h) - (placedRect.y + placedRect.h) });
          }
        }
        if (placedRect.y < free.y + free.h && placedRect.y + placedRect.h > free.y) {
          // New rect left?
          if (placedRect.x > free.x && placedRect.x < free.x + free.w) {
            newFreeRects.push({ x: free.x, y: free.y, w: placedRect.x - free.x, h: free.h });
          }
          // New rect right?
          if (placedRect.x + placedRect.w < free.x + free.w) {
            newFreeRects.push({ x: placedRect.x + placedRect.w, y: free.y, w: (free.x + free.w) - (placedRect.x + placedRect.w), h: free.h });
          }
        }
      } else {
        newFreeRects.push(free);
      }
    }

    // Filter contained rects
    sheet.freeRects = newFreeRects.filter((r, i) => {
      for (let j = 0; j < newFreeRects.length; j++) {
        if (i === j) continue;
        if (MaxRectsPacker.isContained(r, newFreeRects[j])) return false;
      }
      return true;
    });
  },

  intersects: (r1, r2) => {
    return r1.x < r2.x + r2.w && r1.x + r1.w > r2.x &&
      r1.y < r2.y + r2.h && r1.y + r1.h > r2.y;
  },

  isContained: (r1, r2) => {
    return r1.x >= r2.x && r1.y >= r2.y &&
      r1.x + r1.w <= r2.x + r2.w && r1.y + r1.h <= r2.y + r2.h;
  }
};

// 3. Skyline Packer
// Strategy: Bottom-Left with Skyline tracking - excellent for irregular sizes
const SkylinePacker = {
  pack: (items, sheetW, sheetH, kerf) => {
    const sheets = [];
    let itemsToPack = [...items];

    // Sort by height descending (better skyline packing)
    itemsToPack.sort((a, b) => b.height - a.height);

    while (itemsToPack.length > 0) {
      const sheet = {
        width: sheetW,
        height: sheetH,
        placements: [],
        skyline: [{ x: 0, width: sheetW, y: 0 }] // Initial skyline at bottom
      };
      sheets.push(sheet);
      const packedIndices = [];

      for (let i = 0; i < itemsToPack.length; i++) {
        const item = itemsToPack[i];
        const placement = SkylinePacker.findBestPosition(sheet, item, kerf);

        if (placement) {
          SkylinePacker.placeItem(sheet, placement, item, kerf);
          packedIndices.push(i);
        }
      }

      itemsToPack = itemsToPack.filter((_, index) => !packedIndices.includes(index));

      // Convert skyline to freeRects for compatibility
      sheet.freeRects = [];
    }

    return sheets;
  },

  findBestPosition: (sheet, item, kerf) => {
    let bestPos = null;
    let bestY = Number.MAX_VALUE;
    let bestWaste = Number.MAX_VALUE;

    const canRotatePart = canRotate(item.grain);
    const mustRotatePart = mustRotate(item.grain);

    const tryFit = (w, h, rotated) => {
      for (let i = 0; i < sheet.skyline.length; i++) {
        const seg = sheet.skyline[i];
        if (seg.width < w + kerf) continue;

        // Check if part fits vertically
        const y = seg.y;
        if (y + h + kerf > sheet.height) continue;

        // Calculate waste (height above current skyline)
        let maxY = y;
        let currentX = seg.x;
        let widthCovered = 0;
        let fits = true;

        // Check all skyline segments this part would span
        for (let j = i; j < sheet.skyline.length && widthCovered < w; j++) {
          const s = sheet.skyline[j];
          if (s.y > maxY) maxY = s.y;
          if (maxY + h + kerf > sheet.height) {
            fits = false;
            break;
          }
          widthCovered += s.width;
        }

        if (fits && maxY < bestY) {
          bestY = maxY;
          bestPos = { x: seg.x, y: maxY, width: w, height: h, rotated, segIndex: i };
          bestWaste = maxY - y;
        }
      }
    };

    // Try normal orientation
    if (!mustRotatePart) {
      tryFit(item.width, item.height, false);
    }

    // Try rotated
    if (canRotatePart || mustRotatePart) {
      tryFit(item.height, item.width, true);
    }

    return bestPos;
  },

  placeItem: (sheet, pos, item, kerf) => {
    const w = pos.width + kerf;
    const h = pos.height + kerf;

    sheet.placements.push({
      itemId: item.id,
      name: item.name,
      x: pos.x,
      y: pos.y,
      width: pos.width,
      height: pos.height,
      rotated: pos.rotated,
      grain: item.grain,
      cabinet_id: item.cabinet_id
    });

    // Update skyline
    const newSkyline = [];
    let added = false;

    for (let i = 0; i < sheet.skyline.length; i++) {
      const seg = sheet.skyline[i];

      if (seg.x + seg.width <= pos.x || seg.x >= pos.x + w) {
        // Segment doesn't overlap with placed item
        newSkyline.push(seg);
      } else {
        // Segment overlaps - split it
        if (seg.x < pos.x) {
          newSkyline.push({ x: seg.x, width: pos.x - seg.x, y: seg.y });
        }
        if (!added) {
          newSkyline.push({ x: pos.x, width: w, y: pos.y + h });
          added = true;
        }
        if (seg.x + seg.width > pos.x + w) {
          newSkyline.push({ x: pos.x + w, width: (seg.x + seg.width) - (pos.x + w), y: seg.y });
        }
      }
    }

    // Merge adjacent segments with same height
    sheet.skyline = [];
    for (const seg of newSkyline) {
      if (sheet.skyline.length > 0) {
        const last = sheet.skyline[sheet.skyline.length - 1];
        if (last.x + last.width === seg.x && last.y === seg.y) {
          last.width += seg.width;
          continue;
        }
      }
      sheet.skyline.push(seg);
    }
  }
};

// 4. First Fit Decreasing (FFD) Packer
// Strategy: Classic bin-packing approximation - fast and reliable
const FFDPacker = {
  pack: (items, sheetW, sheetH, kerf) => {
    const sheets = [];
    let itemsToPack = [...items];

    // Sort by area descending
    itemsToPack.sort((a, b) => (b.width * b.height) - (a.width * a.height));

    for (const item of itemsToPack) {
      let placed = false;

      // Try to fit in existing sheets
      for (const sheet of sheets) {
        const pos = FFDPacker.findFirstFit(sheet, item, kerf);
        if (pos) {
          FFDPacker.placeItem(sheet, pos, item, kerf);
          placed = true;
          break;
        }
      }

      // Create new sheet if needed
      if (!placed) {
        const sheet = new Bin(sheetW, sheetH);
        const pos = FFDPacker.findFirstFit(sheet, item, kerf);
        if (pos) {
          FFDPacker.placeItem(sheet, pos, item, kerf);
          sheets.push(sheet);
        } else {
          console.warn(`Part ${item.name} too large for sheet (${item.width}x${item.height})`);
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

      // Try normal
      if (!mustRotatePart && item.width + kerf <= rect.w && item.height + kerf <= rect.h) {
        return { rectIndex: i, rotated: false };
      }

      // Try rotated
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

    // Simple guillotine split (horizontal first)
    const newRects = [];

    // Right remainder
    if (rect.w > w + kerf) {
      newRects.push({ x: rect.x + w + kerf, y: rect.y, w: rect.w - w - kerf, h: rect.h });
    }

    // Top remainder
    if (rect.h > h + kerf) {
      newRects.push({ x: rect.x, y: rect.y + h + kerf, w: w + kerf, h: rect.h - h - kerf });
    }

    // Remove used rect and add new ones
    sheet.freeRects.splice(pos.rectIndex, 1, ...newRects);
  }
};

// 5. Genetic Algorithm Packer
// Strategy: Evolutionary optimization to find best ordering of parts
const GeneticPacker = {
  pack: (items, sheetW, sheetH, kerf, generations = 50, populationSize = 20) => {
    if (items.length === 0) return [];

    // Create initial population (random orderings)
    let population = [];
    for (let i = 0; i < populationSize; i++) {
      population.push(GeneticPacker.shuffleArray([...items]));
    }

    // Evolution loop
    for (let gen = 0; gen < generations; gen++) {
      // Evaluate fitness (lower waste = better)
      const evaluated = population.map(order => ({
        order,
        fitness: GeneticPacker.evaluateFitness(order, sheetW, sheetH, kerf)
      }));

      // Sort by fitness (lower is better)
      evaluated.sort((a, b) => a.fitness - b.fitness);

      // Selection: keep top 50%
      const survivors = evaluated.slice(0, Math.floor(populationSize / 2));

      // Crossover: create children
      const children = [];
      while (children.length + survivors.length < populationSize) {
        const parent1 = survivors[Math.floor(Math.random() * survivors.length)].order;
        const parent2 = survivors[Math.floor(Math.random() * survivors.length)].order;
        children.push(GeneticPacker.crossover(parent1, parent2));
      }

      // Mutation
      for (const child of children) {
        if (Math.random() < 0.1) { // 10% mutation rate
          GeneticPacker.mutate(child);
        }
      }

      // New generation
      population = [...survivors.map(s => s.order), ...children];
    }

    // Get best solution
    const bestOrder = population.reduce((best, order) => {
      const fitness = GeneticPacker.evaluateFitness(order, sheetW, sheetH, kerf);
      if (!best || fitness < best.fitness) {
        return { order, fitness };
      }
      return best;
    }, null).order;

    // Pack with best ordering using FFD (fastest packer)
    return GeneticPacker.packWithOrder(bestOrder, sheetW, sheetH, kerf);
  },

  evaluateFitness: (order, sheetW, sheetH, kerf) => {
    const sheets = GeneticPacker.packWithOrder(order, sheetW, sheetH, kerf);
    let totalArea = sheets.length * sheetW * sheetH;
    let usedArea = 0;
    sheets.forEach(s => s.placements.forEach(p => usedArea += p.width * p.height));
    return (totalArea - usedArea) / totalArea; // Waste ratio
  },

  packWithOrder: (items, sheetW, sheetH, kerf) => {
    const sheets = [];
    for (const item of items) {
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

  shuffleArray: (arr) => {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  },

  crossover: (parent1, parent2) => {
    // Order crossover (OX)
    const len = parent1.length;
    const start = Math.floor(Math.random() * len);
    const end = start + Math.floor(Math.random() * (len - start));

    const child = new Array(len).fill(null);
    const usedIds = new Set();

    // Copy segment from parent1
    for (let i = start; i <= end; i++) {
      child[i] = parent1[i];
      usedIds.add(parent1[i].id);
    }

    // Fill rest from parent2 in order
    let childIdx = 0;
    for (const item of parent2) {
      if (!usedIds.has(item.id)) {
        while (child[childIdx] !== null) childIdx++;
        child[childIdx] = item;
      }
    }

    return child;
  },

  mutate: (order) => {
    // Swap two random elements
    const i = Math.floor(Math.random() * order.length);
    const j = Math.floor(Math.random() * order.length);
    [order[i], order[j]] = [order[j], order[i]];
  }
};

// Minimum usable strip width (smaller creates unusable waste)
const MIN_STRIP_WIDTH = 50; // mm

// 6. Simulated Annealing Packer
// Strategy: Temperature-based probabilistic acceptance to escape local minima
// Often achieves 2-5% better efficiency than Genetic for complex jobs
const SimulatedAnnealingPacker = {
  pack: (items, sheetW, sheetH, kerf, options = {}) => {
    if (items.length === 0) return [];

    const {
      initialTemp = 10000,
      coolingRate = 0.9995,
      minTemp = 0.01,
      iterationsPerTemp = Math.max(5, Math.floor(items.length / 2))
    } = options;

    // Start with area-sorted order
    let currentOrder = [...items].sort((a, b) => (b.width * b.height) - (a.width * a.height));
    let currentFitness = SimulatedAnnealingPacker.evaluateFitness(currentOrder, sheetW, sheetH, kerf);
    let bestOrder = [...currentOrder];
    let bestFitness = currentFitness;
    let temp = initialTemp;

    while (temp > minTemp) {
      for (let iter = 0; iter < iterationsPerTemp; iter++) {
        // Generate neighbor solution
        const neighbor = SimulatedAnnealingPacker.generateNeighbor([...currentOrder]);
        const neighborFitness = SimulatedAnnealingPacker.evaluateFitness(neighbor, sheetW, sheetH, kerf);

        const delta = neighborFitness - currentFitness;

        // Accept if better, OR probabilistically accept worse (key SA feature)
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

    // Pack with best order found
    return SimulatedAnnealingPacker.packWithOrder(bestOrder, sheetW, sheetH, kerf);
  },

  evaluateFitness: (order, sheetW, sheetH, kerf) => {
    const sheets = SimulatedAnnealingPacker.packWithOrder(order, sheetW, sheetH, kerf);
    const totalArea = sheets.length * sheetW * sheetH;
    let usedArea = 0;
    sheets.forEach(s => s.placements.forEach(p => usedArea += p.width * p.height));
    return (totalArea - usedArea) / totalArea; // Waste ratio (lower is better)
  },

  packWithOrder: (items, sheetW, sheetH, kerf) => {
    const sheets = [];
    for (const item of items) {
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

  generateNeighbor: (order) => {
    const method = Math.random();

    if (method < 0.4) {
      // Swap two random elements
      const i = Math.floor(Math.random() * order.length);
      const j = Math.floor(Math.random() * order.length);
      [order[i], order[j]] = [order[j], order[i]];
    } else if (method < 0.7) {
      // 2-opt reversal (reverse segment)
      const i = Math.floor(Math.random() * order.length);
      const j = Math.floor(Math.random() * order.length);
      const start = Math.min(i, j);
      const end = Math.max(i, j);
      const segment = order.slice(start, end + 1).reverse();
      order.splice(start, end - start + 1, ...segment);
    } else {
      // Insert move
      const from = Math.floor(Math.random() * order.length);
      const to = Math.floor(Math.random() * order.length);
      const [item] = order.splice(from, 1);
      order.splice(to, 0, item);
    }

    return order;
  }
};

// Cabinet color palette for visual grouping
const CABINET_COLORS = [
  '#d9e8ff', '#ffd9e8', '#d9ffe8', '#fff3d9', '#e8d9ff',
  '#d9fff3', '#ffe8d9', '#f3d9ff', '#d9f3ff', '#ffd9f3'
];


const nestingWorker = {
  /**
   * Processes a nesting job.
   * @param {Object} job - Job details (sheet dimensions, parts list, algorithm).
   * @returns {Object} - Nesting result (sheets, waste, svg).
   */
  processJob: async (job) => {
    const {
      sheet_width_mm = 2440,
      sheet_height_mm = 1220,
      kerf_mm = 3,
      parts = [],
      algorithm = 'guillotine', // 'guillotine', 'maxrects', 'skyline', 'ffd', 'genetic', 'simulated_annealing'
      edge_banding_thickness_mm = 0.5, // Default edge banding thickness
      defect_zones = [], // Array of {x, y, width, height, material_id?} to avoid
      offcuts = [], // Array of {width_mm, height_mm, material_id} to use before full sheets
      use_offcuts_first = false // Whether to prioritize offcuts over full sheets
    } = job;

    // Helper: Check if a placement overlaps with any defect zone
    const overlapsDefect = (x, y, w, h, materialId) => {
      return defect_zones.some(d => {
        // Only check defects for matching material or universal defects
        if (d.material_id && d.material_id !== materialId) return false;
        return x < d.x + d.width &&
          x + w > d.x &&
          y < d.y + d.height &&
          y + h > d.y;
      });
    };

    // Group items by material_id to ensure separation
    const itemsByMaterial = {};
    parts.forEach(p => {
      const matId = p.material_id || 'unknown';
      if (!itemsByMaterial[matId]) itemsByMaterial[matId] = [];

      if (!p.width || !p.height || isNaN(p.width) || isNaN(p.height)) {
        console.warn(`Skipping invalid part: ${p.name} (ID: ${p.id}) - Missing dimensions`);
        return;
      }

      // Calculate edge banding compensation
      let widthCompensation = 0;
      let heightCompensation = 0;

      if (edge_banding_thickness_mm > 0) {
        // Add thickness for each edge that has banding
        if (p.edge_left) widthCompensation += edge_banding_thickness_mm;
        if (p.edge_right) widthCompensation += edge_banding_thickness_mm;
        if (p.edge_top) heightCompensation += edge_banding_thickness_mm;
        if (p.edge_bottom) heightCompensation += edge_banding_thickness_mm;
      }

      for (let i = 0; i < p.qty; i++) {
        itemsByMaterial[matId].push({
          id: p.id || Math.random().toString(36).substr(2, 9),
          width: Number(p.width) + widthCompensation,
          height: Number(p.height) + heightCompensation,
          originalWidth: Number(p.width),
          originalHeight: Number(p.height),
          name: p.name,
          grain: p.grain_direction,
          material_id: matId,
          cabinet_id: p.cabinet_id || null, // For cabinet grouping/color coding
          edgeCompensation: { width: widthCompensation, height: heightCompensation }
        });
      }
    });

    let allSheets = [];

    // Process each material group separately
    for (const matId of Object.keys(itemsByMaterial)) {
      const materialItems = itemsByMaterial[matId];
      let sheets = [];

      // Select algorithm
      switch (algorithm) {
        case 'maxrects':
          sheets = MaxRectsPacker.pack(materialItems, sheet_width_mm, sheet_height_mm, kerf_mm);
          break;
        case 'skyline':
          sheets = SkylinePacker.pack(materialItems, sheet_width_mm, sheet_height_mm, kerf_mm);
          break;
        case 'ffd':
          sheets = FFDPacker.pack(materialItems, sheet_width_mm, sheet_height_mm, kerf_mm);
          break;
        case 'genetic':
          sheets = GeneticPacker.pack(materialItems, sheet_width_mm, sheet_height_mm, kerf_mm);
          break;
        case 'simulated_annealing':
          sheets = SimulatedAnnealingPacker.pack(materialItems, sheet_width_mm, sheet_height_mm, kerf_mm);
          break;
        case 'guillotine':
        default:
          sheets = GuillotinePacker.pack(materialItems, sheet_width_mm, sheet_height_mm, kerf_mm);
          break;
      }

      // Tag sheets with material ID
      sheets.forEach(s => s.material_id = matId);
      allSheets = allSheets.concat(sheets);
    }

    // Calculate stats
    let totalArea = 0;
    let usedArea = 0;
    let totalParts = 0;

    allSheets.forEach(s => {
      totalArea += (s.width * s.height);
      s.placements.forEach(p => {
        usedArea += (p.width * p.height);
        totalParts++;
      });
    });

    const wastePct = totalArea > 0 ? ((totalArea - usedArea) / totalArea) * 100 : 0;

    // Cost analysis (using job-provided costs or defaults)
    const sheetCostPerSheet = job.sheet_cost || 50; // Default $50 per sheet
    const laborCostPerHour = job.labor_cost_per_hour || 25; // Default $25/hr
    const cutsPerMinute = job.cuts_per_minute || 2; // Default 2 cuts/min

    const materialCost = allSheets.length * sheetCostPerSheet;
    const wastedMaterialCost = (wastePct / 100) * materialCost;
    const estimatedCutTimeMin = totalParts / cutsPerMinute;
    const laborCost = (estimatedCutTimeMin / 60) * laborCostPerHour;
    const totalCost = materialCost + laborCost;

    // Generate SVG for all sheets (summary)
    const svg = generateSVG(allSheets);

    // Generate individual SVGs for each sheet
    allSheets.forEach((sheet, index) => {
      sheet.svg = generateIndividualSVG(sheet, index);
    });

    return {
      sheets: allSheets,
      stats: {
        total_sheets: allSheets.length,
        total_parts: totalParts,
        total_area_m2: totalArea / 1000000,
        used_area_m2: usedArea / 1000000,
        waste_pct: wastePct,
        efficiency_pct: 100 - wastePct
      },
      cost_analysis: {
        material_cost: Number(materialCost.toFixed(2)),
        wasted_material_cost: Number(wastedMaterialCost.toFixed(2)),
        estimated_cut_time_min: Number(estimatedCutTimeMin.toFixed(1)),
        labor_cost: Number(laborCost.toFixed(2)),
        total_cost: Number(totalCost.toFixed(2)),
        cost_per_part: totalParts > 0 ? Number((totalCost / totalParts).toFixed(2)) : 0
      },
      svg: svg,
      algorithm: algorithm
    };
  },

  /**
   * Compares all algorithms and returns results for each.
   * @param {Object} job - Job details (sheet dimensions, parts list).
   * @returns {Object} - Comparison results with waste % for each algorithm.
   */
  compareAllAlgorithms: async (job) => {
    const algorithms = ['guillotine', 'maxrects', 'skyline', 'ffd', 'genetic', 'simulated_annealing'];
    const results = {};

    for (const algo of algorithms) {
      try {
        const result = await nestingWorker.processJob({ ...job, algorithm: algo });
        results[algo] = {
          name: {
            'guillotine': 'Guillotine (Best Area)',
            'maxrects': 'Maximal Rectangles',
            'skyline': 'Skyline',
            'ffd': 'First Fit Decreasing',
            'genetic': 'Genetic Algorithm',
            'simulated_annealing': 'Simulated Annealing'
          }[algo],
          sheets: result.stats.total_sheets,
          waste_pct: result.stats.waste_pct,
          used_area_m2: result.stats.used_area_m2,
          total_area_m2: result.stats.total_area_m2,
          svg: result.svg,
          fullResult: result
        };
      } catch (e) {
        console.error(`Algorithm ${algo} failed:`, e);
        results[algo] = { name: algo, error: e.message };
      }
    }

    // Find best algorithm (lowest waste)
    let bestAlgo = null;
    let lowestWaste = Infinity;
    for (const [algo, res] of Object.entries(results)) {
      if (!res.error && res.waste_pct < lowestWaste) {
        lowestWaste = res.waste_pct;
        bestAlgo = algo;
      }
    }

    return {
      comparison: results,
      recommended: bestAlgo,
      recommended_name: results[bestAlgo]?.name,
      recommended_waste_pct: lowestWaste
    };
  },

  /**
   * Compares algorithms in PARALLEL using worker threads.
   * Much faster than sequential comparison for heavy algorithms like SA and Genetic.
   * @param {Object} job - Job details (sheet dimensions, parts list).
   * @returns {Object} - Comparison results with waste % and timing for each algorithm.
   */
  compareAllAlgorithmsParallel: async (job) => {
    const { sheet_width_mm = 2440, sheet_height_mm = 1220, kerf_mm = 3, parts = [] } = job;

    // Prepare items (flatten quantities)
    const items = [];
    parts.forEach(p => {
      if (!p.width || !p.height) return;
      for (let i = 0; i < (p.qty || 1); i++) {
        items.push({
          id: p.id || Math.random().toString(36).substr(2, 9),
          width: Number(p.width),
          height: Number(p.height),
          name: p.name,
          grain: p.grain_direction,
          cabinet_id: p.cabinet_id
        });
      }
    });

    // Algorithms to run in parallel (only workers that are thread-safe)
    const workerAlgorithms = ['ffd', 'simulated_annealing'];
    const sequentialAlgorithms = ['guillotine', 'maxrects', 'skyline', 'genetic'];

    const workerPath = path.join(__dirname, 'nestingWorker.thread.js');
    const startTime = Date.now();
    const results = {};

    // Run worker-compatible algorithms in parallel
    const workerPromises = workerAlgorithms.map(algorithm => {
      return new Promise((resolve) => {
        try {
          const worker = new Worker(workerPath, {
            workerData: {
              algorithm,
              items,
              sheetW: sheet_width_mm,
              sheetH: sheet_height_mm,
              kerf: kerf_mm
            }
          });

          const timeout = setTimeout(() => {
            worker.terminate();
            resolve({ algorithm, success: false, error: 'Worker timeout' });
          }, 30000); // 30 second timeout

          worker.on('message', (result) => {
            clearTimeout(timeout);
            resolve(result);
          });

          worker.on('error', (err) => {
            clearTimeout(timeout);
            resolve({ algorithm, success: false, error: err.message });
          });
        } catch (err) {
          resolve({ algorithm, success: false, error: err.message });
        }
      });
    });

    // Run sequential algorithms concurrently
    const sequentialPromises = sequentialAlgorithms.map(async (algo) => {
      try {
        const result = await nestingWorker.processJob({ ...job, algorithm: algo });
        return {
          algorithm: algo,
          sheets: result.stats.total_sheets,
          waste_pct: result.stats.waste_pct,
          success: true
        };
      } catch (e) {
        return { algorithm: algo, success: false, error: e.message };
      }
    });

    // Wait for all
    const allResults = await Promise.all([...workerPromises, ...sequentialPromises]);
    const totalTime = Date.now() - startTime;

    // Organize results
    const algorithmNames = {
      'guillotine': 'Guillotine (Best Area)',
      'maxrects': 'Maximal Rectangles',
      'skyline': 'Skyline',
      'ffd': 'First Fit Decreasing',
      'genetic': 'Genetic Algorithm',
      'simulated_annealing': 'Simulated Annealing'
    };

    for (const r of allResults) {
      if (r.success) {
        results[r.algorithm] = {
          name: algorithmNames[r.algorithm] || r.algorithm,
          sheets: r.sheets,
          waste_pct: r.waste_pct,
          duration_ms: r.duration_ms || null
        };
      } else {
        results[r.algorithm] = {
          name: algorithmNames[r.algorithm] || r.algorithm,
          error: r.error
        };
      }
    }

    // Find best
    let bestAlgo = null;
    let lowestWaste = Infinity;
    for (const [algo, res] of Object.entries(results)) {
      if (!res.error && res.waste_pct < lowestWaste) {
        lowestWaste = res.waste_pct;
        bestAlgo = algo;
      }
    }

    return {
      comparison: results,
      recommended: bestAlgo,
      recommended_name: results[bestAlgo]?.name,
      recommended_waste_pct: lowestWaste,
      total_comparison_time_ms: totalTime,
      parallel: true
    };
  }
};

function getSheetInnerSVG(sheet, index, scale) {
  let content = '';
  const sheetW = sheet.width * scale;
  const sheetH = sheet.height * scale;

  // Sheet outline
  content += `<rect x="0" y="0" width="${sheetW}" height="${sheetH}" fill="#f0f0f0" stroke="#333" stroke-width="1"/>`;

  // Add material ID to sheet label
  const label = `Sheet ${index + 1} (Mat: ${sheet.material_id})`;
  content += `<text x="5" y="-5" font-family="Arial" font-size="12" fill="#333">${label}</text>`;

  // Build cabinet color map for this sheet
  const cabinetIds = [...new Set(sheet.placements.map(p => p.cabinet_id).filter(Boolean))];
  const cabinetColorMap = {};
  cabinetIds.forEach((cabId, idx) => {
    cabinetColorMap[cabId] = CABINET_COLORS[idx % CABINET_COLORS.length];
  });

  // Parts
  sheet.placements.forEach(p => {
    const x = p.x * scale;
    const y = p.y * scale;
    const w = p.width * scale;
    const h = p.height * scale;

    // Use cabinet color if available, otherwise default blue
    const fillColor = p.cabinet_id ? (cabinetColorMap[p.cabinet_id] || '#d9e8ff') : '#d9e8ff';
    const strokeColor = p.cabinet_id ? '#333' : '#0050b3';

    content += `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fillColor}" stroke="${strokeColor}" stroke-width="0.5"/>`;

    // Smart Text Logic
    const fontSize = Math.min(10, Math.min(w, h) / 2); // Dynamic font size based on part size
    if (fontSize > 4) { // Only show text if it fits reasonably
      let transform = '';
      let textX = x + w / 2;
      let textY = y + h / 2;

      // If part is tall and narrow, rotate text 90 degrees
      if (h > w * 1.5) {
        transform = `transform="rotate(90, ${textX}, ${textY})"`;
      }

      // Truncate name if too long
      const charLimit = Math.floor((h > w * 1.5 ? h : w) / (fontSize * 0.6));
      let displayName = p.name;
      if (displayName.length > charLimit) {
        displayName = displayName.substring(0, charLimit - 1) + '.';
      }

      content += `<text x="${textX}" y="${textY}" ${transform} font-family="Arial" font-size="${fontSize}" text-anchor="middle" dominant-baseline="middle" fill="#000">${displayName}</text>`;

      // Add Dimensions
      const dimFontSize = Math.max(3, fontSize * 0.7);
      if (h > 8 && w > 8) {
        // Width (bottom edge, moved up)
        content += `<text x="${x + w / 2}" y="${y + h - 2.5}" font-family="Arial" font-size="${dimFontSize}" text-anchor="middle" fill="#555">${Math.round(p.width)}</text>`;
        // Height (left edge)
        const fx = x + 1.5; // reduced offset slightly since hanging pushes it right
        let fy = y + h / 2; // font y position
        // If part is narrow, move height label to top to avoid overlapping centered name
        if (w < 20 && h > 30) {
          fy = y + h * 0.15;
        }
        // dominant-baseline="hanging" pushes text to the "right" (relative to reading direction for vertical text), or "inside" the part
        content += `<text x="${fx}" y="${fy}" transform="rotate(-90, ${fx}, ${fy})" font-family="Arial" font-size="${dimFontSize}" text-anchor="middle" dominant-baseline="hanging" fill="#555">${Math.round(p.height)}</text>`;
      }

    }
  });

  return content;
}

function generateIndividualSVG(sheet, index) {
  const scale = 0.1;
  const inner = getSheetInnerSVG(sheet, index, scale);
  const w = sheet.width * scale;
  const h = sheet.height * scale;
  // Add some padding to viewBox for the label
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h + 20}" viewBox="0 -20 ${w} ${h + 20}">${inner}</svg>`;
}

function generateSVG(sheets) {
  let svgContent = '';
  const scale = 0.1;
  const gap = 50;

  let currentY = 0;

  sheets.forEach((sheet, index) => {
    const inner = getSheetInnerSVG(sheet, index, scale);
    const sheetH = sheet.height * scale;

    svgContent += `<g transform="translate(0, ${currentY})">${inner}</g>`;
    currentY += sheetH + gap;
  });

  const totalHeight = currentY;
  const maxWidth = sheets.length > 0 ? sheets[0].width * scale : 0;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${maxWidth}" height="${totalHeight}" viewBox="0 -20 ${maxWidth} ${totalHeight + 20}">${svgContent}</svg>`;
}

module.exports = nestingWorker;