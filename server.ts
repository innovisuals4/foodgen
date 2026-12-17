import 'dotenv/config';
import crypto from 'crypto';
import express, { type Request, type Response, type NextFunction } from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import {
  db,
  seedDefaultPantryForUser,
  seedStoreCatalog,
  type PantryItemRow,
  type PaymentOrderRow,
  type StoreOrderRow,
  type StoreProductRow,
  type SubscriptionRow,
  type UserRow,
} from './server/db.ts';
import {
  clearSessionCookie,
  createSessionToken,
  hashPassword,
  requireAuth,
  setSessionCookie,
  verifyPassword,
  type AuthenticatedRequest,
} from './server/auth.ts';
import { getPlan, SUBSCRIPTION_PLANS } from './server/plans.ts';
import { generateRecipeRecommendations } from './server/gemini.ts';
import { machineAdapter, validateMachineEndpointUrl, type MachineCommandStep } from './server/machineAdapter.ts';

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

function getActiveSubscriptionForUser(userId: number): SubscriptionRow | null {
  const row = db
    .prepare('SELECT * FROM subscriptions WHERE user_id = ?')
    .get(userId) as SubscriptionRow | undefined;
  if (!row) return null;
  if (row.status === 'active' && row.current_period_end) {
    if (new Date(row.current_period_end).getTime() <= Date.now()) {
      db.prepare("UPDATE subscriptions SET status = 'inactive', updated_at = datetime('now') WHERE id = ?").run(row.id);
      return { ...row, status: 'inactive' };
    }
  }
  return row;
}

function requireActiveSubscription(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const sub = getActiveSubscriptionForUser(req.user.id);
  if (!sub || sub.status !== 'active') {
    res.status(403).json({
      error: 'An active FoodGen AI subscription is required for AI recipe generation and machine control.',
      code: 'SUBSCRIPTION_REQUIRED',
    });
    return;
  }
  next();
}

function activateSubscriptionForOrder(params: {
  order: PaymentOrderRow;
  razorpayPaymentId: string;
  method: string | null;
}): SubscriptionRow {
  const plan = getPlan(params.order.plan_id) ?? SUBSCRIPTION_PLANS.monthly;
  const now = new Date();
  const periodEnd = new Date(now.getTime() + plan.durationDays * 24 * 60 * 60 * 1000);

  const tx = db.transaction(() => {
    db.prepare(
      `UPDATE payment_orders
       SET status = 'paid', razorpay_payment_id = ?, method = ?, failure_reason = NULL, updated_at = datetime('now')
       WHERE id = ?`
    ).run(params.razorpayPaymentId, params.method, params.order.id);

    db.prepare(
      `INSERT INTO subscriptions (user_id, plan_id, status, current_period_start, current_period_end, cancel_at_period_end, razorpay_order_id, razorpay_payment_id, updated_at)
       VALUES (?, ?, 'active', ?, ?, 0, ?, ?, datetime('now'))
       ON CONFLICT(user_id) DO UPDATE SET
         plan_id = excluded.plan_id,
         status = 'active',
         current_period_start = excluded.current_period_start,
         current_period_end = excluded.current_period_end,
         cancel_at_period_end = 0,
         razorpay_order_id = excluded.razorpay_order_id,
         razorpay_payment_id = excluded.razorpay_payment_id,
         updated_at = datetime('now')`
    ).run(
      params.order.user_id,
      plan.id,
      now.toISOString(),
      periodEnd.toISOString(),
      params.order.razorpay_order_id,
      params.razorpayPaymentId
    );
  });
  tx();

  return db
    .prepare('SELECT * FROM subscriptions WHERE user_id = ?')
    .get(params.order.user_id) as SubscriptionRow;
}

