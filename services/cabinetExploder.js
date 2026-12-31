const cabinetExploder = {
  /**
   * Explodes a cabinet instance into a list of parts based on its parameters.
   * @param {Object} params - Cabinet parameters (width, height, depth, material_thickness, etc.)
   * @returns {Object} - Object containing parts list, edge banding length, and hardware list.
   */
  explode: (params) => {
    const {
      width,
      height,
      depth,
      material_thickness = 18,
      back_thickness = 6,
      toe_kick_height = 100,
      type = 'base', // 'base' or 'wall'
    } = params;

    const parts = [];
    let edgeBandingLength = 0; // in mm

    // Check if custom part definitions are provided
    if (params.partDefinitions && Array.isArray(params.partDefinitions) && params.partDefinitions.length > 0) {
      try {
        params.partDefinitions.forEach(def => {
          // Prepare context for formula evaluation
          // We support width, height, depth, thickness_mm, etc.
          // Formulas can use these variables.

          const evaluateFormula = (formula) => {
            if (typeof formula === 'number') return formula;
            if (!formula) return 0;
            try {
              // Create richer context with aliases
              const context = { ...params };
              // Add aliases
              context.thickness = params.material_thickness;
              context.thickness_mm = params.material_thickness;
              context.Thickness = params.material_thickness;

              // Add Capitalized versions
              Object.keys(params).forEach(key => {
                const capKey = key.charAt(0).toUpperCase() + key.slice(1);
                context[capKey] = params[key];
              });

              // Also standardized Width, Height, Depth just in case
              context.Width = params.width;
              context.Height = params.height;
              context.Depth = params.depth;

              const keys = Object.keys(context);
              const values = Object.values(context);

              // Safe(r) evaluation using Function
              return new Function(...keys, `return ${formula}`)(...values);
            } catch (e) {
              console.error(`Error evaluating formula "${formula}":`, e.message);
              return 0;
            }
          };

          const qty = Number(def.qty) || 1;
          const w = evaluateFormula(def.width_formula);
          const h = evaluateFormula(def.height_formula);
          const t = def.thickness_mm || material_thickness;

          parts.push({
            name: def.name,
            qty: qty,
            width: w,
            height: h,
            thickness: t,
            material: def.material || 'Standard Melamine'
          });

          // Estimate edge banding
          // Defaulting to generic calc if not specified in def
          // (2 * (w + h)) for full banding, or customize
          edgeBandingLength += (2 * (w + h)) * qty;
        });

        // Add hardware if defined in definitions (future) or just standard default hardware for now
        // To keep it compatible, we might need hardware definitions too. 
        // For now, let's keep the default hardware logic OR add a 'hardware' section to definitions.
        // But user asked for "formula to calculate each part size". 
        // Let's rely on default hardware logic below for now, unless we want to make that parametric too.
        // The default hardware logic uses 'door' parts presence to calculate hinges. 
        // If dynamic parts are named 'Door', we can try to infer.
        // But for fully custom, better to rely on what's there.
        // Let's allow fall-through to hardware calculation, ensuring variables like 'doorQty' are updated?
        // Actually, variables like `doorQty` are local variables in the default block.
        // So we need to re-calculate them or handle hardware separately.

        // Simple hardware inference based on part names
        const doorPart = parts.find(p => p.name.toLowerCase().includes('door'));
        const doorQty = doorPart ? doorPart.qty : 0;
        const doorHeight = doorPart ? doorPart.height : 0;

        const hardware = [];
        if (doorQty > 0) {
          const hingesPerDoor = doorHeight > 900 ? 3 : 2;
          hardware.push({ type: 'Hinge', qty: doorQty * hingesPerDoor });
          hardware.push({ type: 'Handle', qty: doorQty });
        }
        if (type === 'base') {
          hardware.push({ type: 'Leg Leveler', qty: 4 });
        }

        return { parts, edgeBandingLength, hardware };

      } catch (err) {
        console.error('Error processing part definitions:', err);
        // Fallback to default if error? Or throw?
        // Let's return empty or partial to avoid crashing
        return { parts, edgeBandingLength, hardware: [] };
      }
    }

    // Default Logic starts here (existing code)
    // Helper to add part
    const addPart = (name, qty, w, h, banding = 0) => {
      parts.push({
        name,
        qty,
        width: w,
        height: h,
        thickness: material_thickness,
        material: 'Standard Melamine' // Placeholder
      });
      edgeBandingLength += banding * qty;
    };

    // 1. Sides (Left & Right)
    // For base cabinets, sides usually go to the floor or sit on toe kick. 
    // Assuming simple box construction where sides sit on bottom or sandwich bottom.
    // Let's assume sides go full height minus toe kick for base.
    const sideHeight = type === 'base' ? height - toe_kick_height : height;
    const sideWidth = depth;
    addPart('Side Panel', 2, sideWidth, sideHeight, sideHeight + sideWidth * 2); // Banding front + top/bottom

    // 2. Top & Bottom
    // Assuming sides sandwich top/bottom
    const horzWidth = width - (2 * material_thickness);
    const horzDepth = depth;
    addPart('Bottom Panel', 1, horzWidth, horzDepth, horzWidth); // Banding front

    if (type === 'wall') {
      addPart('Top Panel', 1, horzWidth, horzDepth, horzWidth); // Banding front
    } else {
      // Base cabinets might have stretchers instead of full top
      addPart('Top Stretcher', 2, horzWidth, 100, horzWidth); // Front/Back stretchers
    }

    // 3. Back Panel
    // Assuming groove or rabbet, but for simplicity let's say it's nailed on back or in groove
    // Let's assume full coverage for simplicity
    const backHeight = type === 'base' ? height - toe_kick_height : height;
    const backWidth = width;
    parts.push({
      name: 'Back Panel',
      qty: 1,
      width: backWidth,
      height: backHeight,
      thickness: back_thickness,
      material: 'Backing Board'
    });

    // 4. Shelves
    const shelfCount = params.shelf_count || (type === 'base' ? 1 : 2);
    if (shelfCount > 0) {
      // Shelves usually slightly shallower and narrower
      const shelfWidth = width - (2 * material_thickness) - 2; // 1mm clearance each side
      const shelfDepth = depth - 20; // Setback
      addPart('Adjustable Shelf', shelfCount, shelfWidth, shelfDepth, shelfWidth); // Banding front
    }

    // 5. Doors
    // Assuming full overlay single door for width < 600, double for > 600
    const doorHeight = type === 'base' ? height - toe_kick_height - 4 : height - 4; // 2mm gap top/bottom
    let doorWidth;
    let doorQty;

    if (width > 600) {
      doorQty = 2;
      doorWidth = (width / 2) - 3; // Gap center and sides
    } else {
      doorQty = 1;
      doorWidth = width - 4; // Gap sides
    }
    addPart('Door', doorQty, doorWidth, doorHeight, (doorWidth + doorHeight) * 2); // Banding all sides

    // Hardware Calculation
    const hardware = [];
    // Hinges: 2 per door usually, 3 if tall
    const hingesPerDoor = doorHeight > 900 ? 3 : 2;
    hardware.push({ type: 'Hinge', qty: doorQty * hingesPerDoor });

    // Handles
    hardware.push({ type: 'Handle', qty: doorQty });

    // Shelf supports
    if (shelfCount > 0) {
      hardware.push({ type: 'Shelf Support', qty: shelfCount * 4 });
    }

    // 5. Doors
    // ... default logic ...
    // Since we returned early if partDefinitions existed, checking here is redundant for that case.
    // However, the original code had Hardware Calculation at bottom.
    // I moved hardware calculation for custom parts INSIDE the if block and returned.
    // So the code below is ONLY for default path.

    // ... (rest of default logic) ...

    return {
      parts,
      edgeBandingLength, // mm
      hardware
    };
  }
};

module.exports = cabinetExploder;