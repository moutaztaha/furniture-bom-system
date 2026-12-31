const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const { getDatabase } = require('../database/init');

const getDb = async () => {
    return await getDatabase();
};

/**
 * Middleware to track BOM changes and log them to bom_change_log
 */
const trackBomChanges = (changeType) => {
    return (req, res, next) => {
        const originalSend = res.send;
        const originalJson = res.json;
        
        // Override res.send and res.json to capture successful responses
        res.send = function(data) {
            if (res.statusCode >= 200 && res.statusCode < 300) {
                logBomChange(req, changeType, data);
            }
            return originalSend.call(this, data);
        };
        
        res.json = function(data) {
            if (res.statusCode >= 200 && res.statusCode < 300) {
                logBomChange(req, changeType, data);
            }
            return originalJson.call(this, data);
        };
        
        next();
    };
};

/**
 * Log BOM changes to the change log table
 */
async function logBomChange(req, changeType, responseData) {
    const db = await getDb();
    const bomId = req.params.id;
    const userId = req.user?.id || req.body.createdBy || 'system';
    const userIp = req.ip || req.connection.remoteAddress;
    
    if (!bomId) return;
    
    // Get current BOM version
    db.get('SELECT version_number FROM bom_models WHERE id = ?', [bomId], (err, bom) => {
        if (err || !bom) {
            db.close();
            return;
        }
        
        const versionNumber = bom.version_number || 1;
        let changeDetails = {};
        let changeNotes = '';
        
        // Extract change details based on change type
        switch (changeType) {
            case 'create':
                changeDetails = {
                    action: 'BOM Created',
                    name: req.body.name,
                    description: req.body.description
                };
                changeNotes = `New BOM created: ${req.body.name}`;
                break;
                
            case 'update':
                changeDetails = {
                    action: 'BOM Updated',
                    fields: Object.keys(req.body).filter(key => key !== 'createdBy')
                };
                changeNotes = req.body.changeNotes || 'BOM updated';
                break;
                
            case 'delete':
                changeDetails = {
                    action: 'BOM Deleted'
                };
                changeNotes = 'BOM deleted';
                break;
                
            case 'add_item':
                changeDetails = {
                    action: 'Item Added',
                    material_id: req.body.material_id,
                    quantity: req.body.quantity
                };
                changeNotes = `Added material (ID: ${req.body.material_id}) with quantity ${req.body.quantity}`;
                break;
                
            case 'update_item':
                changeDetails = {
                    action: 'Item Updated',
                    item_id: req.params.itemId,
                    changes: req.body
                };
                changeNotes = `Updated BOM item (ID: ${req.params.itemId})`;
                break;
                
            case 'remove_item':
                changeDetails = {
                    action: 'Item Removed',
                    item_id: req.params.itemId
                };
                changeNotes = `Removed BOM item (ID: ${req.params.itemId})`;
                break;
                
            case 'version_create':
                changeDetails = {
                    action: 'Version Created',
                    version_number: responseData.versionNumber
                };
                changeNotes = req.body.changeNotes || `Created version ${responseData.versionNumber}`;
                break;
                
            case 'rollback':
                changeDetails = {
                    action: 'Rollback',
                    target_version: req.params.versionNumber,
                    new_version: responseData.newVersionNumber
                };
                changeNotes = `Rolled back to version ${req.params.versionNumber}`;
                break;
                
            default:
                changeDetails = { action: changeType };
                changeNotes = `BOM ${changeType}`;
        }
        
        // Insert change log entry
        db.run(`
            INSERT INTO bom_change_log (
                bom_id, version_number, change_type, change_details, 
                change_notes, changed_by, user_ip
            ) VALUES (?, ?, ?, ?, ?, ?, ?)
        `, [
            bomId, 
            versionNumber, 
            changeType, 
            JSON.stringify(changeDetails),
            changeNotes,
            userId,
            userIp
        ], (err) => {
            if (err) {
                console.error('Error logging BOM change:', err);
            }
            db.close();
        });
    });
}

