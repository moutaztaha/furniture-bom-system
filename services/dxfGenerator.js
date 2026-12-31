/**
 * DXF Generator for CNC Export
 * Generates DXF files from nesting results for CNC router machines
 */

const DXFGenerator = {
    /**
     * Generate DXF content from nesting result
     * @param {Object} nestingResult - Result from nestingWorker.processJob
     * @param {Object} options - Export options
     * @returns {string} DXF file content
     */
    generate: (nestingResult, options = {}) => {
        const {
            includeLabels = true,
            unitScale = 1, // 1 = mm, 25.4 = inches
            layerColors = {
                parts: 7,      // White
                labels: 3,     // Green
                sheet: 1,      // Red
                cutlines: 5    // Blue
            }
        } = options;

        let dxf = '';

        // DXF Header
        dxf += DXFGenerator.generateHeader();

        // Tables section (layers, styles)
        dxf += DXFGenerator.generateTables(layerColors);

        // Entities section
        dxf += '0\nSECTION\n2\nENTITIES\n';

        // Generate entities for each sheet
        let yOffset = 0;
        const sheetGap = 50; // Gap between sheets in DXF

        for (let sheetIdx = 0; sheetIdx < nestingResult.sheets.length; sheetIdx++) {
            const sheet = nestingResult.sheets[sheetIdx];
            const sheetY = yOffset;

            // Draw sheet outline
            dxf += DXFGenerator.generateRectangle(
                0, sheetY,
                sheet.width * unitScale, (sheetY + sheet.height) * unitScale,
                'SHEET'
            );

            // Draw each part placement
            for (const placement of sheet.placements) {
                const x = placement.x * unitScale;
                const y = (sheetY + placement.y) * unitScale;
                const w = placement.width * unitScale;
                const h = placement.height * unitScale;

                // Part outline (cutting path)
                dxf += DXFGenerator.generateRectangle(x, y, x + w, y + h, 'CUTLINES');

                // Part label
                if (includeLabels) {
                    const labelText = `${placement.name}`;
                    const labelX = x + w / 2;
                    const labelY = y + h / 2;
                    dxf += DXFGenerator.generateText(labelText, labelX, labelY, 'LABELS', Math.min(w, h) / 5);
                }

                // Grain direction indicator (if vertical or horizontal)
                if (placement.grain === 'vertical') {
                    // Draw arrow pointing up
                    const arrowX = x + w - 10;
                    const arrowY = y + 10;
                    dxf += DXFGenerator.generateLine(arrowX, arrowY, arrowX, arrowY + 30, 'PARTS');
                    dxf += DXFGenerator.generateLine(arrowX - 5, arrowY + 25, arrowX, arrowY + 30, 'PARTS');
                    dxf += DXFGenerator.generateLine(arrowX + 5, arrowY + 25, arrowX, arrowY + 30, 'PARTS');
                } else if (placement.grain === 'horizontal') {
                    // Draw arrow pointing right
                    const arrowX = x + 10;
                    const arrowY = y + h - 10;
                    dxf += DXFGenerator.generateLine(arrowX, arrowY, arrowX + 30, arrowY, 'PARTS');
                    dxf += DXFGenerator.generateLine(arrowX + 25, arrowY - 5, arrowX + 30, arrowY, 'PARTS');
                    dxf += DXFGenerator.generateLine(arrowX + 25, arrowY + 5, arrowX + 30, arrowY, 'PARTS');
                }
            }

            yOffset += sheet.height + sheetGap;
        }

        // End entities section
        dxf += '0\nENDSEC\n';

        // DXF Footer
        dxf += '0\nEOF\n';

        return dxf;
    },

    generateHeader: () => {
        return `0
SECTION
2
HEADER
9
$ACADVER
1
AC1015
9
$INSUNITS
70
4
9
$MEASUREMENT
70
1
0
ENDSEC
`;
    },

    generateTables: (layerColors) => {
        let tables = `0
SECTION
2
TABLES
0
TABLE
2
LAYER
70
4
`;

        // Add layers
        const layers = [
            { name: 'SHEET', color: layerColors.sheet },
            { name: 'PARTS', color: layerColors.parts },
            { name: 'LABELS', color: layerColors.labels },
            { name: 'CUTLINES', color: layerColors.cutlines }
        ];

        for (const layer of layers) {
            tables += `0
LAYER
2
${layer.name}
70
0
62
${layer.color}
6
CONTINUOUS
`;
        }

        tables += `0
ENDTAB
0
ENDSEC
`;

        return tables;
    },

    generateRectangle: (x1, y1, x2, y2, layer) => {
        return `0
LWPOLYLINE
8
${layer}
90
4
70
1
10
${x1}
20
${y1}
10
${x2}
20
${y1}
10
${x2}
20
${y2}
10
${x1}
20
${y2}
`;
    },

    generateLine: (x1, y1, x2, y2, layer) => {
        return `0
LINE
8
${layer}
10
${x1}
20
${y1}
11
${x2}
21
${y2}
`;
    },

    generateText: (text, x, y, layer, height = 10) => {
        return `0
TEXT
8
${layer}
10
${x}
20
${y}
40
${height}
1
${text}
72
1
11
${x}
21
${y}
`;
    }
};

module.exports = DXFGenerator;
