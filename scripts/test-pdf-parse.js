// Quick test to check pdf-parse module structure
const pdfParse = require('pdf-parse');

console.log('Module type:', typeof pdfParse);
console.log('Module keys:', Object.keys(pdfParse));
console.log('Module.default type:', typeof pdfParse.default);
console.log('Is function:', typeof pdfParse === 'function');
