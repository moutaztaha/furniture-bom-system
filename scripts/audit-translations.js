const fs = require('fs');
const path = require('path');

const srcDir = path.join(__dirname, '..', 'client', 'src');

// Regex patterns to find potentially hardcoded English strings in JSX
const patterns = [
    // JSX children: >Text Content<
    />([^<>{}\n\t]+)</g,
    // Attributes: label="Text", title="Text", placeholder="Text"
    /\b(label|title|placeholder|description)="([^"]+)"/g,
    // Object properties: label: 'Text', title: "Text"
    /\b(label|title|placeholder|description|header):\s*(['"])([^'"]+)\2/g,
    // Typography components: <Text>Text Content</Text>
    /<(Title|Text|Paragraph)[^>]*>([^<>{}\n\t]+)<\/\1>/g
];

const allUniqueStrings = new Set();

function auditDir(dir, results = {}) {
    const items = fs.readdirSync(dir);
    for (const item of items) {
        const fullPath = path.join(dir, item);
        const stats = fs.statSync(fullPath);

        if (stats.isDirectory()) {
            auditDir(fullPath, results);
        } else if (stats.isFile() && (item.endsWith('.js') || item.endsWith('.jsx'))) {
            const content = fs.readFileSync(fullPath, 'utf8');
            const fileStrings = new Set();

            patterns.forEach(pattern => {
                let match;
                while ((match = pattern.exec(content)) !== null) {
                    const text = (match[3] || match[2] || match[1]).trim();
                    // Basic heuristic: check if it contains a-z and has spaces
                    if (/[a-zA-Z]/.test(text) && text.length > 2) {
                        // Avoid common code patterns
                        if (!text.includes('=>') && !text.includes('const ') && !text.includes('${') && !text.includes('http')) {
                            fileStrings.add(text);
                            allUniqueStrings.add(text);
                        }
                    }
                }
            });

            if (fileStrings.size > 0) {
                results[fullPath.replace(srcDir, '')] = Array.from(fileStrings);
            }
        }
    }
    return results;
}

const auditResults = auditDir(path.join(srcDir, 'components'));
fs.writeFileSync(path.join(__dirname, '..', 'translation_audit.json'), JSON.stringify(auditResults, null, 2));
fs.writeFileSync(path.join(__dirname, '..', 'unique_strings.json'), JSON.stringify(Array.from(allUniqueStrings).sort(), null, 2));
console.log('Audit complete. Results saved');
