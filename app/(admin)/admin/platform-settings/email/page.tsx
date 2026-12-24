import Link from 'next/link';
import { ArrowUpRight, CircleHelp, MailCheck } from 'lucide-react';
import { AdminPage } from '@/components/admin/admin-ui';
import { isAmazonSesConfigured } from '@/lib/email/amazon-ses.service';
import { EVENT_REMINDER_FROM_EMAIL, EVENT_REMINDER_FROM_NAME } from '@/lib/email/event-reminder-template';
import { requireInternalRoles } from '@/lib/auth/rbac';

export const dynamic = 'force-dynamic';

const categories = [
  ['Event reminders', '7-day, 3-day, and 1-day participant reminders sent as plain text'],
  ['Order confirmation and payment reminders', 'Pending registration emails and scheduled payment reminders'],
  ['Registration confirmation with QR ticket', 'Confirmed registration email with attached ticket'],
  ['Event announcements', 'Organizer announcements queued for event participants'],
  ['E-certificates', 'Certificate issuance email with a certificate attachment'],
] as const;

export default async function EmailSettingsPage() {
  await requireInternalRoles(['super_admin']);
  const configured = isAmazonSesConfigured();
  const sender = process.env.SES_FROM_EMAIL?.trim();
  const region = process.env.AWS_REGION?.trim();
  return <AdminPage title="Email Settings" description="Amazon SES configuration and the transactional email features currently implemented." compactTop compactSections>
    <section className="rounded-xl border border-slate-200 bg-white">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-4 py-3 sm:px-5"><div className="flex items-center gap-3"><span className="grid h-9 w-9 place-items-center rounded-lg bg-slate-50 text-slate-600"><MailCheck size={18} aria-hidden="true" /></span><div><h2 className="font-bold text-[#071b41]">Amazon SES</h2><p className="text-xs text-slate-500">Transactional email provider</p></div></div><span className={`rounded-full px-2.5 py-1 text-xs font-bold ${configured ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-900'}`}>{configured ? 'Configuration present' : 'Not configured'}</span></div>
      <dl className="grid gap-x-5 divide-y divide-slate-100 px-4 sm:grid-cols-2 sm:divide-y-0 sm:px-5">
        <div className="py-3"><dt className="text-xs font-semibold text-slate-500">Sender display name</dt><dd className="mt-1 text-sm font-medium text-slate-900">{EVENT_REMINDER_FROM_NAME}</dd></div>
        <div className="py-3"><dt className="text-xs font-semibold text-slate-500">Sender email</dt><dd className="mt-1 break-all text-sm font-medium text-slate-900">{sender || 'Not configured'}</dd></div>
        <div className="py-3"><dt className="text-xs font-semibold text-slate-500">Event reminder sender</dt><dd className="mt-1 break-all text-sm font-medium text-slate-900">{EVENT_REMINDER_FROM_NAME} &lt;{EVENT_REMINDER_FROM_EMAIL}&gt;</dd></div>
        <div className="py-3"><dt className="text-xs font-semibold text-slate-500">Reply-to</dt><dd className="mt-1 text-sm text-slate-900">Not configured in the SES sender source</dd></div>
        <div className="py-3"><dt className="text-xs font-semibold text-slate-500">AWS region</dt><dd className="mt-1 text-sm font-medium text-slate-900">{region || 'Not configured'}</dd></div>
        <div className="py-3"><dt className="text-xs font-semibold text-slate-500">Sender identity</dt><dd className="mt-1 text-sm text-slate-900">{configured ? 'Credentials and sender format configured; SES identity not verified by this app' : 'Not verified'}</dd></div>
        <div className="py-3"><dt className="text-xs font-semibold text-slate-500">Delivery evidence</dt><dd className="mt-1 text-sm text-slate-900">Review provider acceptance and delivery events in Email Delivery</dd></div>
      </dl>
      <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 px-4 py-3 sm:px-5"><Link href="/admin/email-delivery" className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-orange-600 px-3.5 text-sm font-bold text-white hover:bg-orange-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600">Open Email Delivery<ArrowUpRight size={15} aria-hidden="true" /></Link><span className="inline-flex items-center gap-1.5 text-xs text-slate-500"><CircleHelp size={14} aria-hidden="true" />Test sends are available there only when the safe test-recipient gate is configured.</span></div>
    </section>
    <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5"><h2 className="font-bold text-[#071b41]">Implemented email categories</h2><ul className="mt-2 divide-y divide-slate-100">{categories.map(([label, detail]) => <li key={label} className="py-2.5"><p className="text-sm font-semibold text-slate-800">{label}</p><p className="mt-0.5 text-xs text-slate-500">{detail}</p></li>)}</ul></section>
    <details className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm"><summary className="cursor-pointer font-semibold text-slate-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-500">Technical details</summary><p className="mt-2 text-xs leading-5 text-slate-600">AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, AWS_REGION, SES_FROM_EMAIL, and SES_SNS_TOPIC_ARN are deployment-managed. Secret values are never returned to this page.</p></details>
  </AdminPage>;
}
