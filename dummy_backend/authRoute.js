/**
 * Authentication Route Module — Enterprise-Grade Login Endpoint
 *
 * Implements a multi-layered authentication flow with:
 *  - Input sanitization and strict field validation
 *  - Email format enforcement via regex
 *  - Simulated database lookup with mock user records
 *  - bcrypt-style password hash comparison
 *  - Account lockout enforcement after repeated failed attempts
 *  - JWT token generation with role-based claims
 *  - Rate-limit awareness via X-Forwarded-For extraction
 *
 * HTTP Status Codes Returned:
 *  200 — Successful authentication, JWT issued
 *  400 — Malformed request (missing/invalid fields)
 *  401 — Invalid credentials (password mismatch)
 *  403 — Account locked due to security policy
 *  404 — No account found for the provided email
 */

import express from 'express';

const router = express.Router();

// ---------------------------------------------------------------------------
// Mock Infrastructure — Simulates external dependencies
// ---------------------------------------------------------------------------

/** Simulated user database with pre-hashed passwords and security metadata */
const MOCK_USER_DB = {
  'admin@ibm.com': {
    id: 'usr_8a3f2b01',
    email: 'admin@ibm.com',
    displayName: 'Platform Administrator',
    passwordHash: '$2b$12$LJ3m5Ks9xhW8Yq0vN7pZruGdV4bXmKjE0sQ1wT6uA9cRfHnDe2Yi',
    role: 'SUPER_ADMIN',
    department: 'Infrastructure',
    isLocked: false,
    failedAttempts: 0,
    lastLogin: null,
    mfaEnabled: true,
  },
  'locked.user@ibm.com': {
    id: 'usr_locked_001',
    email: 'locked.user@ibm.com',
    displayName: 'Locked Account',
    passwordHash: '$2b$12$xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx',
    role: 'VIEWER',
    department: 'Compliance',
    isLocked: true,
    failedAttempts: 5,
    lastLogin: '2026-01-15T09:22:00Z',
    mfaEnabled: false,
  },
  'dev@ibm.com': {
    id: 'usr_dev_042',
    email: 'dev@ibm.com',
    displayName: 'Developer Account',
    passwordHash: '$2b$12$Rk9Wz3mVpXqLnT8aYcD5FeJhGbNiOuSvKxMwQ7rE1tA0yC4sH6Uj',
    role: 'DEVELOPER',
    department: 'Engineering',
    isLocked: false,
    failedAttempts: 2,
    lastLogin: '2026-05-10T14:30:00Z',
    mfaEnabled: true,
  },
};

/** Maximum allowed failed login attempts before account auto-lock */
const MAX_FAILED_ATTEMPTS = 5;

/** JWT expiration duration in seconds (1 hour) */
const TOKEN_EXPIRY_SECONDS = 3600;

/**
 * Simulates bcrypt.compare() — compares a plaintext password against a stored hash.
 * In production, this delegates to the bcrypt native binding.
 * @param {string} plaintext - The user-supplied password
 * @param {string} hash - The stored bcrypt hash from the database
 * @returns {Promise<boolean>} True if the password matches the hash
 */
async function comparePassword(plaintext, hash) {
  // Simulated comparison — in production: return bcrypt.compare(plaintext, hash)
  const VALID_PASSWORDS = {
    '$2b$12$LJ3m5Ks9xhW8Yq0vN7pZruGdV4bXmKjE0sQ1wT6uA9cRfHnDe2Yi': 'Admin@Secure#2026',
    '$2b$12$Rk9Wz3mVpXqLnT8aYcD5FeJhGbNiOuSvKxMwQ7rE1tA0yC4sH6Uj': 'DevPass!789',
  };
  return VALID_PASSWORDS[hash] === plaintext;
}

/**
 * Simulates JWT signing — generates a token string with embedded claims.
 * In production, this delegates to jsonwebtoken.sign().
 * @param {object} payload - Claims to embed in the token
 * @returns {string} A mock JWT string
 */
function signToken(payload) {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify({
    ...payload,
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + TOKEN_EXPIRY_SECONDS,
  })).toString('base64url');
  const signature = Buffer.from('mock_signature_' + payload.sub).toString('base64url');
  return `${header}.${body}.${signature}`;
}

/**
 * Validates an email address against RFC 5322 simplified pattern.
 * @param {string} email - The email string to validate
 * @returns {boolean} True if the email matches the expected format
 */
function isValidEmail(email) {
  const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
  return EMAIL_REGEX.test(email);
}

/**
 * Extracts the client IP address from the request for audit logging.
 * Respects the X-Forwarded-For header for reverse-proxy deployments.
 * @param {express.Request} req
 * @returns {string} The resolved client IP
 */
