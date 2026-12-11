import crypto from 'crypto';
import { Router } from 'express';
import {
  createUserInStore,
  findUserByEmail,
  readDb,
  updateUserInStore,
  writeDb,
} from '../db/store.ts';
import { isSupabaseEnabled, supabase } from '../db/supabaseClient.ts';
import {
  extractBearerToken,
  requireAuth,
  type AuthenticatedRequest,
} from '../middleware/authMiddleware.ts';
import {
  generateSessionToken,
  hashPassword,
  sanitizeUser,
  verifyPassword,
  type StoredUser,
} from '../utils/auth.ts';

const authRouter = Router();
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// POST /api/auth/register - Register a new user (Supabase Auth + fallback)
authRouter.post('/register', async (req, res, next) => {
  try {
    const body = req.body as Record<string, unknown> | undefined;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ error: 'Request body must be a JSON object.' });
      return;
    }

    const rawName = typeof body.name === 'string' ? body.name : '';
    const rawEmail = typeof body.email === 'string' ? body.email : '';
    const rawPassword = typeof body.password === 'string' ? body.password : '';

    const trimmedName = rawName.trim();
    const normalizedEmail = rawEmail.trim().toLowerCase();

    if (trimmedName.length < 2 || trimmedName.length > 80) {
      res.status(400).json({
        error: 'Full name must be between 2 and 80 characters.',
      });
      return;
    }

    if (
      !normalizedEmail ||
      normalizedEmail.length > 254 ||
      !EMAIL_REGEX.test(normalizedEmail)
    ) {
      res.status(400).json({ error: 'Please provide a valid email address.' });
      return;
    }

    if (rawPassword.length < 6 || rawPassword.length > 128) {
      res.status(400).json({
        error: 'Password must be between 6 and 128 characters long.',
      });
      return;
    }

    const existingUser = await findUserByEmail(normalizedEmail);
    if (existingUser) {
      res
        .status(409)
        .json({ error: 'An account with this email already exists.' });
      return;
    }

    let userId = `user-${crypto.randomUUID().slice(0, 8)}`;
    let accessToken = generateSessionToken();

    // Integrate Supabase Auth if enabled
    if (isSupabaseEnabled() && supabase) {
      const { data, error } = await supabase.auth.signUp({
        email: normalizedEmail,
        password: rawPassword,
        options: {
          data: { name: trimmedName },
        },
      });

      if (error) {
        res.status(400).json({ error: error.message || 'Supabase registration failed.' });
        return;
      }

      if (data.user?.id) {
        userId = data.user.id;
      }
      if (data.session?.access_token) {
        accessToken = data.session.access_token;
      }
    }

    const newUser: StoredUser = {
      id: userId,
      name: trimmedName,
      email: normalizedEmail,
      role: 'Author',
      joinedAt: new Date().toLocaleDateString('en-US', {
        month: 'short',
        year: 'numeric',
      }),
      passwordHash: hashPassword(rawPassword),
    };

    await createUserInStore(newUser);

    const db = readDb();
    db.sessions[accessToken] = newUser.id;
    writeDb(db);

    res.status(201).json({ token: accessToken, user: sanitizeUser(newUser) });
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/login - Authenticate an existing user (Supabase Auth + fallback)
authRouter.post('/login', async (req, res, next) => {
  try {
    const body = req.body as Record<string, unknown> | undefined;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ error: 'Request body must be a JSON object.' });
      return;
    }

    const rawEmail = typeof body.email === 'string' ? body.email : '';
    const rawPassword = typeof body.password === 'string' ? body.password : '';

    const normalizedEmail = rawEmail.trim().toLowerCase();
    if (!normalizedEmail || !EMAIL_REGEX.test(normalizedEmail)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }

    if (!rawPassword) {
      res.status(400).json({ error: 'Password is required.' });
      return;
    }

    let accessToken = '';
    let foundUser: StoredUser | null = null;

    // Try Supabase Auth login if enabled
    if (isSupabaseEnabled() && supabase) {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: normalizedEmail,
        password: rawPassword,
      });

      if (!error && data.session?.access_token) {
        accessToken = data.session.access_token;
        foundUser = await findUserByEmail(normalizedEmail);
        if (!foundUser && data.user) {
          foundUser = {
            id: data.user.id,
            name: data.user.user_metadata?.name || normalizedEmail.split('@')[0],
            email: normalizedEmail,
            role: 'Author',
            joinedAt: new Date().toLocaleDateString('en-US', {
              month: 'short',
              year: 'numeric',
            }),
            passwordHash: hashPassword(rawPassword),
          };
          await createUserInStore(foundUser);
        }
      }
    }

    // Fallback to local store password verification if Supabase Auth didn't authenticate
    if (!foundUser || !accessToken) {
      const user = await findUserByEmail(normalizedEmail);
      if (!user || !verifyPassword(rawPassword, user.passwordHash)) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }
      foundUser = user;
      accessToken = generateSessionToken();
    }

    const db = readDb();
    db.sessions[accessToken] = foundUser.id;
    writeDb(db);

    res.json({ token: accessToken, user: sanitizeUser(foundUser) });
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/logout - Revoke active session token
authRouter.post('/logout', async (req, res, next) => {
  try {
    const token = extractBearerToken(req);
    if (token) {
      const db = readDb();
      if (db.sessions[token]) {
        delete db.sessions[token];
        writeDb(db);
      }
      if (isSupabaseEnabled() && supabase) {
        await supabase.auth.signOut();
      }
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// GET /api/auth/me - Return authenticated user profile
authRouter.get('/me', requireAuth, (req: AuthenticatedRequest, res) => {
  if (!req.currentUser) {
    res.status(401).json({ error: 'Not authenticated.' });
    return;
  }
  res.json({ user: sanitizeUser(req.currentUser) });
});

// PUT /api/auth/profile - Update user profile
authRouter.put('/profile', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    if (!req.currentUser) {
      res.status(401).json({ error: 'Not authenticated.' });
      return;
    }

    const body = req.body as Record<string, unknown> | undefined;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ error: 'Request body must be a JSON object.' });
      return;
    }

    const rawName = typeof body.name === 'string' ? body.name : req.currentUser.name;
    const rawEmail = typeof body.email === 'string' ? body.email : req.currentUser.email;
    const rawPassword = typeof body.password === 'string' ? body.password : '';

    const trimmedName = rawName.trim();
    const normalizedEmail = rawEmail.trim().toLowerCase();

    if (trimmedName.length < 2 || trimmedName.length > 80) {
      res.status(400).json({ error: 'Full name must be between 2 and 80 characters.' });
      return;
    }

    if (!normalizedEmail || !EMAIL_REGEX.test(normalizedEmail)) {
      res.status(400).json({ error: 'Please provide a valid email address.' });
      return;
    }

    if (normalizedEmail !== req.currentUser.email.toLowerCase()) {
      const existing = await findUserByEmail(normalizedEmail);
      if (existing) {
        res.status(409).json({ error: 'An account with this email already exists.' });
        return;
      }
    }

    let updatedHash = req.currentUser.passwordHash;
    if (rawPassword) {
      if (rawPassword.length < 6 || rawPassword.length > 128) {
        res.status(400).json({ error: 'Password must be between 6 and 128 characters long.' });
        return;
      }
      updatedHash = hashPassword(rawPassword);
    }

    if (isSupabaseEnabled() && supabase) {
      const updateData: { email?: string; password?: string; data?: { name: string } } = {
        data: { name: trimmedName },
      };
      if (normalizedEmail !== req.currentUser.email.toLowerCase()) {
        updateData.email = normalizedEmail;
      }
      if (rawPassword) {
        updateData.password = rawPassword;
      }
      await supabase.auth.updateUser(updateData);
    }

    const updated = await updateUserInStore(req.currentUser.id, (u) => ({
      ...u,
      name: trimmedName,
      email: normalizedEmail,
      passwordHash: updatedHash,
    }));

    if (!updated) {
      res.status(500).json({ error: 'Failed to update user profile.' });
      return;
    }

    res.json({ user: sanitizeUser(updated) });
  } catch (err) {
    next(err);
  }
});

export default authRouter;
