const express = require('express');
const rateLimit = require('express-rate-limit');
const { RATE_LIMIT_AUTH_MAX, RATE_LIMIT_AUTH_WINDOW_MS } = require('../config');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const { getDatabase } = require('../database/init');
const router = express.Router();

// Configure multer for avatar uploads
const avatarStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    const uploadDir = path.join(__dirname, '../uploads/avatars');
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, `avatar-${req.user.id}-${Date.now()}${ext}`);
  }
});

const avatarUpload = multer({
  storage: avatarStorage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB limit
  fileFilter: (req, file, cb) => {
    const allowedTypes = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
    if (allowedTypes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Invalid file type. Only JPEG, PNG, GIF, and WebP are allowed.'));
    }
  }
});
const JWT_SECRET = process.env.JWT_SECRET || 'your-super-secret-jwt-key-change-in-production';
const JWT_EXPIRES_IN = '24h';

// Middleware to authenticate JWT token
const authenticateToken = (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({ error: 'Access token required' });
  }

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) {
      return res.status(403).json({ error: 'Invalid or expired token' });
    }
    req.user = user;
    next();
  });
};

// Middleware to check permissions
const checkPermission = (resource, action) => {
  return async (req, res, next) => {
    try {
      const db = await getDatabase();

      const query = `
        SELECT rp.allowed 
        FROM role_permissions rp
        JOIN roles r ON rp.role_id = r.id
        WHERE r.name = ? AND rp.resource = ? AND rp.action = ?
      `;

      db.get(query, [req.user.role, resource, action], (err, row) => {
        db.close();

        if (err) {
          console.error('Permission check error:', err);
          return res.status(500).json({ error: 'Permission check failed' });
        }

        if (!row || !row.allowed) {
          return res.status(403).json({
            error: 'Insufficient permissions',
            required: { resource, action },
            userRole: req.user.role
          });
        }

        next();
      });
    } catch (error) {
      console.error('Permission middleware error:', error);
      res.status(500).json({ error: 'Internal server error: ' + error.message, stack: error.stack });
    }
  };
};

// Log user activity
const logActivity = async (userId, action, resource = null, resourceId = null, details = null, req = null) => {
  try {
    const db = await getDatabase();
    const query = `
      INSERT INTO user_activity_log (user_id, action, resource, resource_id, details, ip_address, user_agent)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `;

    const ipAddress = req ? (req.ip || req.connection.remoteAddress) : null;
    const userAgent = req ? req.get('User-Agent') : null;

    db.run(query, [userId, action, resource, resourceId, details, ipAddress, userAgent], (err) => {
      if (err) {
        console.error('Activity logging error:', err);
      }
      db.close();
    });
  } catch (error) {
    console.error('Activity logging error:', error);
  }
};

// Local rate limiter for auth-sensitive endpoints only
const authLimiter = rateLimit({
  windowMs: RATE_LIMIT_AUTH_WINDOW_MS,
  max: RATE_LIMIT_AUTH_MAX,
  standardHeaders: true,
  legacyHeaders: false,
});

