const request = require('supertest');
const { PORT } = require('../config');

module.exports = async () => {
  // Ensure test env
  process.env.NODE_ENV = process.env.NODE_ENV || 'test';

  const base = `http://localhost:${PORT}`;

  // First, check if a server is already responding on this port
  try {
    const res = await request(base).get('/api/health');
    if (res.status === 200) {
      return; // Server is already up; avoid starting another instance
    }
  } catch (_) {
    // Not responding yet; proceed to start
  }

  // Start server once
  try {
    require('../server');
  } catch (e) {
    // Ignore startup errors (e.g., EADDRINUSE) and rely on health probe below
  }

  // Wait until server becomes healthy
  const start = Date.now();
  while (Date.now() - start < 20000) {
    try {
      const res = await request(base).get('/api/health');
      if (res.status === 200) return;
    } catch (_) {}
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error('Server did not become healthy in time (globalSetup)');
};