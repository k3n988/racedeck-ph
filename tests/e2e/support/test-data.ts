import { randomUUID } from 'node:crypto';

/** Unique labels let parallel tests isolate only records they explicitly create. */
export function testRunLabel(prefix: string): string {
  return `${prefix}-e2e-${randomUUID()}`;
}
