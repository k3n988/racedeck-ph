import { NextResponse } from 'next/server';
import { requireOrganizerPermission, errorResponse } from '@/lib/auth/organizer-access';
import type { Database } from '@/types/database.types';
import type { SupabaseClient } from '@supabase/supabase-js';

const types = new Set(['image/jpeg', 'image/png', 'image/webp']);
const PRIVATE_CERTIFICATE_BUCKET = 'certificate-originals';
const uploadKinds = new Set(['logo', 'banner', 'poster', 'route_map', 'content_image', 'sponsor_logo', 'size_chart', 'race_kit_image', 'merchandise', 'certificate_asset', 'certificate_original']);

export async function GET(request: Request, { params }: { params: { eventId: string } }) {
  const auth = await requireOrganizerPermission('manage_certificates', params.eventId);
  if ('response' in auth) return auth.response;
  const reference = new URL(request.url).searchParams.get('reference') ?? '';
  const path = reference.startsWith('certificate-original:') ? reference.slice('certificate-original:'.length) : '';
  const prefix = `${auth.membership.organization_id}/${params.eventId}/`;
  if (!path.startsWith(prefix) || !/^certificate_original-[a-f0-9-]+\.(jpg|png|webp)$/.test(path.slice(prefix.length))) {
    return NextResponse.json({ error: 'Original logo not found' }, { status: 404 });
  }
  const { data, error } = await auth.admin.storage.from(PRIVATE_CERTIFICATE_BUCKET).download(path);
  if (error || !data) return NextResponse.json({ error: 'Original logo could not be loaded' }, { status: 404 });
  return new NextResponse(data, { headers: { 'Content-Type': data.type || 'application/octet-stream', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' } });
}

export async function POST(request: Request, { params }: { params: { eventId: string } }) {
  const requestedKind = new URL(request.url).searchParams.get('kind');
  if (!requestedKind || !uploadKinds.has(requestedKind)) return NextResponse.json({ error: 'Choose a valid upload type.' }, { status: 400 });
  const requiredPermission = requestedKind === 'certificate_asset' || requestedKind === 'certificate_original' ? 'manage_certificates' : 'edit_events';
  const auth = await requireOrganizerPermission(requiredPermission, params.eventId);
  if ('response' in auth) return auth.response;
  try {
    const form = await request.formData();
    const kind = form.get('kind');
    const file = form.get('file');
    if (kind !== requestedKind) return NextResponse.json({ error: 'Upload type does not match the requested asset type.' }, { status: 400 });
    if (!(file instanceof File) || !file.size || file.size > 10 * 1024 * 1024 || !types.has(file.type)) return NextResponse.json({ error: 'Upload a JPG, PNG, or WEBP image up to 10 MB.' }, { status: 400 });
    const { data: event, error: eventError } = await auth.admin.from('events')
      .select('lifecycle_status,review_status')
      .eq('id', params.eventId)
      .eq('organization_id', auth.membership.organization_id)
      .maybeSingle();
    if (eventError) return errorResponse(eventError, 'Checking event asset access');
    if (!event) return NextResponse.json({ error: 'Event not found' }, { status: 404 });
    const isSponsorLogo = kind === 'sponsor_logo';
    const isCertificateAsset = kind === 'certificate_asset';
    const isCertificateOriginal = kind === 'certificate_original';
    const isRaceKitAsset = kind === 'race_kit_image' || kind === 'size_chart';
    const eventImagesLocked = event.lifecycle_status !== 'draft' || event.review_status === 'pending_review' || event.review_status === 'approved';
    const isEditableContentImage = kind === 'content_image' && event.review_status !== 'pending_review';
    const isEditableBanner = kind === 'banner' && event.review_status !== 'pending_review';
    const isEditableEventLogo = kind === 'logo' && event.review_status !== 'pending_review';
    const isEditablePoster = kind === 'poster' && event.review_status !== 'pending_review';
    if ((isSponsorLogo && event.review_status === 'pending_review') || (!isSponsorLogo && !isCertificateAsset && !isCertificateOriginal && !isRaceKitAsset && !isEditableContentImage && !isEditableBanner && !isEditableEventLogo && !isEditablePoster && eventImagesLocked)) {
      return NextResponse.json({ error: isSponsorLogo ? 'Sponsor logos cannot be changed while this event is under review.' : 'Event images are locked during review and after approval.' }, { status: 409 });
    }
    // The migration creates this bucket in a fresh project. Creating it here as
    // an idempotent fallback also makes an already-running project recover when
    // the storage migration was not yet applied.
    const bucketName = isCertificateOriginal ? PRIVATE_CERTIFICATE_BUCKET : 'event-assets';
    const bucket = await auth.admin.storage.createBucket(bucketName, { public: !isCertificateOriginal, fileSizeLimit: 10 * 1024 * 1024, allowedMimeTypes: Array.from(types) });
    if (bucket.error && !/already exists|duplicate/i.test(bucket.error.message)) return NextResponse.json({ error: process.env.NODE_ENV === 'development' ? `Event image upload failed: ${bucket.error.message}` : 'Event image storage is not configured.' }, { status: 502 });
    if (isCertificateOriginal) {
      const { data: configuredBucket, error: bucketError } = await auth.admin.storage.getBucket(bucketName);
      if (bucketError || !configuredBucket || configuredBucket.public) return NextResponse.json({ error: 'Private certificate original storage is not configured.' }, { status: 502 });
    }
    const extension = file.type === 'image/jpeg' ? 'jpg' : file.type.split('/')[1];
    const path = `${auth.membership.organization_id}/${params.eventId}/${kind}-${crypto.randomUUID()}.${extension}`;
    const upload = await auth.admin.storage.from(bucketName).upload(path, await file.arrayBuffer(), { contentType: file.type, upsert: false });
    if (upload.error) return NextResponse.json({ error: process.env.NODE_ENV === 'development' ? `Event image upload failed: ${upload.error.message}` : 'Event image upload failed.' }, { status: 502 });
    if (isCertificateOriginal) return NextResponse.json({ reference: `certificate-original:${path}`, kind });
    const { data: publicUrl } = auth.admin.storage.from('event-assets').getPublicUrl(path);
    if (kind === 'poster') {
      const db = auth.admin as unknown as SupabaseClient;
      const { data: poster, error } = await db.from('event_content_images').insert({ event_id: params.eventId, organization_id: auth.membership.organization_id, image_url: publicUrl.publicUrl, storage_path: path }).select('id,image_url,display_order').single();
      if (error) {
        await auth.admin.storage.from('event-assets').remove([path]);
        return errorResponse(error, 'Saving event poster');
      }
      return NextResponse.json({ id: poster.id, url: poster.image_url, kind, display_order: poster.display_order });
    }
    if (kind === 'content_image' || kind === 'sponsor_logo' || kind === 'size_chart' || kind === 'race_kit_image' || kind === 'merchandise' || kind === 'certificate_asset') return NextResponse.json({ url: publicUrl.publicUrl, kind });
    if (kind === 'route_map') {
      const db = auth.admin as unknown as SupabaseClient;
      const { error } = await db.from('event_routes').insert({ event_id: params.eventId, route_map_url: publicUrl.publicUrl });
      if (error) return errorResponse(error, 'Saving route map');
      return NextResponse.json({ url: publicUrl.publicUrl, kind });
    }
    const column: 'logo_url' | 'banner_url' = kind === 'logo' ? 'logo_url' : 'banner_url';
    const update = { [column]: publicUrl.publicUrl } as Database['public']['Tables']['events']['Update'];
    const { error } = await auth.admin.from('events').update(update).eq('id', params.eventId).eq('organization_id', auth.membership.organization_id);
    if (error) return errorResponse(error, 'Saving event image');
    return NextResponse.json({ url: publicUrl.publicUrl, kind });
  } catch (error) { return errorResponse(error, 'Uploading event image'); }
}
