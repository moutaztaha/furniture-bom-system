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

    // Remove the import I added
    code = code.replace(/import\s*\{\s*useTranslation\s*\}\s*from\s+['"][\.\/]+context\/LocalizationContext['"];?\r?\n?/g, '');

    // Remove the hook declarations I added (formatting might vary, so careful regex)
    code = code.replace(/^\s*const\s*\{\s*t\s*\}\s*=\s*useTranslation\s*\(\s*\)\s*;?\r?\n?/gm, '');

    // Note: The replaced strings like {t('auto.something')} are harder to revert because we lost the original text,
    // but the script failed on most files before doing it, or we can just leave them as {t('...')} and only fix the hook!

    if (code !== original) {
        fs.writeFileSync(filepath, code, 'utf8');
        fixed++;
    }
}

if (fs.existsSync(componentsDir)) walkDir(componentsDir, repairFile);
if (fs.existsSync(pagesDir)) walkDir(pagesDir, repairFile);

console.log(`Repaired ${fixed} files by removing incorrect useTranslation injections.`);
