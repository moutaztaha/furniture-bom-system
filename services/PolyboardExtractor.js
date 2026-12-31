const fs = require('fs');
const { PDFParse } = require('pdf-parse');

class PolyboardExtractor {
    /**
     * Extracts text from a Polyboard PDF file.
     * @param {string} pdfPath - Absolute path to the PDF file.
     * @returns {Promise<string>} - Extracted text content.
     */
    async extractText(pdfPath) {
        if (!fs.existsSync(pdfPath)) {
            throw new Error(`File not found: ${pdfPath}`);
        }
        const dataBuffer = fs.readFileSync(pdfPath);
        const parser = new PDFParse({ data: dataBuffer });
        const result = await parser.getText();
        await parser.destroy();
        return result.text;
    }

    /**
     * Parses the extracted text to find cabinet parts and their details.
     * @param {string} text - Raw text extracted from PDF.
     * @param {string} sourceFile - Name of the source file.
     * @returns {Object} - Structured CabinetTemplate object.
     */
    parseCabinetDetails(text, sourceFile, options = {}) {
        const parts = [];
        const lines = text.split('\n');

        let currentPart = null;

        // Regex Patterns
        const partHeaderRegex = /^(\d+)\s+-\s+(.+?)\s+([A-Za-z0-9 ]+)\s+Height:\s+([\d.]+)\s+Width:\s+([\d.]+)\s+Thickness:\s+([\d.]+)/;
        const quantityRegex = /Quantity:\s+(\d+)/; // Often on the same line or next
        const holeRegex = /([A-Z])\s+\(([\d.-]+),\s*([\d.-]+)\)/;
        const drillingDefRegex = /([A-Z])\s+\((\d+)\)\s+Diameter:\s+([\d.]+)\s+Depth:\s+([\d.]+)/;
        const grooveRegex = /Groove\s+(Vertical|Horizontal)\s+Face\s+(\d+)\s+X-Position:\s+([\d.]+)\s+Y-Position:\s+([\d.]+)\s+Width:\s+([\d.]+)\s+Length:\s+([\d.]+)\s+Depth:\s+([\d.]+)/;

        // Edge banding is inferred from "Face" sections pattern, e.g. "A610 1mm, 1.0 mm"
        // This is complex as it relies on context. For now, we will look for specific edge banding patterns.

        // Helper to finalize a part
        const pushCurrentPart = () => {
            if (currentPart) {
                parts.push(currentPart);
                currentPart = null;
            }
        };

        // Temporary storage for drilling definitions per part (e.g. A = Dia 10, Depth 12)
        let drillingDefinitions = {};
        let currentFace = 1; // Default to Face 1

        for (let i = 0; i < lines.length; i++) {
            const line = lines[i].trim();
            if (!line) continue;

            const headerMatch = line.match(partHeaderRegex);
            if (headerMatch) {
                pushCurrentPart();

                // Parse header
                currentPart = {
                    index: headerMatch[1],
                    name: headerMatch[2].trim(),
                    material: headerMatch[3].trim(),
                    dimensions: {
                        length: parseFloat(headerMatch[4]), // Implies Grain Direction
                        width: parseFloat(headerMatch[5]),
                        thickness: parseFloat(headerMatch[6])
                    },
                    quantity: 1,
                    operations: [],
                    edgeBanding: [],
                    shapeData: [] // Store contour points
                };
                drillingDefinitions = {};
                currentFace = 1; // Reset face for new part

                // Check for quantity on the same line (it might be wrapped or at the end)
                // The regex usually matches start, so we check the whole line for Quantity if not captured
                const qtyMatch = line.match(/Quantity:\s*(\d+)/i);
                if (qtyMatch) {
                    currentPart.quantity = parseInt(qtyMatch[1]);
                }
                continue;
            }

            if (currentPart) {
                // If we didn't find quantity yet, check subsequent lines closely after header
                if (line.includes('Quantity:') && !line.match(partHeaderRegex)) {
                    const qtyMatch = line.match(/Quantity:\s*(\d+)/i);
                    if (qtyMatch) currentPart.quantity = parseInt(qtyMatch[1]);
                }

                // Face Detection
                if (line.match(/^Face\s+1$/i)) {
                    currentFace = 1;
                    continue;
                }
                if (line.match(/^Face\s+2$/i)) {
                    currentFace = 2;
                    continue;
                }

                // Drilling Definitions
                const drillDefMatch = line.match(drillingDefRegex);
                if (drillDefMatch) {
                    drillingDefinitions[drillDefMatch[1]] = {
                        diameter: parseFloat(drillDefMatch[3]),
                        depth: parseFloat(drillDefMatch[4])
                    };
                    continue;
                }

                // Hole Coordinates (e.g., A (417.0, -8.5))
                const holeMatch = line.match(holeRegex);
                if (holeMatch) {
                    const type = holeMatch[1];
                    const x = parseFloat(holeMatch[2]);
                    const y = parseFloat(holeMatch[3]);

                    if (drillingDefinitions[type]) {
                        currentPart.operations.push({
                            type: 'hole',
                            face: currentFace, // Assign current face
                            code: type,
                            ...drillingDefinitions[type],
                            x: x,
                            y: y
                        });
                    }
                    continue;
                }

                // Grooves
                const grooveMatch = line.match(grooveRegex);
                if (grooveMatch) {
                    currentPart.operations.push({
                        type: 'groove',
                        face: parseInt(grooveMatch[2]), // Groove usually has explicit face in regex
                        orientation: grooveMatch[1],
                        x: parseFloat(grooveMatch[3]),
                        y: parseFloat(grooveMatch[4]),
                        width: parseFloat(grooveMatch[5]),
                        length: parseFloat(grooveMatch[6]),
                        depth: parseFloat(grooveMatch[7])
                    });
                    continue;
                }

                // Shape/Contour Data (Block of numbers)
                // Regex: Starts with number, contains only numbers, spaces, dots, dashes
                // Avoid matching "Quantiy: 1" or headers.
                // We assume shape data comes AFTER main headers and is a list of coords
                const shapeDataRegex = /^[\d\s.-]+$/;
                if (shapeDataRegex.test(line) && line.length > 10) {
                    // Simple heuristic: Line is just numbers and long enough to be data
                    // We split and parse
                    const nums = line.split(/\s+/).map(n => parseFloat(n)).filter(n => !isNaN(n));
                    if (nums.length > 0) {
                        currentPart.shapeData.push(nums);
                    }
                    continue;
                }

                // Edge Banding Pattern: "Name, Thickness mm" - Example: "A610 1mm, 1.0 mm"
                // This regex is safer: Name + comma + Thickness + mm
                const edgeBandingRegex = /^(.+?),\s*([\d.]+)\s*mm$/;

                const ebMatch = line.match(edgeBandingRegex);
                if (ebMatch) {
                    const name = ebMatch[1].trim();
                    const thick = parseFloat(ebMatch[2]);
                    currentPart.edgeBanding.push({
                        name: name,
                        thickness: thick
                        // Length is typically the length of the side it is applied to.
                        // But without ordering info, we can't map to Length/Width easily yet.
                    });
                    continue;
                }
            }
        }
        pushCurrentPart(); // Ensure the last part is added before processing formulas

        // --- Smart Formula Generation Logic ---
        if (options.generateFormulas) {
            // 1. Infer Global Cabinet Dimensions & Properties
            const cabinetProps = this.inferCabinetProperties(parts);

            // 1b. Detect Zones from Holes (Vertical Divisions)
            const zones = this.detectZones(parts, cabinetProps);
            cabinetProps.zones = zones;

            console.log('[PolyboardExtractor] Inferred Props:', cabinetProps);

            // 2. Assign Formulas based on Roles
            parts.forEach(part => {
                this.assignPartFormula(part, cabinetProps);
            });
        }


        return {
            source_file: sourceFile,
            parts: parts,
            is_static: options.generateFormulas === false // Explicitly check for false
        };
    }

