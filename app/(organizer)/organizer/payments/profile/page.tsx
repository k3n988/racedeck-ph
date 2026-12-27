'use client';

import Image from 'next/image';
import { createPortal } from 'react-dom';
import type { FormEvent } from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Banknote, Building2, CircleAlert, Eye, EyeOff, LockKeyhole, MoreHorizontal, Plus, RefreshCw } from 'lucide-react';
import { ORGANIZATION_COUNTRY_CODES } from '@/lib/organization/countries';
import { useRegistrationsHeader } from '@/components/organizer/registrations-header-context';
import { useUnsavedChangesGuard } from '@/hooks/use-unsaved-changes-guard';

type Profile = {
  id: string; profile_name: string; currency: string; account_holder_name: string; notification_email: string;
  contact_phone: string; address_line1: string; address_line2: string | null; postal_code: string; country_code: string;
  city: string; state_province: string; payment_method: 'direct_deposit'; payout_frequency: 'weekly'; swift_bic: string;
  bank_account_number_last4: string; bank_name: string; bank_address: string; created_at: string;
};
type Form = Omit<Profile, 'id' | 'created_at' | 'bank_account_number_last4' | 'payment_method' | 'payout_frequency'> & { bank_account_number: string };
type OrganizationDisplay = { name: string; logo_url: string };

const blankForm: Form = { profile_name: '', currency: 'PHP', account_holder_name: '', notification_email: '', contact_phone: '', address_line1: '', address_line2: '', postal_code: '', country_code: 'PH', city: '', state_province: '', swift_bic: '', bank_account_number: '', bank_name: '', bank_address: '' };
const regions = ['Bangsamoro', 'Bicol Region', 'Cagayan Valley', 'Calabarzon', 'Caraga', 'Central Luzon', 'Central Visayas', 'Cordillera Administrative Region', 'Davao Region', 'Eastern Visayas', 'Ilocos Region', 'National Capital Region', 'Northern Mindanao', 'Soccsksargen', 'Southwestern Tagalog Region', 'Western Visayas', 'Zamboanga Peninsula'];
const countryNames = new Intl.DisplayNames(['en'], { type: 'region' });
const commonCountries = ['PH', 'US', 'CA', 'AU', 'NZ', 'JP', 'ID', 'VN', 'TH', 'MY'];
const countryOptions = Array.from(new Set([...commonCountries, ...ORGANIZATION_COUNTRY_CODES]))
  .map((code) => ({ code, name: code === 'XK' ? 'Kosovo' : countryNames.of(code) ?? code }))
  .sort((a, b) => commonCountries.includes(a.code) && commonCountries.includes(b.code)
    ? commonCountries.indexOf(a.code) - commonCountries.indexOf(b.code)
    : commonCountries.includes(a.code) ? -1 : commonCountries.includes(b.code) ? 1 : a.name.localeCompare(b.name));
const currencies = [['PHP', 'PHP — Philippine peso'], ['USD', 'USD — US dollar'], ['CAD', 'CAD — Canadian dollar'], ['AUD', 'AUD — Australian dollar'], ['NZD', 'NZD — New Zealand dollar'], ['JPY', 'JPY — Japanese yen'], ['IDR', 'IDR — Indonesian rupiah'], ['VND', 'VND — Vietnamese đồng'], ['THB', 'THB — Thai baht'], ['MYR', 'MYR — Malaysian ringgit'], ['SGD', 'SGD — Singapore dollar'], ['HKD', 'HKD — Hong Kong dollar'], ['EUR', 'EUR — Euro'], ['GBP', 'GBP — British pound']];
const inputClass = 'mt-1.5 block h-9 w-full rounded-md border border-slate-400 bg-white px-2.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-orange-500 focus:ring-2 focus:ring-orange-100 disabled:bg-slate-200 disabled:text-slate-500';
const labelClass = 'block text-sm font-semibold text-slate-800';
const countryFlag = (code: string) => code.toUpperCase().replace(/[A-Z]/g, (character) => String.fromCodePoint(character.charCodeAt(0) + 127397));
function CurrencyFlag({ countryCode }: { countryCode: string }) {
  if (countryCode.toUpperCase() === 'PH') return <svg role="img" aria-label="Philippines flag" viewBox="0 0 36 24" className="h-5 w-7 overflow-hidden rounded-[2px] shadow-sm"><rect width="36" height="12" fill="#0038A8"/><rect y="12" width="36" height="12" fill="#CE1126"/><path d="M0 0 18 12 0 24Z" fill="#fff"/><circle cx="5.5" cy="12" r="2.4" fill="#FCD116"/><path d="m5.5 8.7.45 2.4 2.05-1.35-1.6 1.9 2.35.55-2.4.25 1.05 2.15-1.8-1.6-.75 2.3-.1-2.4-2.1 1.2 1.45-1.9-2.3-.7 2.4-.1-1.2-2.05 1.9 1.55Z" fill="#FCD116"/><circle cx="1.5" cy="3" r=".8" fill="#FCD116"/><circle cx="15" cy="12" r=".8" fill="#FCD116"/><circle cx="1.5" cy="21" r=".8" fill="#FCD116"/></svg>;
  return <span aria-hidden="true" className="text-lg leading-none">{countryFlag(countryCode)}</span>;
}
const currencyCountries: Record<string, string> = { PHP: 'PH', USD: 'US', CAD: 'CA', AUD: 'AU', NZD: 'NZ', JPY: 'JP', IDR: 'ID', VND: 'VN', THB: 'TH', MYR: 'MY', SGD: 'SG', HKD: 'HK', EUR: 'EU', GBP: 'GB' };