async function bootstrap() {
  const app = express();
  app.set('trust proxy', 1);

  // Razorpay webhook MUST receive raw unparsed JSON bytes for HMAC verification
  app.post('/api/payments/webhook', express.raw({ type: 'application/json' }), (req: Request, res: Response) => {
    const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim();
    if (!webhookSecret) {
      res.status(503).json({ error: 'Razorpay webhook secret is not configured.' });
      return;
    }

    const signature = req.headers['x-razorpay-signature'];
    if (typeof signature !== 'string' || !signature) {
      res.status(400).json({ error: 'Missing X-Razorpay-Signature header.' });
      return;
    }

    const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from(JSON.stringify(req.body ?? {}));
    const expectedSignature = crypto
      .createHmac('sha256', webhookSecret)
      .update(rawBody)
      .digest('hex');

    const sigBuf = Buffer.from(signature);
    const expBuf = Buffer.from(expectedSignature);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      res.status(401).json({ error: 'Invalid Razorpay webhook signature.' });
      return;
    }

    try {
      const event = JSON.parse(rawBody.toString('utf8')) as {
        event?: string;
        payload?: {
          payment?: {
            entity?: {
              id?: string;
              order_id?: string;
              method?: string;
              error_description?: string;
              status?: string;
            };
          };
        };
      };

      const payment = event.payload?.payment?.entity;
      if (payment?.order_id) {
        const order = db
          .prepare('SELECT * FROM payment_orders WHERE razorpay_order_id = ?')
          .get(payment.order_id) as PaymentOrderRow | undefined;

        if (order) {
          if ((event.event === 'payment.captured' || event.event === 'order.paid') && payment.id) {
            activateSubscriptionForOrder({
              order,
              razorpayPaymentId: payment.id,
              method: payment.method ?? null,
            });
          } else if (event.event === 'payment.failed') {
            db.prepare(
              `UPDATE payment_orders
               SET status = 'failed', razorpay_payment_id = COALESCE(?, razorpay_payment_id), failure_reason = ?, updated_at = datetime('now')
               WHERE id = ? AND status != 'paid'`
            ).run(payment.id ?? null, payment.error_description ?? 'Payment failed at gateway.', order.id);
          }
        }
      }

      res.status(200).json({ received: true });
    } catch {
      res.status(400).json({ error: 'Malformed webhook payload.' });
    }
  });

  app.use(express.json({ limit: '1mb' }));

  // Health endpoint
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'foodgen-api' });
  });

  // Public subscription plans & gateway availability
  app.get('/api/plans', (_req, res) => {
    const keyId = process.env.RAZORPAY_KEY_ID?.trim() || null;
    const keySecretConfigured = Boolean(process.env.RAZORPAY_KEY_SECRET?.trim());
    const razorpayConfigured = Boolean(keyId && keySecretConfigured);
    res.json({
      plans: Object.values(SUBSCRIPTION_PLANS),
      razorpayConfigured,
      sandboxMode: !razorpayConfigured,
      razorpayKeyId: razorpayConfigured ? keyId : null,
      webhookConfigured: Boolean(process.env.RAZORPAY_WEBHOOK_SECRET?.trim()),
    });
  });

  // Auth: Register
  app.post('/api/auth/register', async (req: Request, res: Response) => {
    try {
      const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
      const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
      const password = typeof req.body?.password === 'string' ? req.body.password : '';

      if (name.length < 2 || name.length > 80) {
        res.status(400).json({ error: 'Please enter your full name (2 to 80 characters).' });
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        res.status(400).json({ error: 'Please enter a valid email address.' });
        return;
      }
      if (password.length < 8 || password.length > 128) {
        res.status(400).json({ error: 'Password must be at least 8 characters long.' });
        return;
      }

      const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email) as { id: number } | undefined;
      if (existing) {
        res.status(409).json({ error: 'An account with this email already exists. Please sign in.' });
        return;
      }

      const passwordHash = await hashPassword(password);
      const info = db
        .prepare('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)')
        .run(name, email, passwordHash);

      const userId = Number(info.lastInsertRowid);
      seedDefaultPantryForUser(userId);

      const user = { id: userId, name, email };
      const token = createSessionToken(user);
      setSessionCookie(req, res, token);

      res.status(201).json({
        user,
        token,
        subscription: null,
      });
    } catch {
      res.status(500).json({ error: 'Unable to create account right now.' });
    }
  });

  // Auth: Login
  app.post('/api/auth/login', async (req: Request, res: Response) => {
    try {
      const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
      const password = typeof req.body?.password === 'string' ? req.body.password : '';

      if (!email || !password) {
        res.status(400).json({ error: 'Email and password are required.' });
        return;
      }

      const row = db.prepare('SELECT * FROM users WHERE email = ?').get(email) as UserRow | undefined;
      if (!row || !(await verifyPassword(password, row.password_hash))) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }

      seedDefaultPantryForUser(row.id);
      const user = { id: row.id, name: row.name, email: row.email };
      const token = createSessionToken(user);
      setSessionCookie(req, res, token);

      res.json({
        user,
        token,
        subscription: getActiveSubscriptionForUser(row.id),
      });
    } catch {
      res.status(500).json({ error: 'Unable to sign in right now.' });
    }
  });

  // Auth: Logout
  app.post('/api/auth/logout', (req: Request, res: Response) => {
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  // Auth: Session bootstrap
  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const userId = req.user!.id;
    seedDefaultPantryForUser(userId);
    const subscription = getActiveSubscriptionForUser(userId);
    const pairing = db
      .prepare('SELECT device_serial, endpoint_url, paired_at FROM machine_pairings WHERE user_id = ?')
      .get(userId) as { device_serial: string; endpoint_url: string | null; paired_at: string } | undefined;

    res.json({
      user: req.user,
      token: req.sessionToken,
      subscription,
      machinePairing: pairing ?? null,
    });
  });

  // Razorpay: Create Order (server-side)
  app.post('/api/payments/create-order', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const planId = typeof req.body?.planId === 'string' ? req.body.planId : '';
    const plan = getPlan(planId);
    if (!plan) {
      res.status(400).json({ error: 'Invalid subscription plan selected.' });
      return;
    }

    const receiptNumber = `FG-${req.user!.id}-${Date.now().toString().slice(-6)}`;
    const keyId = process.env.RAZORPAY_KEY_ID?.trim();
    const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();
    if (!keyId || !keySecret) {
      // Project Sandbox Mode: create a local order when no Razorpay merchant keys are configured
      const sandboxOrderId = `order_sandbox_${crypto.randomBytes(8).toString('hex')}`;
      db.prepare(
        `INSERT INTO payment_orders (user_id, plan_id, amount_paise, currency, razorpay_order_id, status, receipt_number)
         VALUES (?, ?, ?, 'INR', ?, 'created', ?)`
      ).run(req.user!.id, plan.id, plan.amountPaise, sandboxOrderId, receiptNumber);

      res.json({
        orderId: sandboxOrderId,
        amountPaise: plan.amountPaise,
        currency: 'INR',
        keyId: null,
        sandboxMode: true,
        receiptNumber,
        plan,
      });
      return;
    }

    try {
      const authHeader = Buffer.from(`${keyId}:${keySecret}`).toString('base64');

      const rzpResponse = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: {
          Authorization: `Basic ${authHeader}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: plan.amountPaise,
          currency: 'INR',
          receipt: receiptNumber,
          notes: {
            userId: String(req.user!.id),
            planId: plan.id,
          },
        }),
        signal: AbortSignal.timeout(10000),
      });

      const rzpData = (await rzpResponse.json()) as {
        id?: string;
        amount?: number;
        currency?: string;
        error?: { description?: string };
      };

      if (!rzpResponse.ok || !rzpData.id) {
        res.status(502).json({
          error: rzpData.error?.description || 'Failed to create Razorpay order.',
        });
        return;
      }

      db.prepare(
        `INSERT INTO payment_orders (user_id, plan_id, amount_paise, currency, razorpay_order_id, status, receipt_number)
         VALUES (?, ?, ?, 'INR', ?, 'created', ?)`
      ).run(req.user!.id, plan.id, plan.amountPaise, rzpData.id, receiptNumber);

      res.json({
        orderId: rzpData.id,
        amountPaise: plan.amountPaise,
        currency: 'INR',
        keyId,
        receiptNumber,
        plan,
      });
    } catch (err) {
      res.status(502).json({
        error: `Unable to reach Razorpay order service: ${err instanceof Error ? err.message : 'network error'}`,
      });
    }
  });

  // Razorpay: Verify Payment (server-side signature + Razorpay API check)
  app.post('/api/payments/verify', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const razorpayOrderId =
      typeof req.body?.razorpay_order_id === 'string' ? req.body.razorpay_order_id.trim() : '';
    const razorpayPaymentId =
      typeof req.body?.razorpay_payment_id === 'string' ? req.body.razorpay_payment_id.trim() : '';
    const razorpaySignature =
      typeof req.body?.razorpay_signature === 'string' ? req.body.razorpay_signature.trim() : '';

    if (!razorpayOrderId) {
      res.status(400).json({ error: 'Missing order ID for verification.' });
      return;
    }

    const order = db
      .prepare('SELECT * FROM payment_orders WHERE razorpay_order_id = ? AND user_id = ?')
      .get(razorpayOrderId, req.user!.id) as PaymentOrderRow | undefined;

    if (!order) {
      res.status(404).json({ error: 'Payment order not found for this account.' });
      return;
    }

    const keyId = process.env.RAZORPAY_KEY_ID?.trim();
    const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();

    // Sandbox verification path is strictly allowed ONLY when live Razorpay keys are unconfigured
    if ((!keyId || !keySecret) && razorpayOrderId.startsWith('order_sandbox_')) {
      const outcome = req.body?.outcome === 'failed' ? 'failed' : req.body?.outcome === 'pending' ? 'pending' : 'paid';
      const method = ['upi', 'card', 'netbanking'].includes(req.body?.method) ? req.body.method : 'upi';
      const sandboxPaymentId = `pay_sandbox_${crypto.randomBytes(8).toString('hex')}`;

      if (outcome === 'failed') {
        db.prepare(
          `UPDATE payment_orders
           SET status = 'failed', razorpay_payment_id = ?, method = ?, failure_reason = 'Simulated sandbox payment decline.', updated_at = datetime('now')
           WHERE id = ? AND status != 'paid'`
        ).run(sandboxPaymentId, method, order.id);
        res.status(402).json({ error: 'Sandbox payment declined. Retry or choose another method.' });
        return;
      }

      if (outcome === 'pending') {
        db.prepare(
          `UPDATE payment_orders
           SET status = 'pending', razorpay_payment_id = ?, method = ?, updated_at = datetime('now')
           WHERE id = ? AND status != 'paid'`
        ).run(sandboxPaymentId, method, order.id);
        res.status(202).json({
          status: 'pending',
          message: 'Sandbox payment marked pending. Subscription activates once payment completes.',
        });
        return;
      }

      const subscription = activateSubscriptionForOrder({
        order,
        razorpayPaymentId: sandboxPaymentId,
        method: `${method} (sandbox)`,
      });
      const updatedOrder = db
        .prepare('SELECT * FROM payment_orders WHERE id = ?')
        .get(order.id) as PaymentOrderRow;

      res.json({
        verified: true,
        sandboxMode: true,
        subscription,
        receipt: updatedOrder,
      });
      return;
    }

    if (!keyId || !keySecret) {
      res.status(503).json({ error: 'Razorpay credentials are not configured on the server.' });
      return;
    }

    if (!razorpayPaymentId || !razorpaySignature) {
      res.status(400).json({ error: 'Missing required Razorpay verification fields.' });
      return;
    }

    const expectedSignature = crypto
      .createHmac('sha256', keySecret)
      .update(`${razorpayOrderId}|${razorpayPaymentId}`)
      .digest('hex');

    const sigBuf = Buffer.from(razorpaySignature);
    const expBuf = Buffer.from(expectedSignature);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      db.prepare(
        `UPDATE payment_orders
         SET status = 'failed', razorpay_payment_id = ?, failure_reason = 'Payment signature verification failed.', updated_at = datetime('now')
         WHERE id = ? AND status != 'paid'`
      ).run(razorpayPaymentId, order.id);
      res.status(400).json({ error: 'Payment signature verification failed.' });
      return;
    }

    // Confirm authoritative payment status directly from Razorpay API
    try {
      const authHeader = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
      const paymentRes = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(razorpayPaymentId)}`, {
        headers: { Authorization: `Basic ${authHeader}` },
        signal: AbortSignal.timeout(10000),
      });
      const paymentData = (await paymentRes.json()) as {
        id?: string;
        order_id?: string;
        status?: string;
        method?: string;
        amount?: number;
        error?: { description?: string };
      };

      if (!paymentRes.ok || paymentData.order_id !== razorpayOrderId) {
        res.status(400).json({
          error: paymentData.error?.description || 'Payment record does not match the order.',
        });
        return;
      }

      if (paymentData.status === 'created' || paymentData.status === 'authorized') {
        if (paymentData.status === 'created') {
          db.prepare(
            `UPDATE payment_orders
             SET status = 'pending', razorpay_payment_id = ?, method = ?, updated_at = datetime('now')
             WHERE id = ?`
          ).run(razorpayPaymentId, paymentData.method ?? null, order.id);
          res.status(202).json({
            status: 'pending',
            message: 'Payment is pending confirmation from your bank or UPI app. Your subscription activates automatically once captured.',
          });
          return;
        }
      }

      if (paymentData.status !== 'captured' && paymentData.status !== 'authorized') {
        db.prepare(
          `UPDATE payment_orders
           SET status = 'failed', razorpay_payment_id = ?, failure_reason = ?, updated_at = datetime('now')
           WHERE id = ?`
        ).run(razorpayPaymentId, `Gateway payment status: ${paymentData.status ?? 'unknown'}`, order.id);
        res.status(402).json({
          error: `Payment was not completed (status: ${paymentData.status ?? 'failed'}).`,
        });
        return;
      }

      const subscription = activateSubscriptionForOrder({
        order,
        razorpayPaymentId,
        method: paymentData.method ?? null,
      });

      const updatedOrder = db
        .prepare('SELECT * FROM payment_orders WHERE id = ?')
        .get(order.id) as PaymentOrderRow;

      res.json({
        verified: true,
        subscription,
        receipt: updatedOrder,
      });
    } catch (err) {
      res.status(502).json({
        error: `Unable to verify payment with Razorpay: ${err instanceof Error ? err.message : 'network error'}`,
      });
    }
  });

  // Record cancelled or gateway-failed attempt (never activates subscription)
  app.post('/api/payments/record-outcome', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const razorpayOrderId =
      typeof req.body?.razorpay_order_id === 'string' ? req.body.razorpay_order_id.trim() : '';
    const status = req.body?.status === 'cancelled' || req.body?.status === 'failed' || req.body?.status === 'pending'
      ? req.body.status
      : null;
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.slice(0, 240) : null;

    if (!razorpayOrderId || !status) {
      res.status(400).json({ error: 'Invalid payment status report.' });
      return;
    }

    db.prepare(
      `UPDATE payment_orders
       SET status = ?, failure_reason = ?, updated_at = datetime('now')
       WHERE razorpay_order_id = ? AND user_id = ? AND status != 'paid'`
    ).run(status, reason, razorpayOrderId, req.user!.id);

    res.json({ ok: true });
  });

  // Payment receipts history
  app.get('/api/payments/receipts', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const receipts = db
      .prepare('SELECT * FROM payment_orders WHERE user_id = ? ORDER BY created_at DESC LIMIT 20')
      .all(req.user!.id) as PaymentOrderRow[];
    res.json({ receipts });
  });

  // Subscription management: cancel renewal
  app.post('/api/subscription/cancel', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const sub = getActiveSubscriptionForUser(req.user!.id);
    if (!sub || sub.status !== 'active') {
      res.status(400).json({ error: 'No active subscription found to cancel.' });
      return;
    }

    db.prepare(
      `UPDATE subscriptions
       SET cancel_at_period_end = 1, updated_at = datetime('now')
       WHERE user_id = ?`
    ).run(req.user!.id);

    res.json({ subscription: getActiveSubscriptionForUser(req.user!.id) });
  });

  // Subscription management: resume auto-renewal
  app.post('/api/subscription/resume', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const sub = getActiveSubscriptionForUser(req.user!.id);
    if (!sub || sub.status !== 'active') {
      res.status(400).json({ error: 'No active subscription found to resume.' });
      return;
    }

    db.prepare(
      `UPDATE subscriptions
       SET cancel_at_period_end = 0, updated_at = datetime('now')
       WHERE user_id = ?`
    ).run(req.user!.id);

    res.json({ subscription: getActiveSubscriptionForUser(req.user!.id) });
  });

  // Pantry & machine container availability CRUD
  app.get('/api/pantry', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    seedDefaultPantryForUser(req.user!.id);
    const items = db
      .prepare('SELECT * FROM pantry_items WHERE user_id = ? ORDER BY available DESC, location ASC, name ASC')
      .all(req.user!.id) as PantryItemRow[];
    res.json({ items });
  });

  app.post('/api/pantry', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const quantity = typeof req.body?.quantity === 'string' ? req.body.quantity.trim() : '';
    const category = ['produce', 'spice', 'dairy', 'grain', 'liquid'].includes(req.body?.category)
      ? req.body.category
      : 'produce';
    const location = ['spice_carousel', 'prep_container', 'pantry'].includes(req.body?.location)
      ? req.body.location
      : 'pantry';
    const available = req.body?.available === false || req.body?.available === 0 ? 0 : 1;

    if (name.length < 1 || name.length > 60 || quantity.length < 1 || quantity.length > 40) {
      res.status(400).json({ error: 'Ingredient name and quantity are required.' });
      return;
    }

    const info = db
      .prepare(
        'INSERT INTO pantry_items (user_id, name, category, quantity, location, available) VALUES (?, ?, ?, ?, ?, ?)'
      )
      .run(req.user!.id, name, category, quantity, location, available);

    const item = db.prepare('SELECT * FROM pantry_items WHERE id = ?').get(info.lastInsertRowid) as PantryItemRow;
    res.status(201).json({ item });
  });

  app.patch('/api/pantry/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const itemId = Number(req.params.id);
    if (!Number.isInteger(itemId)) {
      res.status(400).json({ error: 'Invalid ingredient ID.' });
      return;
    }

    const existing = db
      .prepare('SELECT * FROM pantry_items WHERE id = ? AND user_id = ?')
      .get(itemId, req.user!.id) as PantryItemRow | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Ingredient not found.' });
      return;
    }

    const available =
      typeof req.body?.available === 'boolean'
        ? req.body.available
          ? 1
          : 0
        : existing.available;
    const quantity = typeof req.body?.quantity === 'string' && req.body.quantity.trim()
      ? req.body.quantity.trim().slice(0, 40)
      : existing.quantity;

    db.prepare(
      "UPDATE pantry_items SET available = ?, quantity = ?, updated_at = datetime('now') WHERE id = ? AND user_id = ?"
    ).run(available, quantity, itemId, req.user!.id);

    const updated = db.prepare('SELECT * FROM pantry_items WHERE id = ?').get(itemId) as PantryItemRow;
    res.json({ item: updated });
  });

  app.delete('/api/pantry/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const itemId = Number(req.params.id);
    if (!Number.isInteger(itemId)) {
      res.status(400).json({ error: 'Invalid ingredient ID.' });
      return;
    }
    const result = db.prepare('DELETE FROM pantry_items WHERE id = ? AND user_id = ?').run(itemId, req.user!.id);
    if (result.changes === 0) {
      res.status(404).json({ error: 'Ingredient not found.' });
      return;
    }
    res.json({ ok: true });
  });

  // Subscriber-Only AI: Recipe recommendations & ingredient gap check
  app.post(
    '/api/ai/recommend-recipes',
    requireAuth,
    requireActiveSubscription,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const dietaryPreference =
          typeof req.body?.dietaryPreference === 'string' ? req.body.dietaryPreference.trim().slice(0, 80) : 'Balanced';
        const cravingNote =
          typeof req.body?.cravingNote === 'string' ? req.body.cravingNote.trim().slice(0, 200) : '';

        const pantryItems = db
          .prepare('SELECT * FROM pantry_items WHERE user_id = ?')
          .all(req.user!.id) as PantryItemRow[];

        const recipes = await generateRecipeRecommendations({
          pantryItems,
          dietaryPreference,
          cravingNote,
        });

        res.json({ recipes });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unable to generate recipes right now.';
        res.status(502).json({ error: message });
      }
    }
  );

  // Subscriber-Only AI: Start cooking preparation session
  app.post(
    '/api/ai/cooking-session',
    requireAuth,
    requireActiveSubscription,
    (req: AuthenticatedRequest, res: Response) => {
      const recipe = req.body?.recipe as {
        title?: string;
        missingIngredients?: Array<{ name: string; quantity: string; manualInstruction: string }>;
        machineOperations?: MachineCommandStep[];
      } | undefined;

      if (!recipe?.title || !Array.isArray(recipe.missingIngredients) || !Array.isArray(recipe.machineOperations)) {
        res.status(400).json({ error: 'Invalid recipe selection payload.' });
        return;
      }

      const initialStatus = recipe.missingIngredients.length === 0 ? 'ready' : 'awaiting_ingredients';
      const info = db
        .prepare(
          `INSERT INTO cooking_sessions (user_id, recipe_title, recipe_json, missing_ingredients_json, confirmed_additions_json, status)
           VALUES (?, ?, ?, ?, '[]', ?)`
        )
        .run(
          req.user!.id,
          recipe.title.slice(0, 120),
          JSON.stringify(recipe),
          JSON.stringify(recipe.missingIngredients),
          initialStatus
        );

      const session = db.prepare('SELECT * FROM cooking_sessions WHERE id = ?').get(info.lastInsertRowid);
      res.status(201).json({ session });
    }
  );

  app.get(
    '/api/ai/cooking-sessions',
    requireAuth,
    requireActiveSubscription,
    (req: AuthenticatedRequest, res: Response) => {
      const sessions = db
        .prepare('SELECT * FROM cooking_sessions WHERE user_id = ? ORDER BY created_at DESC LIMIT 10')
        .all(req.user!.id);
      res.json({ sessions });
    }
  );

  // Confirm user manually added a missing ingredient into the machine
  app.patch(
    '/api/ai/cooking-session/:id/confirm-ingredient',
    requireAuth,
    requireActiveSubscription,
    (req: AuthenticatedRequest, res: Response) => {
      const sessionId = Number(req.params.id);
      const ingredientName = typeof req.body?.ingredientName === 'string' ? req.body.ingredientName.trim() : '';
      const added = req.body?.added !== false;

      if (!Number.isInteger(sessionId) || !ingredientName) {
        res.status(400).json({ error: 'Invalid ingredient confirmation.' });
        return;
      }

      const row = db
        .prepare('SELECT * FROM cooking_sessions WHERE id = ? AND user_id = ?')
        .get(sessionId, req.user!.id) as
        | {
            id: number;
            missing_ingredients_json: string;
            confirmed_additions_json: string;
            status: string;
          }
        | undefined;

      if (!row) {
        res.status(404).json({ error: 'Cooking session not found.' });
        return;
      }

      const missing = JSON.parse(row.missing_ingredients_json) as Array<{ name: string }>;
      const confirmedSet = new Set<string>(JSON.parse(row.confirmed_additions_json) as string[]);

      if (added) {
        confirmedSet.add(ingredientName);
      } else {
        confirmedSet.delete(ingredientName);
      }

      const allReady = missing.every((item) => confirmedSet.has(item.name));
      const nextStatus = allReady ? 'ready' : 'awaiting_ingredients';

      db.prepare(
        "UPDATE cooking_sessions SET confirmed_additions_json = ?, status = ?, updated_at = datetime('now') WHERE id = ?"
      ).run(JSON.stringify(Array.from(confirmedSet)), nextStatus, sessionId);

      const updated = db.prepare('SELECT * FROM cooking_sessions WHERE id = ?').get(sessionId);
      res.json({ session: updated });
    }
  );

  // Physical machine hardware integration routes
  app.get('/api/machine/status', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const pairing = db
      .prepare('SELECT device_serial, endpoint_url FROM machine_pairings WHERE user_id = ?')
      .get(req.user!.id) as { device_serial: string; endpoint_url: string | null } | undefined;

    const status = await machineAdapter.getStatus(pairing ?? null);
    res.json(status);
  });

  app.post('/api/machine/pair', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const deviceSerial =
      typeof req.body?.deviceSerial === 'string' ? req.body.deviceSerial.trim().toUpperCase() : '';
    const endpointUrl =
      typeof req.body?.endpointUrl === 'string' && req.body.endpointUrl.trim()
        ? req.body.endpointUrl.trim()
        : null;

    if (!/^[A-Z0-9-]{4,32}$/.test(deviceSerial)) {
      res.status(400).json({ error: 'Enter a valid FoodGen hardware serial (4-32 alphanumeric characters).' });
      return;
    }

    if (endpointUrl) {
      try {
        validateMachineEndpointUrl(endpointUrl);
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid machine bridge URL.' });
        return;
      }
    }

    db.prepare(
      `INSERT INTO machine_pairings (user_id, device_serial, endpoint_url, paired_at)
       VALUES (?, ?, ?, datetime('now'))
       ON CONFLICT(user_id) DO UPDATE SET
         device_serial = excluded.device_serial,
         endpoint_url = excluded.endpoint_url,
         paired_at = datetime('now')`
    ).run(req.user!.id, deviceSerial, endpointUrl);

    const status = await machineAdapter.getStatus({ device_serial: deviceSerial, endpoint_url: endpointUrl });
    res.json({ paired: true, machineStatus: status });
  });

  app.post(
    '/api/machine/cook',
    requireAuth,
    requireActiveSubscription,
    async (req: AuthenticatedRequest, res: Response) => {
      const sessionId = Number(req.body?.sessionId);
      if (!Number.isInteger(sessionId)) {
        res.status(400).json({ error: 'Valid cooking session ID is required.' });
        return;
      }

      const session = db
        .prepare('SELECT * FROM cooking_sessions WHERE id = ? AND user_id = ?')
        .get(sessionId, req.user!.id) as
        | { id: number; recipe_title: string; recipe_json: string; status: string }
        | undefined;

      if (!session) {
        res.status(404).json({ error: 'Cooking session not found.' });
        return;
      }

      if (session.status !== 'ready') {
        res.status(400).json({
          error: 'Confirm that all missing ingredients have been manually added into the pot before starting the machine.',
        });
        return;
      }

      const recipe = JSON.parse(session.recipe_json) as { machineOperations?: MachineCommandStep[] };
      const pairing = db
        .prepare('SELECT device_serial, endpoint_url FROM machine_pairings WHERE user_id = ?')
        .get(req.user!.id) as { device_serial: string; endpoint_url: string | null } | undefined;

      const result = await machineAdapter.dispatchCookingProgram(pairing ?? null, {
        recipeTitle: session.recipe_title,
        steps: recipe.machineOperations ?? [],
      });

      if (!result.dispatched) {
        res.status(result.statusCode).json({ error: result.message });
        return;
      }

      db.prepare("UPDATE cooking_sessions SET status = 'dispatched', updated_at = datetime('now') WHERE id = ?").run(
        session.id
      );

      res.json({ dispatched: true, jobId: result.jobId, message: result.message });
    }
  );

  app.post(
    '/api/machine/stop',
    requireAuth,
    requireActiveSubscription,
    async (req: AuthenticatedRequest, res: Response) => {
      const pairing = db
        .prepare('SELECT device_serial, endpoint_url FROM machine_pairings WHERE user_id = ?')
        .get(req.user!.id) as { device_serial: string; endpoint_url: string | null } | undefined;

      const result = await machineAdapter.stopCookingProgram(pairing ?? null);
      if (!result.stopped) {
        res.status(result.statusCode).json({ error: result.message });
        return;
      }
      res.json(result);
    }
  );

  // Hardware Store: Public product catalog (FOODGEN Mark I & modules)
  app.get('/api/store/products', (_req: Request, res: Response) => {
    seedStoreCatalog();
    const products = db
      .prepare('SELECT * FROM store_products ORDER BY id ASC')
      .all() as StoreProductRow[];
    res.json({ products });
  });

  // Hardware Store: User's machine & hardware orders
  app.get('/api/store/orders', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const orders = db
      .prepare('SELECT * FROM store_orders WHERE user_id = ? ORDER BY created_at DESC LIMIT 20')
      .all(req.user!.id) as StoreOrderRow[];
    res.json({ orders });
  });

  // Hardware Store: Create hardware order (Razorpay or Project Sandbox)
  app.post('/api/store/create-order', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
    const shippingName = typeof req.body?.shippingName === 'string' ? req.body.shippingName.trim() : '';
    const shippingPhone = typeof req.body?.shippingPhone === 'string' ? req.body.shippingPhone.trim() : '';
    const shippingAddress = typeof req.body?.shippingAddress === 'string' ? req.body.shippingAddress.trim() : '';
    const shippingPostalCode =
      typeof req.body?.shippingPostalCode === 'string' ? req.body.shippingPostalCode.trim() : '';

    if (rawItems.length === 0) {
      res.status(400).json({ error: 'Add at least one item to your bag before checking out.' });
      return;
    }
    if (
      shippingName.length < 2 ||
      shippingPhone.length < 8 ||
      shippingAddress.length < 6 ||
      shippingPostalCode.length < 4
    ) {
      res.status(400).json({ error: 'Enter complete delivery details (name, phone, address, and postal code).' });
      return;
    }

    const normalizedItems: Array<{
      productId: number;
      name: string;
      quantity: number;
      unitPricePaise: number;
    }> = [];
    let totalPaise = 0;

    for (const entry of rawItems) {
      const productId = Number(entry?.productId);
      const quantity = Number(entry?.quantity);
      if (!Number.isInteger(productId) || !Number.isInteger(quantity) || quantity < 1 || quantity > 10) {
        res.status(400).json({ error: 'Invalid cart item quantity.' });
        return;
      }
      const product = db
        .prepare('SELECT * FROM store_products WHERE id = ?')
        .get(productId) as StoreProductRow | undefined;

      if (!product) {
        res.status(404).json({ error: 'Selected hardware product was not found.' });
        return;
      }
      if (product.stock_count < quantity) {
        res.status(409).json({
          error: `Only ${product.stock_count} unit(s) of ${product.name} are currently available in store stock.`,
        });
        return;
      }
      normalizedItems.push({
        productId: product.id,
        name: product.name,
        quantity,
        unitPricePaise: product.price_paise,
      });
      totalPaise += product.price_paise * quantity;
    }

    const receiptNumber = `FGM-${req.user!.id}-${Date.now().toString().slice(-6)}`;
    const keyId = process.env.RAZORPAY_KEY_ID?.trim();
    const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();

    if (!keyId || !keySecret) {
      const sandboxOrderId = `order_sandbox_store_${crypto.randomBytes(8).toString('hex')}`;
      db.prepare(
        `INSERT INTO store_orders (
           user_id, items_json, total_paise, currency,
           shipping_name, shipping_phone, shipping_address, shipping_postal_code,
           payment_order_id, status, receipt_number
         ) VALUES (?, ?, ?, 'INR', ?, ?, ?, ?, ?, 'created', ?)`
      ).run(
        req.user!.id,
        JSON.stringify(normalizedItems),
        totalPaise,
        shippingName.slice(0, 100),
        shippingPhone.slice(0, 30),
        shippingAddress.slice(0, 240),
        shippingPostalCode.slice(0, 20),
        sandboxOrderId,
        receiptNumber
      );

      res.json({
        orderId: sandboxOrderId,
        totalPaise,
        currency: 'INR',
        keyId: null,
        sandboxMode: true,
        receiptNumber,
      });
      return;
    }

    try {
      const authHeader = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
      const rzpRes = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: {
          Authorization: `Basic ${authHeader}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: totalPaise,
          currency: 'INR',
          receipt: receiptNumber,
          notes: { userId: String(req.user!.id), type: 'hardware_store' },
        }),
        signal: AbortSignal.timeout(10000),
      });
      const rzpData = (await rzpRes.json()) as { id?: string; error?: { description?: string } };
      if (!rzpRes.ok || !rzpData.id) {
        res.status(502).json({ error: rzpData.error?.description || 'Failed to create store payment order.' });
        return;
      }

      db.prepare(
        `INSERT INTO store_orders (
           user_id, items_json, total_paise, currency,
           shipping_name, shipping_phone, shipping_address, shipping_postal_code,
           payment_order_id, status, receipt_number
         ) VALUES (?, ?, ?, 'INR', ?, ?, ?, ?, ?, 'created', ?)`
      ).run(
        req.user!.id,
        JSON.stringify(normalizedItems),
        totalPaise,
        shippingName.slice(0, 100),
        shippingPhone.slice(0, 30),
        shippingAddress.slice(0, 240),
        shippingPostalCode.slice(0, 20),
        rzpData.id,
        receiptNumber
      );

      res.json({
        orderId: rzpData.id,
        totalPaise,
        currency: 'INR',
        keyId,
        sandboxMode: false,
        receiptNumber,
      });
    } catch (err) {
      res.status(502).json({
        error: `Unable to reach Razorpay order service: ${err instanceof Error ? err.message : 'network error'}`,
      });
    }
  });

  // Hardware Store: Verify order & decrement inventory atomically
  app.post('/api/store/verify-order', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const orderId = typeof req.body?.razorpay_order_id === 'string' ? req.body.razorpay_order_id.trim() : '';
    const paymentId = typeof req.body?.razorpay_payment_id === 'string' ? req.body.razorpay_payment_id.trim() : '';
    const signature = typeof req.body?.razorpay_signature === 'string' ? req.body.razorpay_signature.trim() : '';

    if (!orderId) {
      res.status(400).json({ error: 'Order ID is required.' });
      return;
    }

    const order = db
      .prepare('SELECT * FROM store_orders WHERE payment_order_id = ? AND user_id = ?')
      .get(orderId, req.user!.id) as StoreOrderRow | undefined;

    if (!order) {
      res.status(404).json({ error: 'Hardware order not found.' });
      return;
    }
    if (order.status === 'paid') {
      res.json({ verified: true, order });
      return;
    }

    const keyId = process.env.RAZORPAY_KEY_ID?.trim();
    const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();

    let verifiedPaymentId = paymentId;
    let paymentMethod: string | null = null;

    if ((!keyId || !keySecret) && orderId.startsWith('order_sandbox_store_')) {
      const outcome = req.body?.outcome === 'failed' ? 'failed' : req.body?.outcome === 'cancelled' ? 'cancelled' : 'paid';
      const method = ['upi', 'card', 'netbanking'].includes(req.body?.method) ? req.body.method : 'upi';
      verifiedPaymentId = `pay_sandbox_store_${crypto.randomBytes(8).toString('hex')}`;
      paymentMethod = `${method} (sandbox)`;

      if (outcome !== 'paid') {
        db.prepare(
          `UPDATE store_orders
           SET status = ?, payment_id = ?, payment_method = ?, failure_reason = ?, updated_at = datetime('now')
           WHERE id = ?`
        ).run(
          outcome,
          verifiedPaymentId,
          paymentMethod,
          outcome === 'cancelled' ? 'Checkout cancelled before payment.' : 'Sandbox payment declined.',
          order.id
        );
        res.status(402).json({
          error: outcome === 'cancelled' ? 'Hardware checkout cancelled.' : 'Sandbox payment declined.',
        });
        return;
      }
    } else {
      if (!keyId || !keySecret) {
        res.status(503).json({ error: 'Razorpay credentials are not configured on the server.' });
        return;
      }
      if (!paymentId || !signature) {
        res.status(400).json({ error: 'Missing required payment verification fields.' });
        return;
      }

      const expectedSig = crypto
        .createHmac('sha256', keySecret)
        .update(`${orderId}|${paymentId}`)
        .digest('hex');

      const sigBuf = Buffer.from(signature);
      const expBuf = Buffer.from(expectedSig);
      if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
        res.status(400).json({ error: 'Payment signature verification failed.' });
        return;
      }

      const authHeader = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
      const paymentRes = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`, {
        headers: { Authorization: `Basic ${authHeader}` },
        signal: AbortSignal.timeout(10000),
      });
      const paymentData = (await paymentRes.json()) as {
        order_id?: string;
        status?: string;
        method?: string;
      };
      if (!paymentRes.ok || paymentData.order_id !== orderId || (paymentData.status !== 'captured' && paymentData.status !== 'authorized')) {
        res.status(402).json({ error: 'Payment was not captured at gateway.' });
        return;
      }
      paymentMethod = paymentData.method ?? null;
    }

    // Atomically decrement store stock and confirm order
    const items = JSON.parse(order.items_json) as Array<{ productId: number; quantity: number; name: string }>;
    try {
      const tx = db.transaction(() => {
        for (const item of items) {
          const result = db
            .prepare('UPDATE store_products SET stock_count = stock_count - ? WHERE id = ? AND stock_count >= ?')
            .run(item.quantity, item.productId, item.quantity);
          if (result.changes === 0) {
            throw new Error(`Insufficient store stock remaining for ${item.name}.`);
          }
        }
        db.prepare(
          `UPDATE store_orders
           SET status = 'paid', payment_id = ?, payment_method = ?, failure_reason = NULL, updated_at = datetime('now')
           WHERE id = ?`
        ).run(verifiedPaymentId, paymentMethod, order.id);
      });
      tx();
    } catch (err) {
      res.status(409).json({ error: err instanceof Error ? err.message : 'Unable to reserve store stock.' });
      return;
    }

    const updatedOrder = db.prepare('SELECT * FROM store_orders WHERE id = ?').get(order.id) as StoreOrderRow;
    res.json({ verified: true, order: updatedOrder });
  });

  // Mount Vite middleware in development or static dist/ in production
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`FoodGen SaaS server listening on http://0.0.0.0:${PORT}`);
  });
}

bootstrap();