    /**
     * Infers global cabinet dimensions (H, W, D) and structural thicknesses from parts.
     */
    inferCabinetProperties(parts) {
        // Find specific structural parts to anchor dimensions
        const top = parts.find(p => p.name.toLowerCase().includes('top'));
        const bottom = parts.find(p => p.name.toLowerCase().includes('bottom'));
        const side = parts.find(p => p.name.toLowerCase().includes('side')); // Matches "Left Side", "Right Side"
        const back = parts.find(p => p.name.toLowerCase().includes('back'));
        const division = parts.find(p => p.name.toLowerCase().includes('division')); // "Vertical Division"

        // Default: Use global max bounding box if specific parts not found
        // But "Top" is usually the best indicator for W and D (if it's a cover top)

        let W = 0, D = 0, H = 0;
        let sideThk = 18; // Default
        let divThk = 18;
        let topThk = 18;
        let numDivisions = parts.filter(p => p.name.toLowerCase().includes('division')).length;

        if (top) {
            W = Math.max(top.dimensions.length, top.dimensions.width); // Assuming Top covers full width
            D = Math.min(top.dimensions.length, top.dimensions.width); // And full depth
            topThk = top.dimensions.thickness;
        }

        if (side) {
            sideThk = side.dimensions.thickness;
            // If we have side, Side Length usually = H - TopThk (if top sits on side? or side sits on top?)
            // User Rule: "Side L = H - TopThk" => H = Side L + TopThk
            const sideL = Math.max(side.dimensions.length, side.dimensions.width);
            if (!H) H = sideL + topThk;
        }

        // Fallback Inference if parts missing
        if (!W || !H || !D) {
            const allDims = parts.flatMap(p => [p.dimensions.length, p.dimensions.width]);
            const uniqueDims = [...new Set(allDims)].sort((a, b) => b - a);
            // Guess: Max = H or W. 
            if (!W) W = uniqueDims[0] || 1000;
            if (!H) H = uniqueDims[0] || 1000;
            if (!D) D = uniqueDims.find(d => d < 800 && d > 200) || 500; // Heuristic
        }

        if (division) divThk = division.dimensions.thickness;

        // Infer Drawer Side Thickness
        const drawerSide = parts.find(p => p.name.toLowerCase().includes('drawer') && p.name.toLowerCase().includes('side'));
        const drawerSideThk = drawerSide ? drawerSide.dimensions.thickness : 18; // Default 18

        return { H, W, D, sideThk, topThk, divThk, numDivisions, drawerSideThk };
    }