// POST /api/auth/login
router.post('/login', authLimiter, async (req, res) => {
  const { username, password } = req.body;

  if (!username || !password) {
    return res.status(400).json({ error: 'Username and password are required' });
  }

  try {
    const db = await getDatabase();

    const query = `
      SELECT id, username, email, password_hash, full_name, role, is_active, last_login, phone, department, avatar_url
      FROM users 
      WHERE (username = ? OR email = ?) AND is_active = 1
    `;

    db.get(query, [username, username], async (err, user) => {
      if (err) {
        db.close();
        console.error('Login query error:', err);
        return res.status(500).json({ error: 'Database error' });
      }

      if (!user) {
        db.close();
        await logActivity(null, 'LOGIN_FAILED', 'auth', null, `Failed login attempt for: ${username}`, req);
        return res.status(401).json({ error: 'Invalid credentials' });
      }

      // Check password
      const passwordMatch = await bcrypt.compare(password, user.password_hash);

      if (!passwordMatch) {
        db.close();
        await logActivity(user.id, 'LOGIN_FAILED', 'auth', null, 'Invalid password', req);
        return res.status(401).json({ error: 'Invalid credentials' });
      }

      // Update last login
      const updateLastLogin = `UPDATE users SET last_login = CURRENT_TIMESTAMP WHERE id = ?`;
      db.run(updateLastLogin, [user.id], (err) => {
        if (err) {
          console.error('Update last login error:', err);
        }
      });

      // Generate JWT token
      const tokenPayload = {
        id: user.id,
        username: user.username,
        email: user.email,
        role: user.role,
        fullName: user.full_name
      };

      const token = jwt.sign(tokenPayload, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });

      // Store session in database
      const sessionToken = jwt.sign({ sessionId: Date.now() }, JWT_SECRET);
      const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours

      const insertSession = `
        INSERT INTO user_sessions (user_id, session_token, expires_at, ip_address, user_agent)
        VALUES (?, ?, ?, ?, ?)
      `;

      db.run(insertSession, [
        user.id,
        sessionToken,
        expiresAt.toISOString(),
        req.ip || req.connection.remoteAddress,
        req.get('User-Agent')
      ], (err) => {
        db.close();

        if (err) {
          console.error('Session creation error:', err);
        }

        // Log successful login
        logActivity(user.id, 'LOGIN_SUCCESS', 'auth', null, null, req);

        res.json({
          message: 'Login successful',
          token,
          user: {
            id: user.id,
            username: user.username,
            email: user.email,
            fullName: user.full_name,
            full_name: user.full_name,
            role: user.role,
            lastLogin: user.last_login,
            phone: user.phone,
            department: user.department,
            avatar_url: user.avatar_url
          }
        });
      });
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/auth/logout
router.post('/logout', authenticateToken, async (req, res) => {
  try {
    const db = await getDatabase();

    // Remove user sessions
    const deleteSession = `DELETE FROM user_sessions WHERE user_id = ?`;

    db.run(deleteSession, [req.user.id], (err) => {
      db.close();

      if (err) {
        console.error('Logout error:', err);
        return res.status(500).json({ error: 'Logout failed' });
      }

      // Log logout
      logActivity(req.user.id, 'LOGOUT', 'auth', null, null, req);

      res.json({ message: 'Logout successful' });
    });
  } catch (error) {
    console.error('Logout error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/auth/me - Get current user info
router.get('/me', authenticateToken, async (req, res) => {
  try {
    const db = await getDatabase();
    db.get('SELECT id, username, email, full_name, role, phone, department, avatar_url, created_at, last_login FROM users WHERE id = ?',
      [req.user.id],
      (err, user) => {
        db.close();
        if (err || !user) {
          return res.json({
            user: {
              id: req.user.id,
              username: req.user.username,
              email: req.user.email,
              fullName: req.user.fullName,
              role: req.user.role
            }
          });
        }
        res.json({
          user: {
            id: user.id,
            username: user.username,
            email: user.email,
            fullName: user.full_name,
            full_name: user.full_name,
            role: user.role,
            phone: user.phone,
            department: user.department,
            avatar_url: user.avatar_url,
            created_at: user.created_at,
            last_login: user.last_login
          }
        });
      }
    );
  } catch (error) {
    res.json({
      user: {
        id: req.user.id,
        username: req.user.username,
        email: req.user.email,
        fullName: req.user.fullName,
        role: req.user.role
      }
    });
  }
});

// GET /api/auth/permissions - Get user permissions
router.get('/permissions', authenticateToken, async (req, res) => {
  try {
    const db = await getDatabase();

    const query = `
        SELECT rp.resource, rp.action, rp.allowed 
        FROM role_permissions rp
        JOIN roles r ON rp.role_id = r.id
        WHERE r.name = ? AND rp.allowed = 1
      `;

    db.all(query, [req.user.role], (err, permissions) => {
      db.close();

      if (err) {
        console.error('Permissions query error:', err);
        return res.status(500).json({ error: 'Failed to fetch permissions' });
      }

      // Group permissions by resource
      const groupedPermissions = permissions.reduce((acc, perm) => {
        if (!acc[perm.resource]) {
          acc[perm.resource] = [];
        }
        acc[perm.resource].push(perm.action);
        return acc;
      }, {});

      res.json({
        role: req.user.role,
        permissions: groupedPermissions
      });
    });
  } catch (error) {
    console.error('Permissions error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PUT /api/auth/profile - Update own profile
router.put('/profile', authenticateToken, async (req, res) => {
  try {
    const { username, email } = req.body; // Partial updates allowed for other fields

    // Validations for strictly required fields if present
    if (username === '' || email === '') {
      return res.status(400).json({ error: 'Username and email cannot be empty' });
    }

    const db = await getDatabase();

    // Fetch current user to merge data
    db.get('SELECT * FROM users WHERE id = ?', [req.user.id], (err, currentUser) => {
      if (err) {
        db.close();
        console.error('Fetch user error:', err);
        return res.status(500).json({ error: 'Failed to fetch current profile' });
      }

      if (!currentUser) {
        db.close();
        // User ID in token doesn't match any user in DB (stale token)
        return res.status(401).json({ error: 'User account not found. Please log out and log in again.' });
      }

      // Merge new data with existing data
      // If field is undefined in body, keep existing. If empty string, update to empty.
      const newUsername = req.body.username !== undefined ? req.body.username : currentUser.username;
      const newEmail = req.body.email !== undefined ? req.body.email : currentUser.email;
      const newFullName = req.body.full_name !== undefined ? req.body.full_name : currentUser.full_name;
      const newPhone = req.body.phone !== undefined ? req.body.phone : currentUser.phone;
      const newDepartment = req.body.department !== undefined ? req.body.department : currentUser.department;
      // Special handling for avatar: only update if explicitly provided (prevent wiping on text edit)
      const newAvatarUrl = req.body.avatar_url !== undefined ? req.body.avatar_url : currentUser.avatar_url;

      const query = `
        UPDATE users 
        SET username = ?, email = ?, full_name = ?, phone = ?, department = ?, avatar_url = ?, updated_at = CURRENT_TIMESTAMP 
        WHERE id = ?
      `;

      db.run(query, [newUsername, newEmail, newFullName, newPhone, newDepartment, newAvatarUrl, req.user.id], function (err) {
        if (err) {
          db.close();
          if (err.message && err.message.includes('unique')) {
            return res.status(409).json({ error: 'Username or email already exists' });
          }
          console.error('Update profile error:', err);
          return res.status(500).json({ error: 'Failed to update profile' });
        }

        // Return updated user
        db.get('SELECT id, username, email, full_name, phone, department, role, avatar_url, created_at, last_login FROM users WHERE id = ?', [req.user.id], (err, user) => {
          db.close();
          if (err) return res.status(500).json({ error: 'Failed to fetch updated profile' });

          logActivity(req.user.id, 'PROFILE_UPDATED', 'users', req.user.id, 'Profile updated', req);
          res.json({ success: true, message: 'Profile updated successfully', user });
        });
      });
    });
  } catch (error) {
    console.error('Profile update error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/auth/avatar - Upload profile avatar
router.post('/avatar', authenticateToken, avatarUpload.single('avatar'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }

    const avatarUrl = `/uploads/avatars/${req.file.filename}`;
    const db = await getDatabase();

    db.run('UPDATE users SET avatar_url = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
      [avatarUrl, req.user.id],
      function (err) {
        db.close();
        if (err) {
          console.error('Avatar update error:', err);
          return res.status(500).json({ error: 'Failed to update avatar' });
        }

        logActivity(req.user.id, 'AVATAR_UPDATED', 'users', req.user.id, 'Avatar updated', req);
        res.json({
          success: true,
          message: 'Avatar uploaded successfully',
          avatar_url: avatarUrl
        });
      }
    );
  } catch (error) {
    console.error('Avatar upload error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/auth/users - Get all users (admin/production_manager only)
router.get('/users', authenticateToken, checkPermission('users', 'read'), async (req, res) => {
  try {
    const db = await getDatabase();

    const query = `
      SELECT id, username, email, full_name, role, is_active, created_at, last_login
      FROM users 
      ORDER BY created_at DESC
    `;

    db.all(query, [], (err, users) => {
      db.close();

      if (err) {
        console.error('Users query error:', err);
        return res.status(500).json({ error: 'Failed to fetch users' });
      }

      res.json({ users });
    });
  } catch (error) {
    console.error('Users fetch error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/auth/users - Create new user (admin/production_manager only)
router.post('/users', authenticateToken, checkPermission('users', 'create'), async (req, res) => {
  try {
    const { username, email, password, fullName, role } = req.body;

    if (!username || !email || !password || !fullName || !role) {
      return res.status(400).json({ error: 'All fields are required' });
    }

    const validRoles = ['admin', 'production_manager', 'production_engineer', 'accountant'];
    if (!validRoles.includes(role)) {
      return res.status(400).json({ error: 'Invalid role' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const db = await getDatabase();

    const query = `
      INSERT INTO users (username, email, password_hash, full_name, role, created_by)
      VALUES (?, ?, ?, ?, ?, ?)
    `;

    db.run(query, [username, email, passwordHash, fullName, role, req.user.id], function (err) {
      db.close();

      if (err) {
        if (err.code === 'SQLITE_CONSTRAINT') {
          return res.status(409).json({ error: 'Username or email already exists' });
        }
        console.error('User creation error:', err);
        return res.status(500).json({ error: 'Failed to create user' });
      }

      // Log user creation
      logActivity(req.user.id, 'USER_CREATED', 'users', this.lastID, `Created user: ${username}`, req);

      res.status(201).json({
        message: 'User created successfully',
        userId: this.lastID
      });
    });
  } catch (error) {
    console.error('User creation error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PUT /api/auth/users/:id - Update user (admin/production_manager only)
router.put('/users/:id', authenticateToken, checkPermission('users', 'update'), async (req, res) => {
  try {
    const userId = parseInt(req.params.id);
    const { username, email, fullName, role, isActive } = req.body;

    if (!username || !email || !fullName || !role) {
      return res.status(400).json({ error: 'Username, email, full name, and role are required' });
    }

    const validRoles = ['admin', 'production_manager', 'production_engineer', 'accountant'];
    if (!validRoles.includes(role)) {
      return res.status(400).json({ error: 'Invalid role' });
    }

    const db = await getDatabase();

    const query = `
      UPDATE users 
      SET username = ?, email = ?, full_name = ?, role = ?, is_active = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `;

    db.run(query, [username, email, fullName, role, isActive ? 1 : 0, userId], function (err) {
      db.close();

      if (err) {
        if (err.code === 'SQLITE_CONSTRAINT') {
          return res.status(409).json({ error: 'Username or email already exists' });
        }
        console.error('User update error:', err);
        return res.status(500).json({ error: 'Failed to update user' });
      }

      if (this.changes === 0) {
        return res.status(404).json({ error: 'User not found' });
      }

      // Log user update
      logActivity(req.user.id, 'USER_UPDATED', 'users', userId, `Updated user: ${username}`, req);

      res.json({ message: 'User updated successfully' });
    });
  } catch (error) {
    console.error('User update error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// DELETE /api/auth/users/:id - Delete user (admin/production_manager only)
router.delete('/users/:id', authenticateToken, checkPermission('users', 'delete'), async (req, res) => {
  try {
    const userId = parseInt(req.params.id);

    if (userId === req.user.id) {
      return res.status(400).json({ error: 'Cannot delete your own account' });
    }

    const db = await getDatabase();

    // Get user info before deletion for logging
    db.get('SELECT username FROM users WHERE id = ?', [userId], (err, user) => {
      if (err || !user) {
        db.close();
        return res.status(404).json({ error: 'User not found' });
      }

      const deleteQuery = `DELETE FROM users WHERE id = ?`;

      db.run(deleteQuery, [userId], function (err) {
        db.close();

        if (err) {
          console.error('User deletion error:', err);
          return res.status(500).json({ error: 'Failed to delete user' });
        }

        if (this.changes === 0) {
          return res.status(404).json({ error: 'User not found' });
        }

        // Log user deletion
        logActivity(req.user.id, 'USER_DELETED', 'users', userId, `Deleted user: ${user.username}`, req);

        res.json({ message: 'User deleted successfully' });
      });
    });
  } catch (error) {
    console.error('User deletion error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/auth/change-password - Change user password
router.post('/change-password', authenticateToken, async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || !newPassword) {
      return res.status(400).json({ error: 'Current and new passwords are required' });
    }

    if (newPassword.length < 6) {
      return res.status(400).json({ error: 'New password must be at least 6 characters long' });
    }

    const db = await getDatabase();

    // Get current password hash
    db.get('SELECT password_hash FROM users WHERE id = ?', [req.user.id], async (err, user) => {
      if (err || !user) {
        db.close();
        return res.status(404).json({ error: 'User not found' });
      }

      // Verify current password
      const passwordMatch = await bcrypt.compare(currentPassword, user.password_hash);

      if (!passwordMatch) {
        db.close();
        return res.status(401).json({ error: 'Current password is incorrect' });
      }

      // Hash new password
      const newPasswordHash = await bcrypt.hash(newPassword, 10);

      // Update password
      const updateQuery = `
        UPDATE users 
        SET password_hash = ?, updated_at = CURRENT_TIMESTAMP 
        WHERE id = ?
      `;

      db.run(updateQuery, [newPasswordHash, req.user.id], function (err) {
        db.close();

        if (err) {
          console.error('Password update error:', err);
          return res.status(500).json({ error: 'Failed to update password' });
        }

        // Log password change
        logActivity(req.user.id, 'PASSWORD_CHANGED', 'auth', null, null, req);

        res.json({ message: 'Password changed successfully' });
      });
    });
  } catch (error) {
    console.error('Password change error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/auth/users/:id/activity - Get specific user activity log
router.get('/users/:id/activity', authenticateToken, checkPermission('system', 'manage'), async (req, res) => {
  try {
    const userId = req.params.id;
    const { page = 1, limit = 50, action, startDate, endDate } = req.query;
    const offset = (page - 1) * limit;

    const db = await getDatabase();

    let whereClause = 'WHERE ual.user_id = ?';
    let params = [userId];

    if (action) {
      whereClause += ' AND ual.action LIKE ?';
      params.push(`%${action}%`);
    }

    if (startDate) {
      whereClause += ' AND ual.created_at >= ?';
      params.push(startDate);
    }

    if (endDate) {
      whereClause += ' AND ual.created_at <= ?';
      params.push(endDate);
    }

    const countQuery = `
      SELECT COUNT(*) as total
      FROM user_activity_log ual
      ${whereClause}
    `;

    const dataQuery = `
      SELECT
      ual.id,
        ual.user_id,
        u.username,
        u.full_name,
        ual.action,
        ual.resource,
        ual.resource_id,
        ual.details,
        ual.ip_address,
        ual.user_agent,
        ual.created_at as timestamp
      FROM user_activity_log ual
      LEFT JOIN users u ON ual.user_id = u.id
      ${whereClause}
      ORDER BY ual.created_at DESC
      LIMIT ? OFFSET ?
        `;

    // Get total count
    db.get(countQuery, params, (err, countResult) => {
      if (err) {
        db.close();
        console.error('Activity count error:', err);
        return res.status(500).json({ error: 'Database error' });
      }

      const total = countResult.total;

      // Get activity data
      db.all(dataQuery, [...params, parseInt(limit), parseInt(offset)], (err, rows) => {
        db.close();

        if (err) {
          console.error('Activity data error:', err);
          return res.status(500).json({ error: 'Database error' });
        }

        res.json({
          data: rows,
          pagination: {
            page: parseInt(page),
            limit: parseInt(limit),
            total: total,
            pages: Math.ceil(total / limit)
          }
        });
      });
    });
  } catch (error) {
    console.error('User activity error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/auth/activity - Get user activity log (admin/production_manager only)
router.get('/activity', authenticateToken, checkPermission('system', 'manage'), async (req, res) => {
  try {
    const { page = 1, limit = 50, userId, action, startDate, endDate } = req.query;
    const offset = (page - 1) * limit;

    const db = await getDatabase();

    let whereClause = '';
    let params = [];

    if (userId) {
      whereClause += ' AND ual.user_id = ?';

      if (endDate) {
        whereClause += ' AND ual.created_at <= ?';
        params.push(endDate);
      }

      const query = `
      SELECT ual.*, u.username, u.full_name
      FROM user_activity_log ual
      LEFT JOIN users u ON ual.user_id = u.id
      WHERE 1 = 1 ${whereClause}
      ORDER BY ual.created_at DESC
      LIMIT ? OFFSET ?
        `;

      params.push(parseInt(limit), offset);

      db.all(query, params, (err, activities) => {
        if (err) {
          db.close();
          console.error('Activity log query error:', err);
          return res.status(500).json({ error: 'Failed to fetch activity log' });
        }

        const countQuery = `
        SELECT COUNT(*) as total
        FROM user_activity_log ual
        WHERE 1 = 1 ${whereClause}
      `;

        db.get(countQuery, params.slice(0, -2), (err, countResult) => {
          db.close();

          if (err) {
            console.error('Activity count query error:', err);
            return res.status(500).json({ error: 'Failed to fetch activity count' });
          }

          res.json({
            activities,
            pagination: {
              page: parseInt(page),
              limit: parseInt(limit),
              total: countResult.total,
              pages: Math.ceil(countResult.total / limit)
            }
          });
        });
      });
    } else {
      const baseQuery = `
      SELECT ual.*, u.username, u.full_name
      FROM user_activity_log ual
      LEFT JOIN users u ON ual.user_id = u.id
      ORDER BY ual.created_at DESC
      LIMIT ? OFFSET ?
      `;
      db.all(baseQuery, [parseInt(limit), offset], (err, activities) => {
        if (err) {
          db.close();
          console.error('Activity log query error:', err);
          return res.status(500).json({ error: 'Failed to fetch activity log' });
        }
        db.get('SELECT COUNT(*) as total FROM user_activity_log', [], (err, countResult) => {
          db.close();
          if (err) {
            console.error('Activity count query error:', err);
            return res.status(500).json({ error: 'Failed to fetch activity count' });
          }
          res.json({
            activities,
            pagination: {
              page: parseInt(page),
              limit: parseInt(limit),
              total: countResult.total,
              pages: Math.ceil(countResult.total / limit)
            }
          });
        });
      });
    }
  } catch (error) {
    console.error('Activity log error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Preferences: get and set per-user values
router.get('/preferences/:key', authenticateToken, async (req, res) => {
  try {
    const key = req.params.key;
    const db = await getDatabase();
    const query = `SELECT pref_value, updated_at FROM user_preferences WHERE user_id = ? AND pref_key = ? `;
    db.get(query, [req.user.id, key], (err, row) => {
      db.close();
      if (err) {
        console.error('Preferences fetch error:', err);
        return res.status(500).json({ error: 'Failed to fetch preference' });
      }
      if (!row) {
        return res.json({ key, value: null, updatedAt: null });
      }
      let value = row.pref_value;
      try {
        value = JSON.parse(row.pref_value);
      } catch (_) { }
      res.json({ key, value, updatedAt: row.updated_at });
    });
  } catch (error) {
    console.error('Preferences error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.put('/preferences/:key', authenticateToken, async (req, res) => {
  try {
    const key = req.params.key;
    const { value } = req.body;
    const db = await getDatabase();
    const strValue = typeof value === 'string' ? value : JSON.stringify(value);
    const upsert = `
      INSERT INTO user_preferences(user_id, pref_key, pref_value, updated_at)
      VALUES(?, ?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(user_id, pref_key) DO UPDATE SET
      pref_value = excluded.pref_value,
        updated_at = CURRENT_TIMESTAMP
          `;
    db.run(upsert, [req.user.id, key, strValue], function (err) {
      db.close();
      if (err) {
        console.error('Preferences save error:', err);
        return res.status(500).json({ error: 'Failed to save preference' });
      }
      // Log preference change
      logActivity(req.user.id, 'PREFERENCE_SET', 'user_preferences', null, `key = ${key} `, req);
      res.json({ message: 'Preference saved', key });
    });
  } catch (error) {
    console.error('Preferences error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = { router, authenticateToken, checkPermission, logActivity };

