import { Router } from 'express';
import { badRequest } from '../errors.js';
import { requireAuth } from '../session.js';

function parseCoordinates(body) {
  const lat = Number(body?.lat);
  const lon = Number(body?.lon);
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) throw badRequest('A valid latitude is required.');
  if (!Number.isFinite(lon) || lon < -180 || lon > 180) throw badRequest('A valid longitude is required.');
  return { lat, lon };
}

export function createMeRouter({ supabase }) {
  const router = Router();
  router.use(requireAuth);

  router.get('/favorites', async (req, res, next) => {
    try {
      const favorites = await supabase.listFavorites(req.auth.accessToken);
      return res.json({ favorites });
    } catch (error) {
      return next(error);
    }
  });

  router.post('/favorites', async (req, res, next) => {
    try {
      const name = String(req.body?.name ?? '').trim();
      if (!name) throw badRequest('A city name is required to save a favourite.');
      const { lat, lon } = parseCoordinates(req.body);
      const favorite = await supabase.addFavorite(req.auth.accessToken, req.auth.user.id, {
        name: name.slice(0, 120),
        country: String(req.body?.country ?? '').slice(0, 8),
        state: String(req.body?.state ?? '').slice(0, 120),
        lat,
        lon,
      });
      return res.status(201).json({ favorite });
    } catch (error) {
      return next(error);
    }
  });

  router.delete('/favorites/:id', async (req, res, next) => {
    try {
      await supabase.removeFavorite(req.auth.accessToken, String(req.params.id));
      return res.json({ removed: true });
    } catch (error) {
      return next(error);
    }
  });

  router.get('/preferences', async (req, res, next) => {
    try {
      const preferences = await supabase.getPreferences(req.auth.accessToken, req.auth.user.id);
      return res.json({ preferences });
    } catch (error) {
      return next(error);
    }
  });

  router.put('/preferences', async (req, res, next) => {
    try {
      const unitSystem = req.body?.unitSystem === 'imperial' ? 'imperial' : 'metric';
      const defaultCity = req.body?.defaultCity ? String(req.body.defaultCity).trim().slice(0, 120) : null;
      const lat = req.body?.defaultLat === undefined || req.body?.defaultLat === null ? null : Number(req.body.defaultLat);
      const lon = req.body?.defaultLon === undefined || req.body?.defaultLon === null ? null : Number(req.body.defaultLon);
      const preferences = await supabase.savePreferences(req.auth.accessToken, req.auth.user.id, {
        unit_system: unitSystem,
        default_city: defaultCity,
        default_lat: Number.isFinite(lat) ? lat : null,
        default_lon: Number.isFinite(lon) ? lon : null,
      });
      return res.json({ preferences });
    } catch (error) {
      return next(error);
    }
  });

  router.get('/history', async (req, res, next) => {
    try {
      const limit = Math.min(Math.max(Number(req.query.limit ?? 12) || 12, 1), 50);
      const history = await supabase.listHistory(req.auth.accessToken, limit);
      return res.json({ history });
    } catch (error) {
      return next(error);
    }
  });

  router.delete('/history', async (req, res, next) => {
    try {
      await supabase.clearHistory(req.auth.accessToken, req.auth.user.id);
      return res.json({ cleared: true });
    } catch (error) {
      return next(error);
    }
  });

  return router;
}
