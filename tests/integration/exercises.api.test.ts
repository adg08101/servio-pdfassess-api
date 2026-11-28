import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { buildApp } from '../../src/app';
import { resetConfigCache } from '../../src/config/env';
import { UserRole } from '../../src/modules/auth/domain/user-role';
import { stopMongoMemoryServer, startMongoMemoryServer } from '../helpers/mongo-memory';

describe('Exercises API', () => {
  let app: Awaited<ReturnType<typeof buildApp>>;
  let cookieHeader: string;

  beforeAll(async () => {
    process.env.MONGODB_URI = await startMongoMemoryServer();
    process.env.EXERCISE_CONTAINERS_PATH = './containers';
    resetConfigCache();

    app = await buildApp();
    await app.ready();

    await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: {
        email: 'student.exercises@example.com',
        fullName: 'Exercise Student',
        password: 'Password123!',
        role: UserRole.STUDENT,
      },
    });

    const loginResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: {
        email: 'student.exercises@example.com',
        password: 'Password123!',
      },
    });

    cookieHeader = Array.isArray(loginResponse.headers['set-cookie'])
      ? loginResponse.headers['set-cookie'][0]
      : (loginResponse.headers['set-cookie'] as string);
  });

  afterAll(async () => {
    await app.close();
    await stopMongoMemoryServer();
  });

  it('returns hierarchy and stats', async () => {
    const coursesResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/courses',
      headers: { cookie: cookieHeader },
    });

    expect(coursesResponse.statusCode).toBe(200);
    const coursesPayload = coursesResponse.json();
    expect(coursesPayload.success).toBe(true);
    expect(coursesPayload.data.courses.length).toBeGreaterThan(0);

    const statsResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/exercises/stats',
      headers: { cookie: cookieHeader },
    });

    expect(statsResponse.statusCode).toBe(200);
    expect(statsResponse.json().data.stats.exerciseCount).toBeGreaterThan(0);
  });

  it('lists exercises and streams exercise content', async () => {
    const listResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/exercises',
      headers: { cookie: cookieHeader },
    });

    expect(listResponse.statusCode).toBe(200);
    const listPayload = listResponse.json();
    expect(listPayload.data.items.length).toBeGreaterThan(0);

    const firstExercise = listPayload.data.items[0] as { id: string; contentUrl: string };
    expect(firstExercise.contentUrl).toContain('/api/v1/exercises/');

    const detailResponse = await app.inject({
      method: 'GET',
      url: `/api/v1/exercises/${firstExercise.id}`,
      headers: { cookie: cookieHeader },
    });

    expect(detailResponse.statusCode).toBe(200);
    expect(detailResponse.json().data.exercise.id).toBe(firstExercise.id);

    const contentResponse = await app.inject({
      method: 'GET',
      url: `/api/v1/exercises/${firstExercise.id}/content`,
      headers: { cookie: cookieHeader },
    });

    expect(contentResponse.statusCode).toBe(200);
    expect(contentResponse.headers['content-type']).toContain('text/html');
  });

  it('serves static exercise assets when available', async () => {
    const listResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/exercises?search=Greetings',
      headers: { cookie: cookieHeader },
    });

    const target = listResponse
      .json()
      .data.items.find((item: { title: string }) => item.title.includes('Greetings')) as {
      id: string;
    };

    const assetResponse = await app.inject({
      method: 'GET',
      url: `/api/v1/exercises/${target.id}/assets/assets/style.css`,
      headers: { cookie: cookieHeader },
    });

    expect(assetResponse.statusCode).toBe(200);
    expect(assetResponse.headers['content-type']).toContain('text/css');
  });
});
