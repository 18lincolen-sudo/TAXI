import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import cors from 'cors';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import { applicationDefault, cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getDatabase } from 'firebase-admin/database';
import { createAuthMiddleware, parseAdminUids } from './auth.js';
import { createIntegrations } from './integrations.js';
import {
  CONTENT_KEY_PATTERN,
  isValidSiteKey,
  isPublicContentKey,
  MAX_CONTENT_LENGTH,
  validateConfirmation,
  validateContentValue,
  validateRevision
} from './validation.js';

const MAX_AUDIT_ITEMS = 100;

function parseAllowedOrigins(value = '') {
  return new Set(String(value).split(',').map(origin => origin.trim()).filter(Boolean));
}

function createFirebaseAdmin({ env = process.env } = {}) {
  const databaseURL = env.FIREBASE_DATABASE_URL;
  const projectId = env.FIREBASE_PROJECT_ID;
  if (!databaseURL || !projectId) {
    throw new Error('FIREBASE_DATABASE_URL and FIREBASE_PROJECT_ID are required.');
  }

  let credential = applicationDefault();
  if (env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    let serviceAccount;
    try {
      serviceAccount = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_JSON);
    } catch {
      throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON must be valid JSON.');
    }
    credential = cert(serviceAccount);
  }

  const app = getApps().find(candidate => candidate.name === 'taxipro-master') || initializeApp({
    credential,
    projectId,
    databaseURL
  }, 'taxipro-master');
  return {
    auth: getAuth(app),
    database: getDatabase(app)
  };
}

function auditEntry({ action, actor, target, result, detail = {} }) {
  return {
    id: crypto.randomUUID(),
    action,
    actorUid: actor.uid,
    actorEmail: actor.email,
    target,
    result,
    detail,
    timestamp: new Date().toISOString()
  };
}

function sendError(res, error, message) {
  console.error(message, error);
  const status = Number.isInteger(error?.status) ? error.status : 502;
  return res.status(status >= 400 && status < 600 ? status : 502).json({ error: message });
}

