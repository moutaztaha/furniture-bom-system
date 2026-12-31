const fs = require('fs');
const path = require('path');
const parser = require('@babel/parser');
const traverse = require('@babel/traverse').default;
const generate = require('@babel/generator').default;
const babelTypes = require('@babel/types');

const rootDir = path.join(__dirname, '../../client/src');
const enLocalePath = path.join(rootDir, 'locales/en.js');
const arLocalePath = path.join(rootDir, 'locales/ar.js');

const ignoreAbbreviations = ['CNC', 'ERP', 'SKU', 'ID', 'PDF', 'API', 'G-Code', 'NC', 'M-Code', 'BOM', 'ECO', 'PO', 'PR', 'MR'];

// Excluded paths
const excludePaths = [
    'locales',
    'context',
    'App.js',
    'index.js',
    'setupTests.js',
    'reportWebVitals.js'
];

function loadDictionary(jsPath, varName) {
    if (!fs.existsSync(jsPath)) return {};
    let code = fs.readFileSync(jsPath, 'utf8');
    code = code.replace(new RegExp(`export default ${varName};?`), `module.exports = ${varName};`);
    const tempPath = path.join(__dirname, `${varName}-temp.js`);
    fs.writeFileSync(tempPath, code, 'utf8');
    try {
        const obj = require(tempPath);
        fs.unlinkSync(tempPath);
        return obj;
    } catch (e) {
        if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
        console.error("Error loading dictionary", e);
        return {};
    }
}

let enObj = loadDictionary(enLocalePath, 'en');
let arObj = loadDictionary(arLocalePath, 'ar');
if (!enObj.auto) enObj.auto = {};
if (!arObj.auto) arObj.auto = {};

function isHardcodedWord(text) {
    if (!text || text.trim().length === 0) return false;
    text = text.trim();
    if (text === 'true' || text === 'false' || !isNaN(text)) return false;

    // allow single characters as non-translatable if they are symbols
    if (text.length <= 1 && !/[a-zA-Z]/.test(text)) return false;

    // ignore if entirely uppercase abbreviation
    if (ignoreAbbreviations.includes(text.toUpperCase())) return false;
    if (text.toUpperCase() === text && text.length < 5 && !text.includes(' ')) {
        // Might be short technical abbreviation
    }

    return /[a-zA-Z]/.test(text);
}

function generateKey(text) {
    text = text.trim();
    let base = text.replace(/[^a-zA-Z0-9]/g, '_').replace(/_+/g, '_').substring(0, 30).toLowerCase();

    if (base.endsWith('_')) base = base.substring(0, base.length - 1);
    if (base === '') base = 'str_' + Math.floor(Math.random() * 10000);

    let key = base;
    let counter = 1;
    // ensure unique globally or reuse if perfectly matching
    while (enObj.auto[key] && enObj.auto[key] !== text) {
        key = base + '_' + counter;
        counter++;
    }

    enObj.auto[key] = text;
    // translate very roughly for Arabic or just leave empty for manual translation
    if (!arObj.auto[key]) {
        arObj.auto[key] = `[ar] ${text}`;
    }

    return `auto.${key}`;
}

let filesRefactored = 0;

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

function getRelativePathToLocalizationContext(filepath) {
    const contextPath = path.join(rootDir, 'context/LocalizationContext');
    let rel = path.relative(path.dirname(filepath), contextPath);
    rel = rel.replace(/\\/g, '/');
    if (!rel.startsWith('.')) rel = './' + rel;
    return rel;
}

let processedFiles = 0;

