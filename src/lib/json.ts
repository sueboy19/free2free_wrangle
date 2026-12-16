import { Errors } from './errors';

export async function readJsonBody(request: {
  json(): Promise<unknown>;
}): Promise<Record<string, any>> {
  const body = await request.json().catch(() => {
    throw Errors.validation('Request body must be valid JSON');
  });
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw Errors.validation('Request body must be a JSON object');
  }
  return body as Record<string, any>;
}
