const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { getDatabase } = require('../database/init');
const { authenticateToken } = require('./auth');

const router = express.Router();

// Configure multer for chat attachments
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        const uploadDir = path.join(__dirname, '../uploads/chat');
        if (!fs.existsSync(uploadDir)) {
            fs.mkdirSync(uploadDir, { recursive: true });
        }
        cb(null, uploadDir);
    },
    filename: (req, file, cb) => {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        const ext = path.extname(file.originalname);
        cb(null, `chat-${uniqueSuffix}${ext}`);
    }
});

const upload = multer({
    storage,
    limits: { fileSize: 10 * 1024 * 1024 }, // 10MB limit
    fileFilter: (req, file, cb) => {
        // Allow images, documents, and common file types
        const allowedTypes = /jpeg|jpg|png|gif|pdf|doc|docx|xls|xlsx|txt|csv/;
        const extname = allowedTypes.test(path.extname(file.originalname).toLowerCase());
        const mimetype = allowedTypes.test(file.mimetype) ||
            file.mimetype.startsWith('image/') ||
            file.mimetype.startsWith('application/');
        if (extname || mimetype) {
            cb(null, true);
        } else {
            cb(new Error('Invalid file type'));
        }
    }
});

/**
 * GET /api/messages/conversations
 * Get list of users with latest message summary
 */
router.get('/conversations', authenticateToken, async (req, res) => {
    const db = await getDatabase();
    const currentUserId = req.user.id;

    const query = `
        SELECT 
            u.id, 
            u.username, 
            u.email,
            (SELECT content FROM messages m 
             WHERE (m.sender_id = u.id AND m.receiver_id = ?) 
                OR (m.sender_id = ? AND m.receiver_id = u.id)
             ORDER BY m.created_at DESC LIMIT 1) as last_message,
            (SELECT created_at FROM messages m 
             WHERE (m.sender_id = u.id AND m.receiver_id = ?) 
                OR (m.sender_id = ? AND m.receiver_id = u.id)
             ORDER BY m.created_at DESC LIMIT 1) as last_message_time,
            (SELECT COUNT(*) FROM messages m 
             WHERE m.sender_id = u.id AND m.receiver_id = ? AND m.read_status = 0) as unread_count
        FROM users u
        WHERE u.id != ?
        ORDER BY last_message_time DESC NULLS LAST, u.username ASC
    `;

    db.all(query, [currentUserId, currentUserId, currentUserId, currentUserId, currentUserId, currentUserId], (err, users) => {
        if (err) {
            console.error('Error fetching conversations:', err);
            res.status(500).json({ error: 'Failed to fetch conversations' });
        } else {
            res.json(users);
        }
        db.close();
    });
});

/**
 * GET /api/messages/:userId
 * Get conversation with a specific user
 */
router.get('/:userId', authenticateToken, async (req, res) => {
    const db = await getDatabase();
    const currentUserId = req.user.id;
    const otherUserId = req.params.userId;

    const query = `
        SELECT m.*, u.username as sender_name
        FROM messages m
        JOIN users u ON m.sender_id = u.id
        WHERE (m.sender_id = ? AND m.receiver_id = ?)
           OR (m.sender_id = ? AND m.receiver_id = ?)
        ORDER BY m.created_at ASC
    `;

    db.all(query, [currentUserId, otherUserId, otherUserId, currentUserId], (err, messages) => {
        if (err) {
            console.error('Error fetching messages:', err);
            res.status(500).json({ error: 'Failed to fetch messages' });
        } else {
            res.json(messages);
        }
        db.close();
    });
});

/**
 * POST /api/messages
 * Send a message
 */
router.post('/', authenticateToken, async (req, res) => {
    const db = await getDatabase();
    const senderId = req.user.id;
    const { receiverId, content } = req.body;

    if (!receiverId || !content) {
        return res.status(400).json({ error: 'Receiver ID and content are required' });
    }

    const insertQuery = `
        INSERT INTO messages (sender_id, receiver_id, content)
        VALUES (?, ?, ?)
    `;

    db.run(insertQuery, [senderId, receiverId, content], function (err) {
        if (err) {
            console.error('Error sending message:', err);
            res.status(500).json({ error: 'Failed to send message' });
            db.close();
            return;
        }

        const messageId = this.lastID;
        const message = {
            id: messageId,
            sender_id: senderId,
            receiver_id: receiverId,
            content,
            created_at: new Date().toISOString(),
            read_status: 0
        };

        // Broadcast via WebSocket
        const wsService = req.app.get('wsService');
        if (wsService) {
            // Notify receiver
            wsService.sendToUser(receiverId, {
                type: 'chat_message',
                message
            });
            // Notify sender (optional, but good for confirming sync if multiple tabs)
            // wsService.sendToUser(senderId, { type: 'chat_sent', message }); 
        }

        res.status(201).json(message);
        db.close();
    });
});

