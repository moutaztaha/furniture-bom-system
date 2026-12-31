const fs = require('fs');
const path = require('path');

const srcDir = path.join(__dirname, '..', 'client', 'src');
const audit = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'translation_audit.json'), 'utf8'));

Object.entries(audit).forEach(([file, strings]) => {
    const fullPath = path.join(srcDir, file);
    let content = fs.readFileSync(fullPath, 'utf8');
    let changed = false;

    // Sort strings by length descending to avoid partial replacements
    const sortedStrings = strings.sort((a, b) => b.length - a.length);

    sortedStrings.forEach(text => {
        // Only replace if it's not already wrapped in t()
        // And use regex to find it in specific contexts

        const escapedText = text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

        // Context 1: JSX children: >Text<
        const jsxChildRegex = new RegExp(`>(\\s*)${escapedText}(\\s*)<`, 'g');
        if (jsxChildRegex.test(content)) {
            content = content.replace(jsxChildRegex, `>{$1t("auto.${text.toLowerCase().replace(/[^a-z0-9]+/g, '_')}")$2}<`);
            changed = true;
        }

        // Context 2: Attributes: label="Text", title="Text"
        const attrRegex = new RegExp(`\\b(label|title|placeholder|description)="\\s*${escapedText}\\s*"`, 'g');
        if (attrRegex.test(content)) {
            content = content.replace(attrRegex, (match, attr) => `${attr}={t("auto.${text.toLowerCase().replace(/[^a-z0-9]+/g, '_')}")}`);
            changed = true;
        }

        // Context 3: Object properties: label: 'Text', title: "Text"
        const propRegex = new RegExp(`\\b(label|title|placeholder|description|header):\\s*(['"])\\s*${escapedText}\\s*\\2`, 'g');
        if (propRegex.test(content)) {
            content = content.replace(propRegex, (match, prop) => `${prop}: t("auto.${text.toLowerCase().replace(/[^a-z0-9]+/g, '_')}")`);
            changed = true;
        }
    });

    if (changed) {
        fs.writeFileSync(fullPath, content);
        console.log(`Updated ${file}`);
    }
});
