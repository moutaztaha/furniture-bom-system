const fs = require('fs');
const { PDFParse } = require('pdf-parse');
const path = require('path');

const pdfPath = 'f:\\AI\\BOM - Copy (4)\\polyboard\\technical drawing.pdf';

if (!fs.existsSync(pdfPath)) {
    console.error(`File not found: ${pdfPath}`);
    process.exit(1);
}

const dataBuffer = fs.readFileSync(pdfPath);

async function run() {
    try {
        const parser = new PDFParse({ data: dataBuffer });
        const result = await parser.getText();

        console.log('Text content extracted successfully.');
        console.log('--------------------------------------------------');
        // Log first 300 lines to see the "Summary" and "Costing" pages
        const lines = result.text.split('\n');
        console.log(lines.slice(0, 300).join('\n'));
        console.log('--------------------------------------------------');

        await parser.destroy();
    } catch (err) {
        console.error('Error parsing PDF:', err);
    }
}

run();
