/**
 * Polyboard PDF Text Extractor - Simple Version
 * Uses pdf2json which is more reliable
 */

const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');
const util = require('util');
const execPromise = util.promisify(exec);

const PDF_DIR = path.join(__dirname, '..', 'polyboard');
const OUTPUT_FILE = path.join(PDF_DIR, 'extracted-data.txt');

async function extractPDFText(pdfPath) {
    console.log(`\n📄 Processing: ${path.basename(pdfPath)}`);

    try {
        // Try using pdftotext if available (part of poppler-utils)
        const outputPath = pdfPath.replace('.pdf', '.txt');

        // Alternative: use PowerShell PDF extraction
        const psScript = `
Add-Type -AssemblyName System.IO
$pdf = '${pdfPath.replace(/\\/g, '\\\\')}'
"Attempting to read PDF: $pdf"
        `;

        // For Windows, we'll use a Node.js PDF parser
        console.log('  Using manual text extraction...');

        // Read PDF as binary
        const buffer = fs.readFileSync(pdfPath);

        // Try to extract text streams (simplified)
        const text = buffer.toString('latin1');

        // Look for text patterns in PDF
        const textMatches = text.match(/\(([^)]+)\)/g) || [];
        const extractedText = textMatches
            .map(m => m.slice(1, -1))
            .filter(t => t.length > 2 && /[a-zA-Z0-9]/.test(t))
            .join(' ');

        console.log(`  Extracted ${extractedText.length} characters`);

        return {
            filename: path.basename(pdfPath),
            text: extractedText,
            rawLength: buffer.length
        };

    } catch (error) {
        console.error(`  Error: ${error.message}`);
        return {
            filename: path.basename(pdfPath),
            text: '',
            error: error.message
        };
    }
}

async function main() {
    try {
        console.log('🔍 Polyboard PDF Text Extractor');
        console.log('='.repeat(60));

        const files = fs.readdirSync(PDF_DIR).filter(f => f.endsWith('.pdf'));
        console.log(`Found ${files.length} PDF file(s)`);

        let allText = '';

        for (const file of files) {
            const filePath = path.join(PDF_DIR, file);
            const result = await extractPDFText(filePath);

            allText += `\n${'='.repeat(60)}\n`;
            allText += `FILE: ${result.filename}\n`;
            allText += `${'='.repeat(60)}\n`;
            allText += result.text + '\n\n';

            // Save individual file text
            const individualOutput = filePath.replace('.pdf', '_extracted.txt');
            fs.writeFileSync(individualOutput, result.text);
            console.log(`  ✓ Saved to: ${path.basename(individualOutput)}`);
        }

        // Save combined output
        fs.writeFileSync(OUTPUT_FILE, allText);
        console.log(`\n✅ All text extracted to: ${OUTPUT_FILE}`);

        // Display preview
        console.log('\n' + '='.repeat(60));
        console.log('📝 Preview (first 1500 chars):');
        console.log('='.repeat(60));
        console.log(allText.substring(0, 1500));

    } catch (error) {
        console.error('❌ Error:', error.message);
    }
}

main();
