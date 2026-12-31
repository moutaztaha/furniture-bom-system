/**
 * Polyboard PDF Analysis Script
 * Extracts cabinet specifications from Polyboard technical drawings
 */

const fs = require('fs');
const path = require('path');

// Try to use pdf-parse if available, otherwise fallback to manual inspection
let PDFParse;
try {
    const pdfParseModule = require('pdf-parse');
    PDFParse = pdfParseModule.PDFParse || pdfParseModule;
} catch (e) {
    console.log('pdf-parse not installed. Install with: npm install pdf-parse --legacy-peer-deps');
    process.exit(1);
}

const PDF_DIR = path.join(__dirname, '..', 'polyboard');
const OUTPUT_FILE = path.join(__dirname, '..', 'polyboard', 'extracted-data.json');

async function analyzePDF(filePath) {
    console.log(`\n📄 Analyzing: ${path.basename(filePath)}`);
    console.log('='.repeat(60));

    const dataBuffer = fs.readFileSync(filePath);
    const parser = new PDFParse(dataBuffer);
    const data = await parser.parse();

    console.log(`Pages: ${data.numpages}`);
    console.log(`Text Length: ${data.text.length} characters`);

    return {
        filename: path.basename(filePath),
        pages: data.numpages,
        text: data.text,
        metadata: data.info
    };
}

function extractCabinetData(pdfData) {
    const text = pdfData.text;

    // Initialize extraction results
    const extraction = {
        cabinetName: null,
        dimensions: {
            width: null,
            height: null,
            depth: null
        },
        parts: [],
        materials: [],
        edgeBanding: [],
        hardware: [],
        holes: [],
        cost: {
            materialCost: null,
            edgeBandingCost: null,
            hardwareCost: null,
            total: null
        }
    };

    // Extract cabinet name (usually at the top)
    const nameMatch = text.match(/(?:Project|Cabinet|Name):\s*([^\n]+)/i);
    if (nameMatch) extraction.cabinetName = nameMatch[1].trim();

    // Extract overall dimensions (common formats: WxHxD, Width x Height x Depth)
    const dimMatch = text.match(/(\d+(?:\.\d+)?)\s*x\s*(\d+(?:\.\d+)?)\s*x\s*(\d+(?:\.\d+)?)/);
    if (dimMatch) {
        extraction.dimensions.width = parseFloat(dimMatch[1]);
        extraction.dimensions.height = parseFloat(dimMatch[2]);
        extraction.dimensions.depth = parseFloat(dimMatch[3]);
    }

    // Extract parts list (typical format: Part Name | Material | Dimensions | Qty | Edge)
    const lines = text.split('\n');
    let inPartsSection = false;

    for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trim();

        // Detect parts list section
        if (/cutting\s*list|parts\s*list|bill\s*of\s*materials/i.test(line)) {
            inPartsSection = true;
            continue;
        }

        if (inPartsSection) {
            // Stop if we hit another section
            if (/cost|hardware|assembly|notes/i.test(line) && line.length < 30) {
                inPartsSection = false;
                continue;
            }

            // Try to extract part information
            // Format: Part_Name Material Width Height Thickness Qty Edge_Code
            const partMatch = line.match(/([A-Za-z_\s]+?)\s+([A-Za-z0-9_\s]+?)\s+(\d+(?:\.\d+)?)\s+x?\s*(\d+(?:\.\d+)?)\s+(?:x?\s*)?(\d+(?:\.\d+)?)?.*?(\d+)\s*(?:pcs?|nos?)?/i);

            if (partMatch) {
                const part = {
                    name: partMatch[1].trim(),
                    material: partMatch[2].trim(),
                    width: parseFloat(partMatch[3]),
                    height: parseFloat(partMatch[4]),
                    thickness: partMatch[5] ? parseFloat(partMatch[5]) : 18, // default 18mm
                    quantity: parseInt(partMatch[6]),
                    edgeBanding: {
                        top: 0,
                        bottom: 0,
                        left: 0,
                        right: 0
                    }
                };

                // Extract edge banding codes (e.g., "T+B" means top and bottom)
                const edgeMatch = line.match(/([TBLR]+\+?)+/);
                if (edgeMatch) {
                    const edgeCode = edgeMatch[0];
                    if (/T/.test(edgeCode)) part.edgeBanding.top = 1;
                    if (/B/.test(edgeCode)) part.edgeBanding.bottom = 1;
                    if (/L/.test(edgeCode)) part.edgeBanding.left = 1;
                    if (/R/.test(edgeCode)) part.edgeBanding.right = 1;
                }

                extraction.parts.push(part);

                // Track unique materials
                if (!extraction.materials.find(m => m.name === part.material)) {
                    extraction.materials.push({
                        name: part.material,
                        thickness: part.thickness
                    });
                }
            }
        }

        // Extract cost information
        if (/total\s*cost|material\s*cost/i.test(line)) {
            const costMatch = line.match(/[\$€£]?\s*(\d+(?:,\d{3})*(?:\.\d{2})?)/);
            if (costMatch) {
                const cost = parseFloat(costMatch[1].replace(/,/g, ''));
                if (/material/i.test(line)) extraction.cost.materialCost = cost;
                else if (/total/i.test(line)) extraction.cost.total = cost;
            }
        }

        // Extract hole/drilling information
        const holeMatch = line.match(/hole|drill|boring/i);
        if (holeMatch) {
            const coordMatch = line.match(/(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)/);
            const diamMatch = line.match(/(?:dia|diameter|Ø)\s*(\d+(?:\.\d+)?)/i);

            if (coordMatch && diamMatch) {
                extraction.holes.push({
                    x: parseFloat(coordMatch[1]),
                    y: parseFloat(coordMatch[2]),
                    diameter: parseFloat(diamMatch[1])
                });
            }
        }
    }

    return extraction;
}