/**
 * Middleware to automatically create version snapshots on significant changes
 */
const autoVersionOnChange = (req, res, next) => {
    const originalSend = res.send;
    const originalJson = res.json;
    
    // Check if this is a significant change that should trigger versioning
    const significantChanges = ['update', 'add_item', 'update_item', 'remove_item'];
    const changeType = req.bomChangeType;
    
    if (!significantChanges.includes(changeType)) {
        return next();
    }
    
    res.send = function(data) {
        if (res.statusCode >= 200 && res.statusCode < 300) {
            createAutoVersion(req);
        }
        return originalSend.call(this, data);
    };
    
    res.json = function(data) {
        if (res.statusCode >= 200 && res.statusCode < 300) {
            createAutoVersion(req);
        }
        return originalJson.call(this, data);
    };
    
    next();
};

/**
 * Create automatic version snapshot
 */
async function createAutoVersion(req) {
    const bomId = req.params.id;
    const changeNotes = req.body.changeNotes || `Auto-version: ${req.bomChangeType}`;
    const createdBy = req.user?.id || req.body.createdBy || 'system';
    
    if (!bomId) return;
    
    const db = await getDb();
    
    // Check if auto-versioning is enabled (could be a setting)
    const autoVersionEnabled = process.env.AUTO_VERSION_ENABLED !== 'false';
    
    if (!autoVersionEnabled) {
        db.close();
        return;
    }
    
    db.serialize(() => {
        // Get current BOM data
        db.get('SELECT * FROM bom_models WHERE id = ?', [bomId], (err, currentBom) => {
            if (err || !currentBom) {
                db.close();
                return;
            }
            
            // Get next version number
            db.get(`
                SELECT MAX(version_number) as max_version 
                FROM bom_versions 
                WHERE bom_id = ?
            `, [bomId], (err, result) => {
                if (err) {
                    db.close();
                    return;
                }
                
                const nextVersion = (result.max_version || 0) + 1;
                
                // Update current BOM version number
                db.run(`
                    UPDATE bom_models 
                    SET version_number = ?, 
                        is_current_version = 1,
                        change_notes = ?,
                        updated_at = CURRENT_TIMESTAMP
                    WHERE id = ?
                `, [nextVersion, changeNotes, bomId], function(err) {
                    if (err) {
                        db.close();
                        return;
                    }
                    
                    // Create version snapshot
                    db.run(`
                        INSERT INTO bom_versions (
                            bom_id, version_number, name, description, 
                            image_url, technical_drawing_url, created_by, 
                            change_notes, change_type
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'auto')
                    `, [
                        bomId, nextVersion, currentBom.name, currentBom.description,
                        currentBom.image_url, currentBom.technical_drawing_url,
                        createdBy, changeNotes
                    ], function(err) {
                        if (err) {
                            db.close();
                            return;
                        }
                        
                        const versionId = this.lastID;
                        
                        // Create version items snapshot
                        db.run(`
                            INSERT INTO bom_version_items (
                                version_id, bom_id, version_number, material_id, 
                                material_name, quantity, unit_cost, total_cost, notes
                            )
                            SELECT 
                                ? as version_id,
                                bi.bom_model_id as bom_id,
                                ? as version_number,
                                bi.material_id,
                                m.name as material_name,
                                bi.quantity,
                                m.current_cost as unit_cost,
                                (bi.quantity * m.current_cost) as total_cost,
                                bi.notes
                            FROM bom_items bi
                            JOIN materials m ON bi.material_id = m.id
                            WHERE bi.bom_model_id = ?
                        `, [versionId, nextVersion, bomId], (err) => {
                            db.close();
                        });
                    });
                });
            });
        });
    });
}

/**
 * Helper function to set change type for tracking
 */
const setBomChangeType = (changeType) => {
    return (req, res, next) => {
        req.bomChangeType = changeType;
        next();
    };
};

module.exports = {
    trackBomChanges,
    autoVersionOnChange,
    setBomChangeType
};