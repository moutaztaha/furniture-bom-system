const fs = require('fs');
const path = require('path');

const excludePaths = [
    'locales',
    'context',
    'App.js',
    'index.js',
    'setupTests.js',
    'reportWebVitals.js'
];

function walkDir(dir, callback) {
    fs.readdirSync(dir).forEach(f => {
        let dirPath = path.join(dir, f);
        if (fs.statSync(dirPath).isDirectory()) {
            if (f === 'node_modules' || f === 'build' || excludePaths.includes(f)) return;
            walkDir(dirPath, callback);
        } else {
            callback(path.join(dir, f));
        }
    });
}

const componentsDir = path.join(__dirname, '../../client/src/components');
const pagesDir = path.join(__dirname, '../../client/src/pages');

let fixed = 0;
function repairFile(filepath) {
    if (!filepath.endsWith('.js') && !filepath.endsWith('.jsx')) return;
    const filename = path.basename(filepath);
    if (excludePaths.includes(filename)) return;

    let original = fs.readFileSync(filepath, 'utf8');
    let code = original;

    // Replace imports
    code = code.replace(/import\s*\{\s*useTranslation\s*\}\s*from/g, 'import { useLocalization } from');

    // Replace const { t } = useTranslation();
    code = code.replace(/useTranslation\s*\(/g, 'useLocalization(');

    if (code !== original) {
        fs.writeFileSync(filepath, code, 'utf8');
        fixed++;
    }
}

if (fs.existsSync(componentsDir)) walkDir(componentsDir, repairFile);
if (fs.existsSync(pagesDir)) walkDir(pagesDir, repairFile);

console.log(`Repaired ${fixed} files by replacing useTranslation with useLocalization.`);
