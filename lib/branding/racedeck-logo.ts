import 'server-only';

import { readFileSync } from 'node:fs';
import path from 'node:path';

const LOGO_PATH = path.join(process.cwd(), 'public', 'racedecklogo.png');
export const RACEDECK_LOGO_CONTENT_ID = 'racedeck-logo';

let cachedLogo: Buffer | null = null;

function readRaceDeckLogo(): Buffer {
  if (!cachedLogo) cachedLogo = readFileSync(LOGO_PATH);
  return cachedLogo;
}

export function getRaceDeckLogoDataUri(): string {
  return `data:image/png;base64,${readRaceDeckLogo().toString('base64')}`;
}

/**
 * React-PDF's PNG decoder does not support the camera metadata chunk included
 * in the source logo. Remove only that ancillary chunk for PDF embedding; the
 * compressed image data (including its alpha channel) remains byte-for-byte
 * unchanged.
 */
export function getRaceDeckLogoEmailAttachment(): { filename: string; content: string; content_id: string } {
  return {
    filename: 'racedecklogo.png',
    content: readRaceDeckLogo().toString('base64'),
    content_id: RACEDECK_LOGO_CONTENT_ID,
  };
}
