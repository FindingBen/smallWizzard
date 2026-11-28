const documentNamePattern = /^class:([^/?#\s]+)$/;

export function parseDocumentName(documentName) {
  const match = documentNamePattern.exec(documentName);

  if (!match) {
    throw new Error('Document name must use the format class:<class_id>.');
  }

  if (match[1] === '.' || match[1] === '..') {
    throw new Error('Document name contains an invalid class ID.');
  }

  return match[1];
}

export function decodeState(state) {
  if (
    typeof state !== 'string'
    || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(state)
  ) {
    throw new Error('Django returned invalid base64 Yjs state.');
  }

  return Buffer.from(state, 'base64');
}

export function parseAllowedOrigins(value) {
  if (typeof value !== 'string') {
    throw new Error('ALLOWED_ORIGINS is required.');
  }

  const origins = value.split(',').map((origin) => origin.trim()).filter(Boolean);
  if (origins.length === 0) {
    throw new Error('ALLOWED_ORIGINS must contain at least one origin.');
  }

  return new Set(origins.map((origin) => {
    let url;
    try {
      url = new URL(origin);
    } catch {
      throw new Error(`ALLOWED_ORIGINS contains an invalid origin: ${origin}`);
    }

    if (
      (url.protocol !== 'http:' && url.protocol !== 'https:')
      || url.pathname !== '/'
      || url.search !== ''
      || url.hash !== ''
      || url.username !== ''
      || url.password !== ''
    ) {
      throw new Error(`ALLOWED_ORIGINS entries must be HTTP(S) origins without a path: ${origin}`);
    }

    return url.origin;
  }));
}

function assertSuccessfulResponse(response, operation) {
  if (!response.ok) {
    throw new Error(`${operation} failed with HTTP ${response.status}.`);
  }
}

export function createCollaborationApi({
  djangoApiBaseUrl,
  serviceToken,
  fetchImpl = globalThis.fetch,
}) {
  const parsedBaseUrl = new URL(djangoApiBaseUrl);
  if (parsedBaseUrl.protocol !== 'http:' && parsedBaseUrl.protocol !== 'https:') {
    throw new Error('DJANGO_API_BASE_URL must use HTTP or HTTPS.');
  }

  const baseUrl = parsedBaseUrl.toString().replace(/\/+$/, '');

  if (!serviceToken) {
    throw new Error('COLLABORATION_SERVICE_TOKEN is required.');
  }

  if (typeof fetchImpl !== 'function') {
    throw new Error('A Fetch API implementation is required.');
  }

  function endpointFor(classId, suffix = '') {
    return `${baseUrl}/api/classes/v1/${encodeURIComponent(classId)}/yjs-content/${suffix}`;
  }

  return {
    async authorizeDocument({ documentName, token }) {
      const classId = parseDocumentName(documentName);
      if (typeof token !== 'string' || token.trim() === '') {
        throw new Error('A Bearer token is required.');
      }

      const response = await fetchImpl(endpointFor(classId), {
        method: 'POST',
        headers: {
          accept: 'application/json',
          'x-collaboration-service-key': serviceToken,
          authorization: `Bearer ${token}`,
        },
      });
      assertSuccessfulResponse(response, 'Django authorization');

      const body = await response.json();
      if (
        body?.document_name !== documentName
        || typeof body.yjs_content_id !== 'string'
        || body.yjs_content_id.length === 0
      ) {
        throw new Error('Django returned an invalid Yjs document authorization response.');
      }
    },

    async loadState(documentName) {
      const classId = parseDocumentName(documentName);
      const response = await fetchImpl(endpointFor(classId, 'state/'), {
        method: 'GET',
        headers: {
          accept: 'application/json',
          'x-collaboration-service-key': serviceToken,
        },
      });
      assertSuccessfulResponse(response, 'Django state load');

      const body = await response.json();
      return decodeState(body?.state);
    },

    async storeState(documentName, state) {
      const classId = parseDocumentName(documentName);
      const response = await fetchImpl(endpointFor(classId, 'state/'), {
        method: 'PUT',
        headers: {
          accept: 'application/json',
          'content-type': 'application/json',
          'x-collaboration-service-key': serviceToken,
        },
        body: JSON.stringify({
          state: Buffer.from(state).toString('base64'),
        }),
      });
      assertSuccessfulResponse(response, 'Django state save');
    },
  };
}
