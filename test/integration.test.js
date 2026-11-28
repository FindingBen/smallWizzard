import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createCollaborationApi,
  decodeState,
  parseAllowedOrigins,
  parseDocumentName,
} from '../src/integration.js';

const classId = 'c2f102b1-66ab-4f34-996d-8a99b30b5881';
const documentName = `class:${classId}`;

test('parses only class document names with a single class ID segment', () => {
  assert.equal(parseDocumentName(documentName), classId);
  assert.throws(() => parseDocumentName('class:'));
  assert.throws(() => parseDocumentName('class:..'));
  assert.throws(() => parseDocumentName('class:one/two'));
  assert.throws(() => parseDocumentName('other:class'));
});

test('decodes an empty or valid base64 Yjs state and rejects malformed data', () => {
  assert.deepEqual(decodeState(''), Buffer.alloc(0));
  assert.deepEqual(decodeState(Buffer.from('yjs-state').toString('base64')), Buffer.from('yjs-state'));
  assert.throws(() => decodeState('not base64!'));
});

test('parses a comma-separated allowlist as normalized HTTP(S) origins', () => {
  assert.deepEqual(
    [...parseAllowedOrigins(' http://localhost:5173, https://editor.example.com/ ')],
    ['http://localhost:5173', 'https://editor.example.com'],
  );
  assert.throws(() => parseAllowedOrigins(''));
  assert.throws(() => parseAllowedOrigins('https://editor.example.com/path'));
  assert.throws(() => parseAllowedOrigins('ftp://editor.example.com'));
});

test('authorizes through Django and verifies the returned document name', async () => {
  const calls = [];
  const api = createCollaborationApi({
    djangoApiBaseUrl: 'http://django.test/',
    serviceToken: 'service-secret',
    fetchImpl: async (url, options) => {
      calls.push({ url, options });
      return Response.json({
        document_name: documentName,
        yjs_content_id: 'record-uuid',
      });
    },
  });

  await api.authorizeDocument({ documentName, token: 'user-jwt' });

  assert.equal(calls[0].url, `http://django.test/api/classes/v1/${classId}/yjs-content/`);
  assert.equal(calls[0].options.method, 'POST');
  assert.equal(calls[0].options.headers.authorization, 'Bearer user-jwt');
});

test('rejects authorization errors and mismatched Django document names', async () => {
  const forbiddenApi = createCollaborationApi({
    djangoApiBaseUrl: 'http://django.test',
    serviceToken: 'service-secret',
    fetchImpl: async () => new Response(null, { status: 403 }),
  });
  await assert.rejects(
    forbiddenApi.authorizeDocument({ documentName, token: 'user-jwt' }),
    /HTTP 403/,
  );

  const mismatchedApi = createCollaborationApi({
    djangoApiBaseUrl: 'http://django.test',
    serviceToken: 'service-secret',
    fetchImpl: async () => Response.json({
      document_name: 'class:another-class',
      yjs_content_id: 'record-uuid',
    }),
  });
  await assert.rejects(
    mismatchedApi.authorizeDocument({ documentName, token: 'user-jwt' }),
    /invalid Yjs document authorization response/,
  );
});

test('loads and saves base64 state using the service key', async () => {
  const calls = [];
  const api = createCollaborationApi({
    djangoApiBaseUrl: 'http://django.test',
    serviceToken: 'service-secret',
    fetchImpl: async (url, options) => {
      calls.push({ url, options });
      return options.method === 'GET'
        ? Response.json({ state: Buffer.from('stored-state').toString('base64') })
        : new Response(null, { status: 204 });
    },
  });

  assert.deepEqual(await api.loadState(documentName), Buffer.from('stored-state'));
  await api.storeState(documentName, Buffer.from('new-state'));

  assert.equal(calls[0].options.method, 'GET');
  assert.equal(calls[0].options.headers['x-collaboration-service-key'], 'service-secret');
  assert.equal(calls[1].url, `http://django.test/api/classes/v1/${classId}/yjs-content/state/`);
  assert.equal(calls[1].options.method, 'PUT');
  assert.equal(calls[1].options.headers['x-collaboration-service-key'], 'service-secret');
  assert.deepEqual(JSON.parse(calls[1].options.body), {
    state: Buffer.from('new-state').toString('base64'),
  });
});
