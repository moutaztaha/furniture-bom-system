const path = require('path');
const en = require('../client/src/locales/en.json');
const getNestedValue = (obj, p) => p.split('.').reduce((c, k) => c && c[k] !== undefined ? c[k] : null, obj);

console.log('en.materials:', en.materials);
console.log('val: getNestedValue(materials.title)', getNestedValue(en, 'materials.title'));