    /**
     * Detects vertical zones based on holes in the Bottom panel.
     */
    detectZones(parts, props) {
        const bottom = parts.find(p => p.name.toLowerCase().includes('bottom'));
        if (!bottom) return [];

        // Focus on Hole Type 'A' or 'B' (usually structural dowels/screws)
        // 'C' and 'D' often specialized. User PDF had A/B at div positions.
        const holes = bottom.operations.filter(o => o.type === 'hole' && (o.code === 'A' || o.code === 'B'));
        if (!holes.length) return [];

        // Cluster X coordinates
        const clusters = [];
        const sortedX = holes.map(h => h.x).sort((a, b) => a - b);

        sortedX.forEach(x => {
            const match = clusters.find(c => Math.abs(c.avg - x) < 5); // 5mm cluster
            if (match) {
                match.sum += x;
                match.count++;
                match.avg = match.sum / match.count;
            } else {
                clusters.push({ sum: x, count: 1, avg: x });
            }
        });

        let splits = clusters.map(c => c.avg);
        splits.sort((a, b) => a - b);

        // Filter: Merge close splits (e.g. A at 589 and B at 589 are one split, already handled by cluster)
        // But 63 and 95 (diff 32) might be structure? 
        // User said: "holes in bottom... for vertical division"
        // Div centers were inferred at 345 and 589. 
        // 63 and 95 are likely Left Side construction. 412 is interesting.

        // Let's assume the X coords are relative to the Part Length.
        const partL = Math.max(bottom.dimensions.length, bottom.dimensions.width);

        // Filter out edges
        let mainSplits = splits.filter(x => x > 50 && x < (partL - 50));

        // Merge close splits (likely construction holes for same division)
        // Group splits within 100mm of each other and take the average
        const mergedSplits = [];
        if (mainSplits.length > 0) {
            let currentGroup = [mainSplits[0]];
            for (let i = 1; i < mainSplits.length; i++) {
                if ((mainSplits[i] - mainSplits[i - 1]) < 40) {
                    currentGroup.push(mainSplits[i]);
                } else {
                    // Finalize group
                    const avg = currentGroup.reduce((a, b) => a + b, 0) / currentGroup.length;
                    mergedSplits.push(avg);
                    currentGroup = [mainSplits[i]];
                }
            }
            // Final group
            const avg = currentGroup.reduce((a, b) => a + b, 0) / currentGroup.length;
            mergedSplits.push(avg);
        }

        return this.calculateZonesFromSplits(mergedSplits, partL, props.divThk);
    }

