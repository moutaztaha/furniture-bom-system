// Simple server - bypass all complex setup
const express = require('express');
const cors = require('cors');

const app = express();
const PORT = process.env.PORT || 3003;

// Simple middleware
app.use(cors());
app.use(express.json());

// Mock auth endpoints
app.get('/api/auth/me', (req, res) => {
  res.json({
    id: 1,
    username: 'admin',
    email: 'admin@example.com',
    role: 'admin'
  });
});

app.post('/api/auth/login', (req, res) => {
  res.json({
    token: 'simple-token',
    user: {
      id: 1,
      username: 'admin',
      email: 'admin@example.com',
      role: 'admin'
    }
  });
});

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', port: PORT, timestamp: new Date().toISOString() });
});

// Dashboard data
app.get('/api/dashboard', (req, res) => {
  res.json({
    totalJobs: 15,
    activeJobs: 8,
    completedToday: 3,
    efficiency: 87,
    qualityRate: 94.9,
    stages: {
      cutting: { active: 2, queued: 5, capacity: 8 },
      edge_banding: { active: 3, queued: 2, capacity: 4 },
      assembly: { active: 2, queued: 1, capacity: 6 },
      finishing: { active: 1, queued: 0, capacity: 3 }
    }
  });
});

// Favicon handler
app.get('/favicon.ico', (req, res) => res.status(204).end());

// Serve dashboard HTML
app.get('/', (req, res) => {
  res.sendFile(__dirname + '/dashboard.html');
});

// Handle login route - serve the same dashboard
app.get('/login', (req, res) => {
  res.sendFile(__dirname + '/dashboard.html');
});

// Handle any other routes - serve the dashboard for SPA
app.get('*', (req, res) => {
  res.sendFile(__dirname + '/dashboard.html');
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`🚀 Simple server running on port ${PORT}`);
  console.log(`📊 Health check: http://localhost:${PORT}/api/health`);
  console.log(`📱 Dashboard API: http://localhost:${PORT}/api/dashboard`);
});