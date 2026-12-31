// Simple favicon handler
const express = require('express');
const router = express.Router();

// Return empty favicon to prevent 404/500 errors
router.get('/favicon.ico', (req, res) => {
  res.status(204).end();
});

module.exports = router;
