import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import type { FastifyInstance } from 'fastify';

export async function registerDocsPlugins(app: FastifyInstance): Promise<void> {
  await app.register(swagger, {
    openapi: {
      info: {
        title: 'PDFAssess API',
        version: '1.0.0',
        description: 'Backend API for PDFAssess',
      },
      tags: [
        { name: 'health', description: 'Health checks' },
        { name: 'auth', description: 'Authentication and sessions' },
        { name: 'documents', description: 'PDF document import and metadata' },
        { name: 'analysis', description: 'PDF analysis and detected interactive fields' },
        { name: 'exercises', description: 'Dynamic exercise discovery and delivery' },
        { name: 'courses', description: 'Dynamic course hierarchy from exercise containers' },
      ],
    },
  });

  await app.register(swaggerUi, {
    routePrefix: '/docs',
  });
}
