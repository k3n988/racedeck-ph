import 'server-only';
import { createAdminClient } from '@/lib/supabase/admin';
import { attachmentExtension, detectedImageMime } from './issue-validation';

const bucketName = 'issue-attachments';
const maxFileBytes = 5 * 1024 * 1024;

export async function saveIssueAttachments(reportId: string, organizerId: string, messageId: string | null, files: File[], uploadIds: string[]) {
  if (!files.length) return { error: null as string | null };
  if (files.length > 3 || uploadIds.length !== files.length || uploadIds.some((id) => !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id))) return { error: 'Choose no more than 3 valid screenshots.' };
  const admin = createAdminClient();
  const { count, error: countError } = await admin.from('issue_report_attachments').select('id', { count: 'exact', head: true }).eq('report_id', reportId);
  if (countError) return { error: 'Attachments could not be checked. Please retry.' };
  const { data: existing, error: existingError } = await admin.from('issue_report_attachments').select('client_upload_id').eq('report_id', reportId).in('client_upload_id', uploadIds);
  if (existingError) return { error: 'Attachments could not be checked. Please retry.' };
  const existingIds = new Set((existing ?? []).map((row) => row.client_upload_id));
  const pending = files.map((file, index) => ({ file, uploadId: uploadIds[index] })).filter(({ uploadId }) => !existingIds.has(uploadId));
  if ((count ?? 0) + pending.length > 3) return { error: 'A ticket can have up to 3 screenshots in total.' };

  const uploadedPaths: string[] = [];
  const attachmentRows: Array<{ report_id: string; message_id: string | null; client_upload_id: string; storage_path: string; mime_type: string; size_bytes: number }> = [];
  for (const { file, uploadId } of pending) {
    if (file.size <= 0 || file.size > maxFileBytes) {
      await admin.storage.from(bucketName).remove(uploadedPaths);
      return { error: 'Each screenshot must be 5 MB or smaller.' };
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    const mime = detectedImageMime(bytes);
    if (!mime) {
      await admin.storage.from(bucketName).remove(uploadedPaths);
      return { error: 'Only PNG, JPG, and WEBP image files are accepted.' };
    }
    const path = `${organizerId}/${reportId}/${crypto.randomUUID()}.${attachmentExtension(mime)}`;
    const { error: uploadError } = await admin.storage.from(bucketName).upload(path, bytes, { contentType: mime, upsert: false });
    if (uploadError) {
      await admin.storage.from(bucketName).remove([...uploadedPaths, path]);
      return { error: 'A screenshot could not be uploaded. Please retry.' };
    }
    uploadedPaths.push(path);
    attachmentRows.push({ report_id: reportId, message_id: messageId, client_upload_id: uploadId, storage_path: path, mime_type: mime, size_bytes: file.size });
  }
  const { error: insertError } = await admin.from('issue_report_attachments').insert(attachmentRows);
  if (insertError) {
    await admin.storage.from(bucketName).remove(uploadedPaths);
    return { error: insertError.message.includes('ISSUE_REPORT_ATTACHMENT_LIMIT') ? 'A ticket can have up to 3 screenshots in total.' : 'Screenshots could not be attached. Please retry.' };
  }
  return { error: null as string | null };
}

export async function signedIssueAttachments(reportId: string) {
  const admin = createAdminClient();
  const { data, error } = await admin.from('issue_report_attachments').select('id,message_id,storage_path,mime_type,size_bytes,created_at').eq('report_id', reportId).order('created_at');
  if (error) return { data: null, error };
  const attachments = await Promise.all((data ?? []).map(async (attachment) => {
    const { data: signed, error: signedError } = await admin.storage.from(bucketName).createSignedUrl(attachment.storage_path, 600);
    if (signedError || !signed?.signedUrl) return null;
    return { id: attachment.id, message_id: attachment.message_id, mime_type: attachment.mime_type, size_bytes: attachment.size_bytes, created_at: attachment.created_at, url: signed.signedUrl };
  }));
  return { data: attachments.filter((item) => item !== null), error: null };
}

export async function queueIssueEmail(input: { recipientEmail: string; recipientUserId?: string | null; organizationId: string; subject: string; body: string; idempotencyKey: string }) {
  try {
    const admin = createAdminClient();
    const { error } = await admin.from('email_messages').upsert({
      recipient_email: input.recipientEmail,
      recipient_user_id: input.recipientUserId ?? null,
      organization_id: input.organizationId,
      email_type: 'issue_report',
      template_version: 1,
      template_snapshot: { type: 'issue_report', body: input.body },
      subject: input.subject,
      status: 'queued',
      idempotency_key: input.idempotencyKey,
    }, { onConflict: 'idempotency_key' });
    if (error) console.error('[Issue report email] Notification could not be queued.');
  } catch {
    console.error('[Issue report email] Notification could not be queued.');
  }
}
