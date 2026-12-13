import { Router } from 'express';
import { AppError } from '../lib/errors.js';
import { requireAuth } from '../lib/session.js';
import {
  MAX_IMPORT_ITEMS,
  MAX_VAULT_ITEMS,
  normalizeVaultItem,
} from '../../shared/vault.js';

function wrap(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

export function createVaultRouter({ config, db }) {
  const router = Router();
  router.use(requireAuth({ db, config }));

  router.get(
    '/',
    wrap(async (req, res) => {
      res.json({ items: db.listVault(req.user.id), maxItems: MAX_VAULT_ITEMS });
    }),
  );

  router.post(
    '/',
    wrap(async (req, res) => {
      const raw = req.body?.item ?? req.body;
      const item = normalizeVaultItem(raw);
      if (!item) throw new AppError(400, 'validation_error', 'A vault item needs a title.');
      const isExisting = db.listVault(req.user.id).some((entry) => entry.id === item.id);
      if (!isExisting && db.countVault(req.user.id) >= MAX_VAULT_ITEMS) {
        throw new AppError(
          400,
          'vault_full',
          `Your vault can hold up to ${MAX_VAULT_ITEMS} items. Delete something before adding more.`,
        );
      }
      const saved = db.upsertVaultItem(req.user.id, item);
      res.status(201).json({ item: saved });
    }),
  );

  router.post(
    '/import',
    wrap(async (req, res) => {
      const items = Array.isArray(req.body) ? req.body : req.body?.items;
      if (!Array.isArray(items)) {
        throw new AppError(400, 'validation_error', 'Import must contain an array of ideas.');
      }
      if (items.length > MAX_IMPORT_ITEMS) {
        throw new AppError(
          400,
          'validation_error',
          `Import up to ${MAX_IMPORT_ITEMS} ideas at a time.`,
        );
      }
      const result = db.importVault(req.user.id, items);
      res.json(result);
    }),
  );

  router.delete(
    '/:id',
    wrap(async (req, res) => {
      const deleted = db.deleteVaultItem(req.user.id, req.params.id);
      if (!deleted) throw new AppError(404, 'not_found', 'Vault item not found.');
      res.json({ ok: true });
    }),
  );

  router.delete(
    '/',
    wrap(async (req, res) => {
      const deleted = db.deleteAllVault(req.user.id);
      res.json({ ok: true, deleted });
    }),
  );

  return router;
}