/**
 * PUT /api/messages/read/:senderId
 * Mark all messages from a specific sender as read
 */
router.put('/read/:senderId', authenticateToken, async (req, res) => {
    const db = await getDatabase();
    const currentUserId = req.user.id;
    const senderId = req.params.senderId;

    const updateQuery = `
        UPDATE messages 
        SET read_status = 1 
        WHERE sender_id = ? AND receiver_id = ? AND read_status = 0
    `;

    db.run(updateQuery, [senderId, currentUserId], function (err) {
        if (err) {
            console.error('Error marking messages as read:', err);
            res.status(500).json({ error: 'Failed to mark messages as read' });
        } else {
            res.json({ message: 'Messages marked as read', count: this.changes });
        }
        db.close();
    });
});

/**
 * POST /api/messages/with-attachment
 * Send a message with file attachment
 */
router.post('/with-attachment', authenticateToken, upload.single('attachment'), async (req, res) => {
    const db = await getDatabase();
    const senderId = req.user.id;
    const { receiverId, content } = req.body;

    if (!receiverId) {
        return res.status(400).json({ error: 'Receiver ID is required' });
    }

    if (!content && !req.file) {
        return res.status(400).json({ error: 'Content or attachment is required' });
    }

    let attachmentUrl = null;
    let attachmentName = null;
    let attachmentType = null;

    if (req.file) {
        attachmentUrl = `/uploads/chat/${req.file.filename}`;
        attachmentName = req.file.originalname;
        attachmentType = req.file.mimetype;
    }

    const insertQuery = `
        INSERT INTO messages (sender_id, receiver_id, content, attachment_url, attachment_name, attachment_type)
        VALUES (?, ?, ?, ?, ?, ?)
    `;

    db.run(insertQuery, [senderId, receiverId, content || '', attachmentUrl, attachmentName, attachmentType], function (err) {
        if (err) {
            console.error('Error sending message with attachment:', err);
            res.status(500).json({ error: 'Failed to send message' });
            db.close();
            return;
        }

        const messageId = this.lastID;
        const message = {
            id: messageId,
            sender_id: senderId,
            receiver_id: parseInt(receiverId),
            content: content || '',
            attachment_url: attachmentUrl,
            attachment_name: attachmentName,
            attachment_type: attachmentType,
            created_at: new Date().toISOString(),
            read_status: 0
        };

        // Broadcast via WebSocket
        const wsService = req.app.get('wsService');
        if (wsService) {
            wsService.sendToUser(parseInt(receiverId), {
                type: 'chat_message',
                message
            });
        }

        res.status(201).json(message);
        db.close();
    });
});

/**
 * POST /api/messages/broadcast
 * Send a message to all users (admin only)
 */
router.post('/broadcast', authenticateToken, async (req, res) => {
    const db = await getDatabase();
    const senderId = req.user.id;
    const { content } = req.body;

    // Check if user has admin role (optional - remove if you want all users to broadcast)
    if (req.user.role !== 'admin' && req.user.role !== 'manager') {
        db.close();
        return res.status(403).json({ error: 'Only admin/manager can send broadcast messages' });
    }

    if (!content || !content.trim()) {
        db.close();
        return res.status(400).json({ error: 'Message content is required' });
    }

    // Get all users except the sender
    const getUsersQuery = `SELECT id FROM users WHERE id != ?`;

    db.all(getUsersQuery, [senderId], async (err, users) => {
        if (err) {
            console.error('Error fetching users for broadcast:', err);
            res.status(500).json({ error: 'Failed to fetch users' });
            db.close();
            return;
        }

        const broadcastContent = `📢 BROADCAST: ${content}`;
        const sentMessages = [];
        const wsService = req.app.get('wsService');
        const timestamp = new Date().toISOString();

        // Insert message for each user
        const insertQuery = `
            INSERT INTO messages (sender_id, receiver_id, content)
            VALUES (?, ?, ?)
        `;

        let completed = 0;
        const total = users.length;

        if (total === 0) {
            res.json({ success: true, message: 'No users to broadcast to', count: 0 });
            db.close();
            return;
        }

        users.forEach(user => {
            db.run(insertQuery, [senderId, user.id, broadcastContent], function (insertErr) {
                completed++;

                if (!insertErr) {
                    const message = {
                        id: this.lastID,
                        sender_id: senderId,
                        receiver_id: user.id,
                        content: broadcastContent,
                        created_at: timestamp,
                        read_status: 0
                    };
                    sentMessages.push(message);

                    // Notify via WebSocket
                    if (wsService) {
                        wsService.sendToUser(user.id, {
                            type: 'chat_message',
                            message
                        });
                    }
                }

                // When all inserts are complete, send response
                if (completed === total) {
                    res.status(201).json({
                        success: true,
                        message: `Broadcast sent to ${sentMessages.length} users`,
                        count: sentMessages.length
                    });
                    db.close();
                }
            });
        });
    });
});

module.exports = router;

