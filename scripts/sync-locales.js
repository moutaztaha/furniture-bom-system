const fs = require('fs');
const path = require('path');

const enPath = path.join(__dirname, '..', 'client', 'src', 'locales', 'en.json');
const arPath = path.join(__dirname, '..', 'client', 'src', 'locales', 'ar.json');
const uniqueStrings = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'unique_strings.json'), 'utf8'));

const enLocale = JSON.parse(fs.readFileSync(enPath, 'utf8'));
const arLocale = JSON.parse(fs.readFileSync(arPath, 'utf8'));

if (!enLocale.auto) enLocale.auto = {};
if (!arLocale.auto) arLocale.auto = {};

uniqueStrings.forEach(text => {
    // Filter out obvious code snippets or noise
    if (text.includes('?') || text.includes('||') || text.includes('&&') || text.includes('=>') || text.includes('${')) {
        return;
    }
    // Filter out very short strings
    if (text.length <= 2) return;

    const key = text.toLowerCase().replace(/[^a-z0-9]+/g, '_');

    // Add to English if missing
    if (!enLocale.auto[key]) {
        enLocale.auto[key] = text;
    }

    // Add to Arabic if missing
    if (!arLocale.auto[key]) {
        arLocale.auto[key] = text; // translate-locales.js will handle the actual translation later
    }
});

fs.writeFileSync(enPath, JSON.stringify(enLocale, null, 2), 'utf8');
fs.writeFileSync(arPath, JSON.stringify(arLocale, null, 2), 'utf8');

console.log('Locales synced with unique strings.');
