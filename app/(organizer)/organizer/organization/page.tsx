'use client';

import { ToastFeedback } from '@/components/toast-feedback';
import { ChangeEvent, FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { Check, Copy, Trash2 } from 'lucide-react';
import Image from 'next/image';
import { ORGANIZATION_COUNTRY_CODES, ORGANIZATION_TIMEZONES } from '@/lib/organization/countries';
import { useRegistrationsHeader } from '@/components/organizer/registrations-header-context';
import { useRouter } from 'next/navigation';
import { useUnsavedChangesGuard } from '@/hooks/use-unsaved-changes-guard';

type OrganizationForm = {
  name: string;
  logo_url: string;
  website: string;
  facebook_url: string;
  is_nonprofit: boolean;
  address: string;
  country_code: string;
  state_province: string;
  city: string;
  postal_code: string;
  timezone: string;
  contact_person: string;
  contact_phone: string;
  contact_phone_extension: string;
  contact_email: string;
};

const emptyForm: OrganizationForm = {
  name: '', logo_url: '', website: '', facebook_url: '', is_nonprofit: false, address: '', country_code: 'PH',
  state_province: '', city: '', postal_code: '', timezone: 'Asia/Manila', contact_person: '',
  contact_phone: '', contact_phone_extension: '', contact_email: '',
};

const PH_REGIONS = [
  'National Capital Region', 'Cordillera Administrative Region', 'Ilocos Region', 'Cagayan Valley',
  'Central Luzon', 'Calabarzon', 'Southwestern Tagalog Region', 'Bicol Region', 'Western Visayas',
  'Central Visayas', 'Eastern Visayas', 'Zamboanga Peninsula', 'Northern Mindanao', 'Davao Region',
  'Soccsksargen', 'Caraga', 'Bangsamoro',
];

const countryNames = new Intl.DisplayNames(['en'], { type: 'region' });
const countryLabel = (code: string) => code === 'XK' ? 'Kosovo' : countryNames.of(code) ?? code;
const controlClass = 'mt-1.5 block h-9 w-full rounded-md border border-slate-400 bg-white px-2.5 text-sm font-normal text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-orange-500 focus:ring-2 focus:ring-orange-100';
const labelClass = 'block text-sm font-semibold text-slate-800';
type OrganizationSummary = { role: string; staff_count: number; event_count: number; currency: string };

export default function OrganizationPage() {
  const router = useRouter();
  const { setHeaderAction } = useRegistrationsHeader();
  const [form, setForm] = useState<OrganizationForm>(emptyForm);
  const [savedForm, setSavedForm] = useState<OrganizationForm>(emptyForm);
  const [organizationId, setOrganizationId] = useState('');
  const [summary, setSummary] = useState<OrganizationSummary | null>(null);
  const [copiedId, setCopiedId] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/organizer/organization', { signal, cache: 'no-store' });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? 'Organization details could not be loaded.');
      const organizationForm: OrganizationForm = {
        name: body.name ?? '', logo_url: body.logo_url ?? '', website: body.website ?? '', facebook_url: body.facebook_url ?? '',
        is_nonprofit: Boolean(body.is_nonprofit), address: body.address ?? '', country_code: body.country_code ?? 'PH',
        state_province: body.state_province ?? '', city: body.city ?? '', postal_code: body.postal_code ?? '',
        timezone: body.timezone ?? 'Asia/Manila', contact_person: body.contact_person ?? '',
        contact_phone: body.contact_phone ?? '', contact_phone_extension: body.contact_phone_extension ?? '',
        contact_email: body.contact_email ?? '',
      };
      setForm(organizationForm);
      setSavedForm(organizationForm);
      setOrganizationId(typeof body.slug === 'string' ? body.slug : typeof body.id === 'string' ? body.id : '');
      setSummary(body.organization_summary && typeof body.organization_summary === 'object' ? body.organization_summary as OrganizationSummary : null);
      setLoaded(true);
    } catch (loadError) {
      if (loadError instanceof Error && loadError.name === 'AbortError') return;
      setError(loadError instanceof Error ? loadError.message : 'Organization details could not be loaded.');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  useEffect(() => {
    if (!loaded || !summary) {
      setHeaderAction(null);
      return () => setHeaderAction(null);
    }
    const roleLabel = summary.role === 'owner' ? 'Event Owner' : summary.role.replaceAll('_', ' ').replace(/\b\w/g, letter => letter.toUpperCase());
    setHeaderAction(
      <div className="flex min-w-0 items-center gap-3 py-1">
        <div className="relative grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-md border border-slate-300 bg-white">
          {form.logo_url ? <Image src={form.logo_url} alt="" fill sizes="40px" unoptimized className="object-contain p-0.5" /> : <span className="text-xs font-bold text-orange-600">R</span>}
        </div>
        <div className="min-w-0 leading-tight">
          <div className="flex flex-wrap items-center gap-2">
            <span className="max-w-[45vw] truncate text-sm font-semibold text-slate-900 sm:max-w-none">{form.name || 'Organization'}</span>
            <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-semibold text-blue-800">{roleLabel}</span>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 text-[10px] text-slate-700">
            <span>{summary.currency}</span><span>{summary.staff_count} staff</span><span>{summary.event_count} {summary.event_count === 1 ? 'event' : 'events'}</span>
            {organizationId && <span className="inline-flex items-center gap-1">Org ID: {organizationId} <button type="button" aria-label="Copy organization ID" onClick={() => { void navigator.clipboard.writeText(organizationId).then(() => { setCopiedId(true); window.setTimeout(() => setCopiedId(false), 1500); }); }} className="rounded p-0.5 hover:bg-slate-100">{copiedId ? <Check size={12} /> : <Copy size={12} />}</button></span>}
          </div>
        </div>
      </div>,
    );
    return () => setHeaderAction(null);
  }, [copiedId, form.logo_url, form.name, loaded, organizationId, setHeaderAction, summary]);

  const set = <K extends keyof OrganizationForm>(key: K, value: OrganizationForm[K]) => {
    setForm(current => ({ ...current, [key]: value }));
    setNotice('');
  };

  const missingRequired = useMemo(() => {
    const required: Array<keyof OrganizationForm> = ['name', 'address', 'country_code', 'city', 'postal_code', 'timezone', 'contact_person', 'contact_phone', 'contact_email'];
    return required.some(key => !String(form[key]).trim());
  }, [form]);
  const hasChanges = useMemo(() => JSON.stringify(form) !== JSON.stringify(savedForm), [form, savedForm]);

  const unsavedGuard = useUnsavedChangesGuard({
    isDirty: loaded && hasChanges,
    isSaving: saving || uploading,
    saveChanges: () => save(undefined, false),
    discardChanges: () => { setForm(savedForm); setError(''); setNotice(''); },
  });

  async function save(event?: FormEvent<HTMLFormElement>, navigateAfterSave = true): Promise<boolean> {
    event?.preventDefault();
    if (saving || uploading) return false;
    if (missingRequired) {
      setError('Please complete the required organization details.');
      return false;
    }
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const response = await fetch('/api/organizer/organization', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, logo_url: form.logo_url || null, website: form.website || null, facebook_url: form.facebook_url || null,
          state_province: form.state_province || null, contact_phone_extension: form.contact_phone_extension || null }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? 'Organization details could not be saved.');
      setSavedForm(form);
      setNotice('Organization details saved.');
      if (navigateAfterSave && body.setupComplete === true && new URLSearchParams(window.location.search).get('setup') === 'required') {
        router.replace('/organizer/dashboard');
        router.refresh();
      }
      return true;
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Organization details could not be saved.');
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function uploadLogo(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    if (!['image/gif', 'image/jpeg', 'image/png'].includes(file.type)) {
      setError('Choose a GIF, JPG, or PNG image.');
      input.value = '';
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Logo must be 5 MB or smaller.');
      input.value = '';
      return;
    }
    setUploading(true);
    setError('');
    setNotice('');
    try {
      const data = new FormData();
      data.append('file', file);
      const response = await fetch('/api/organizer/organization/logo', { method: 'POST', body: data });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? 'Logo upload failed.');
      const nextLogoUrl = body.logo_url as string;
      setForm(current => ({ ...current, logo_url: nextLogoUrl }));
      setSavedForm(currentSaved => ({ ...currentSaved, logo_url: nextLogoUrl }));
      setNotice('Logo uploaded.');
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : 'Logo upload failed.');
    } finally {
      input.value = '';
      setUploading(false);
    }
  }

  return (
    <main className="w-full bg-[#f4f4f8] px-4 pb-24 pt-5 sm:px-6">
      {notice && <ToastFeedback message={String(notice)} tone="success"><p role="status" className="mx-auto mb-4 max-w-[576px] rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-800">{notice}</p></ToastFeedback>}
      {loading ? <div aria-label="Loading organization details" className="mx-auto max-w-[576px] space-y-3"><div className="h-8 w-56 animate-pulse rounded bg-slate-200"/><div className="h-[620px] animate-pulse rounded-lg bg-white"/></div> : !loaded ? (
        <div role="alert" className="mx-auto flex max-w-[576px] flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-5 text-sm text-red-800"><span>{error || 'Organization details could not be loaded.'}</span><button type="button" onClick={() => void load()} className="rounded-md border border-red-300 bg-white px-4 py-2 font-bold">Try again</button></div>
      ) : (
        <form onSubmit={(event) => { void save(event); }}>
          <div className="mx-auto max-w-[576px] space-y-4">
            <h1 className="text-[22px] font-semibold leading-8 text-slate-950">Organization details</h1>
            {error && <ToastFeedback message={String(error)} tone="error"><p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p></ToastFeedback>}
            <section className="rounded-lg border border-slate-300 bg-white p-4 shadow-sm sm:p-5">
              <div className="space-y-4">
                <div>
                  <span className="block text-sm font-medium text-slate-900">Organization logo</span>
                  <p className="text-[11px] text-slate-600">Accepted file types: .gif, .jpg, .jpeg, .png</p>
                  <div className="mt-2 overflow-hidden rounded-md border border-slate-200">
                    <div className="grid h-[140px] place-items-center bg-[#f2f2f6] p-3">
                      {form.logo_url ? <div className="relative h-[104px] w-[104px] overflow-hidden rounded-md bg-white"><Image src={form.logo_url} alt="Organization logo preview" fill sizes="104px" unoptimized className="object-contain p-1" /></div> : <div className="grid h-[104px] w-[104px] place-items-center rounded-md border border-dashed border-slate-300 bg-white text-center text-xs text-slate-400">No logo uploaded</div>}
                    </div>
                    <div className="flex min-h-12 items-center gap-2 border-t border-slate-200 px-4 py-2">
                      <label className="inline-flex h-8 cursor-pointer items-center rounded border border-slate-300 bg-white px-3 text-xs font-medium text-slate-800 hover:bg-slate-50 focus-within:ring-2 focus-within:ring-orange-100">
                        {uploading ? 'Uploading…' : form.logo_url ? 'Change image' : 'Upload image'}
                        <input type="file" accept=".gif,.jpg,.jpeg,.png,image/gif,image/jpeg,image/png" onChange={uploadLogo} disabled={uploading} className="sr-only" />
                      </label>
                      {form.logo_url && <button type="button" disabled={saving || uploading} onClick={() => set('logo_url', '')} className="inline-flex h-8 items-center gap-1.5 px-2 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"><Trash2 size={13} aria-hidden="true" /> Delete image</button>}
                    </div>
                  </div>
                </div>
                <label className={labelClass}>Organization name <span className="text-red-700">*</span>
                  <input required maxLength={160} value={form.name} onChange={e => set('name', e.target.value)} className={`${controlClass} max-w-[275px]`} autoComplete="organization" />
                </label>
                <label className={labelClass}>Organization currency <span className="text-red-700">*</span>
                  <span className="mt-0.5 block text-[10px] font-normal leading-4 text-slate-600">Currency can only be set once, and must match the event currencies you intend to import into the organization.</span>
                  <input disabled value={summary?.currency ?? 'PHP'} className={`${controlClass} max-w-[160px] bg-slate-200 text-slate-500`} />
                </label>
                <label className={labelClass}>Organization url
                  <input type="url" value={form.website} onChange={e => set('website', e.target.value)} className={controlClass} autoComplete="url" />
                </label>
                <label className="flex cursor-pointer items-start gap-2 text-xs leading-5 text-slate-800">
                  <input type="checkbox" checked={form.is_nonprofit} onChange={e => set('is_nonprofit', e.target.checked)} className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-orange-600" />
                  <span><span className="font-semibold">Non-profit/Fundraising Organization:</span> I am a non-profit that fundraises through event partnerships</span>
                </label>

                <div className="pt-1">
                  <h2 className="mb-3 text-base font-medium text-slate-900">Address</h2>
                  <div className="space-y-3">
                    <label className={labelClass}>Address <span className="text-red-700">*</span>
                      <span className="mt-0.5 block text-[10px] font-normal text-slate-600">Enter the address or name of the location</span>
                      <input required maxLength={1000} value={form.address} onChange={e => set('address', e.target.value)} className={`${controlClass} max-w-[275px]`} autoComplete="street-address" />
                    </label>
                    <div className="grid max-w-[390px] grid-cols-2 gap-2">
                      <label className={labelClass}>Country <span className="text-red-700">*</span>
                        <select required value={form.country_code} onChange={e => { set('country_code', e.target.value); if (e.target.value !== 'PH') set('state_province', ''); }} className={controlClass} autoComplete="country"><option value="">Select country</option>{ORGANIZATION_COUNTRY_CODES.map(code => <option key={code} value={code}>{countryLabel(code)}</option>)}</select>
                      </label>
                      <label className={labelClass}>State / province
                        {form.country_code === 'PH' ? <select value={form.state_province} onChange={e => set('state_province', e.target.value)} className={controlClass}><option value="">Select region</option>{PH_REGIONS.map(region => <option key={region}>{region}</option>)}</select> : <input value={form.state_province} onChange={e => set('state_province', e.target.value)} className={controlClass} autoComplete="address-level1" />}
                      </label>
                      <label className={labelClass}>City <span className="text-red-700">*</span>
                        <input required maxLength={120} value={form.city} onChange={e => set('city', e.target.value)} className={controlClass} autoComplete="address-level2" />
                      </label>
                      <label className={labelClass}>ZIP code <span className="text-red-700">*</span>
                        <input required maxLength={32} value={form.postal_code} onChange={e => set('postal_code', e.target.value)} className={controlClass} autoComplete="postal-code" />
                      </label>
                    </div>
                    <label className={`${labelClass} max-w-[275px]`}>Select time zone <span className="text-red-700">*</span>
                      <span className="mt-0.5 block text-[10px] font-normal leading-4 text-slate-600">The time zone selected will determine the time zone of all date and timestamps throughout your organization, excluding graphs and dashboards.</span>
                      <select required value={form.timezone} onChange={e => set('timezone', e.target.value)} className={controlClass}>{!ORGANIZATION_TIMEZONES.includes(form.timezone as typeof ORGANIZATION_TIMEZONES[number]) && form.timezone && <option value={form.timezone}>{form.timezone}</option>}{ORGANIZATION_TIMEZONES.map(zone => <option key={zone} value={zone}>{zone}{zone === 'Asia/Manila' ? ' (UTC+8)' : ''}</option>)}</select>
                    </label>
                  </div>
                </div>

                <div className="pt-1">
                  <h2 className="mb-1 text-base font-medium text-slate-900">Organization point of contact</h2>
                  <p className="mb-3 text-[10px] leading-4 text-slate-600">Please provide your organization&apos;s main contact information for feature updates, important announcements, and to meet Know Your Client (KYC) requirements.</p>
                  <div className="space-y-3">
                    <label className={`${labelClass} max-w-[275px]`}>Full name <span className="text-red-700">*</span><input required maxLength={160} value={form.contact_person} onChange={e => set('contact_person', e.target.value)} className={controlClass} autoComplete="name" /></label>
                    <div className="grid max-w-[390px] grid-cols-[1fr_112px] gap-2">
                      <label className={labelClass}>Phone number <span className="text-red-700">*</span><input type="tel" required maxLength={50} value={form.contact_phone} onChange={e => set('contact_phone', e.target.value)} className={controlClass} autoComplete="tel" /></label>
                      <label className={labelClass}>Ext<input value={form.contact_phone_extension} onChange={e => set('contact_phone_extension', e.target.value)} className={controlClass} maxLength={12} inputMode="numeric" /></label>
                    </div>
                    <label className={`${labelClass} max-w-[275px]`}>Email <span className="text-red-700">*</span><input type="email" required maxLength={320} value={form.contact_email} onChange={e => set('contact_email', e.target.value)} className={controlClass} autoComplete="email" /></label>
                  </div>
                </div>
              </div>
            </section>
          </div>
          <div className="fixed bottom-0 left-0 right-0 z-20 flex min-h-[58px] flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-white/95 px-4 py-2 backdrop-blur sm:px-6 lg:left-64">
            <p className="text-xs text-slate-600">{hasChanges ? 'Unsaved changes' : 'All changes saved'} <span className="ml-1 text-orange-600">* Required fields</span></p>
            <div className="ml-auto flex items-center gap-2">
              <button type="button" onClick={() => { setForm(savedForm); setError(''); setNotice(''); }} disabled={!hasChanges || saving || uploading} className="h-9 rounded-md border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50">Cancel</button>
              <button type="submit" disabled={saving || uploading || missingRequired || !hasChanges} className="h-9 rounded-md bg-orange-600 px-4 text-sm font-semibold text-white hover:bg-orange-700 disabled:cursor-not-allowed disabled:opacity-50">{saving ? 'Saving…' : 'Save'}</button>
            </div>
          </div>
        </form>
      )}
    {unsavedGuard.dialog}
    </main>
  );
}
