import type {PickedFile} from '../components/fields/FileField';
import {signOut} from '../navigation/navigation';
import {toast} from '../state/toastStore';
import {API_BASE_URL, REQUEST_TIMEOUT_MS} from './config';
import {getSession, updateSession} from './session';

/** Every response from the backend uses this envelope. */
type Envelope<T> = {success: boolean; message?: string; data?: T};

export type ApiResult<T> = {data: T; message: string};

export class ApiError extends Error {
  /** HTTP status, or 0 when the server could not be reached. */
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

type Method = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
type Query = Record<string, string | number | undefined>;
/** Plain values for JSON, or a FormData built with toFormData(). */
type Body = Record<string, unknown> | FormData;

type Options = {
  body?: Body;
  query?: Query;
  /** Public endpoints (login, OTP, refresh) send no token. */
  auth?: boolean;
};

function buildUrl(path: string, query?: Query) {
  const params = Object.entries(query ?? {})
    .filter(([, value]) => value !== undefined && value !== '')
    .map(
      ([key, value]) =>
        `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`,
    );
  return `${API_BASE_URL}${path}${params.length ? `?${params.join('&')}` : ''}`;
}

async function send(method: Method, path: string, options: Options) {
  const {body, query, auth = true} = options;
  const headers: Record<string, string> = {Accept: 'application/json'};
  const token = getSession().accessToken;
  if (auth && token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const isForm = body instanceof FormData;
  if (body && !isForm) {
    headers['Content-Type'] = 'application/json';
  }
  // fetch sets the multipart boundary itself, so FormData gets no type here.

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(buildUrl(path, query), {
      method,
      headers,
      body: body ? (isForm ? body : JSON.stringify(body)) : undefined,
      signal: controller.signal,
    });
  } catch {
    throw new ApiError(
      0,
      controller.signal.aborted
        ? 'The server took too long to answer. Please try again.'
        : 'Cannot reach the Zoop server. Check your internet connection.',
    );
  } finally {
    clearTimeout(timer);
  }
}

async function readEnvelope<T>(response: Response): Promise<Envelope<T>> {
  try {
    return (await response.json()) as Envelope<T>;
  } catch {
    return {success: response.ok};
  }
}

/** One refresh at a time, shared by every request that got a 401. */
let refreshing: Promise<boolean> | null = null;

function refreshAccessToken() {
  refreshing ??= (async () => {
    const {refreshToken} = getSession();
    if (!refreshToken) {
      return false;
    }
    try {
      const response = await send('POST', '/auth/refresh', {
        auth: false,
        body: {refreshToken},
      });
      const envelope = await readEnvelope<{accessToken?: string}>(response);
      const accessToken = envelope.data?.accessToken;
      if (!response.ok || !accessToken) {
        return false;
      }
      updateSession({accessToken});
      return true;
    } catch {
      return false;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

export async function request<T = unknown>(
  method: Method,
  path: string,
  options: Options = {},
): Promise<ApiResult<T>> {
  const auth = options.auth ?? true;
  let response = await send(method, path, options);

  if (response.status === 401 && auth) {
    if (await refreshAccessToken()) {
      response = await send(method, path, options);
    } else {
      toast('Your session has ended. Please log in again.');
      signOut();
      throw new ApiError(401, 'Your session has ended. Please log in again.');
    }
  }

  const envelope = await readEnvelope<T>(response);
  if (!response.ok || envelope.success === false) {
    throw new ApiError(
      response.status,
      envelope.message ?? `Request failed (${response.status}).`,
    );
  }
  return {data: envelope.data as T, message: envelope.message ?? ''};
}

export const api = {
  get: <T>(path: string, query?: Query) => request<T>('GET', path, {query}),
  post: <T>(path: string, body: Body = {}) =>
    request<T>('POST', path, {body}),
  patch: <T>(path: string, body: Body = {}) =>
    request<T>('PATCH', path, {body}),
  /** For login, OTP and refresh, which are called before there is a token. */
  publicPost: <T>(path: string, body: Body) =>
    request<T>('POST', path, {body, auth: false}),
};

/** Puts the trip id into a path like /driver/trips/:tripId/accept. */
export function tripPath(tripId: string, rest: string) {
  return `/driver/trips/${encodeURIComponent(tripId)}${rest}`;
}

const isFile = (value: unknown): value is PickedFile =>
  typeof value === 'object' &&
  value !== null &&
  'uri' in value &&
  typeof (value as PickedFile).uri === 'string';

function appendFile(form: FormData, key: string, file: PickedFile) {
  // React Native uploads a {uri, name, type} object as a file part.
  form.append(key, {
    uri: file.uri,
    name: file.name || 'upload',
    type: file.type || 'application/octet-stream',
  } as unknown as Blob);
}

/**
 * Builds multipart form data. Files become file parts (an array of files
 * repeats the key), objects and other arrays are sent as JSON text, and
 * undefined or null values are left out.
 */
export function toFormData(fields: Record<string, unknown>) {
  const form = new FormData();
  Object.entries(fields).forEach(([key, value]) => {
    if (value === undefined || value === null) {
      return;
    }
    if (isFile(value)) {
      appendFile(form, key, value);
    } else if (Array.isArray(value) && value.length && value.every(isFile)) {
      value.forEach(file => appendFile(form, key, file));
    } else if (typeof value === 'object') {
      form.append(key, JSON.stringify(value));
    } else {
      form.append(key, String(value));
    }
  });
  return form;
}
