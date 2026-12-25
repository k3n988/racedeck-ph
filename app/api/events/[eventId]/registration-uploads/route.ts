import { createHmac, randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { detectRegistrationUploadMimeType, hasMatchingRegistrationUploadExtension } from '@/lib/registration-form/upload-validation';

export const runtime = 'nodejs';
const BUCKET = 'registration-uploads';
const MAX_BYTES = 10 * 1024 * 1024;
const MAX_UPLOADS_PER_HOUR = 30;

function requestClientIp(request: Request): string | null {
  const forwarded = request.headers.get('x-forwarded-for')?.split(',').map((value) => value.trim()).filter(Boolean);
  if (forwarded?.length) return forwarded.at(-1)?.slice(0, 128) ?? null;
  return process.env.NODE_ENV !== 'production' ? request.headers.get('x-real-ip')?.trim().slice(0, 128) ?? null : null;
}

export async function POST(request: Request, { params }: { params: { eventId: string } }) {
  const contentLength = Number(request.headers.get('content-length') ?? 0);
  if (contentLength > MAX_BYTES + 128 * 1024) return NextResponse.json({ error: 'Choose files no larger than 10 MB each.' }, { status: 413 });
  const form = await request.formData().catch(() => null);
  const file = form?.get('file');
  const fieldId = form?.get('field_id');
  if (!(file instanceof File) || typeof fieldId !== 'string' || !/^[0-9a-f-]{36}$/i.test(fieldId)) return NextResponse.json({ error: 'Choose a file to upload.' }, { status: 400 });
  if (!file.size || file.size > MAX_BYTES) return NextResponse.json({ error: 'Choose a file no larger than 10 MB.' }, { status: 413 });
  const bytes = new Uint8Array(await file.arrayBuffer());
  const detectedMime = detectRegistrationUploadMimeType(bytes);
  if (!detectedMime || file.type.toLowerCase() !== detectedMime || !hasMatchingRegistrationUploadExtension(file.name, detectedMime)) return NextResponse.json({ error: 'Upload a PDF, JPG, PNG, or WEBP file with a matching file type.' }, { status: 415 });
  const clientIp = requestClientIp(request);
  const serviceSecret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!clientIp || !serviceSecret) return NextResponse.json({ error: 'File uploads are temporarily unavailable. Please try again later.' }, { status: 503 });
  const clientKey = createHmac('sha256', serviceSecret).update(clientIp).digest('hex');
  const admin = createAdminClient();
  const eventLookup = admin.from('events').select('id,registration_availability').eq('lifecycle_status', 'published').eq('review_status', 'approved');
  const { data: event } = await (/^[0-9a-f-]{36}$/i.test(params.eventId) ? eventLookup.eq('id', params.eventId) : eventLookup.eq('slug', params.eventId)).maybeSingle();
  if (!event || !['open', 'closing_soon'].includes(event.registration_availability)) return NextResponse.json({ error: 'Registration is not open for this event.' }, { status: 404 });
  const { data: field } = await admin.from('event_registration_fields').select('id,field_type,section_key,is_active').eq('id', fieldId).eq('event_id', event.id).maybeSingle();
  if (!field?.is_active || field.field_type !== 'file_upload' || field.section_key !== 'additional') return NextResponse.json({ error: 'This upload field is not available.' }, { status: 400 });
  const { data: quotaAvailable, error: quotaError } = await admin.rpc('consume_registration_upload_quota', {
    p_client_key: clientKey,
    p_max_uploads: MAX_UPLOADS_PER_HOUR,
    p_window_seconds: 3600,
  });
  if (quotaError || typeof quotaAvailable !== 'boolean') return NextResponse.json({ error: 'File uploads are temporarily unavailable. Please try again later.' }, { status: 503 });
  if (!quotaAvailable) return NextResponse.json({ error: 'Too many files uploaded. Please wait and try again.' }, { status: 429 });
  const bucket = await admin.storage.createBucket(BUCKET, { public: false, fileSizeLimit: MAX_BYTES });
  if (bucket.error && !/already exists|duplicate/i.test(bucket.error.message)) return NextResponse.json({ error: 'File storage is not configured.' }, { status: 502 });
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-120) || 'participant-file';
  const path = `${event.id}/${field.id}/${randomUUID()}-${safeName}`;
  const uploaded = await admin.storage.from(BUCKET).upload(path, bytes, { contentType: detectedMime, upsert: false });
  if (uploaded.error) return NextResponse.json({ error: 'The file could not be uploaded. Please try again.' }, { status: 502 });
  return NextResponse.json({ path, name: safeName, size: file.size });
}