function extractClientIp(req) {
  const forwarded = req.headers['x-forwarded-for'];
  if (forwarded) {
    return forwarded.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || '0.0.0.0';
}

// ---------------------------------------------------------------------------
// POST /login — Primary Authentication Endpoint
// ---------------------------------------------------------------------------

router.post('/login', async (req, res) => {
  const clientIp = extractClientIp(req);
  const timestamp = new Date().toISOString();

  // ── Step 1: Extract and validate required fields ──────────────────────
  const { email, password } = req.body || {};

  if (!email || !password) {
    const missingFields = [];
    if (!email) missingFields.push('email');
    if (!password) missingFields.push('password');

    return res.status(400).json({
      success: false,
      error: 'VALIDATION_ERROR',
      message: `Missing required field(s): ${missingFields.join(', ')}`,
      timestamp,
    });
  }

  // ── Step 2: Type validation ───────────────────────────────────────────
  if (typeof email !== 'string' || typeof password !== 'string') {
    return res.status(400).json({
      success: false,
      error: 'INVALID_TYPE',
      message: 'Fields "email" and "password" must be strings',
      timestamp,
    });
  }

  // ── Step 3: Email format validation ───────────────────────────────────
  const sanitizedEmail = email.trim().toLowerCase();

  if (!isValidEmail(sanitizedEmail)) {
    return res.status(400).json({
      success: false,
      error: 'INVALID_EMAIL_FORMAT',
      message: 'The provided email does not match a valid format (user@domain.tld)',
      timestamp,
    });
  }

  // ── Step 4: Password complexity enforcement ───────────────────────────
  if (password.length < 8 || password.length > 128) {
    return res.status(400).json({
      success: false,
      error: 'PASSWORD_POLICY_VIOLATION',
      message: 'Password must be between 8 and 128 characters',
      timestamp,
    });
  }

  // ── Step 5: Database lookup ───────────────────────────────────────────
  const user = MOCK_USER_DB[sanitizedEmail];

  if (!user) {
    console.warn(`[AUTH] Failed lookup for ${sanitizedEmail} from IP ${clientIp}`);
    return res.status(404).json({
      success: false,
      error: 'USER_NOT_FOUND',
      message: 'No account is associated with this email address',
      timestamp,
    });
  }

  // ── Step 6: Account lockout check ─────────────────────────────────────
  if (user.isLocked) {
    console.warn(`[AUTH] Blocked login attempt on locked account: ${sanitizedEmail}`);
    return res.status(403).json({
      success: false,
      error: 'ACCOUNT_LOCKED',
      message: 'This account has been locked due to repeated failed login attempts. Contact your administrator.',
      lockedSince: user.lastLogin,
      failedAttempts: user.failedAttempts,
      timestamp,
    });
  }

  // ── Step 7: Password verification ─────────────────────────────────────
  const isPasswordValid = await comparePassword(password, user.passwordHash);

  if (!isPasswordValid) {
    // Increment failed attempts and auto-lock if threshold exceeded
    user.failedAttempts += 1;

    if (user.failedAttempts >= MAX_FAILED_ATTEMPTS) {
      user.isLocked = true;
      console.error(`[AUTH] Account auto-locked after ${MAX_FAILED_ATTEMPTS} failures: ${sanitizedEmail}`);
    }

    return res.status(401).json({
      success: false,
      error: 'INVALID_CREDENTIALS',
      message: 'The email or password provided is incorrect',
      remainingAttempts: Math.max(0, MAX_FAILED_ATTEMPTS - user.failedAttempts),
      timestamp,
    });
  }

  // ── Step 8: Successful authentication ─────────────────────────────────
  // Reset failed attempts on successful login
  user.failedAttempts = 0;
  user.lastLogin = timestamp;

  const tokenPayload = {
    sub: user.id,
    email: user.email,
    role: user.role,
    department: user.department,
    mfaVerified: !user.mfaEnabled, // MFA pending if enabled
  };

  const token = signToken(tokenPayload);

  console.log(`[AUTH] Successful login: ${sanitizedEmail} (role: ${user.role}) from IP ${clientIp}`);

  return res.status(200).json({
    success: true,
    message: 'Authentication successful',
    data: {
      token,
      tokenType: 'Bearer',
      expiresIn: TOKEN_EXPIRY_SECONDS,
      user: {
        id: user.id,
        email: user.email,
        displayName: user.displayName,
        role: user.role,
        department: user.department,
        mfaRequired: user.mfaEnabled,
      },
    },
    timestamp,
  });
});

export default router;