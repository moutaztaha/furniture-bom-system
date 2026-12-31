const express = require('express');
const router = express.Router();
const { getDatabase } = require('../database/init');
const jwt = require('jsonwebtoken');

const JWT_SECRET = process.env.JWT_SECRET || 'your-super-secret-jwt-key-change-in-production';

// Middleware to authenticate JWT token (simplified version of auth.js middleware)
const authenticateToken = (req, res, next) => {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];

    if (!token) return res.status(401).json({ error: 'Access token required' });

    jwt.verify(token, JWT_SECRET, (err, user) => {
        if (err) return res.status(403).json({ error: 'Invalid or expired token' });
        req.user = user;
        next();
    });
};

/**
 * @route GET /api/preferences/:key
 * @desc Get a specific preference value for the current user
 */
router.get('/:key', authenticateToken, async (req, res) => {
    try {
        const { key } = req.params;
        const userId = req.user.id;
        const db = await getDatabase();

        // Check if preferences row exists for user
        const row = await db.get('SELECT pref_value FROM user_preferences WHERE user_id = ? AND pref_key = ?', [userId, key]);

        if (!row) {
            return res.json({ value: null });
        }

        let value = row.pref_value;
        try {
            value = JSON.parse(value);
        } catch (e) {
            // Keep as string if not JSON
        }

        res.json({ value });

    } catch (error) {
        console.error('Error fetching preference:', error);
        res.status(500).json({ error: 'Failed to fetch preference' });
    }
});

/**
 * @route PUT /api/preferences/:key
 * @desc Update a specific preference value for the current user
 */
router.put('/:key', authenticateToken, async (req, res) => {
    try {
        const { key } = req.params;
        const { value } = req.body;
        const userId = req.user.id;
        const db = await getDatabase();

        const valueStr = typeof value === 'object' ? JSON.stringify(value) : String(value);

        // Check availability
        const row = await db.get('SELECT pref_value FROM user_preferences WHERE user_id = ? AND pref_key = ?', [userId, key]);

        if (row) {
            await db.query('UPDATE user_preferences SET pref_value = $1, updated_at = CURRENT_TIMESTAMP WHERE user_id = $2 AND pref_key = $3', [valueStr, userId, key]);
        } else {
            await db.query('INSERT INTO user_preferences (user_id, pref_key, pref_value) VALUES ($1, $2, $3)', [userId, key, valueStr]);
        }

        res.json({ success: true, value });

    } catch (error) {
        console.error('Error updating preference:', error);
        res.status(500).json({ error: 'Failed to update preference' });
    }
});

module.exports = router;
