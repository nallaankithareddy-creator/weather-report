import { Router } from 'express';
import { badRequest } from '../errors.js';

export function createWeatherRouter({ weather, supabase }) {
  const router = Router();

  router.get('/geo/search', async (req, res, next) => {
    try {
      const query = typeof req.query.q === 'string' ? req.query.q : '';
      if (query.trim().length < 2) return res.json({ results: [] });
      const results = await weather.searchCities(query);
      res.setHeader('Cache-Control', 'public, max-age=300');
      return res.json({ results });
    } catch (error) {
      return next(error);
    }
  });

  router.get('/weather', async (req, res, next) => {
    try {
      const city = typeof req.query.city === 'string' && req.query.city.trim() ? req.query.city.trim() : undefined;
      const lat = req.query.lat !== undefined ? Number(req.query.lat) : undefined;
      const lon = req.query.lon !== undefined ? Number(req.query.lon) : undefined;

      if (lat !== undefined && (!Number.isFinite(lat) || lat < -90 || lat > 90)) {
        throw badRequest('Latitude must be a number between -90 and 90.');
      }
      if (lon !== undefined && (!Number.isFinite(lon) || lon < -180 || lon > 180)) {
        throw badRequest('Longitude must be a number between -180 and 180.');
      }
      if (!city && (lat === undefined || lon === undefined)) {
        throw badRequest('Provide a city name or both latitude and longitude.');
      }

      const data = await weather.getWeather({ city, lat, lon });

      if (req.auth?.user && data.location?.name) {
        supabase
          .recordSearch(req.auth.accessToken, req.auth.user.id, {
            name: data.location.name,
            country: data.location.country,
            state: data.location.state,
            lat: data.location.lat,
            lon: data.location.lon,
          })
          .catch(() => {
            /* history is a convenience: never fail the weather response for it */
          });
      }

      res.setHeader('Cache-Control', 'no-store');
      return res.json(data);
    } catch (error) {
      return next(error);
    }
  });

  return router;
}