function processFile(filepath) {
    if (!filepath.endsWith('.js') && !filepath.endsWith('.jsx')) return;

    // Check exclude paths using filename
    const filename = path.basename(filepath);
    if (excludePaths.includes(filename)) return;

    let code = fs.readFileSync(filepath, 'utf8');

    let ast;
    try {
        ast = parser.parse(code, {
            sourceType: 'module',
            plugins: ['jsx', 'typescript'] // Some CRA could have typscript plugin enabled implicitly
        });
    } catch (e) {
        console.warn(`Could not parse ${filepath}: ${e.message}`);
        return;
    }

    let needsTranslation = false;
    let functionsRequiringHook = new Set();

    function getComponentParent(pathNode) {
        let current = pathNode;
        let compFunc = null;
        while (current) {
            const parentFunc = current.getFunctionParent();
            if (!parentFunc) break;

            let isComponent = false;
            if (parentFunc.node.id && /^[A-Z]/.test(parentFunc.node.id.name)) {
                isComponent = true;
            } else if (parentFunc.parentPath && parentFunc.parentPath.node.type === 'VariableDeclarator' && parentFunc.parentPath.node.id && /^[A-Z]/.test(parentFunc.parentPath.node.id.name)) {
                isComponent = true;
            }

            if (isComponent) {
                compFunc = parentFunc;
            }
            current = parentFunc;
        }
        return compFunc;
    }

    // Pass 1: find hardcoded strings
    traverse(ast, {
        JSXText(pathNode) {
            const text = pathNode.node.value;
            if (isHardcodedWord(text)) {

                const compScope = getComponentParent(pathNode);
                if (!compScope) return; // Skip non-components to avoid hook errors

                needsTranslation = true;
                functionsRequiringHook.add(compScope.node);

                const key = generateKey(text);

                // Replace with JSXExpressionContainer {t('key')}
                // Wait! Some text has spaces/newlines. We should trim.
                pathNode.replaceWith(babelTypes.jsxExpressionContainer(
                    babelTypes.callExpression(
                        babelTypes.identifier('t'),
                        [babelTypes.stringLiteral(key)]
                    )
                ));
            }
        },
        JSXAttribute(pathNode) {
            const attrName = pathNode.node.name.name;
            if (['placeholder', 'label', 'title', 'message', 'description', 'tooltip'].includes(attrName) || (typeof attrName === 'string' && attrName.toLowerCase().includes('text'))) {
                const valueNode = pathNode.node.value;
                if (valueNode && valueNode.type === 'StringLiteral') {
                    const text = valueNode.value;
                    if (isHardcodedWord(text)) {

                        const compScope = getComponentParent(pathNode);
                        if (!compScope) return;

                        needsTranslation = true;
                        functionsRequiringHook.add(compScope.node);

                        const key = generateKey(text);

                        pathNode.node.value = babelTypes.jsxExpressionContainer(
                            babelTypes.callExpression(
                                babelTypes.identifier('t'),
                                [babelTypes.stringLiteral(key)]
                            )
                        );
                    }
                }
            }
        },
        CallExpression(pathNode) {
            if (pathNode.node.callee && pathNode.node.callee.name === 't') {
                const compScope = getComponentParent(pathNode);
                if (compScope) {
                    needsTranslation = true;
                    functionsRequiringHook.add(compScope.node);
                }
            }
        }
    });

    if (!needsTranslation) return;

    // Pass 2: Injection. Add import and hooks
    let hasImport = false;
    traverse(ast, {
        ImportDeclaration(pathNode) {
            if (pathNode.node.source.value.includes('LocalizationContext')) {
                hasImport = true;
            }
        }
    });

    if (!hasImport) {
        const importDecl = babelTypes.importDeclaration(
            [babelTypes.importSpecifier(babelTypes.identifier('useTranslation'), babelTypes.identifier('useTranslation'))],
            babelTypes.stringLiteral(getRelativePathToLocalizationContext(filepath))
        );
        ast.program.body.unshift(importDecl);
    }

    // Inject const { t } = useTranslation();
    functionsRequiringHook.forEach(funcNode => {
        // Ensure function has a BlockStatement body
        if (funcNode.body.type !== 'BlockStatement') {
            // Convert x => <div/> to x => { return <div/>; }
            const returnStmt = babelTypes.returnStatement(funcNode.body);
            funcNode.body = babelTypes.blockStatement([returnStmt]);
        }

        // Find if t is already declared
        let hasTHook = false;
        funcNode.body.body.forEach(stmt => {
            if (stmt.type === 'VariableDeclaration') {
                stmt.declarations.forEach(decl => {
                    if (decl.id.type === 'ObjectPattern') {
                        decl.id.properties.forEach(prop => {
                            if (prop.key && prop.key.type === 'Identifier' && prop.key.name === 't') {
                                hasTHook = true;
                            }
                        });
                    } else if (decl.id.type === 'Identifier' && decl.id.name === 't') {
                        hasTHook = true;
                    }
                });
            }
        });

        if (!hasTHook) {
            const hookDecl = babelTypes.variableDeclaration('const', [
                babelTypes.variableDeclarator(
                    babelTypes.objectPattern([
                        babelTypes.objectProperty(babelTypes.identifier('t'), babelTypes.identifier('t'), false, true)
                    ]),
                    babelTypes.callExpression(babelTypes.identifier('useTranslation'), [])
                )
            ]);
            funcNode.body.body.unshift(hookDecl);
        }
    });

    // Generate code and save
    const output = generate(ast, {}, code);
    fs.writeFileSync(filepath, output.code, 'utf8');
    processedFiles++;
}

const componentsDir = path.join(__dirname, '../../client/src/components');
const pagesDir = path.join(__dirname, '../../client/src/pages');

if (fs.existsSync(componentsDir)) walkDir(componentsDir, processFile);
if (fs.existsSync(pagesDir)) walkDir(pagesDir, processFile);

console.log(`Refactored ${processedFiles} files.`);

// Save JSONs
fs.writeFileSync(path.join(rootDir, 'locales/en.json'), JSON.stringify(enObj, null, 2), 'utf8');
fs.writeFileSync(path.join(rootDir, 'locales/ar.json'), JSON.stringify(arObj, null, 2), 'utf8');

console.log("Locales saved as .json");
