import path from 'node:path';
import Fastify from 'fastify';
import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import { config } from './config';
import { AppDb } from './db';
import { ensureDir } from './lib/fs';
import { registerApiRoutes } from './api/routes';
import { Worker } from './worker/transcriber';
import { defaultModelId } from './lib/models';
import { detailPage, listPage } from './ui/pages';
import { withBasePath } from './lib/url';

const boot = async (): Promise<void> => {
  ensureDir(config.dataDir);
  ensureDir(path.join(config.dataDir, 'entries'));

  const db = new AppDb(path.join(config.dataDir, 'db.sqlite'));
  const app = Fastify({ logger: true });

  await app.register(multipart, {
    limits: {
      fileSize: 1024 * 1024 * 200
    }
  });

  await app.register(fastifyStatic, {
    root: path.resolve(__dirname, '..', '..', '..', 'web'),
    prefix: '/static/'
  });

  registerApiRoutes(app, db);

  app.get('/', (_, reply) => {
    reply.redirect(withBasePath(config.appBasePath, '/entries'));
  });

  app.get('/entries', (_, reply) => {
    reply.type('text/html').send(listPage(defaultModelId, config.appBasePath, config.uiLanguagePills));
  });

  app.get('/entries/new', (_, reply) => {
    reply.redirect(withBasePath(config.appBasePath, '/entries'));
  });

  app.get('/entries/:id', (request, reply) => {
    const { id } = request.params as { id: string };
    reply.type('text/html').send(detailPage(id, config.appBasePath, defaultModelId, config.uiLanguagePills));
  });

  const worker = new Worker(db);
  worker.start();

  await app.listen({ host: '0.0.0.0', port: config.port });
};

void boot();
