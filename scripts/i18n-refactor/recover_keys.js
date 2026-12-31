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
const localesDir = path.join(__dirname, '../../client/src/locales');

const enJsonPath = path.join(localesDir, 'en.json');
const arJsonPath = path.join(localesDir, 'ar.json');

let enData = JSON.parse(fs.readFileSync(enJsonPath, 'utf8'));
let arData = JSON.parse(fs.readFileSync(arJsonPath, 'utf8'));

if (!enData.auto) enData.auto = {};
if (!arData.auto) arData.auto = {};

const tRegex = /t\(['"]auto\.([^'"]+)['"]\)/g;

let foundKeys = 0;

function processFile(filepath) {
    if (!filepath.endsWith('.js') && !filepath.endsWith('.jsx')) return;
    const filename = path.basename(filepath);
    if (excludePaths.includes(filename)) return;

    let code = fs.readFileSync(filepath, 'utf8');

    let match;
    while ((match = tRegex.exec(code)) !== null) {
        const key = match[1];
        if (!enData.auto[key]) {
            // Restore string from key
            // e.g. _advanced_analytics_dashboard -> Advanced Analytics Dashboard
            let cleanKey = key;
            if (cleanKey.startsWith('_')) cleanKey = cleanKey.substring(1);

            // Remove ending _digits if any (e.g. key_1)
            cleanKey = cleanKey.replace(/_\d+$/, '');

            let text = cleanKey.split('_').map(word => {
                if (!word) return '';
                return word.charAt(0).toUpperCase() + word.slice(1);
            }).join(' ');

            enData.auto[key] = text;
            arData.auto[key] = `[ar] ${text}`;
            foundKeys++;
        }
    }
}

if (fs.existsSync(componentsDir)) walkDir(componentsDir, processFile);
if (fs.existsSync(pagesDir)) walkDir(pagesDir, processFile);

fs.writeFileSync(enJsonPath, JSON.stringify(enData, null, 2), 'utf8');
fs.writeFileSync(arJsonPath, JSON.stringify(arData, null, 2), 'utf8');

console.log(`Recovered ${foundKeys} keys and saved to en.json/ar.json`);
