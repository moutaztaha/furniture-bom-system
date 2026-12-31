/**
 * Assembly Instructions Generator Service
 * Auto-generates step-by-step assembly instructions for cabinets
 */

const { jsPDF } = require('jspdf');
require('jspdf-autotable');

/**
 * Standard assembly step templates
 */
const STEP_TEMPLATES = {
    prepare: {
        title: 'Preparation',
        description: 'Gather all parts and hardware. Lay out components on a clean, flat surface.',
        icon: '📋'
    },
    unpack: {
        title: 'Unpack Components',
        description: 'Carefully unpack all panels and hardware. Check against the parts list.',
        icon: '📦'
    },
    hardware_check: {
        title: 'Check Hardware',
        description: 'Verify all screws, dowels, cam locks, and hinges are present.',
        icon: '🔩'
    },
    base_assembly: {
        title: 'Assemble Base',
        description: 'Connect the bottom panel to the side panels using dowels and cam locks.',
        icon: '⬇️'
    },
    side_panels: {
        title: 'Attach Side Panels',
        description: 'Stand the side panels upright and secure to the bottom panel.',
        icon: '↔️'
    },
    back_panel: {
        title: 'Install Back Panel',
        description: 'Slide the back panel into the grooves and secure with screws.',
        icon: '⬛'
    },
    top_panel: {
        title: 'Attach Top Panel',
        description: 'Place the top panel and secure with cam locks or screws.',
        icon: '⬆️'
    },
    shelves: {
        title: 'Install Shelves',
        description: 'Insert shelf pins at desired heights and place shelves.',
        icon: '📚'
    },
    drawers: {
        title: 'Install Drawer Runners',
        description: 'Mount drawer runners at specified heights on both sides.',
        icon: '🗃️'
    },
    drawer_assembly: {
        title: 'Assemble Drawers',
        description: 'Construct drawer boxes and attach fronts with adjustable clips.',
        icon: '📥'
    },
    doors: {
        title: 'Install Door Hinges',
        description: 'Attach hinges to doors, then mount doors to cabinet sides.',
        icon: '🚪'
    },
    adjustments: {
        title: 'Final Adjustments',
        description: 'Adjust door hinges and drawer runners for proper alignment.',
        icon: '⚙️'
    },
    handles: {
        title: 'Install Handles',
        description: 'Drill pilot holes and attach handles/knobs to doors and drawers.',
        icon: '🔘'
    },
    cleanup: {
        title: 'Clean Up',
        description: 'Remove protective film, clean surfaces, and dispose of packaging.',
        icon: '✨'
    }
};

/**
 * Cabinet type templates with specific assembly sequences
 */
const CABINET_TEMPLATES = {
    base: ['prepare', 'unpack', 'hardware_check', 'base_assembly', 'side_panels', 'back_panel', 'top_panel', 'shelves', 'doors', 'adjustments', 'handles', 'cleanup'],
    wall: ['prepare', 'unpack', 'hardware_check', 'side_panels', 'back_panel', 'top_panel', 'shelves', 'doors', 'adjustments', 'handles', 'cleanup'],
    tall: ['prepare', 'unpack', 'hardware_check', 'base_assembly', 'side_panels', 'back_panel', 'shelves', 'doors', 'adjustments', 'handles', 'cleanup'],
    drawer: ['prepare', 'unpack', 'hardware_check', 'base_assembly', 'side_panels', 'back_panel', 'top_panel', 'drawers', 'drawer_assembly', 'adjustments', 'handles', 'cleanup'],
    corner: ['prepare', 'unpack', 'hardware_check', 'base_assembly', 'side_panels', 'back_panel', 'shelves', 'doors', 'adjustments', 'handles', 'cleanup']
};

/**
 * Generate assembly instructions for a cabinet instance
 */
function generateAssemblyInstructions(cabinetData, parts = [], hardware = []) {
    const cabinetType = detectCabinetType(cabinetData);
    const stepSequence = CABINET_TEMPLATES[cabinetType] || CABINET_TEMPLATES.base;

    const instructions = {
        cabinet: {
            id: cabinetData.id,
            name: cabinetData.name || `Cabinet ${cabinetData.id}`,
            type: cabinetType,
            dimensions: {
                width: cabinetData.width,
                height: cabinetData.height,
                depth: cabinetData.depth
            }
        },
        generatedAt: new Date().toISOString(),
        estimatedTime: calculateEstimatedTime(stepSequence, parts),
        partsRequired: formatPartsList(parts),
        hardwareRequired: formatHardwareList(hardware),
        steps: stepSequence.map((stepKey, index) => ({
            stepNumber: index + 1,
            ...STEP_TEMPLATES[stepKey],
            parts: getPartsForStep(stepKey, parts),
            hardware: getHardwareForStep(stepKey, hardware),
            tips: getTipsForStep(stepKey, cabinetData)
        })),
        safetyNotes: [
            'Wear safety glasses when drilling or using power tools',
            'Work on a stable, level surface',
            'Use appropriate lifting techniques for heavy panels',
            'Keep hardware organized to avoid confusion'
        ],
        toolsRequired: [
            'Phillips screwdriver or drill with Phillips bit',
            'Rubber mallet',
            'Level',
            'Tape measure',
            'Pencil for marking'
        ]
    };

    return instructions;
}