export default function PaymentProfilePage() {
  const { setHeaderAction } = useRegistrationsHeader();
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [organization, setOrganization] = useState<OrganizationDisplay>({ name: 'Organization', logo_url: '' });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<Form>(blankForm);
  const [initialForm, setInitialForm] = useState<Form>(blankForm);
  const [showAccountNumber, setShowAccountNumber] = useState(false);
  const [savedLast4, setSavedLast4] = useState('');
  const [openMenuProfile, setOpenMenuProfile] = useState<Profile | null>(null);
  const [menuPosition, setMenuPosition] = useState<{ top: number; left: number } | null>(null);
  const menuTriggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const formRef = useRef<HTMLFormElement | null>(null);

  const updateMenuPosition = useCallback(() => {
    const trigger = menuTriggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const menuHeight = 42;
    const menuWidth = 144;
    const gap = 6;
    const below = window.innerHeight - rect.bottom;
    const top = below < menuHeight + gap && rect.top >= menuHeight + gap
      ? rect.top - menuHeight - gap
      : Math.min(rect.bottom + gap, window.innerHeight - menuHeight - 8);
    setMenuPosition({
      top: Math.max(8, top),
      left: Math.max(8, Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 8)),
    });
  }, []);

  useEffect(() => {
    if (!openMenuProfile) return;
    updateMenuPosition();
    const closeOnOutsideClick = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!menuRef.current?.contains(target) && !menuTriggerRef.current?.contains(target)) setOpenMenuProfile(null);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpenMenuProfile(null);
        menuTriggerRef.current?.focus();
      }
    };
    window.addEventListener('resize', updateMenuPosition);
    window.addEventListener('scroll', updateMenuPosition, true);
    document.addEventListener('pointerdown', closeOnOutsideClick);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      window.removeEventListener('resize', updateMenuPosition);
      window.removeEventListener('scroll', updateMenuPosition, true);
      document.removeEventListener('pointerdown', closeOnOutsideClick);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [openMenuProfile, updateMenuPosition]);

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true); setError('');
    try {
      const response = await fetch('/api/organizer/payment-profiles', { cache: 'no-store', signal });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error || 'Payment profiles could not be loaded.');
      setProfiles(body.profiles ?? []);
    } catch (cause) {
      if (cause instanceof Error && cause.name === 'AbortError') return;
      setError(cause instanceof Error ? cause.message : 'Payment profiles could not be loaded.');
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { const controller = new AbortController(); void load(controller.signal); return () => controller.abort(); }, [load]);
  useEffect(() => {
    const controller = new AbortController();
    void fetch('/api/organizer/organization', { cache: 'no-store', signal: controller.signal }).then(async (response) => {
      if (!response.ok) return;
      const body = await response.json();
      setOrganization({ name: typeof body.name === 'string' ? body.name : 'Organization', logo_url: typeof body.logo_url === 'string' ? body.logo_url : '' });
    }).catch(() => undefined);
    return () => controller.abort();
  }, []);
  useEffect(() => {
    if (!notice) return;
    const timeout = window.setTimeout(() => setNotice(''), 4500);
    return () => window.clearTimeout(timeout);
  }, [notice]);
  const setValue = <K extends keyof Form>(key: K, value: Form[K]) => setForm((current) => ({ ...current, [key]: value }));
  const hasChanges = Object.entries(form).some(([key, value]) => value !== initialForm[key as keyof Form]);

  const unsavedGuard = useUnsavedChangesGuard({
    isDirty: formOpen && hasChanges,
    isSaving: busy,
    hideStayAction: true,
    saveChanges: async () => {
      if (!formRef.current?.reportValidity()) return false;
      return submit(undefined, false);
    },
    discardChanges: () => {
      setForm(initialForm); setError(''); setNotice(''); setShowAccountNumber(false);
    },
  });

  const newProfile = useCallback(() => {
    setEditingId(null); setForm(blankForm); setInitialForm(blankForm); setSavedLast4(''); setShowAccountNumber(false); setError(''); setNotice(''); setFormOpen(true);
  }, []);

  useEffect(() => {
    if (formOpen) {
      setHeaderAction(null);
      return;
    }
    setHeaderAction(<button type="button" onClick={newProfile} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#0b2b5b] px-4 text-sm font-bold text-white shadow-sm hover:bg-[#123b78] focus:outline-none focus:ring-4 focus:ring-orange-100"><Plus size={16} aria-hidden="true" /> Create payment profile</button>);
    return () => setHeaderAction(null);
  }, [formOpen, newProfile, setHeaderAction]);

  function editProfile(profile: Profile) {
    setEditingId(profile.id);
    const draft: Form = { profile_name: profile.profile_name, currency: profile.currency, account_holder_name: profile.account_holder_name, notification_email: profile.notification_email, contact_phone: profile.contact_phone, address_line1: profile.address_line1, address_line2: profile.address_line2 ?? '', postal_code: profile.postal_code, country_code: profile.country_code, city: profile.city, state_province: profile.state_province, swift_bic: profile.swift_bic, bank_account_number: '', bank_name: profile.bank_name, bank_address: profile.bank_address };
    setForm(draft); setInitialForm(draft);
    setSavedLast4(profile.bank_account_number_last4); setShowAccountNumber(false); setError(''); setNotice(''); setFormOpen(true);
  }

  function backToProfiles() {
    if (busy) return;
    unsavedGuard.requestNavigation(closeProfileForm);
  }

  function closeProfileForm() {
    if (busy) return;
    setFormOpen(false); setForm(blankForm); setInitialForm(blankForm); setEditingId(null); setSavedLast4(''); setError('');
  }

  async function submit(event?: FormEvent<HTMLFormElement>, saveAndExitOverride?: boolean): Promise<boolean> {
    event?.preventDefault(); if (busy) return false;
    const submitter = event ? (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null : null;
    const saveAndExit = saveAndExitOverride ?? (submitter?.value !== 'save');
    setBusy(true); setError(''); setNotice('');
    try {
      const response = await fetch(editingId ? `/api/organizer/payment-profiles/${editingId}` : '/api/organizer/payment-profiles', {
        method: editingId ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...form, bank_account_number: form.bank_account_number.trim() }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) { setError(body.error || 'Payment profile could not be saved. Review the details and try again.'); return false; }
      const profileId = editingId ?? (typeof body.id === 'string' ? body.id : null);
      const accountNumber = form.bank_account_number.trim().replace(/[ -]/g, '').toUpperCase();
      const savedLast4Next = accountNumber ? accountNumber.slice(-4) : savedLast4;
      const savedForm = { ...form, bank_account_number: '' };
      await load();
      if (saveAndExit) {
        setFormOpen(false); setForm(blankForm); setInitialForm(blankForm); setEditingId(null); setSavedLast4('');
      } else {
        setForm(savedForm); setInitialForm(savedForm); setEditingId(profileId); setSavedLast4(savedLast4Next); setShowAccountNumber(false);
      }
      setNotice(editingId ? 'Payment profile updated.' : 'Payment profile saved.');
      return true;
    } catch { setError('Payment profile could not be saved. Check your connection and try again.'); return false; }
    finally { setBusy(false); }
  }

  return <main className={`w-full space-y-6 p-4 pb-28 sm:p-6 sm:pb-28 lg:p-8 lg:pb-28 ${formOpen ? 'bg-[#f4f4f8]' : ''}`}>
    {notice && <div role="status" aria-live="polite" className="pointer-events-none fixed right-4 top-20 z-50 w-[min(460px,calc(100vw-2rem))] rounded-xl border border-emerald-200 bg-emerald-50 px-5 py-4 text-sm font-semibold text-emerald-800 shadow-lg sm:right-6">{notice}</div>}
    {!formOpen ? <>
      {error && <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"><span>{error}</span><button type="button" onClick={() => void load()} className="font-bold underline underline-offset-2">Try again</button></div>}
      <section aria-label="Saved payment profiles" className="mx-auto max-w-6xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        {loading ? <div aria-label="Loading profiles" className="space-y-3 p-5">{[0, 1].map((item) => <div key={item} className="h-12 animate-pulse rounded-lg bg-slate-100" />)}</div> : profiles.length === 0 ? <div className="px-6 py-16 text-center"><span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-orange-50 text-orange-600"><Banknote size={25} aria-hidden="true" /></span><h2 className="mt-4 font-bold text-[#0b2348]">No payment profiles yet</h2><p className="mx-auto mt-1 max-w-md text-sm leading-6 text-slate-500">Create a profile to securely save your organization’s bank and contact details for future transactions.</p><button type="button" onClick={newProfile} className="mt-5 inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#0b2b5b] px-4 text-sm font-bold text-white hover:bg-[#123b78]"><Plus size={15} aria-hidden="true" /> Create payment profile</button></div> : <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm"><thead className="border-b border-slate-200 bg-slate-50 text-xs font-bold uppercase tracking-wide text-slate-500"><tr><th scope="col" className="px-5 py-3.5">Profile name</th><th scope="col" className="px-5 py-3.5">Type</th><th scope="col" className="px-5 py-3.5 text-center">Currency</th><th scope="col" className="px-5 py-3.5">Status</th><th scope="col" className="px-5 py-3.5 text-right">Actions</th></tr></thead><tbody className="divide-y divide-slate-100">{profiles.map((profile) => <tr key={profile.id} className="hover:bg-slate-50/70"><td className="px-5 py-4"><p className="font-bold text-[#0b2348]">{profile.profile_name}</p><p className="mt-1 text-xs text-slate-500">{profile.account_holder_name} · {profile.bank_name} · Account ending {profile.bank_account_number_last4}</p></td><td className="px-5 py-4 text-slate-700">Direct deposit</td><td className="px-5 py-4 text-center"><span className="inline-flex items-center justify-center gap-2"><CurrencyFlag countryCode={currencyCountries[profile.currency] ?? profile.country_code} /><span>{profile.currency}</span></span></td><td className="px-5 py-4"><span className="inline-flex rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-800">Saved</span></td><td className="px-5 py-4 text-right"><button ref={openMenuProfile?.id === profile.id ? menuTriggerRef : undefined} type="button" aria-label={`Actions for ${profile.profile_name}`} aria-haspopup="menu" aria-expanded={openMenuProfile?.id === profile.id} onClick={(event) => { if (openMenuProfile?.id === profile.id) { setOpenMenuProfile(null); return; } menuTriggerRef.current = event.currentTarget; setOpenMenuProfile(profile); }} className="grid h-9 w-9 place-items-center rounded-lg border border-slate-300 bg-white text-slate-600 hover:border-orange-300 hover:bg-orange-50 focus:outline-none focus:ring-2 focus:ring-orange-200"><MoreHorizontal size={18} aria-hidden="true" /></button></td></tr>)}</tbody></table></div>}
      </section>
      {openMenuProfile && menuPosition && typeof document !== 'undefined' && createPortal(<div ref={menuRef} role="menu" aria-label={`Actions for ${openMenuProfile.profile_name}`} style={{ top: menuPosition.top, left: menuPosition.left, width: 144 }} className="fixed z-[100] overflow-hidden rounded-lg border border-slate-200 bg-white py-1 text-left shadow-xl"><button role="menuitem" type="button" onClick={() => { const profile = openMenuProfile; setOpenMenuProfile(null); editProfile(profile); }} className="block w-full px-3 py-2 text-left text-sm font-medium text-slate-700 hover:bg-slate-50 focus:bg-slate-50 focus:outline-none">Edit profile</button></div>, document.body)}
      <p className="mx-auto flex max-w-6xl items-start gap-2 text-xs leading-5 text-slate-500"><LockKeyhole size={15} aria-hidden="true" className="mt-0.5 shrink-0" /> Only the organization owner can view or edit payment profiles. Bank account numbers are encrypted before storage.</p>
    </> : <>
      <div className="mx-auto w-full max-w-[576px] space-y-4">
        <header>
          <h2 className="text-[22px] font-semibold leading-8 text-slate-950">{editingId ? 'Edit payment profile' : 'Create payment profile'}</h2>
        </header>
        {error && <div role="alert" className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800"><CircleAlert size={17} aria-hidden="true" className="mt-0.5 shrink-0" /><span>{error}</span></div>}
        <form ref={formRef} onSubmit={(event) => { void submit(event); }}>
          <section className="rounded-lg border border-slate-300 bg-white p-4 shadow-sm sm:p-5">
            <div className="flex items-start gap-4">
              {organization.logo_url ? <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-md border border-slate-200 bg-white"><Image src={organization.logo_url} alt="" fill sizes="56px" unoptimized className="object-contain p-1" /></div> : <span className="grid h-14 w-14 shrink-0 place-items-center rounded-md bg-orange-50 text-orange-600"><Building2 size={24} aria-hidden="true" /></span>}
              <div className="min-w-0">
                <h3 className="text-base font-medium leading-6 text-slate-950">{organization.name} payment profile details</h3>
                <p className="mt-0.5 text-xs leading-5 text-slate-600">Enter your payment information below. This profile can be used for future transactions related to your organization.</p>
              </div>
            </div>

            <div className="mt-5 space-y-4">
              <label className={labelClass}>Profile name <span className="text-red-700">*</span>
                <span className="mt-0.5 block text-xs font-normal text-slate-600">E.g., &quot;Casey&apos;s PHP Profile&quot;</span>
                <input required minLength={2} maxLength={100} value={form.profile_name} onChange={(event) => setValue('profile_name', event.target.value)} placeholder={`${organization.name} - Payment Profile`} className={inputClass} />
              </label>
              <label className={labelClass}>Currency <span className="text-red-700">*</span>
                <select required value={form.currency} onChange={(event) => setValue('currency', event.target.value)} className={inputClass}>{currencies.map(([code, label]) => <option key={code} value={code}>{label}</option>)}</select>
              </label>

              <div className="pt-1">
                <h3 className="mb-3 text-base font-medium text-slate-950">Payment information</h3>
                <div className="space-y-4">
                  <label className={labelClass}>Person or company name <span className="text-red-700">*</span><input required maxLength={200} autoComplete="name" value={form.account_holder_name} onChange={(event) => setValue('account_holder_name', event.target.value)} placeholder="Name on the bank account" className={inputClass} /></label>
                  <label className={labelClass}>Email address for statement notifications <span className="text-red-700">*</span><input required type="email" maxLength={320} autoComplete="email" value={form.notification_email} onChange={(event) => setValue('notification_email', event.target.value)} placeholder="name@example.com" className={inputClass} /></label>
                  <label className={labelClass}>Contact telephone number <span className="text-red-700">*</span><input required type="tel" maxLength={50} autoComplete="tel" value={form.contact_phone} onChange={(event) => setValue('contact_phone', event.target.value)} placeholder="+63 912 345 6789" className={inputClass} /></label>
                  <label className={labelClass}>Address line 1 <span className="text-red-700">*</span><input required maxLength={240} autoComplete="address-line1" value={form.address_line1} onChange={(event) => setValue('address_line1', event.target.value)} placeholder="Street address" className={inputClass} /></label>
                  <label className={labelClass}>Address line 2 <span className="font-normal text-slate-500">(optional)</span><input maxLength={240} autoComplete="address-line2" value={form.address_line2 ?? ''} onChange={(event) => setValue('address_line2', event.target.value)} placeholder="Unit, floor, building" className={inputClass} /></label>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <label className={labelClass}>Country <span className="text-red-700">*</span><select required autoComplete="country" value={form.country_code} onChange={(event) => { setValue('country_code', event.target.value); setValue('state_province', ''); }} className={inputClass}>{countryOptions.map((country) => <option key={country.code} value={country.code}>{country.name}</option>)}</select></label>
                    <label className={labelClass}>State/province <span className="text-red-700">*</span>{form.country_code === 'PH' ? <select required value={form.state_province} onChange={(event) => setValue('state_province', event.target.value)} className={inputClass}><option value="">Select a region</option>{regions.map((region) => <option key={region} value={region}>{region}</option>)}</select> : <input required maxLength={120} autoComplete="address-level1" value={form.state_province} onChange={(event) => setValue('state_province', event.target.value)} placeholder="State or province" className={inputClass} />}</label>
                    <label className={labelClass}>City <span className="text-red-700">*</span><input required maxLength={120} autoComplete="address-level2" value={form.city} onChange={(event) => setValue('city', event.target.value)} placeholder="City" className={inputClass} /></label>
                    <label className={labelClass}>ZIP code <span className="text-red-700">*</span><input required maxLength={32} autoComplete="postal-code" value={form.postal_code} onChange={(event) => setValue('postal_code', event.target.value)} placeholder="Postal code" className={inputClass} /></label>
                  </div>
                </div>
              </div>

              <div className="border-t border-slate-200 pt-5">
                <h3 className="mb-3 text-base font-medium text-slate-950">Bank details</h3>
                <div className="space-y-4">
                  <label className={labelClass}>SWIFT ID <span className="text-red-700">*</span><input required minLength={8} maxLength={11} autoCapitalize="characters" value={form.swift_bic} onChange={(event) => setValue('swift_bic', event.target.value.toUpperCase())} placeholder="e.g., ABCDPHMM" className={inputClass} /><span className="mt-1 block text-xs font-normal text-slate-600">8 or 11 characters, provided by your bank.</span></label>
                  <div><label htmlFor="bank_account_number" className={labelClass}>Bank account number <span className="text-red-700">*</span></label><span className="relative mt-1.5 block"><input id="bank_account_number" required={!editingId} minLength={4} maxLength={34} autoComplete="off" type={showAccountNumber ? 'text' : 'password'} value={form.bank_account_number} onChange={(event) => setValue('bank_account_number', event.target.value)} placeholder={editingId ? `Saved account ending in ${savedLast4}; enter to replace` : 'Enter bank account number'} className={`${inputClass} mt-0 pr-12`} /><button type="button" onClick={() => setShowAccountNumber((visible) => !visible)} aria-label={showAccountNumber ? 'Hide bank account number' : 'Show bank account number'} className="absolute right-2 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-lg text-slate-500 hover:bg-slate-100">{showAccountNumber ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}</button></span><span className="mt-1 block text-xs font-normal text-slate-600">{editingId ? 'Leave blank to keep the saved account number.' : 'Encrypted before it is saved.'}</span></div>
                  <label className={labelClass}>Bank name <span className="text-red-700">*</span><input required maxLength={160} value={form.bank_name} onChange={(event) => setValue('bank_name', event.target.value)} placeholder="Bank name" className={inputClass} /></label>
                  <label className={labelClass}>Bank address <span className="text-red-700">*</span><textarea required maxLength={500} rows={3} value={form.bank_address} onChange={(event) => setValue('bank_address', event.target.value)} placeholder="Branch address" className={`${inputClass} min-h-24 resize-y py-3`} /></label>
                </div>
              </div>
            </div>
          </section>
          <div className="fixed bottom-0 left-0 right-0 z-20 flex min-h-[58px] flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-white/95 px-4 py-2 backdrop-blur sm:px-6 lg:left-64">
            <p className="text-xs text-slate-600">{hasChanges ? 'Unsaved changes' : 'All changes saved'} <span className="ml-1 text-orange-600">* Required fields</span></p>
            <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
              <button type="button" disabled={busy} onClick={backToProfiles} className="h-9 rounded-md border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50">Back</button>
              <button type="button" disabled={busy || !hasChanges} onClick={() => { setForm(initialForm); setError(''); setNotice(''); setShowAccountNumber(false); }} className="h-9 rounded-md border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50">Cancel</button>
              <button type="submit" name="save_mode" value="save" disabled={busy || !hasChanges} className="h-9 rounded-md border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-wait disabled:opacity-60">{busy ? <><RefreshCw size={14} className="mr-1 inline animate-spin" aria-hidden="true" /> Saving…</> : 'Save'}</button>
              <button type="submit" name="save_mode" value="save_exit" disabled={busy || !hasChanges} className="h-9 rounded-md bg-orange-600 px-4 text-sm font-semibold text-white hover:bg-orange-700 disabled:cursor-wait disabled:opacity-60">{busy ? 'Saving…' : 'Save & exit'}</button>
            </div>
          </div>
        </form>
      </div>
    </>}
    {unsavedGuard.dialog}
  </main>;
}
