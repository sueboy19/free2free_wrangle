import { Errors } from './errors';

export function positiveId(value: string | undefined) {
  const id = Number(value);
  if (!value || !/^\d+$/.test(value) || !Number.isSafeInteger(id) || id < 1) {
    throw Errors.validation('編號無效');
  }
  return id;
}
