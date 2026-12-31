const fs = require('fs');
const path = require('path');

const srcDir = path.join(__dirname, '../client/src');
const ignoreDirs = ['node_modules', 'build', 'locales', 'context', 'assets'];
const ignoreAbbreviations = ['CNC', 'ERP', 'SKU', 'ID', 'PDF', 'API'];

let hardcodedCount = 0;
let fileCount = 0;

function walkDir(dir, callback) {
    fs.readdirSync(dir).forEach(f => {
        let dirPath = path.join(dir, f);
        let isDirectory = fs.statSync(dirPath).isDirectory();
        if (isDirectory) {
            if (!ignoreDirs.includes(f)) {
                walkDir(dirPath, callback);
            }
        } else {
            callback(path.join(dir, f));
        }
    });
}

function processFile(filePath) {
    if (!filePath.endsWith('.js') && !filePath.endsWith('.jsx')) return;
    const content = fs.readFileSync(filePath, 'utf8');

    // Basic regex to find text inside JSX tags (e.g. >Text<)
    // This is a naive regex and might need refinement, but it's a good start
    const jsxTextRegex = />([^<>{]+)</g;
    let match;
    let fileHasHardcoded = false;
    let fileMatches = [];

    while ((match = jsxTextRegex.apply(content)) !== null) {
        // Not perfect but works for simple cases, avoiding regex match index stuck on global
    }
}

// A better and simpler regex wrapper for JS to avoid infinite loops:
function findHardcodedTextRegex(content) {
    const stringMatches = [];
    const lines = content.split('\n');
    lines.forEach((line, index) => {
        // Look for typical hardcoded text in JSX:
        // 1. Text right after a closing chevron >Text<
        // 2. Placeholder attributes placeholder="Text"
        // 3. title="Text"
        // 4. label="Text"
        // 5. 'Text' or "Text" in generic attributes is trickier.

        let match;

        // Match >Text<
        const tagTextRegex = />([a-zA-Z][^<>{}]*[a-zA-Z0-9.!?])</g;
        while ((match = tagTextRegex.exec(line)) !== null) {
            let text = match[1].trim();
            if (isHardcodedText(text)) {
                stringMatches.push({ line: index + 1, text, type: 'JSX Text' });
            }
        }

        // Match placeholder="Text" or label="Text" or title="Text"
        const attrRegex = /(placeholder|label|title|message|description)="([^"]*[a-zA-Z][^"]*)"/g;
        while ((match = attrRegex.exec(line)) !== null) {
            let text = match[2].trim();
            if (isHardcodedText(text)) {
                stringMatches.push({ line: index + 1, text, type: `Attribute (${match[1]})` });
            }
        }
    });
    return stringMatches;
}

function isHardcodedText(text) {
    if (!text || text.length === 0) return false;

    // Ignore boolean/number strings that might slip through
    if (text === 'true' || text === 'false' || !isNaN(text)) return false;

    // Ignore pure technical abbreviations
    if (ignoreAbbreviations.includes(text.toUpperCase())) return false;

    // If it contains t( or {t( or similar, it's likely translated already (naive check)
    // Actually the regex above only catches plain text, not {t('...')}

    // Typical string that has english words
    return /[a-zA-Z]/.test(text);
}

const results = {};

walkDir(srcDir, function (filePath) {
    if (!filePath.endsWith('.js') && !filePath.endsWith('.jsx')) return;

    const content = fs.readFileSync(filePath, 'utf8');
    const matches = findHardcodedTextRegex(content);

    if (matches.length > 0) {
        const relativePath = path.relative(path.join(__dirname, '..'), filePath);
        results[relativePath] = matches;
        hardcodedCount += matches.length;
        fileCount++;
    }
});

console.log(`Found ${hardcodedCount} hardcoded strings across ${fileCount} files.`);
fs.writeFileSync(path.join(__dirname, 'hardcoded-report.json'), JSON.stringify(results, null, 2));
console.log('Report saved to scripts/hardcoded-report.json');