/**
 * Detect cabinet type from data
 */
function detectCabinetType(cabinetData) {
    const name = (cabinetData.name || '').toLowerCase();
    const height = cabinetData.height || 0;
    const hasDrawers = cabinetData.hasDrawers || name.includes('drawer');

    if (name.includes('corner')) return 'corner';
    if (name.includes('wall') || name.includes('upper')) return 'wall';
    if (height > 1800 || name.includes('tall') || name.includes('pantry')) return 'tall';
    if (hasDrawers || name.includes('drawer')) return 'drawer';
    return 'base';
}

/**
 * Calculate estimated assembly time in minutes
 */
function calculateEstimatedTime(steps, parts) {
    const baseTime = 15; // Base 15 minutes
    const perStepTime = steps.length * 5; // 5 minutes per step
    const partsComplexity = Math.min(parts.length * 2, 30); // 2 min per part, max 30
    return baseTime + perStepTime + partsComplexity;
}

/**
 * Format parts list for instructions
 */
function formatPartsList(parts) {
    return parts.map((part, idx) => ({
        partNumber: part.part_number || `P${idx + 1}`,
        name: part.name || `Part ${idx + 1}`,
        dimensions: {
            width: part.width,
            height: part.height,
            thickness: part.thickness || 18
        },
        quantity: part.quantity || 1,
        material: part.material_name || 'Melamine'
    }));
}

/**
 * Format hardware list for instructions
 */
function formatHardwareList(hardware) {
    return hardware.map(item => ({
        name: item.name,
        quantity: item.quantity || 1,
        size: item.size || 'Standard'
    }));
}

/**
 * Get parts relevant to a specific step
 */
function getPartsForStep(stepKey, parts) {
    const partMappings = {
        base_assembly: ['bottom', 'base', 'floor'],
        side_panels: ['side', 'left', 'right', 'gable'],
        back_panel: ['back', 'rear'],
        top_panel: ['top', 'ceiling'],
        shelves: ['shelf', 'shelves'],
        drawer_assembly: ['drawer', 'front', 'box']
    };

    const keywords = partMappings[stepKey] || [];
    return parts.filter(part =>
        keywords.some(kw => (part.name || '').toLowerCase().includes(kw))
    ).map(p => p.name);
}

/**
 * Get hardware relevant to a specific step
 */
function getHardwareForStep(stepKey, hardware) {
    const hardwareMappings = {
        base_assembly: ['dowel', 'cam', 'connector'],
        side_panels: ['cam', 'dowel', 'screw'],
        back_panel: ['screw', 'nail', 'staple'],
        doors: ['hinge', 'clip'],
        drawers: ['runner', 'slide', 'guide'],
        handles: ['handle', 'knob', 'pull']
    };

    const keywords = hardwareMappings[stepKey] || [];
    return hardware.filter(item =>
        keywords.some(kw => (item.name || '').toLowerCase().includes(kw))
    ).map(h => `${h.quantity}x ${h.name}`);
}

/**
 * Get tips for a specific step
 */
function getTipsForStep(stepKey, cabinetData) {
    const tips = {
        prepare: 'Clear at least 2m x 2m of floor space before starting.',
        base_assembly: 'Ensure all cam locks are facing the correct direction before inserting.',
        side_panels: 'Have a helper hold panels steady while securing.',
        back_panel: 'Check that the cabinet is square before fixing the back panel.',
        doors: 'Adjust hinges in small increments for best alignment.',
        drawers: 'Mark runner positions with a pencil before drilling.',
        adjustments: 'Close doors/drawers multiple times to test alignment.'
    };
    return tips[stepKey] || null;
}

/**
 * Generate PDF document for assembly instructions
 */
