// Simple mock auth middleware to handle auth errors
const express = require('express');
const router = express.Router();

// Mock auth endpoints to prevent connection errors
router.get('/me', (req, res) => {
  res.json({
    id: 1,
    username: 'admin',
    email: 'admin@example.com',
    role: 'admin'
  });
});

router.post('/login', (req, res) => {
  const { username, password } = req.body;
  
  // Simple mock login - accept any credentials
  res.json({
    token: 'mock-jwt-token',
    user: {
      id: 1,
      username: username,
      email: `${username}@example.com`,
      role: 'admin'
    }
  });
});

router.post('/logout', (req, res) => {
  res.json({ message: 'Logged out successfully' });
});

router.get('/permissions', (req, res) => {
  res.json({
    permissions: {
      users: ['read', 'create', 'update'],
      materials: ['read', 'create', 'update'],
      inventory: ['read', 'create', 'update'],
      purchase_requests: ['create', 'read'],
      purchase_orders: ['create', 'read'],
      receipts: ['create', 'read'],
      requisitions: ['create', 'update', 'read'],
      mrp: ['read', 'run', 'confirm'],
      eco: ['read', 'update', 'approve'],
      boms: ['read', 'create', 'update'],
      reports: ['read', 'export']
    }
  });
});

module.exports = router;

