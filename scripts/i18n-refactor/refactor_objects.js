const fs = require('fs');
const path = require('path');
const parser = require('@babel/parser');
const traverse = require('@babel/traverse').default;
const generate = require('@babel/generator').default;
const babelTypes = require('@babel/types');

const rootDir = path.join(__dirname, '../../client/src');
const enJsonPath = path.join(rootDir, 'locales/en.json');
const arJsonPath = path.join(rootDir, 'locales/ar.json');

const excludePaths = [
    'locales', 'context', 'App.js', 'index.js', 'setupTests.js', 'reportWebVitals.js'
];
const ignoreAbbreviations = ['CNC', 'ERP', 'SKU', 'ID', 'PDF', 'API', 'G-Code', 'NC', 'M-Code', 'BOM', 'ECO', 'PO', 'PR', 'MR'];

let enData = JSON.parse(fs.readFileSync(enJsonPath, 'utf8'));
let arData = JSON.parse(fs.readFileSync(arJsonPath, 'utf8'));
if (!enData.auto) enData.auto = {};
if (!arData.auto) arData.auto = {};

function isHardcodedWord(text) {
    if (!text || text.trim().length === 0) return false;
    text = text.trim();
    if (text === 'true' || text === 'false' || !isNaN(text)) return false;
    if (text.length <= 1 && !/[a-zA-Z]/.test(text)) return false;
    if (ignoreAbbreviations.includes(text.toUpperCase())) return false;
    if (text.startsWith('http://') || text.startsWith('https://')) return false;
    if (text.startsWith('/')) return false;
    if (/^\w+$/.test(text) && text.toUpperCase() === text && text.length < 5 && !text.includes(' ')) return false;
    return /[a-zA-Z]/.test(text);
}

function generateKey(text) {
    text = text.trim();
    let base = text.replace(/[^a-zA-Z0-9]/g, '_').replace(/_+/g, '_').substring(0, 30).toLowerCase();
    if (base.endsWith('_')) base = base.substring(0, base.length - 1);
    if (base === '') base = 'str_' + Math.floor(Math.random() * 10000);

    let key = base;
    let counter = 1;
    while (enData.auto[key] && enData.auto[key] !== text) {
        key = base + '_' + counter;
        counter++;
    }

    enData.auto[key] = text;
    if (!arData.auto[key] || !arData.auto[key].startsWith('[ar]')) {
        arData.auto[key] = `[ar] ${text}`;
    }

    return `auto.${key}`;
}

let modifiedFiles = 0;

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

const customAttrs = ['addonBefore', 'addonAfter', 'help', 'extra', 'prefix', 'suffix', 'okText', 'cancelText', 'tooltip'];

function processFile(filepath) {
    if (!filepath.endsWith('.js') && !filepath.endsWith('.jsx')) return;
    const filename = path.basename(filepath);
    if (excludePaths.includes(filename)) return;

    let code = fs.readFileSync(filepath, 'utf8');
    let ast;
    try {
        ast = parser.parse(code, { sourceType: 'module', plugins: ['jsx', 'typescript'] });
    } catch (e) {
        return;
    }

    let needsRefactor = false;

    // We do NOT want to inject hooks inside object literals or arrays.
    // Instead, just pass text directly if they are pure nested objects, but ideally we just replace with `t("key")`.
    // Wait, since we ALREADY injected `const { t } = useLocalization()` globally, we just strictly assume `t` exists!
    let hasT = false;
    traverse(ast, {
        VariableDeclarator(pathNode) {
            if (pathNode.node.id && pathNode.node.id.type === 'ObjectPattern') {
                pathNode.node.id.properties.forEach(p => {
                    if (p.key && p.key.name === 't') hasT = true;
                });
            }
        }
    });

    if (!hasT) return; // Play it safe: if no t injected earlier, skip object property rewriting

    traverse(ast, {
        // Find things like: label: "Cache Status" inside an Array or Object (Columns, Menu Items, Descriptions)
        ObjectProperty(pathNode) {
            const keyName = pathNode.node.key.name || pathNode.node.key.value;
            if (['label', 'title', 'tooltip', 'message', 'description'].includes(keyName)) {
                if (pathNode.node.value && pathNode.node.value.type === 'StringLiteral') {
                    const text = pathNode.node.value.value;
                    if (isHardcodedWord(text)) {
                        needsRefactor = true;
                        const tKey = generateKey(text);
                        pathNode.node.value = babelTypes.callExpression(
                            babelTypes.identifier('t'),
                            [babelTypes.stringLiteral(tKey)]
                        );
                    }
                }
            }
        },
        JSXAttribute(pathNode) {
            const attrName = pathNode.node.name.name;
            if (customAttrs.includes(attrName) || (typeof attrName === 'string' && attrName.toLowerCase().includes('text'))) {
                const valueNode = pathNode.node.value;
                if (valueNode && valueNode.type === 'StringLiteral') {
                    const text = valueNode.value;
                    if (isHardcodedWord(text)) {
                        needsRefactor = true;
                        const key = generateKey(text);
                        pathNode.node.value = babelTypes.jsxExpressionContainer(
                            babelTypes.callExpression(babelTypes.identifier('t'), [babelTypes.stringLiteral(key)])
                        );
                    }
                }
            }
        }
    });

    if (needsRefactor) {
        const output = generate(ast, {}, code);
        fs.writeFileSync(filepath, output.code, 'utf8');
        modifiedFiles++;
    }
}

const componentsDir = path.join(__dirname, '../../client/src/components');
const pagesDir = path.join(__dirname, '../../client/src/pages');

if (fs.existsSync(componentsDir)) walkDir(componentsDir, processFile);
if (fs.existsSync(pagesDir)) walkDir(pagesDir, processFile);

fs.writeFileSync(enJsonPath, JSON.stringify(enData, null, 2), 'utf8');
fs.writeFileSync(arJsonPath, JSON.stringify(arData, null, 2), 'utf8');

console.log(`Refactored complex object props in ${modifiedFiles} files.`);