function generateAssemblyPDF(instructions) {
    const doc = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4'
    });

    const pageWidth = doc.internal.pageSize.getWidth();
    const margins = { top: 20, left: 15, right: 15 };
    let yPos = margins.top;

    // Title
    doc.setFontSize(20);
    doc.setTextColor(41, 128, 185);
    doc.text('Assembly Instructions', pageWidth / 2, yPos, { align: 'center' });
    yPos += 10;

    // Cabinet info
    doc.setFontSize(14);
    doc.setTextColor(51, 51, 51);
    doc.text(instructions.cabinet.name, pageWidth / 2, yPos, { align: 'center' });
    yPos += 6;

    doc.setFontSize(10);
    doc.setTextColor(100, 100, 100);
    const dims = instructions.cabinet.dimensions;
    doc.text(`${dims.width}mm x ${dims.height}mm x ${dims.depth}mm | Est. Time: ${instructions.estimatedTime} min`, pageWidth / 2, yPos, { align: 'center' });
    yPos += 10;

    // Tools Required
    doc.setFontSize(12);
    doc.setTextColor(51, 51, 51);
    doc.setFont(undefined, 'bold');
    doc.text('Tools Required:', margins.left, yPos);
    yPos += 6;

    doc.setFont(undefined, 'normal');
    doc.setFontSize(9);
    instructions.toolsRequired.forEach(tool => {
        doc.text(`• ${tool}`, margins.left + 5, yPos);
        yPos += 4;
    });
    yPos += 5;

    // Parts List
    doc.setFontSize(12);
    doc.setFont(undefined, 'bold');
    doc.text('Parts List:', margins.left, yPos);
    yPos += 2;

    if (instructions.partsRequired.length > 0) {
        doc.autoTable({
            startY: yPos,
            head: [['#', 'Part Name', 'Dimensions', 'Qty']],
            body: instructions.partsRequired.map((p, i) => [
                p.partNumber,
                p.name,
                `${p.dimensions.width}x${p.dimensions.height}x${p.dimensions.thickness}`,
                p.quantity
            ]),
            theme: 'striped',
            headStyles: { fillColor: [41, 128, 185], fontSize: 9 },
            bodyStyles: { fontSize: 8 },
            margin: { left: margins.left, right: margins.right }
        });
        yPos = doc.lastAutoTable.finalY + 10;
    } else {
        yPos += 10;
    }

    // Assembly Steps
    doc.setFontSize(14);
    doc.setFont(undefined, 'bold');
    doc.text('Assembly Steps', margins.left, yPos);
    yPos += 8;

    instructions.steps.forEach((step, idx) => {
        // Check if we need a new page
        if (yPos > 260) {
            doc.addPage();
            yPos = margins.top;
        }

        // Step number and title
        doc.setFontSize(11);
        doc.setFont(undefined, 'bold');
        doc.setTextColor(41, 128, 185);
        doc.text(`Step ${step.stepNumber}: ${step.title}`, margins.left, yPos);
        yPos += 5;

        // Description
        doc.setFontSize(9);
        doc.setFont(undefined, 'normal');
        doc.setTextColor(51, 51, 51);
        const lines = doc.splitTextToSize(step.description, pageWidth - margins.left - margins.right);
        doc.text(lines, margins.left, yPos);
        yPos += lines.length * 4 + 2;

        // Parts for this step
        if (step.parts && step.parts.length > 0) {
            doc.setFontSize(8);
            doc.setTextColor(100, 100, 100);
            doc.text(`Parts: ${step.parts.join(', ')}`, margins.left + 5, yPos);
            yPos += 4;
        }

        // Hardware for this step
        if (step.hardware && step.hardware.length > 0) {
            doc.setFontSize(8);
            doc.setTextColor(100, 100, 100);
            doc.text(`Hardware: ${step.hardware.join(', ')}`, margins.left + 5, yPos);
            yPos += 4;
        }

        // Tip
        if (step.tips) {
            doc.setFontSize(8);
            doc.setTextColor(39, 174, 96);
            doc.text(`💡 Tip: ${step.tips}`, margins.left + 5, yPos);
            yPos += 4;
        }

        yPos += 4;
    });

    // Safety Notes on last page
    if (yPos > 240) {
        doc.addPage();
        yPos = margins.top;
    }

    doc.setFontSize(12);
    doc.setFont(undefined, 'bold');
    doc.setTextColor(231, 76, 60);
    doc.text('⚠️ Safety Notes', margins.left, yPos);
    yPos += 6;

    doc.setFont(undefined, 'normal');
    doc.setFontSize(9);
    doc.setTextColor(51, 51, 51);
    instructions.safetyNotes.forEach(note => {
        doc.text(`• ${note}`, margins.left + 5, yPos);
        yPos += 4;
    });

    return doc;
}

module.exports = {
    generateAssemblyInstructions,
    generateAssemblyPDF,
    STEP_TEMPLATES,
    CABINET_TEMPLATES
};
