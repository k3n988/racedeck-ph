import { NextResponse } from 'next/server';
import { loadAuthContext } from '@/lib/auth/permissions';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';

export const runtime = 'nodejs';
const BUCKET = 'profile-avatars';
const LIMIT = 2 * 1024 * 1024;
const MAX_FORM_SIZE = LIMIT + 64 * 1024;
const MAX_IMAGE_PIXELS = 40_000_000;

async function readMultipartBody(request: Request, contentType: string) {
  if (!request.body) return null;
  const declaredLength = Number(request.headers.get('content-length'));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_FORM_SIZE) return null;
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_FORM_SIZE) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return new Response(bytes.buffer as ArrayBuffer, { headers: { 'Content-Type': contentType } }).formData().catch(() => null);
}

function dimensions(bytes: Uint8Array, mime: string): { width: number; height: number } | null {
  if (mime === 'image/png' && bytes.length >= 24 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    return { width: view.getUint32(16), height: view.getUint32(20) };
  }
  if (mime === 'image/jpeg' && bytes[0] === 0xff && bytes[1] === 0xd8) {
    const startOfFrame = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);
    let offset = 2;
    while (offset + 4 < bytes.length) {
      if (bytes[offset] !== 0xff) { offset++; continue; }
      while (bytes[offset] === 0xff) offset++;
      const marker = bytes[offset++];
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
      if (marker === 0xd9 || marker === 0xda || offset + 1 >= bytes.length) break;
      const segmentLength = (bytes[offset] << 8) | bytes[offset + 1];
      if (segmentLength < 2 || offset + segmentLength > bytes.length) break;
      if (startOfFrame.has(marker) && segmentLength >= 7) return { height: (bytes[offset + 3] << 8) | bytes[offset + 4], width: (bytes[offset + 5] << 8) | bytes[offset + 6] };
      offset += segmentLength;
    }
  }
  if (mime === 'image/webp' && bytes.length >= 30 && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) {
    if (bytes[12] === 0x56 && bytes[13] === 0x50 && bytes[14] === 0x38 && bytes[15] === 0x58) {
      const width = 1 + bytes[24] + (bytes[25] << 8) + (bytes[26] << 16);
      const height = 1 + bytes[27] + (bytes[28] << 8) + (bytes[29] << 16);
      return { width, height };
    }
    if (bytes[12] === 0x56 && bytes[13] === 0x50 && bytes[14] === 0x38 && bytes[15] === 0x20 && bytes[23] === 0x9d && bytes[24] === 0x01 && bytes[25] === 0x2a) {
      return { width: ((bytes[27] & 0x3f) << 8) | bytes[26], height: ((bytes[29] & 0x3f) << 8) | bytes[28] };
    }
    if (bytes[12] === 0x56 && bytes[13] === 0x50 && bytes[14] === 0x38 && bytes[15] === 0x4c && bytes[20] === 0x2f) {
      const b1 = bytes[21], b2 = bytes[22], b3 = bytes[23], b4 = bytes[24];
      return { width: 1 + (((b2 & 0x3f) << 8) | b1), height: 1 + (((b4 & 0x0f) << 10) | (b3 << 2) | ((b2 & 0xc0) >> 6)) };
    }
  }
  return null;
}

export async function POST(request: Request) {
  const context = await loadAuthContext();
  if (!context) return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  const contentType = request.headers.get('content-type') ?? '';
  if (!contentType.toLowerCase().startsWith('multipart/form-data;')) return NextResponse.json({ error: 'Upload a JPG, PNG, or WebP image.' }, { status: 415 });
  const form = await readMultipartBody(request, contentType).catch(() => null);
  if (!form) return NextResponse.json({ error: 'The upload is too large. Choose an image up to 2 MiB.' }, { status: 413 });
  const file = form?.get('file');
  if (!(file instanceof File) || !file.size || file.size > LIMIT) return NextResponse.json({ error: 'Choose an image up to 2 MiB.' }, { status: 400 });
  if (Array.from(form.keys()).some((key) => key !== 'file') || form.getAll('file').length !== 1) return NextResponse.json({ error: 'Upload one profile photo at a time.' }, { status: 400 });
  const extByType: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const imageSize = extByType[file.type] ? dimensions(bytes, file.type) : null;
  if (!imageSize || imageSize.width < 1 || imageSize.height < 1 || imageSize.width * imageSize.height > MAX_IMAGE_PIXELS) return NextResponse.json({ error: 'Use a valid JPG, PNG, or WebP image with dimensions under 40 megapixels.' }, { status: 400 });

  const admin = createAdminClient() as unknown as SupabaseClient;
  const path = `${context.user.id}/${crypto.randomUUID()}.${extByType[file.type]}`;
  const { error: uploadError } = await admin.storage.from(BUCKET).upload(path, bytes, { contentType: file.type, upsert: false });
  if (uploadError) return NextResponse.json({ error: 'The profile photo could not be uploaded.' }, { status: 500 });
  const supabase = await createClient();
  const { data: saved, error: updateError } = await supabase.from('user_profiles').update({ avatar_path: path, updated_at: new Date().toISOString() }).eq('id', context.user.id).select('avatar_path').maybeSingle();
  if (updateError || !saved) {
    await admin.storage.from(BUCKET).remove([path]);
    return NextResponse.json({ error: 'The profile photo could not be saved.' }, { status: 500 });
  }
  if (context.profile?.avatar_path && context.profile.avatar_path.startsWith(`${context.user.id}/`)) {
    const { error: cleanupError } = await admin.storage.from(BUCKET).remove([context.profile.avatar_path]);
    if (cleanupError) console.error('Profile avatar cleanup failed');
  }
  const { data: signed } = await admin.storage.from(BUCKET).createSignedUrl(path, 3600);
  return NextResponse.json({ avatarPath: path, avatarUrl: signed?.signedUrl ?? null });
}

export async function DELETE() {
  const context = await loadAuthContext();
  if (!context) return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  const supabase = await createClient();
  const { data: updated, error } = await supabase.from('user_profiles').update({ avatar_path: null, updated_at: new Date().toISOString() }).eq('id', context.user.id).select('id').maybeSingle();
  if (error || !updated) return NextResponse.json({ error: 'The profile photo could not be removed.' }, { status: 500 });
  const path = context.profile?.avatar_path;
  if (path?.startsWith(`${context.user.id}/`)) {
    const { error: cleanupError } = await (createAdminClient() as unknown as SupabaseClient).storage.from(BUCKET).remove([path]);
    if (cleanupError) console.error('Profile avatar cleanup failed');
  }
  return NextResponse.json({ avatarPath: null, avatarUrl: null });
}
