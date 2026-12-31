const { getDatabase } = require('../database/init');

class TemplateService {
    constructor() {
        this.db = null;
    }

    async initialize() {
        this.db = await getDatabase();
        // Cache materials for lookup
        this.materials = await this.db.all('SELECT id, name FROM materials');
        return this;
    }

    findMaterialId(polyboardName, thickness, isEdgeBanding = false) {
        if (!this.materials) return null;
        const search = polyboardName.toUpperCase().trim();

        // Strategy 0: Exact match
        let match = this.materials.find(m => m.name.toUpperCase() === search);
        if (match) return match.id;

        // Strategy 1: Smart Code Extraction (e.g. "A610 1mm" -> "A610")
        // We assume the first word is often the code
        const code = search.split(' ')[0];

        let candidates = this.materials.filter(m => m.name.toUpperCase().includes(code));

        if (candidates.length === 0) {
            // Fallback: simple contains
            candidates = this.materials.filter(m => m.name.toUpperCase().includes(search));
        }

        // Strategy 2: Thickness Filtering with Tolerance
        if (thickness) {
            const tolerance = 0.3; // 1mm can match 0.8mm
            const thicknessMatches = candidates.filter(m => {
                // Heuristic: Extract thickness from DB name (e.g. "0.8mm", "18mm", "18/...")
                const nameThickMatch = m.name.match(/(\d+(\.\d+)?)mm/i) || m.name.match(/(\d+(\.\d+)?)\//);
                if (nameThickMatch) {
                    const dbThickness = parseFloat(nameThickMatch[1]);
                    return Math.abs(dbThickness - thickness) <= tolerance;
                }
                return false; // If we can't guess thickness from name, exclude it if we are strict
            });

            if (thicknessMatches.length > 0) {
                candidates = thicknessMatches;
            }
        }

        // Strategy 3: Prioritize Edge Banding keywords if isEdgeBanding
        if (isEdgeBanding) {
            const ebMatches = candidates.filter(m =>
                m.name.toUpperCase().includes('MM') && // Edge banding usually has explicit "mm" or "edge"
                !m.name.includes('*') // Sheets usually calculate area "2100*2800"
            );
            if (ebMatches.length > 0) return ebMatches[0].id; // Return best guess
        } else {
            // For sheets, prioritize "2100*2800" or similar sheet dimensions
            const sheetMatches = candidates.filter(m => m.name.includes('*') || m.name.includes('x'));
            if (sheetMatches.length > 0) return sheetMatches[0].id;
        }

        return candidates.length > 0 ? candidates[0].id : null;
    }

    /**
     * converts Polyboard extracted parts to internal partDefinitions format
     */
    mapPolyboardToTemplate(polyboardData) {
        return polyboardData.parts.map(part => {
            const materialId = this.findMaterialId(part.material, part.dimensions.thickness, false);

            // Resolve Edge Banding IDs too
            const resolvedEdgeBanding = (part.edgeBanding || []).map(eb => ({
                ...eb,
                material_id: this.findMaterialId(eb.name, eb.thickness, true)
            }));

            return {
                name: part.name,
                qty: part.quantity,
                width_formula: part.dimensions.width.toString(),
                height_formula: part.dimensions.length.toString(), // Polyboard Length = Height usually in vertical panels
                thickness_mm: part.dimensions.thickness,
                grain_direction: "Length",
                material: part.material,
                material_id: materialId, // Linked ID
                operations: part.operations,
                edge_banding: resolvedEdgeBanding,
                shape_data: part.shapeData || []
            };
        });
    }

    /**
     * Creates a new cabinet template from Polyboard data
     * @param {Object} polyboardData - Data extracted from PolyboardExtractor
     * @param {string} templateName - Name for the new template
     */
    async createFromPolyboard(polyboardData, templateName) {
        if (!this.db) await this.initialize();

        const partDefinitions = this.mapPolyboardToTemplate(polyboardData);

        // Calculate Bounding Box to guess default params (Global Dims)
        let maxW = 0, maxH = 0, maxD = 0;

        // Pass 1: find max dimensions
        partDefinitions.forEach(p => {
            const dim1 = parseFloat(p.width_formula);
            const dim2 = parseFloat(p.height_formula);
            if (dim1 > maxW) maxW = dim1;
            if (dim2 > maxH) maxH = dim2;
            // Heuristic: Depth is often the larger dimension of Side panels that isn't Height,
            // or the smaller dimension of Top/Bottom panels.
            // For now, let's look for a common "depth-like" dimension (e.g. 300-800mm range) that repeats?
            // Or simpler: User usually sets Depth manually. Let's assume maxW might be Width.
        });

        // Refining MaxH vs MaxW
        // In Polyboard, usually:
        // Tall cabinets: Height >> Width
        // Base/Wall: Width can be > Height
        // Let's assume the largest dim is Height for now if ratio > 1.2, else defaults.
        // Actually, for "Smart Inference", we need these "Detected Globals" to be accurate to generate formulas.
        // Let's try to deduce from specific part names if possible.

        const sidePanel = partDefinitions.find(p => p.name.toLowerCase().includes('side'));
        if (sidePanel) {
            // Side panel usually: Length = Height (approx), Width = Depth
            // NOTE: Polyboard 'Length' is usually the grain direction / long side.
            const d1 = parseFloat(sidePanel.width_formula);
            const d2 = parseFloat(sidePanel.height_formula);
            maxH = Math.max(d1, d2);
            maxD = Math.min(d1, d2);

            // Then logic for MaxW? 
            // Look for 'Top', 'Bottom', 'Shelf'
            const horzPanel = partDefinitions.find(p => ['top', 'bottom', 'shelf', 'floor'].some(s => p.name.toLowerCase().includes(s)));
            if (horzPanel) {
                const hd1 = parseFloat(horzPanel.width_formula);
                const hd2 = parseFloat(horzPanel.height_formula);
                // One of these should match maxD roughly
                if (Math.abs(hd1 - maxD) < 5) maxW = hd2;
                else if (Math.abs(hd2 - maxD) < 5) maxW = hd1;
                else maxW = Math.max(hd1, hd2); // Fallback
            }
        }

        // Fallback defaults if inference failed
        if (maxH === 0) maxH = 2000;
        if (maxW === 0) maxW = 1000;
        if (maxD === 0) maxD = 600;

        const globalDims = { Width: maxW, Height: maxH, Depth: maxD };

        // Basic metadata
        const description = `Imported from ${polyboardData.source_file}`;

        // Apply Smart Inference to convert numbers to formulas
        const smartParts = this.applySmartInference(partDefinitions, globalDims);

        const paramsSchema = {
            is_static: polyboardData.is_static || false, // Store static flag
            width: { type: 'number', default: 600, label: 'Width' },
            height: { type: 'number', default: 720, label: 'Height' },
            depth: { type: 'number', default: 560, label: 'Depth' }
        };

        const query = `
            INSERT INTO cabinet_templates (
                name, description, part_definitions, params_schema, created_at
            ) VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
        `;

        const params = [
            templateName,
            description,
            JSON.stringify(smartParts),
            JSON.stringify(paramsSchema)
        ];

        try {
            const result = await this.db.run(query, params);
            return {
                id: result.lastID,
                name: templateName,
                part_count: smartParts.length,
                inferred_dims: globalDims
            };
        } catch (err) {
            console.error('Error creating template:', err);
            throw err;
        }
    }

    /**
     * Tries to convert static dimensions into parametric formulas based on global dimensions.
     * @param {Array} parts - List of part definitions with numeric strings
     * @param {Object} globals - { Width, Height, Depth }
     */
    applySmartInference(parts, globals) {
        const { Width, Height, Depth } = globals;
        const tolerance = 1.0; // mm

        // Common thickness
        const Thickness = 18;

        return parts.map(part => {
            const w = parseFloat(part.width_formula);
            const h = parseFloat(part.height_formula);

            const inferFormula = (val) => {
                // Exact checks
                if (Math.abs(val - Width) <= tolerance) return 'Width';
                if (Math.abs(val - Height) <= tolerance) return 'Height';
                if (Math.abs(val - Depth) <= tolerance) return 'Depth';

                // Offset checks (Width - 2*Thickness, etc)
                // We test common cabinet construction parameter offsets
                if (Math.abs(val - (Width - 2 * Thickness)) <= tolerance) return 'Width - (2 * Thickness)';
                if (Math.abs(val - (Height - 100)) <= tolerance) return 'Height - 100'; // Toe kick
                if (Math.abs(val - (Height - 2 * Thickness)) <= tolerance) return 'Height - (2 * Thickness)';
                if (Math.abs(val - (Depth - 20)) <= tolerance) return 'Depth - 20'; // Shelf setback

                // Return original static value if no pattern matches
                return val.toString();
            };

            return {
                ...part,
                width_formula: inferFormula(w),
                height_formula: inferFormula(h)
            };
        });
    }

    async getTemplateById(id) {
        if (!this.db) await this.initialize();
        return await this.db.get('SELECT * FROM cabinet_templates WHERE id = ?', [id]);
    }
}

module.exports = new TemplateService();
