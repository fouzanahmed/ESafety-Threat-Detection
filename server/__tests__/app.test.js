const request = require('supertest');

// Keep the AI/URL services out of the import graph; these tests only exercise app-level middleware.
jest.mock('../services/aiService');
jest.mock('../services/urlService');

const ORIGINAL_ENV = process.env;

function loadApp(env) {
  process.env = { ...ORIGINAL_ENV, ...env };
  let app;
  jest.isolateModules(() => {
    app = require('../index');
  });
  return app;
}

afterEach(() => {
  process.env = ORIGINAL_ENV;
});

describe('server/index.js', () => {
  test('GET /health responds with JSON status', async () => {
    const app = loadApp({});
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
  });

  test('rate limiter returns a JSON 429 once RATE_LIMIT_MAX_REQUESTS is exceeded', async () => {
    const app = loadApp({ RATE_LIMIT_MAX_REQUESTS: '2', RATE_LIMIT_WINDOW: '1' });

    for (let i = 0; i < 2; i++) {
      const ok = await request(app).get('/api/resources');
      expect(ok.status).toBe(200);
    }

    const res = await request(app).get('/api/resources');
    expect(res.status).toBe(429);
    expect(res.headers['content-type']).toMatch(/application\/json/);
    expect(res.body).toEqual({
      error: 'Too many requests from this IP, please try again later.'
    });
  });

  test('falls back to the default limit when RATE_LIMIT_MAX_REQUESTS is not a number', async () => {
    const app = loadApp({ RATE_LIMIT_MAX_REQUESTS: 'not-a-number' });

    for (let i = 0; i < 5; i++) {
      const res = await request(app).get('/api/resources');
      expect(res.status).toBe(200);
    }
  });

  test('does not rate limit routes outside /api', async () => {
    const app = loadApp({ RATE_LIMIT_MAX_REQUESTS: '1' });

    for (let i = 0; i < 3; i++) {
      const res = await request(app).get('/health');
      expect(res.status).toBe(200);
    }
  });
});