export function createMasterApp({
  env = process.env,
  auth,
  database,
  integrations = createIntegrations({ env })
} = {}) {
  if (!auth || !database) throw new Error('MASTER requires Firebase Auth and Realtime Database adapters.');

  const app = express();
  const allowedOrigins = parseAllowedOrigins(env.MASTER_ALLOWED_ORIGINS);
  const adminUids = parseAdminUids(env.MASTER_ADMIN_UIDS);
  const requireAdmin = createAuthMiddleware({
    verifyIdToken: token => auth.verifyIdToken(token, true),
    allowedUids: adminUids
  });
  const limiter = rateLimit({
    windowMs: 60_000,
    limit: 120,
    standardHeaders: 'draft-8',
    legacyHeaders: false
  });
  const sensitiveLimiter = rateLimit({
    windowMs: 60_000,
    limit: 12,
    standardHeaders: 'draft-8',
    legacyHeaders: false
  });

  app.disable('x-powered-by');
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.has(origin)) return callback(null, true);
      return callback(new Error('Origin is not allowed by MASTER CORS policy.'));
    },
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Authorization', 'Content-Type']
  }));
  app.use(express.json({ limit: '32kb', strict: true }));
  app.use('/api/', limiter);

  app.get('/health', (_req, res) => res.json({ status: 'ok', service: 'taxipro-master-api' }));

  app.get('/api/v1/public/content/:site', async (req, res) => {
    if (!isValidSiteKey(req.params.site)) return res.status(404).json({ error: 'Unknown site.' });
    try {
      const snapshot = await database.ref(`masterControl/content/${req.params.site}`).get();
      const records = snapshot.val() || {};
      const content = Object.fromEntries(
        Object.entries(records)
          .filter(([key, value]) => isPublicContentKey(req.params.site, key) && value && typeof value.value === 'string')
          .map(([key, value]) => [key, value.value])
      );
      res.set('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
      return res.json({ site: req.params.site, content, updatedAt: new Date().toISOString() });
    } catch (error) {
      return sendError(res, error, 'Could not load public site content.');
    }
  });

  app.use('/api/v1', requireAdmin);

  app.get('/api/v1/me', (req, res) => res.json({ uid: req.masterAdmin.uid, email: req.masterAdmin.email }));

  app.get('/api/v1/overview', async (_req, res) => {
    try {
      const auditPaths = [
        'masterControl/audit',
        ...['passenger', 'driver', 'admin'].map(site => `masterControl/content/${site}/_audit`)
      ];
      const [integrationsStatus, ...auditSnapshots] = await Promise.all([
        integrations.diagnostics({ database }),
        ...auditPaths.map(path => database.ref(path).orderByChild('timestamp').limitToLast(100).get())
      ]);
      const audit = auditSnapshots
        .flatMap(snapshot => Object.values(snapshot.val() || {}))
        .sort((left, right) => String(right?.timestamp || '').localeCompare(String(left?.timestamp || '')))
        .slice(0, 10);
      return res.json({
        generatedAt: new Date().toISOString(),
        integrations: integrationsStatus,
        recentAudit: audit
      });
    } catch (error) {
      return sendError(res, error, 'Could not load the system overview.');
    }
  });

  app.get('/api/v1/content/:site', async (req, res) => {
    if (!isValidSiteKey(req.params.site)) return res.status(404).json({ error: 'Unknown site.' });
    try {
      const snapshot = await database.ref(`masterControl/content/${req.params.site}`).get();
      const records = snapshot.val() || {};
      const content = Object.fromEntries(
        Object.entries(records)
          .filter(([key, value]) => key !== '_audit' && value && typeof value.value === 'string')
      );
      return res.json({ site: req.params.site, content });
    } catch (error) {
      return sendError(res, error, 'Could not load site content.');
    }
  });

  app.put('/api/v1/content/:site/:key', sensitiveLimiter, async (req, res) => {
    const { site, key } = req.params;
    const { value, revision } = req.body || {};
    if (!isValidSiteKey(site)) return res.status(404).json({ error: 'Unknown site.' });
    if (!CONTENT_KEY_PATTERN.test(key) || !isPublicContentKey(site, key)) {
      return res.status(400).json({ error: 'Content key is not mapped to a supported public site field.' });
    }
    if (!validateContentValue(value)) return res.status(400).json({ error: `Content must be text of at most ${MAX_CONTENT_LENGTH} characters.` });
    if (!validateRevision(revision)) return res.status(400).json({ error: 'A valid revision number is required.' });

    const siteRef = database.ref(`masterControl/content/${site}`);
    const auditId = siteRef.child('_audit').push().key;
    let conflict = false;
    try {
      const result = await siteRef.transaction(current => {
        const next = current && typeof current === 'object' ? current : {};
        const existing = next[key];
        const actualRevision = Number.isSafeInteger(existing?.revision) ? existing.revision : 0;
        if (actualRevision !== revision) {
          conflict = true;
          return;
        }
        const nextRevision = actualRevision + 1;
        const change = {
          value,
          revision: nextRevision,
          updatedAt: new Date().toISOString(),
          updatedBy: req.masterAdmin.uid
        };
        const audit = auditEntry({
          action: 'content.upsert',
          actor: req.masterAdmin,
          target: `${site}/${key}`,
          result: 'success',
          detail: { revision: nextRevision }
        });
        next[key] = change;
        next._audit = {
          ...(next._audit || {}),
          [auditId]: audit
        };
        return next;
      }, undefined, false);

      if (!result.committed) {
        if (conflict) return res.status(409).json({ error: 'Content was changed by another admin. Reload and retry.' });
        return res.status(409).json({ error: 'Content update was not committed.' });
      }
      await trimAudit(siteRef.child('_audit'));
      return res.json({ site, key, ...result.snapshot.child(key).val() });
    } catch (error) {
      return sendError(res, error, 'Could not save site content.');
    }
  });

  app.delete('/api/v1/content/:site/:key', sensitiveLimiter, async (req, res) => {
    const { site, key } = req.params;
    const { revision } = req.body || {};
    if (!isValidSiteKey(site)) return res.status(404).json({ error: 'Unknown site.' });
    if (!CONTENT_KEY_PATTERN.test(key) || !isPublicContentKey(site, key)) {
      return res.status(400).json({ error: 'Content key is not mapped to a supported public site field.' });
    }
    if (!validateRevision(revision)) return res.status(400).json({ error: 'A valid revision number is required.' });
    const siteRef = database.ref(`masterControl/content/${site}`);
    const auditId = siteRef.child('_audit').push().key;
    let conflict = false;
    try {
      const result = await siteRef.transaction(current => {
        if (!current || typeof current !== 'object') return;
        const existing = current[key];
        if (!existing) return current;
        if (existing.revision !== revision) {
          conflict = true;
          return;
        }
        delete current[key];
        current._audit = {
          ...(current._audit || {}),
          [auditId]: auditEntry({
            action: 'content.delete',
            actor: req.masterAdmin,
            target: `${site}/${key}`,
            result: 'success',
            detail: { revision }
          })
        };
        return current;
      }, undefined, false);
      if (!result.committed) {
        if (conflict) return res.status(409).json({ error: 'Content was changed by another admin. Reload and retry.' });
        return res.status(404).json({ error: 'Content entry not found.' });
      }
      await trimAudit(siteRef.child('_audit'));
      return res.status(204).end();
    } catch (error) {
      return sendError(res, error, 'Could not delete site content.');
    }
  });

  app.get('/api/v1/deployments/netlify/:site', async (req, res) => {
    if (!isValidSiteKey(req.params.site)) return res.status(404).json({ error: 'Unknown site.' });
    try {
      return res.json({ deployments: await integrations.getNetlifyDeploys(req.params.site) });
    } catch (error) {
      return sendError(res, error, 'Could not load Netlify deployment history.');
    }
  });

  app.post('/api/v1/deployments/netlify/:site', sensitiveLimiter, async (req, res) => {
    const { site } = req.params;
    if (!isValidSiteKey(site)) return res.status(404).json({ error: 'Unknown site.' });
    if (!validateConfirmation(req.body?.confirmation, `DEPLOY ${site.toUpperCase()}`)) {
      return res.status(400).json({ error: `Confirmation must exactly match DEPLOY ${site.toUpperCase()}.` });
    }
    try {
      const deployment = await integrations.triggerNetlifyDeploy(site);
      await writeAudit(database, auditEntry({
        action: 'deployment.netlify',
        actor: req.masterAdmin,
        target: site,
        result: 'success',
        detail: { deployId: deployment.deployId }
      }));
      return res.status(202).json({ deployment });
    } catch (error) {
      await writeAudit(database, auditEntry({
        action: 'deployment.netlify',
        actor: req.masterAdmin,
        target: site,
        result: 'failed',
        detail: { statusCode: error.status || null }
      }));
      return sendError(res, error, 'Netlify deployment request failed.');
    }
  });

  app.get('/api/v1/deployments/render/bridge', async (_req, res) => {
    try {
      return res.json({ deployments: await integrations.getRenderDeploys() });
    } catch (error) {
      return sendError(res, error, 'Could not load Render deployment history.');
    }
  });

  app.post('/api/v1/deployments/render/bridge', sensitiveLimiter, async (req, res) => {
    if (!validateConfirmation(req.body?.confirmation, 'DEPLOY BRIDGE')) {
      return res.status(400).json({ error: 'Confirmation must exactly match DEPLOY BRIDGE.' });
    }
    try {
      const deployment = await integrations.triggerRenderDeploy();
      await writeAudit(database, auditEntry({
        action: 'deployment.render',
        actor: req.masterAdmin,
        target: 'bridge',
        result: 'success',
        detail: { deployId: deployment.deployId }
      }));
      return res.status(202).json({ deployment });
    } catch (error) {
      await writeAudit(database, auditEntry({
        action: 'deployment.render',
        actor: req.masterAdmin,
        target: 'bridge',
        result: 'failed',
        detail: { statusCode: error.status || null }
      }));
      return sendError(res, error, 'Render deployment request failed.');
    }
  });

  app.get('/api/v1/diagnostics', async (_req, res) => {
    try {
      return res.json({ generatedAt: new Date().toISOString(), checks: await integrations.diagnostics({ database }) });
    } catch (error) {
      return sendError(res, error, 'System diagnostics failed.');
    }
  });

  app.use((error, _req, res, _next) => {
    if (error?.type === 'entity.parse.failed') return res.status(400).json({ error: 'Request body must be valid JSON.' });
    if (error?.message === 'Origin is not allowed by MASTER CORS policy.') return res.status(403).json({ error: error.message });
    console.error('MASTER API error:', error);
    return res.status(500).json({ error: 'An unexpected MASTER API error occurred.' });
  });

  return app;
}

async function writeAudit(database, entry) {
  const reference = database.ref('masterControl/audit').push();
  await reference.set(entry);
  await trimAudit(database.ref('masterControl/audit'));
}

async function trimAudit(reference) {
  const snapshot = await reference.orderByChild('timestamp').get();
  const entries = snapshot.val() || {};
  const ordered = Object.entries(entries).sort((left, right) =>
    String(left[1]?.timestamp || '').localeCompare(String(right[1]?.timestamp || ''))
  );
  const excess = ordered.length - MAX_AUDIT_ITEMS;
  if (excess <= 0) return;
  const updates = Object.fromEntries(ordered.slice(0, excess).map(([key]) => [key, null]));
  await reference.update(updates);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { auth, database } = createFirebaseAdmin();
  if (!parseAdminUids(process.env.MASTER_ADMIN_UIDS).size) {
    throw new Error('MASTER_ADMIN_UIDS must contain at least one authorized Firebase UID.');
  }
  const app = createMasterApp({ auth, database });
  const port = Number(process.env.PORT || 10000);
  app.listen(port, '0.0.0.0', () => {
    console.info(`TAXIPRO MASTER API listening on port ${port}.`);
  });
}