async function main() {
    try {
        console.log('🔍 Polyboard PDF Analysis Tool');
        console.log('='.repeat(60));

        // Find PDF files
        const files = fs.readdirSync(PDF_DIR).filter(f => f.endsWith('.pdf'));

        if (files.length === 0) {
            console.log('❌ No PDF files found in polyboard folder');
            return;
        }

        console.log(`Found ${files.length} PDF file(s)`);

        const results = [];

        for (const file of files) {
            const filePath = path.join(PDF_DIR, file);
            const pdfData = await analyzePDF(filePath);

            // Extract structured data
            const extraction = extractCabinetData(pdfData);

            results.push({
                source: file,
                ...extraction,
                rawText: pdfData.text.substring(0, 2000) // First 2000 chars for reference
            });

            // Display summary
            console.log(`\n📊 Extraction Summary:`);
            console.log(`   Cabinet Name: ${extraction.cabinetName || 'Not detected'}`);
            console.log(`   Dimensions: ${extraction.dimensions.width} x ${extraction.dimensions.height} x ${extraction.dimensions.depth} mm`);
            console.log(`   Parts Found: ${extraction.parts.length}`);
            console.log(`   Materials: ${extraction.materials.length}`);
            console.log(`   Holes: ${extraction.holes.length}`);

            if (extraction.parts.length > 0) {
                console.log(`\n   Sample Parts:`);
                extraction.parts.slice(0, 3).forEach(part => {
                    console.log(`   - ${part.name}: ${part.width}x${part.height}x${part.thickness}mm (${part.material}) x${part.quantity}`);
                });
            }
        }

        // Save results
        fs.writeFileSync(OUTPUT_FILE, JSON.stringify(results, null, 2));
        console.log(`\n✅ Analysis complete! Data saved to: ${path.relative(process.cwd(), OUTPUT_FILE)}`);

        // Display raw text preview for manual inspection
        console.log('\n' + '='.repeat(60));
        console.log('📝 Raw Text Preview (first 1000 chars of technical drawing):');
        console.log('='.repeat(60));
        const techDrawing = results.find(r => r.source.toLowerCase().includes('technical'));
        if (techDrawing) {
            console.log(techDrawing.rawText.substring(0, 1000));
        }

    } catch (error) {
        console.error('❌ Error:', error.message);
        console.error(error.stack);
    }
}

main();
