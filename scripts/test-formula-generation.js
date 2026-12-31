
const parts = [
    { name: 'Top', dimensions: { length: 510, width: 998, thickness: 18 }, quantity: 1 },
    { name: 'Bottom', dimensions: { length: 475, width: 934, thickness: 18 }, quantity: 1 }, // width here is usually length in 3D
    { name: 'Left Side', dimensions: { length: 480, width: 430.5, thickness: 18 }, quantity: 1 },
    { name: 'Right Side', dimensions: { length: 480, width: 430.5, thickness: 18 }, quantity: 1 },
    { name: 'Back', dimensions: { length: 500, width: 1000, thickness: 3 }, quantity: 1 }
];

// Mocking the extractor logic to test
class FormulaGenerator {
    inferCabinetDimensions(parts) {
        let maxL = 0;
        let maxW = 0;
        let maxThickness = 0;

        parts.forEach(p => {
            if (p.dimensions.length > maxL) maxL = p.dimensions.length;
            if (p.dimensions.width > maxW) maxW = p.dimensions.width;
            if (p.dimensions.thickness > maxThickness) maxThickness = p.dimensions.thickness;
        });

        // Heuristic:
        // Height usually corresponds to the longest dimension if it saves verticality?
        // Actually, in Polyboard PDF:
        // Length = Grain Direction.
        // Width = Cross Grain.
        // For a side panel, Length is usually Height.
        // For a top panel, Length is usually Width (if grain runs left-right).

        // Let's assume Global Cabinet Box:
        // H = Max dimension found in "Vertical" oriented parts? Hard to know orientation.
        // Simple approach:
        // Max(Length, Width) across all parts might be Height (or Width).
        // Let's try to find H, W, D.

        // In the user example:
        // Top: 510 x 998.  (Maybe 510 is Depth, 998 is Width?)
        // Bottom: 475 x 934.
        // Side: 480 x 430.5. (Maybe 480 is Depth, 430 is Height? Or vice versa)

        // Let's stick to the Plan's Maxima heuristic for now and refine.
        // H_est = Max(Length, Width) of any part? No, Back panel is usually full size.
        // Back: 500 x 1000.
        // So Cabinet might be 1000mm Wide (or High) and 500mm High (or Wide).

        // Let's take the absolute max dimensions found in the set.
        const allDims = [];
        parts.forEach(p => {
            allDims.push(p.dimensions.length);
            allDims.push(p.dimensions.width);
        });
        const SortedDims = [...new Set(allDims)].sort((a, b) => b - a);

        return {
            max1: SortedDims[0], // Likely Height or Width
            max2: SortedDims[1], // Likely Width or Height
            max3: SortedDims[2]  // Likely Depth?
        };
    }

    generateFormula(val, cabDims) {
        if (!val) return val;

        // Tolerance
        const tol = 1.0;

        // Check exact matches
        if (Math.abs(val - cabDims.max1) <= tol) return 'H'; // Ambiguous, could be W. Let's use vars provided in UI? UI usually has H, W, D.
        if (Math.abs(val - cabDims.max2) <= tol) return 'W';

        // Check offsets (e.g. H - 18)
        // We only check for thickness offsets typically (18, 36) or small constants.

        const tryMatch = (target, symbol) => {
            const diff = target - val;
            if (diff > 0 && diff < 100) { // arbitrary cap on offset
                // check if diff matches a common thickness
                return `${symbol} - ${parseFloat(diff.toFixed(1))}`;
            }
            return null;
        }

        let f = tryMatch(cabDims.max1, 'H');
        if (f) return f;
        f = tryMatch(cabDims.max2, 'W');
        if (f) return f;

        return val;
    }
}

const gen = new FormulaGenerator();
const dims = gen.inferCabinetDimensions(parts);
console.log("Inferred Dims:", dims);

parts.forEach(p => {
    console.log(`Part: ${p.name}`);
    console.log(`  L: ${p.dimensions.length} -> ${gen.generateFormula(p.dimensions.length, dims)}`);
    console.log(`  W: ${p.dimensions.width}  -> ${gen.generateFormula(p.dimensions.width, dims)}`);
});
