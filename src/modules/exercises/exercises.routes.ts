import fs from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import path from 'node:path';

import type { FastifyInstance } from 'fastify';
import mime from 'mime-types';

import { ApiError } from '../../shared/errors/api-error';
import { ok } from '../../shared/http/response';
import type { ExerciseCatalogItem } from './domain/exercise.types';
import {
  exerciseAssetParamsSchema,
  exerciseParamsSchema,
  listExercisesQuerySchema,
} from './schemas/exercises.schemas';
import { ExerciseDiscoveryService } from './services/exercise-discovery.service';

const discoveryService = new ExerciseDiscoveryService();

function applyExerciseFilters(
  items: ExerciseCatalogItem[],
  filters: {
    courseId?: string;
    unit?: number;
    lesson?: number;
    type?: string;
    search?: string;
  },
): ExerciseCatalogItem[] {
  return items.filter((item) => {
    if (filters.courseId && item.courseId.toLowerCase() !== filters.courseId.toLowerCase()) {
      return false;
    }

    if (filters.unit !== undefined && (item.unit ?? 0) !== filters.unit) {
      return false;
    }

    if (filters.lesson !== undefined && (item.lesson ?? 0) !== filters.lesson) {
      return false;
    }

    if (filters.type && (item.type ?? '').toLowerCase() !== filters.type.toLowerCase()) {
      return false;
    }

    if (filters.search) {
      const searchToken = filters.search.toLowerCase();
      const haystack = `${item.title} ${item.description ?? ''}`.toLowerCase();
      if (!haystack.includes(searchToken)) {
        return false;
      }
    }

    return true;
  });
}

export async function registerExercisesRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('onReady', async () => {
    await discoveryService.initialize();
  });

  app.get(
    '/exercises/stats',
    {
      schema: {
        tags: ['exercises'],
        summary: 'Get discovery catalog stats',
      },
    },
    async (_request, reply) => {
      const catalog = await discoveryService.getCatalog();
      return ok(reply, {
        generatedAt: catalog.generatedAt,
        stats: catalog.stats,
      });
    },
  );

  app.get(
    '/exercises',
    {
      schema: {
        tags: ['exercises'],
        summary: 'List discovered exercises',
      },
    },
    async (request, reply) => {
      const query = listExercisesQuerySchema.parse(request.query);
      const catalog = await discoveryService.getCatalog();
      const items = applyExerciseFilters(catalog.items, query);
      return ok(reply, {
        generatedAt: catalog.generatedAt,
        total: items.length,
        items,
      });
    },
  );

  app.get(
    '/courses',
    {
      schema: {
        tags: ['courses'],
        summary: 'Get course-unit-lesson hierarchy',
      },
    },
    async (_request, reply) => {
      const catalog = await discoveryService.getCatalog();
      return ok(reply, {
        generatedAt: catalog.generatedAt,
        courses: catalog.courses,
      });
    },
  );

  app.get(
    '/exercises/:exerciseId',
    {
      schema: {
        tags: ['exercises'],
        summary: 'Get details for one exercise',
      },
    },
    async (request, reply) => {
      const params = exerciseParamsSchema.parse(request.params);
      const item = await discoveryService.getExerciseById(params.exerciseId);
      return ok(reply, { exercise: item });
    },
  );

  app.get(
    '/exercises/:exerciseId/content',
    {
      schema: {
        tags: ['exercises'],
        summary: 'Stream HTML content for the exercise',
      },
    },
    async (request, reply) => {
      const params = exerciseParamsSchema.parse(request.params);
      const contentPath = await discoveryService.resolveContentPathForExercise(params.exerciseId);
      const html = await fs.readFile(contentPath, 'utf8');

      reply.header(
        'Content-Security-Policy',
        "default-src 'self' data: blob:; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; font-src 'self' data:; connect-src 'self';",
      );

      return reply.type('text/html; charset=utf-8').send(html);
    },
  );

  app.get(
    '/exercises/:exerciseId/assets/*',
    {
      schema: {
        tags: ['exercises'],
        summary: 'Stream static asset for an exercise',
      },
    },
    async (request, reply) => {
      const params = exerciseAssetParamsSchema.parse(request.params);
      const assetPath = await discoveryService.resolveAssetPathForExercise(
        params.exerciseId,
        params['*'],
      );

      let stat;
      try {
        stat = await fs.stat(assetPath);
      } catch {
        throw new ApiError(404, 'ASSET_NOT_FOUND', `Asset ${params['*']} was not found`);
      }

      if (!stat.isFile()) {
        throw new ApiError(404, 'ASSET_NOT_FOUND', `Asset ${params['*']} was not found`);
      }

      const contentType = mime.lookup(path.extname(assetPath)) || 'application/octet-stream';
      reply.header('Cache-Control', 'public, max-age=300');
      return reply.type(contentType).send(createReadStream(assetPath));
    },
  );

  app.post(
    '/exercises/refresh',
    {
      schema: {
        tags: ['exercises'],
        summary: 'Re-scan exercises from containers filesystem',
      },
    },
    async (_request, reply) => {
      const catalog = await discoveryService.refreshCatalog();
      return ok(reply, {
        generatedAt: catalog.generatedAt,
        stats: catalog.stats,
      });
    },
  );
}
