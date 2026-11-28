import 'dotenv/config';
import { Database } from '@hocuspocus/extension-database';
import { Server } from '@hocuspocus/server';
import { createCollaborationApi } from './integration.js';

function readConfig(env) {
  const djangoApiBaseUrl = env.DJANGO_API_BASE_URL;
  const serviceToken = env.COLLABORATION_SERVICE_TOKEN;
  const port = Number(env.PORT ?? 1234);

  if (!djangoApiBaseUrl) {
    throw new Error('DJANGO_API_BASE_URL is required.');
  }

  if (!serviceToken) {
    throw new Error('COLLABORATION_SERVICE_TOKEN is required.');
  }

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT must be an integer between 1 and 65535.');
  }

  return {
    djangoApiBaseUrl,
    serviceToken,
    port,
    host: env.HOST ?? '0.0.0.0',
  };
}

const config = readConfig(process.env);
const collaborationApi = createCollaborationApi(config);

const server = new Server({
  name: 'smallwizzard-collaboration',
  address: config.host,
  port: config.port,
  extensions: [
    new Database({
      fetch: ({ documentName }) => collaborationApi.loadState(documentName),
      store: ({ documentName, state }) => collaborationApi.storeState(documentName, state),
    }),
  ],
  onAuthenticate: ({ documentName, token }) => (
    
    collaborationApi.authorizeDocument({ documentName, token })
  ),
});

server.listen();