    calculateZonesFromSplits(splits, partL, divThk) {
        const validZones = [];
        let startX = 0;
        // ... (rest logic same)
        // But need to merge logic
        const boundaries = [...splits, partL];
        boundaries.forEach((endX, idx) => {
            let clearW = endX - startX;
            if (idx < boundaries.length - 1) clearW -= (divThk / 2);
            if (idx > 0) clearW -= (divThk / 2);

            // Min Zone Width (filter out 32mm gaps)
            if (clearW > 100) {
                validZones.push({ index: idx + 1, width: clearW, startX, endX });
            }
            startX = endX;
        });
        return validZones;
    }

    /**
     * Assigns specific formulas to a part based on its role.
     */
    assignPartFormula(part, props) {
        const name = part.name.toLowerCase();
        const { H, W, D, sideThk, topThk, divThk, numDivisions, drawerSideThk } = props;

        let lengthFormula = part.dimensions.length;
        let widthFormula = part.dimensions.width;

        const isHorizontal = part.dimensions.length > part.dimensions.width; // Usually length=grain

        // Rule: Top
        if (name.includes('top')) {
            // User: L=Width, W=Depth
            lengthFormula = 'W';
            widthFormula = 'D';
        }
        // Rule: Bottom - Exclude Drawer Bottoms
        else if (name.includes('bottom') && !name.includes('drawer')) {
            // We assume L is the grain/long dim.
            // User: L = Width - (2*Side) - 30
            const wOffset = (2 * sideThk) + 30;
            lengthFormula = `W - ${wOffset}`;

            // Heuristic for Bottom Depth: User said "W = Depth - 30" for SIDE, what about Bottom?
            // Usually Bottom D = Side D = D - 30 (if inset back) or D.
            // Let's check part dim vs D
            // Let's check part dim vs D
            if (Math.abs(part.dimensions.width - (D - 30)) < 10) {
                widthFormula = 'D - 30';
            } else if (Math.abs(part.dimensions.width - D) < 10) {
                widthFormula = 'D';
            }
        }
        // Rule: Side (Left/Right) - Exclude Drawer Sides
        else if (name.includes('side') && !name.includes('drawer')) {
            // User: L = H - TopThk
            lengthFormula = `H - ${topThk}`;
            // User: W = D - 30
            widthFormula = 'D - 30';
        }
        // Rule: Vertical Division
        else if (name.includes('division')) {
            // Usually same Height/Depth as Side/Internal
            // Check Height
            const hOffset = Math.abs(H - topThk - part.dimensions.length); // assuming L is H
            if (hOffset < 5) lengthFormula = `H - ${topThk} - ${parseFloat(hOffset.toFixed(1))}`; // e.g. H - 18 - 0
            else lengthFormula = part.dimensions.length;

            // Check Depth
            if (Math.abs(part.dimensions.width - (D - 30)) < 2) {
                widthFormula = 'D - 30';
            }
        }
        // Rule: Drawer (Front/Bottom/Back) - Exclude Drawer Sides (Static)
        else if (name.includes('drawer') && !name.includes('side')) {
            const zones = props.zones || [];

            // Check if Part Width matches any Zone Width (-26 for Box, +Overlay for Front)
            // We need to check both Dim1 and Dim2 because detected orientation can vary
            const checkDims = [part.dimensions.length, part.dimensions.width];

            let matchFormula = null;
            let isFront = name.includes('front') || (!name.includes('side') && !name.includes('back') && !name.includes('bottom'));

            zones.forEach(zone => {
                if (matchFormula) return;

                // Formula Candidates based on User Specs

                // 1. Drawer Back / Counter-Frontage / Internal Parts
                // Formula: Space - 62mm (Space - 26 slides - 36 sides)
                const internalW = zone.width - 62;

                // 2. Drawer Bottom / Box Width (Standard)
                // Formula: Space - 26mm? (Or Space - 78 in his file? 536 for 580 space implies -44?)
                // User said "Drawer box width = 544" for 580 space. 580-26 = 554. 
                // Wait, User: "drawer box width will be 544mm" (580 - 36 sides). 
                // "space used for drawer... minus slider hardware 13mm each side".
                // So clear width for drawer box = Space - 26.
                // Box = LeftSide + Bottom + RightSide. 
                // Do we mean "Drawer Width" overall? = Space - 26.

                // User said: "drawer back ... width ... is Space - 13 - 13 - 18 - 18 ... = 518"
                // So Back Width = Space - 62.

                checkDims.forEach((dim, dimIdx) => {
                    if (matchFormula) return;

                    // 1. Drawer Back / Counter-Frontage (Space - Offset)
                    if ((name.includes('back') || name.includes('counter') || name.includes('internal')) && Math.abs(dim - internalW) < 3) {
                        // Found Match for Space - offset
                        const avgZoneW = zones.reduce((a, b) => a + b.width, 0) / zones.length;
                        const isUniform = zones.every(z => Math.abs(z.width - avgZoneW) < 2);

                        let baseSpaceFormula = "";
                        if (isUniform) {
                            const nDiv = props.numDivisions;
                            baseSpaceFormula = `(W - ${2 * sideThk} - ${nDiv}*${divThk}) / ${nDiv + 1}`;
                        }

                        if (baseSpaceFormula) {
                            matchFormula = `${baseSpaceFormula} - ${drawerOffset}`;
                            // Assign to correct dimension immediately
                            if (dimIdx === 0) lengthFormula = matchFormula;
                            else widthFormula = matchFormula;
                        }
                    }

                    // 2. Drawer Box (Space - 26)
                    const boxW = zone.width - 26;
                    if (!matchFormula && Math.abs(dim - boxW) < 3) {
                        const avgZoneW = zones.reduce((a, b) => a + b.width, 0) / zones.length;
                        const isUniform = zones.every(z => Math.abs(z.width - avgZoneW) < 2);
                        if (isUniform) {
                            const nDiv = props.numDivisions;
                            matchFormula = `(W - ${2 * sideThk} - ${nDiv}*${divThk}) / ${nDiv + 1} - 26`;
                            if (dimIdx === 0) lengthFormula = matchFormula;
                            else widthFormula = matchFormula;
                        }
                    }

                    // 3. Drawer Frontage (Space + Overlays)
                    // Candidates:
                    // End Front: Space + SideThk + (DivThk/2)
                    const endFrontW = zone.width + sideThk + (divThk / 2);
                    // Middle Front: Space + DivThk (Div/2 + Div/2)
                    const midFrontW = zone.width + divThk;

                    if (!matchFormula && (name.includes('front') && !name.includes('counter'))) {
                        let matchedType = null;
                        if (Math.abs(dim - endFrontW) < 3) matchedType = 'end';
                        else if (Math.abs(dim - midFrontW) < 3) matchedType = 'mid';

                        if (matchedType) {
                            const avgZoneW = zones.reduce((a, b) => a + b.width, 0) / zones.length;
                            const isUniform = zones.every(z => Math.abs(z.width - avgZoneW) < 2);

                            if (isUniform) {
                                const nDiv = props.numDivisions;
                                const baseSpace = `(W - ${2 * sideThk} - ${nDiv}*${divThk}) / ${nDiv + 1}`;
                                let finalF = "";

                                if (matchedType === 'end') {
                                    // Formula: Space + Side + Div/2
                                    finalF = `${baseSpace} + ${sideThk} + ${divThk / 2}`;
                                } else {
                                    // Formula: Space + Div
                                    finalF = `${baseSpace} + ${divThk}`;
                                }
                                matchFormula = finalF;
                                if (dimIdx === 0) lengthFormula = matchFormula;
                                else widthFormula = matchFormula;
                            }
                        }
                    }
                });
            });

            part.formulas = {
                length: lengthFormula,
                width: widthFormula
            };
        }
    }

    /**
     * (Deprecated) Legacy inference - kept if needed for fallback logic inside new methods
     */
    inferCabinetDimensions(parts) {
        // ... (previous logic) -> Replaced by inferCabinetProperties
        return this.inferCabinetProperties(parts);
    }

    /**
     * (Deprecated) Legacy formula generator
     */
    generateFormula(val, cabDims) {
        return val;
    }
}


module.exports = new PolyboardExtractor();

