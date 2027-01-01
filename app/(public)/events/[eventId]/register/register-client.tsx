"use client";

import Link from "next/link";
import Image from "next/image";
import { Fragment, useEffect, useRef, useState } from "react";
import { CalendarDays, Check, ChevronRight, Clock3, MapPin, Pencil, PhoneCall, ShoppingCart, Users, Zap } from "lucide-react";
import { EMERGENCY_CONTACT_RELATIONSHIPS } from "@/lib/registrations/emergency-contact";
import { parseVariantOptions } from "@/lib/events/variant-options";
import { readRaceKitDeliveryRates, type RaceKitDeliveryRate } from "@/lib/events/race-kit-delivery";
import { getPublicRegistrationInfo } from "@/lib/public/registration-info-cache";
import { EventBanner, resolveAppearanceBackground, resolveAppearanceForeground } from "@/components/public/event-banner";
import { eventAccentCssVariables, resolveEventAccent, type EventTheme } from "@/lib/public/event-theme";
import type { CheckoutPaymentMethod } from "@/lib/payments/gateway.interface";
import { calculatePaymentFeeQuote, type HostedPaymentMethod, type PaymentFeeConfig } from "@/lib/payments/fee-calculation.service";
import type { PublicRegistrationEventShell } from '@/lib/public/events';

type Option = {
  id: string;
  label: string;
  value: string;
  display_order: number;
};
type Field = {
  id: string;
  label: string;
  description?: string;
  field_type:
    "short_text" | "long_text" | "dropdown" | "radio" | "checkbox" | "yes_no" | "multi_select" | "file_upload";
  section_key: "additional" | "health";
  is_required: boolean;
  event_registration_field_options: Option[];
};
type Category = {
  id: string;
  name: string;
  category_group_name: string | null;
  distance_km: number | null;
  registration_fee: number;
  regular_registration_fee: number;
  early_bird_fee: number | null;
  early_bird_deadline: string | null;
  registration_opens_at: string | null;
  registration_closes_at: string | null;
  registration_availability: string;
  availability_reason: string;
  max_slots: number | null;
  confirmed_count: number;
};
type KitItem = { id: string; item_name: string; details: unknown; is_required: boolean; is_active: boolean; display_order: number; unavailable_variants?: string[] };
type KitConfig = { id: string; category_id: string | null; name: string; race_kit_items: KitItem[] };
type MerchandiseOption = { id: string; name: string; description: string | null; unit_price: number; variants: string[]; unavailable_variants?: string[]; image_urls: string[]; display_order: number };
const PAYMENT_METHOD_OPTIONS: Array<{ id: CheckoutPaymentMethod; label: string; detail: string; badge: string }> = [
  { id: "qrph", label: "QR Ph", detail: "Scan with a participating bank or e-wallet", badge: "QR" },
  { id: "gcash", label: "GCash", detail: "Continue in the GCash app", badge: "G" },
  { id: "paymaya", label: "Maya", detail: "Continue in the Maya app", badge: "M" },
  { id: "shopeepay", label: "ShopeePay", detail: "Continue in ShopeePay", badge: "S" },
  { id: "card", label: "Debit / Credit", detail: "Pay with a debit or credit card", badge: "CARD" },
];

function PaymentBrandMark({ method, compact = false }: { method: CheckoutPaymentMethod; compact?: boolean }) {
  const frame = compact ? "h-5 w-12" : "h-8 w-12";
  if (method === "card") return <span className={`inline-flex items-center justify-center ${compact ? "gap-0.5" : "gap-1"}`}>
    <Image src="/payment-logos/visa.svg" alt="Visa" width={compact ? 22 : 30} height={compact ? 8 : 10} className={compact ? "h-2 w-[22px] object-contain" : "h-2.5 w-[30px] object-contain"} />
    <Image src="/payment-logos/mastercard.svg" alt="Mastercard" width={compact ? 10 : 13} height={compact ? 10 : 13} className={compact ? "h-2.5 w-2.5 object-contain" : "h-3 w-3 object-contain"} />
  </span>;

  const logos: Record<Exclude<CheckoutPaymentMethod, "card">, { src: string; alt: string; width: number; height: number }> = {
    qrph: { src: "/payment-logos/qrph.jpg", alt: "QR Ph", width: 42, height: 13 },
    gcash: { src: "/payment-logos/gcash.svg", alt: "GCash", width: 44, height: 14 },
    paymaya: { src: "/payment-logos/maya.svg", alt: "Maya", width: 38, height: 12 },
    shopeepay: { src: "/payment-logos/shopeepay.svg", alt: "ShopeePay", width: 44, height: 16 },
  };
  const logo = logos[method];
  return <Image
    src={logo.src}
    alt={logo.alt}
    width={logo.width}
    height={logo.height}
    className={`${frame} object-contain`}
    unoptimized={logo.src.endsWith(".svg")}
  />;
}

function feeMethodForCheckout(method: CheckoutPaymentMethod): HostedPaymentMethod {
  if (method === "paymaya") return "maya";
  if (method === "card") return "local_card";
  return method;
}

type RegistrationInfo = {
  service_fee_per_paid_participant_cents?: number;
  payment_processing_fee_passed_through?: boolean;
  payment_fee_config?: PaymentFeeConfig | null;
  available_payment_methods: CheckoutPaymentMethod[];
  payment_method_preview?: CheckoutPaymentMethod[];
  event: {
    id: string;
    name: string;
    banner_url: string | null;
    banner_position_x: number | null;
    banner_position_y: number | null;
    banner_zoom: number | null;
    appearance_settings?: unknown;
    poster_fallback: boolean;
    event_date: string;
    assembly_time: string | null;
    venue: string | null;
    address: string | null;
    organizer_name: string;
    registration_availability: string;
    registration_personal_fields: string[];
    registration_opens_at: string | null;
    registration_closes_at: string | null;
  };
  categories: Category[];
  fields: Field[];
  kits: KitConfig[];
  merchandise: MerchandiseOption[];
  waiver: {
    id: string;
    title: string;
    version: number;
    content: string | null;
  } | null;
};
export type RegistrationPreviewData = RegistrationInfo;
type RegistrantDraft = {
  id: string;
  categoryId: string;
  answers: Record<string, string>;
  kitSelections: Record<string, string>;
  merchandiseSelections: Record<string, { quantity: number; variant: string }>;
  deliveryDetails: { contactPerson: string; mobileNumber: string; locality: string; address: string; instructions: string; deliveryRateId: string };
  acceptWaiver: boolean;
  acceptHealthDataConsent: boolean;
};

function blankRegistrant(id: string): RegistrantDraft {
  return { id, categoryId: "", answers: {}, kitSelections: {}, merchandiseSelections: {}, deliveryDetails: { contactPerson: "", mobileNumber: "", locality: "", address: "", instructions: "", deliveryRateId: "" }, acceptWaiver: false, acceptHealthDataConsent: false };
}

function kitDetails(details: unknown) {
  const value = details && typeof details === "object" && !Array.isArray(details) ? details as Record<string, unknown> : {};
  return {
    description: typeof value.description === "string" ? value.description : "",
    variants: parseVariantOptions(value.variants).map((option) => option.name),
    deliveryRates: readRaceKitDeliveryRates(value.delivery_rates),
    images: [...(Array.isArray(value.product_image_urls) ? value.product_image_urls.filter((url): url is string => typeof url === "string") : []), ...(typeof value.reference_image_url === "string" ? [value.reference_image_url] : [])],
  };
}

function ProductImageCarousel({ images, label }: { images: string[]; label: string }) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [isEnlarged, setIsEnlarged] = useState(false);
  const move = (direction: -1 | 1) => setActiveIndex((current) => (current + direction + images.length) % images.length);
  useEffect(() => {
    if (!isEnlarged) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === "Escape") setIsEnlarged(false); };
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [isEnlarged]);
  if (images.length === 0) return null;

  return <div className="min-w-0">
    <div className="inline-block max-w-full" role="region" aria-roledescription="carousel" aria-label={`${label} photos`}>
      <div className="flex max-w-full items-center justify-center gap-2">
        {images.length > 1 && <button type="button" onClick={() => move(-1)} aria-label={`Previous ${label} photo`} className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-slate-100 text-xl font-bold text-slate-700 transition hover:bg-slate-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500">&larr;</button>}
      <button type="button" onClick={() => setIsEnlarged(true)} aria-label={`Enlarge ${label} photo ${activeIndex + 1} of ${images.length}`} title="Click to enlarge" className="inline-flex max-w-full cursor-zoom-in focus-visible:outline focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-orange-500">
        <Image src={images[activeIndex]} alt={`${label} photo ${activeIndex + 1} of ${images.length}`} width={440} height={300} unoptimized className="h-auto max-h-80 w-auto max-w-full object-contain" />
      </button>
        {images.length > 1 && <button type="button" onClick={() => move(1)} aria-label={`Next ${label} photo`} className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-slate-100 text-xl font-bold text-slate-700 transition hover:bg-slate-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500">&rarr;</button>}
      </div>
    </div>
    {images.length > 1 && <div className="mt-2 flex items-center justify-center gap-2" role="group" aria-label={`${label} photo pagination`}>
      {images.map((_, index) => <button key={`${label}-${index}`} type="button" onClick={() => setActiveIndex(index)} aria-label={`Show ${label} photo ${index + 1}`} aria-pressed={activeIndex === index} className={`h-2.5 w-2.5 rounded-full transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500 ${activeIndex === index ? "bg-orange-600" : "bg-slate-300 hover:bg-slate-400"}`} />)}
      <span className="sr-only" aria-live="polite">Photo {activeIndex + 1} of {images.length}</span>
    </div>}
    <p className="mt-1 text-center text-[11px] text-slate-500">Click image to enlarge</p>
    {isEnlarged && <div role="dialog" aria-modal="true" aria-label={`${label} image preview`} onClick={() => setIsEnlarged(false)} className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/85 p-4 sm:p-8">
      <button type="button" autoFocus onClick={() => setIsEnlarged(false)} aria-label="Close enlarged image" className="absolute right-4 top-4 z-10 grid h-11 w-11 place-items-center rounded-full bg-white text-2xl font-bold text-slate-900 shadow-lg hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500">×</button>
      {images.length > 1 && <button type="button" onClick={(event) => { event.stopPropagation(); move(-1); }} aria-label={`Previous ${label} photo`} className="absolute left-3 z-10 grid h-11 w-11 place-items-center rounded-full bg-white/95 text-2xl text-slate-900 shadow-lg hover:bg-white sm:left-8">‹</button>}
      <Image src={images[activeIndex]} alt={`${label} enlarged photo ${activeIndex + 1} of ${images.length}`} width={1600} height={1200} unoptimized onClick={(event) => event.stopPropagation()} className="max-h-[88vh] max-w-[92vw] cursor-zoom-out rounded-lg object-contain shadow-2xl" />
      {images.length > 1 && <button type="button" onClick={(event) => { event.stopPropagation(); move(1); }} aria-label={`Next ${label} photo`} className="absolute right-3 z-10 grid h-11 w-11 place-items-center rounded-full bg-white/95 text-2xl text-slate-900 shadow-lg hover:bg-white sm:right-8">›</button>}
      <p aria-live="polite" className="absolute bottom-3 rounded-full bg-slate-900/70 px-3 py-1 text-xs font-medium text-white">{label} · {activeIndex + 1} / {images.length}</p>
    </div>}
  </div>;
}

const peso = (amount: number) => `₱${Number(amount).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const manilaDateTime = (value: string) => new Intl.DateTimeFormat("en-PH", { timeZone: "Asia/Manila", dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
const manilaShortDate = (value: string) => new Intl.DateTimeFormat("en-PH", { timeZone: "Asia/Manila", month: "short", day: "2-digit" }).format(new Date(value));
const manilaEventDate = (value: string) => new Intl.DateTimeFormat("en-PH", { timeZone: "Asia/Manila", month: "long", day: "numeric", year: "numeric" }).format(new Date(`${value.slice(0, 10)}T12:00:00+08:00`));
const manilaClockTime = (value: string | null) => {
  if (!value) return "To be announced";
  const [hours, minutes] = value.split(":").map(Number);
  if (!Number.isInteger(hours) || !Number.isInteger(minutes) || hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return value;
  return `${hours % 12 || 12}:${String(minutes).padStart(2, "0")} ${hours >= 12 ? "PM" : "AM"}`;
};
const reviewAnswer = (field: Field, value: string) => {
  if (field.field_type !== "multi_select") return value;
  try {
    const parsed: unknown = JSON.parse(value);
    if (Array.isArray(parsed)) return parsed.filter((item): item is string => typeof item === "string").join(", ") || "—";
    if (parsed && typeof parsed === "object") {
      const answer = parsed as { selected?: unknown; other?: unknown };
      const selected = Array.isArray(answer.selected) ? answer.selected.filter((item): item is string => typeof item === "string") : [];
      if (typeof answer.other === "string" && answer.other.trim()) selected.push(answer.other.trim());
      return selected.join(", ") || "—";
    }
  } catch { /* Display unstructured legacy answers as entered. */ }
  return value;
};

function RegistrationEndsCountdown({ closesAt }: { closesAt: string | null }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  if (!closesAt) return <p className="mt-2 text-xs text-slate-500">Registration closing date to be announced</p>;
  const remaining = Math.max(0, Date.parse(closesAt) - now);
  const totalSeconds = Math.floor(remaining / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (remaining === 0) return <p role="status" className="mt-2 text-sm font-semibold text-slate-600">Registration has ended</p>;
  return <div className="mt-2" aria-label={`Registration ends in ${days} days, ${hours} hours, ${minutes} minutes, and ${seconds} seconds`}>
    <div className="grid max-w-xs grid-cols-4 gap-1.5 text-center">
      {[{ value: days, label: "Days" }, { value: hours, label: "Hours" }, { value: minutes, label: "Mins" }, { value: seconds, label: "Secs" }].map((part) => <div key={part.label}><span aria-hidden="true" className="block rounded-md bg-[var(--event-accent)] px-2 py-1 text-sm font-bold tabular-nums text-[var(--event-accent-foreground)]">{String(part.value).padStart(2, "0")}</span><span aria-hidden="true" className="mt-0.5 block text-[10px] text-slate-500">{part.label}</span></div>)}
    </div>
  </div>;
}

function registrationAvailabilityMessage(event: RegistrationInfo["event"]) {
  if (event.registration_availability === "not_yet_open") return event.registration_opens_at ? `Registration opens ${manilaDateTime(event.registration_opens_at)} (Manila time).` : "Registration has not opened yet.";
  if (event.registration_availability === "sold_out") return "All registration slots are currently sold out.";
  if (event.registration_closes_at && Date.now() >= Date.parse(event.registration_closes_at)) return `Registration closed ${manilaDateTime(event.registration_closes_at)} (Manila time). Contact the organizer if you think the deadline should be extended.`;
  return "The organizer has closed registration for this event. Please contact them if you need help.";
}

function FieldInput({
  field,
  eventId,
  value,
  onChange,
}: {
  field: Field;
  eventId: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const options = [...(field.event_registration_field_options ?? [])].sort(
    (a, b) => a.display_order - b.display_order,
  );
  if (field.field_type === 'file_upload') {
    let uploaded: Array<{ name?: string }> = [];
    try { const parsed = JSON.parse(value || '{}') as { files?: Array<{ name?: string }> }; uploaded = Array.isArray(parsed.files) ? parsed.files : []; } catch { /* An empty draft has no upload yet. */ }
    return <div className="mt-2 space-y-2">
      <input type="file" multiple aria-label={field.label} disabled={uploading} onChange={async (event) => {
        const files = Array.from(event.target.files ?? []);
        if (!files.length) return;
        if (files.length + uploaded.length > 5) { setUploadError('Upload up to 5 files for this question.'); event.target.value = ''; return; }
        setUploading(true); setUploadError('');
        try {
          const pending: Array<{ path: string; name: string; size: number }> = [];
          for (const file of files) {
            const form = new FormData(); form.append('file', file); form.append('field_id', field.id);
            const response = await fetch(`/api/events/${eventId}/registration-uploads`, { method: 'POST', body: form });
            const body = await response.json().catch(() => ({}));
            if (!response.ok || !body.path) throw new Error(body.error ?? 'A file could not be uploaded.');
            pending.push(body);
          }
          onChange(JSON.stringify({ files: [...uploaded, ...pending] }));
        } catch (error) {
          setUploadError(error instanceof Error ? error.message : 'The file could not be uploaded.');
          event.target.value = '';
        } finally { setUploading(false); }
      }} className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal file:mr-3 file:rounded-md file:border-0 file:bg-orange-50 file:px-3 file:py-2 file:font-semibold file:text-orange-800" />
      {uploading && <p role="status" className="text-xs text-slate-500">Uploading file…</p>}
      {uploaded.map((file, index) => <p key={`${file.name}-${index}`} className="break-all text-xs text-emerald-700">Uploaded: {file.name}</p>)}
      {uploadError && <p role="alert" className="text-xs text-red-700">{uploadError}</p>}
      <p className="text-xs font-normal text-slate-500">Up to 5 files, 10 MB each.</p>
    </div>;
  }
  if (field.field_type === "multi_select") {
    let selected: string[] = [];
    let other = "";
    try {
      const parsed = JSON.parse(value || "{}");
      if (Array.isArray(parsed)) selected = parsed.filter((item): item is string => typeof item === "string");
      else if (parsed && typeof parsed === "object") {
        selected = Array.isArray(parsed.selected) ? parsed.selected.filter((item: unknown): item is string => typeof item === "string") : [];
        other = typeof parsed.other === "string" ? parsed.other : "";
      }
    } catch { /* Keep invalid stale drafts empty; the server validates persisted answers. */ }
    const otherChoice = options.find((option) => option.value.toLowerCase() === "other" || option.label.toLowerCase().startsWith("other"));
    const otherSelected = Boolean(otherChoice && selected.includes(otherChoice.value));
    const write = (next: string[], nextOther = other) => onChange(JSON.stringify({ selected: next, other: nextOther }));
    return <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label={field.label}>
      {options.map((option) => <label key={option.id} className="cursor-pointer">
        <input type="checkbox" checked={selected.includes(option.value)} onChange={(event) => write(event.target.checked ? [...selected, option.value] : selected.filter((item) => item !== option.value))} className="peer sr-only" />
        <span className="inline-flex min-h-10 items-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:border-orange-400 peer-checked:border-orange-600 peer-checked:bg-orange-50 peer-checked:text-orange-800 peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-orange-500">{option.label}</span>
      </label>)}
      {otherSelected && <input aria-label={`${field.label}: other answer`} value={other} onChange={(event) => write(selected, event.target.value)} maxLength={500} placeholder="Please specify" className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm font-normal text-slate-800 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-100" />}
    </div>;
  }
  if (field.field_type === "long_text")
    return (
      <textarea
        required={field.is_required}
        aria-label={field.label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        rows={4}
        className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal text-slate-800 outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-100"
      />
    );
  if (field.field_type === "radio" || field.field_type === "yes_no") {
    const buttonOptions = field.field_type === "yes_no"
      ? [{ id: "yes", value: "yes", label: "Yes" }, { id: "no", value: "no", label: "No" }]
      : options;
    return (
      <div className="mt-2 space-y-2" role="radiogroup" aria-label={field.label} aria-required={field.is_required}>
        {buttonOptions.map((option) => (
          <label key={option.id} className="flex w-fit cursor-pointer items-center gap-2 text-sm font-normal text-slate-700">
            <input required={field.is_required} type="radio" name={field.id} value={option.value} checked={value === option.value} onChange={(event) => onChange(event.target.value)} className="h-5 w-5 accent-orange-600" />
            <span>{option.label}</span>
          </label>
        ))}
      </div>
    );
  }
  if (field.field_type === "dropdown")
    return (
      <select
        required={field.is_required}
        aria-label={field.label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal text-slate-800 outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-100"
      >
        <option value="">Select an option</option>
        {options.map((option) => (
          <option key={option.id} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    );
  if (field.field_type === "checkbox")
    return (
      <label className="mt-2 flex items-center gap-2 text-sm">
        <input
          required={field.is_required}
          aria-label={field.label}
          type="checkbox"
          checked={value === "yes"}
          onChange={(event) => onChange(event.target.checked ? "yes" : "")}
        />
        {options[0]?.label ?? "Yes"}
      </label>
    );
  return (
    <input
      required={field.is_required}
      aria-label={field.label}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
    />
  );
}
function AnswerInput({
  label,
  value,
  onChange,
  type = "text",
  required = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  required?: boolean;
}) {
  const autofillFields: Record<string, { name: string; autoComplete: string }> = {
    "First Name": { name: "first_name", autoComplete: "given-name" },
    "Middle Name (optional)": { name: "middle_name", autoComplete: "additional-name" },
    "Last Name": { name: "last_name", autoComplete: "family-name" },
    Birthdate: { name: "birthdate", autoComplete: "bday" },
    Email: { name: "email", autoComplete: "email" },
    "Contact Number": { name: "contact_number", autoComplete: "tel" },
    Address: { name: "address", autoComplete: "street-address" },
  };
  const autofill = autofillFields[label];
  return (
    <label className="block text-sm font-semibold text-slate-800">
      {label}
      {required && <span className="text-orange-600"> *</span>}
      <input
        required={required}
        type={type}
        name={autofill?.name}
        autoComplete={autofill?.autoComplete}
        max={type === "date" ? new Date().toISOString().slice(0, 10) : undefined}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal text-slate-800 outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-100"
      />
    </label>
  );
}

function VariantChoiceGroup({
  label,
  name,
  value,
  variants,
  unavailableVariants = [],
  required,
  onChange,
}: {
  label: string;
  name: string;
  value: string;
  variants: string[];
  unavailableVariants?: string[];
  required: boolean;
  onChange: (value: string) => void;
}) {
  return <fieldset className="mt-3 min-w-0">
    <legend className="text-sm font-semibold text-slate-800">{label}{required && <span className="ml-1 text-orange-600">*</span>}</legend>
    <div className="mt-2 flex flex-wrap gap-2">
      {variants.map((variant, index) => {
        const unavailable = unavailableVariants.includes(variant);
        return (
          <label key={`${variant}-${index}`} className={`w-fit max-w-full ${unavailable ? 'cursor-not-allowed' : 'cursor-pointer'}`}>
            <input className="peer sr-only" type="radio" name={name} value={variant} checked={value === variant} required={required && !unavailable} disabled={unavailable} onChange={() => onChange(variant)} />
            <span className={`flex min-h-8 min-w-20 max-w-full items-center justify-center rounded-md border px-3 py-1 text-center text-sm font-medium transition peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--event-accent-focus)] ${unavailable ? 'border-green-700 bg-white text-green-700 line-through opacity-80' : 'border-[var(--event-accent)] bg-white text-slate-700 hover:bg-[var(--event-accent-muted)] peer-checked:bg-[var(--event-accent-muted)] peer-checked:text-slate-900 peer-checked:ring-1 peer-checked:ring-[var(--event-accent)]'}`}>{unavailable ? `${variant} (Unavailable)` : variant}</span>
          </label>
        );
      })}
    </div>
    {variants.length > 0 && unavailableVariants.length >= variants.length && <p className="mt-2 text-xs font-semibold text-rose-700">All options are currently out of stock.</p>}
    {!required && value && <button type="button" onClick={() => onChange("")} className="mt-2 min-h-9 rounded-lg px-2 text-xs font-semibold text-slate-500 underline underline-offset-2 hover:text-slate-800">Clear size selection</button>}
  </fieldset>;
}

function RegistrantFields({
  data,
  registrant,
  index,
  step,
  pricingNow,
  onChange,
  onRemove,
}: {
  data: RegistrationInfo;
  registrant: RegistrantDraft;
  index: number;
  step: 1 | 2 | 3 | 4;
  pricingNow: number;
  onChange: (value: Partial<RegistrantDraft>) => void;
  onRemove?: () => void;
}) {
  const [categoryPickerOpen, setCategoryPickerOpen] = useState(false);
  const collectsPersonalField = (key: string) => data.event.registration_personal_fields.includes(key);
  const categoryKits = data.kits.filter((kit) => kit.category_id === registrant.categoryId);
  const sharedKits = data.kits.filter((kit) => kit.category_id === null);
  // Shared items apply to every category; category-specific items extend them.
  // Do not hide the shared kit just because this category has its own config.
  const selectedKits = [...sharedKits, ...categoryKits].flatMap((kit) => kit.race_kit_items ?? []).filter((item) => {
    if (!item.is_active) return false;
    const details = item.details && typeof item.details === "object" && !Array.isArray(item.details) ? item.details as Record<string, unknown> : {};
    return details.kind !== "text_inclusion";
  }).sort((a, b) => a.display_order - b.display_order);
  const hasIncludedProduct = selectedKits.some((item) => item.item_name.trim().toLocaleLowerCase() !== "race kit claiming");
  const hasDeliveryConfiguredClaimingItem = selectedKits.some((item) =>
    item.item_name.trim().toLocaleLowerCase() === "race kit claiming" && kitDetails(item.details).deliveryRates.length > 0,
  );
  // Keep an otherwise-empty claiming section visible when organizers configured
  // delivery rates, so participants can select delivery and its checkout fee.
  const visibleKitItems = hasIncludedProduct
    ? selectedKits
    : hasDeliveryConfiguredClaimingItem
      ? selectedKits.filter((item) => item.item_name.trim().toLocaleLowerCase() === "race kit claiming")
      : [];
  const merchandiseTotal = data.merchandise.reduce((total, item) => total + item.unit_price * (registrant.merchandiseSelections[item.id]?.quantity ?? 0), 0);
  const updateAnswer = (key: string, value: string) => onChange({ answers: { ...registrant.answers, [key]: value } });
  const renderCategoryCard = (category: Category) => {
    const selected = registrant.categoryId === category.id;
    const available = ['open', 'closing_soon'].includes(category.registration_availability);
    const earlyBirdActive = category.early_bird_fee !== null && category.early_bird_deadline !== null && Date.parse(category.early_bird_deadline) > pricingNow;
    const price = Number(earlyBirdActive ? category.early_bird_fee : category.regular_registration_fee);
    const adminFee = price > 0 ? Number(data.service_fee_per_paid_participant_cents ?? 3000) / 100 : 0;
    const periodEnd = earlyBirdActive ? category.early_bird_deadline : category.registration_closes_at ?? data.event.registration_closes_at;
    const includedItems = data.kits.filter((kit) => kit.category_id === null || kit.category_id === category.id)
      .flatMap((kit) => kit.race_kit_items ?? []).filter((item) => item.is_active && item.item_name.trim().toLowerCase() !== "race kit claiming")
      .sort((a, b) => a.display_order - b.display_order);
    const distanceLabel = category.distance_km === null ? category.name : `${category.distance_km}K`;
    return <label key={category.id} style={selected ? { borderColor: 'var(--event-accent)', backgroundColor: 'var(--event-accent-muted)' } : undefined} className={`block rounded-xl border border-transparent p-4 transition focus-within:ring-2 focus-within:ring-[var(--event-accent-focus)] ${available ? 'cursor-pointer' : 'cursor-not-allowed opacity-75'} ${selected ? 'shadow-sm' : 'bg-transparent hover:bg-slate-50'}`}>
      <input className="sr-only" type="radio" name={`category-${registrant.id}`} value={category.id} checked={selected} disabled={!available} required={data.categories.length > 1} onChange={() => { onChange({ categoryId: category.id, kitSelections: {}, deliveryDetails: { ...registrant.deliveryDetails, deliveryRateId: "" } }); setCategoryPickerOpen(false); }} />
      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(220px,0.8fr)] sm:gap-6">
        <div className="min-w-0">
          <div className="flex items-start gap-3">
            <span aria-hidden="true" className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full border ${selected ? 'border-[var(--event-accent)]' : 'border-slate-400'}`}>{selected && <span className="h-2.5 w-2.5 rounded-full bg-[var(--event-accent)]" />}</span>
            <div className="min-w-0">
              <span className="block font-bold text-[#0b2b5b]">{distanceLabel}</span>
              <span className="mt-1 block text-sm font-semibold text-orange-700">{peso(price)}{adminFee > 0 && <span className="font-normal text-slate-600"> (+ Php {adminFee.toFixed(0)})</span>} <span className="font-normal text-slate-600">({earlyBirdActive ? 'Early Bird' : 'Reg. Period'}){periodEnd ? ` until ${manilaShortDate(periodEnd)}` : ''}</span></span>
              {category.registration_availability !== 'open' && <span className={`mt-2 inline-flex rounded-full px-2.5 py-1 text-xs font-bold ${available ? 'bg-emerald-100 text-emerald-800' : category.registration_availability === 'sold_out' ? 'bg-rose-100 text-rose-800' : 'bg-slate-200 text-slate-700'}`}>{available ? 'Closing soon' : category.registration_availability.replaceAll('_', ' ')}</span>}
              {!available && <p className="mt-1 text-xs text-slate-600">{category.availability_reason}</p>}
              {category.registration_availability === 'not_yet_open' && category.registration_opens_at && <p className="mt-1 text-xs text-slate-600">Opens {manilaDateTime(category.registration_opens_at)} (Manila time)</p>}
            </div>
          </div>
          <div className="mt-2 pl-8">
            <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Inclusions</p>
            {includedItems.length > 0 ? <ul className="mt-1.5 space-y-0 text-sm leading-4 text-slate-700">{includedItems.map((item) => <li key={item.id} className="flex items-start gap-2"><span aria-hidden="true" className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-orange-500" />{item.item_name}</li>)}</ul> : <p className="mt-1.5 text-sm text-slate-500">No kit inclusions listed for this category.</p>}
          </div>
        </div>
        <div className="min-w-0 sm:pt-1">
          <p className="text-xs font-medium text-slate-600">Registration ends in</p>
          <RegistrationEndsCountdown closesAt={periodEnd} />
          {periodEnd && <p className="mt-2 text-sm font-bold text-[#0b2b5b]">{peso(price)} ({earlyBirdActive ? 'Early Bird' : 'Reg. Period'}) until {manilaShortDate(periodEnd)}</p>}
        </div>
      </div>
    </label>;
  };
  const groupedCategories = Array.from(data.categories.reduce((groups, category) => {
    const groupName = category.category_group_name?.trim();
    if (groupName) groups.set(groupName, [...(groups.get(groupName) ?? []), category]);
    return groups;
  }, new Map<string, Category[]>()));
  const standaloneCategories = data.categories.filter((category) => !category.category_group_name?.trim());

  return (
    <article className="space-y-6 bg-white px-1 py-3 sm:px-2 sm:py-4">
      <div className="flex flex-wrap items-start justify-between gap-2 rounded-md border-l-4 border-[var(--event-accent)] bg-[var(--event-accent)] px-3 py-3 text-sm font-bold text-[var(--event-accent-foreground)] sm:items-center sm:px-4">
        <span>Registrant No. {index + 1}</span>
        <div className="flex min-w-0 flex-wrap items-center justify-end gap-2 sm:gap-3">
        <span className="min-w-0 break-words text-right text-xs font-medium opacity-80">{(() => { const selected = data.categories.find((category) => category.id === registrant.categoryId); return selected ? `${selected.category_group_name ? `${selected.category_group_name} · ` : ''}${selected.distance_km === null ? selected.name : `${selected.distance_km}K`}` : 'Choose a category to begin'; })()}</span>
          {onRemove && <button type="button" onClick={onRemove} className="rounded-md border border-current/40 px-2.5 py-1 text-xs font-bold transition hover:bg-white/10">Remove</button>}
        </div>
      </div>

      {step === 1 && <section>
        <fieldset>
          <legend className="sr-only">{data.categories.length === 1 ? "Registration category" : "Choose your race category (required)"}</legend>
          {data.categories.length === 0 ? <p role="status" className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Registration is not set up for this event yet. Please contact the organizer.</p> : registrant.categoryId && !categoryPickerOpen ? <div className="mt-3 space-y-3">
            <div className="flex items-center justify-between gap-3"><p className="text-sm font-semibold text-slate-700">{data.categories.length === 1 ? "Registration category" : "Selected category"}</p>{data.categories.length > 1 && <button type="button" onClick={() => setCategoryPickerOpen(true)} className="min-h-9 rounded-lg border border-[#0b2b5b] px-3 text-sm font-semibold text-[#0b2b5b] transition hover:bg-blue-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500">Change</button>}</div>
            {data.categories.find((category) => category.id === registrant.categoryId) && renderCategoryCard(data.categories.find((category) => category.id === registrant.categoryId)!)}
          </div> : <div className="mt-3 space-y-3">
            {registrant.categoryId && <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-semibold text-slate-700">Choose a category or distance</p><button type="button" onClick={() => setCategoryPickerOpen(false)} className="min-h-9 rounded-lg border border-slate-300 px-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500">Keep current category</button></div>}
            {standaloneCategories.map(renderCategoryCard)}
            {groupedCategories.map(([groupName, categories]) => <details key={groupName} open={categoryPickerOpen || categories.some((category) => category.id === registrant.categoryId)} className="group">
              <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-100 px-4 py-3 font-bold text-[#0b2b5b] marker:hidden focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-500">
                <span>{groupName}<span className="ml-2 text-sm font-normal text-slate-600">Choose a distance</span></span>
                <span className="text-sm font-semibold text-slate-600">{categories.length} {categories.length === 1 ? 'distance' : 'distances'} <span aria-hidden="true" className="ml-1 inline-block transition group-open:rotate-180">v</span></span>
              </summary>
              <div className="space-y-3 p-3 sm:p-4">{categories.map(renderCategoryCard)}</div>
            </details>)}
          </div>}
        </fieldset>
      </section>}
      {registrant.categoryId && <fieldset className="min-w-0 space-y-5">
        {step === 1 && <>
        <section>
          <h2 className="rounded-md bg-slate-100 px-3 py-2 text-xs font-bold uppercase tracking-wide text-[#071b41]">Personal information</h2>
          <p className="mt-3 text-xs text-slate-500">Enter details for the person who will take part. Event-specific questions configured by the organizer appear here.</p>
          <div className="mt-4 grid gap-4 md:grid-cols-3">
            {collectsPersonalField("first_name") && <AnswerInput label="First Name" value={registrant.answers.first_name ?? ""} onChange={(value) => updateAnswer("first_name", value)} required />}
            {collectsPersonalField("middle_name") && <AnswerInput label="Middle Name (optional)" value={registrant.answers.middle_name ?? ""} onChange={(value) => updateAnswer("middle_name", value)} />}
            {collectsPersonalField("last_name") && <AnswerInput label="Last Name" value={registrant.answers.last_name ?? ""} onChange={(value) => updateAnswer("last_name", value)} required />}
          </div>
          <div className="mt-4 grid gap-4 md:grid-cols-3">
            {collectsPersonalField("birthdate") && <AnswerInput label="Birthdate" type="date" value={registrant.answers.birthdate ?? ""} onChange={(value) => updateAnswer("birthdate", value)} required />}
            {collectsPersonalField("gender") && <label className="block min-w-0 text-sm font-semibold text-slate-800">Gender
              <select name="gender" autoComplete="sex" value={registrant.answers.gender ?? ""} onChange={(event) => updateAnswer("gender", event.target.value)} className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal text-slate-800 outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-100">
                <option value="">Select gender (optional)</option>
                <option value="male">Male</option>
                <option value="female">Female</option>
                <option value="prefer_not_to_say">Prefer not to say</option>
              </select>
            </label>}
            {collectsPersonalField("email") && <AnswerInput label="Email" type="email" value={registrant.answers.email ?? ""} onChange={(value) => updateAnswer("email", value)} required />}
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {collectsPersonalField("contact_number") && <AnswerInput label="Contact Number" type="tel" value={registrant.answers.contact_number ?? ""} onChange={(value) => updateAnswer("contact_number", value)} required />}
            {collectsPersonalField("address") && <AnswerInput label="Address" value={registrant.answers.address ?? ""} onChange={(value) => updateAnswer("address", value)} required />}
          </div>
          {(["additional", "health"] as const).map((section) => {
            const fields = data.fields.filter((field) => (field.section_key ?? "additional") === section);
            if (!fields.length) return null;
            return <section key={section} className="mt-6 space-y-4">
              <h3 className="rounded-md bg-slate-100 px-3 py-2 text-xs font-bold uppercase tracking-wide text-[#071b41]">{section === "health" ? "Health Information" : "Additional Information"}</h3>
              <div className="mt-4 grid gap-5 md:grid-cols-2">{fields.map((field) => <fieldset key={field.id} className="min-w-0 text-sm font-semibold text-slate-800"><legend>{field.label}{field.is_required && <span className="text-orange-600"> *</span>}</legend>{field.description && <p className="mt-1 whitespace-pre-wrap text-sm font-normal text-slate-600">{field.description}</p>}<FieldInput field={field} eventId={data.event.id} value={registrant.answers[field.id] ?? ""} onChange={(value) => updateAnswer(field.id, value)} /></fieldset>)}</div>
            </section>;
          })}
        </section>

        {visibleKitItems.length > 0 && <section>
          <div className="space-y-5">{visibleKitItems.map((item) => { const details = kitDetails(item.details); const isClaimingItem = item.item_name.trim().toLocaleLowerCase() === "race kit claiming"; return <article key={item.id} className="grid gap-4 py-2 sm:grid-cols-[minmax(0,1fr)_320px]">
            <div>{!isClaimingItem && details.variants.length === 0 && <h3 className="font-bold text-[#071b41]">{item.item_name}</h3>}{details.description && !isClaimingItem && <p className="mt-1 text-sm text-slate-600">{details.description}</p>}
              {details.variants.length > 0 && <VariantChoiceGroup label={isClaimingItem ? "Pickup or delivery" : `${item.item_name} Size`} name={`kit-${registrant.id}-${item.id}`} value={registrant.kitSelections[item.id] ?? ""} variants={details.variants} unavailableVariants={item.unavailable_variants} required={item.is_required} onChange={(value) => onChange({ kitSelections: { ...registrant.kitSelections, [item.id]: value }, ...(isClaimingItem && !value.toLocaleLowerCase().includes("delivery") ? { deliveryDetails: { ...registrant.deliveryDetails, deliveryRateId: "" } } : {}) })} />}
            </div>
            {details.images.length > 0 && <ProductImageCarousel images={details.images} label={item.item_name} />}
          </article>; })}</div>
        </section>}

        {data.merchandise.length > 0 && <section>
          <div className="flex flex-wrap items-end justify-between gap-2"><h2 className="text-lg font-bold text-slate-900">Optional merchandise</h2><span className="text-sm font-bold text-slate-700">Registrant subtotal: {peso(merchandiseTotal)}</span></div>
          <div className="mt-4 space-y-5">{data.merchandise.map((item) => { const selection = registrant.merchandiseSelections[item.id] ?? { quantity: 0, variant: "" }; const selected = selection.quantity > 0; const variants = item.variants ?? []; const images = item.image_urls ?? []; const checkboxId = `merch-${registrant.id}-${item.id}`; return <article key={item.id} className="grid gap-4 py-2 sm:grid-cols-[minmax(0,1fr)_320px]">
            <div><div className="flex flex-wrap items-center gap-2"><h3 className="font-bold text-[#071b41]">{item.name}</h3><span className="rounded-full bg-orange-50 px-2.5 py-1 text-xs font-bold text-orange-800">Optional</span></div>{item.description && <p className="mt-1 text-sm text-slate-600">{item.description}</p>}<p className="mt-2 text-sm font-bold text-[#071b41]">{peso(item.unit_price)} each</p>
              <label htmlFor={checkboxId} className={`mt-3 inline-flex min-h-10 items-center gap-2 text-sm font-medium text-slate-700 ${variants.length > 0 && variants.every((variant) => item.unavailable_variants?.includes(variant)) ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'}`}><input id={checkboxId} type="checkbox" checked={selected} disabled={variants.length > 0 && variants.every((variant) => item.unavailable_variants?.includes(variant))} onChange={(event) => onChange({ merchandiseSelections: { ...registrant.merchandiseSelections, [item.id]: { quantity: event.target.checked ? 1 : 0, variant: event.target.checked ? selection.variant : "" } } })} className="h-4 w-4 accent-orange-600" />Add to order</label>
              {selected && variants.length > 0 && <VariantChoiceGroup label={`${item.name} Size`} name={`merch-${registrant.id}-${item.id}`} value={selection.variant} variants={variants} unavailableVariants={item.unavailable_variants} required onChange={(variant) => onChange({ merchandiseSelections: { ...registrant.merchandiseSelections, [item.id]: { ...selection, variant } } })} />}
              {selected && <div className="mt-2 flex items-center gap-3"><span className="text-sm text-slate-600">Quantity</span><div className="inline-flex items-center rounded-lg border border-slate-300" aria-label={`Quantity for ${item.name}`}><button type="button" aria-label={`Remove one ${item.name}`} disabled={selection.quantity <= 1} onClick={() => onChange({ merchandiseSelections: { ...registrant.merchandiseSelections, [item.id]: { ...selection, quantity: selection.quantity - 1 } } })} className="h-9 w-9 rounded-l-lg text-lg font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40">−</button><span aria-live="polite" className="min-w-8 text-center text-sm font-semibold text-slate-900">{selection.quantity}</span><button type="button" aria-label={`Add one ${item.name}`} disabled={selection.quantity >= 5} onClick={() => onChange({ merchandiseSelections: { ...registrant.merchandiseSelections, [item.id]: { ...selection, quantity: selection.quantity + 1 } } })} className="h-9 w-9 rounded-r-lg text-lg font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40">+</button></div><span className="text-sm font-semibold text-slate-700">{peso(item.unit_price * selection.quantity)}</span></div>}
            </div>
            {images.length > 0 && <div className={`grid ${images.length > 1 ? 'grid-cols-2' : 'grid-cols-1'} gap-2 sm:w-[320px] sm:justify-self-end`}>{images.map((image, imageIndex) => <Image key={`${image}-${imageIndex}`} src={image} alt={`${item.name} product photo ${imageIndex + 1}`} width={480} height={480} unoptimized className={`h-auto max-h-80 w-full object-contain ${images.length > 1 ? 'max-h-40' : ''}`} />)}</div>}
          </article>; })}</div>
        </section>}

        {(collectsPersonalField("emergency_contact") || collectsPersonalField("emergency_contact_phone") || collectsPersonalField("emergency_contact_relationship")) && <section><h2 className="rounded-md bg-slate-100 px-3 py-2 text-xs font-bold uppercase tracking-wide text-[#071b41]">Emergency contact information</h2><div className="mt-4 grid gap-4 md:grid-cols-3">{collectsPersonalField("emergency_contact") && <AnswerInput label="Emergency contact person" value={registrant.answers.emergency_contact ?? ""} onChange={(value) => updateAnswer("emergency_contact", value)} required />}{collectsPersonalField("emergency_contact_phone") && <AnswerInput label="Emergency contact phone" type="tel" value={registrant.answers.emergency_contact_phone ?? ""} onChange={(value) => updateAnswer("emergency_contact_phone", value)} required />}{collectsPersonalField("emergency_contact_relationship") && <label className="block min-w-0 text-sm font-semibold text-slate-800">Relationship to participant <span className="text-orange-600">*</span><select required value={registrant.answers.emergency_contact_relationship ?? ""} onChange={(event) => updateAnswer("emergency_contact_relationship", event.target.value)} className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal text-slate-800 outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-100"><option value="">Select relationship</option>{EMERGENCY_CONTACT_RELATIONSHIPS.map((relationship) => <option key={relationship} value={relationship}>{relationship}</option>)}</select></label>}</div></section>}

        </>}

      </fieldset>}
    </article>
  );
}

export default function RegisterPage({
  params,
  event,
  previewData,
  previewDevice,
  appearanceOverride,
}: {
  params: { eventId: string };
  event: PublicRegistrationEventShell;
  previewData?: RegistrationPreviewData;
  previewDevice?: 'desktop' | 'mobile';
  appearanceOverride?: unknown;
}) {
  const [data, setData] = useState<RegistrationInfo | null>(previewData ?? null);
  const [bannerTheme, setBannerTheme] = useState<EventTheme | null>(null);
  const [registrants, setRegistrants] = useState<RegistrantDraft[]>(() => [blankRegistrant("registrant-1")]);
  const [promoCode, setPromoCode] = useState("");
  const [promoStatus, setPromoStatus] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<CheckoutPaymentMethod>("qrph");
  const [acceptPlatformTerms, setAcceptPlatformTerms] = useState(false);
  const [acknowledgedPrivacyNotice] = useState(true);
  const [message, setMessage] = useState("Loading registration details...");
  const [showLoadingFeedback, setShowLoadingFeedback] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [pricingNow, setPricingNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [registrationReference, setRegistrationReference] = useState<string | null>(null);
  const [registrationSaved, setRegistrationSaved] = useState(false);
  const idempotencyKey = useRef<string>("");
  const formRef = useRef<HTMLFormElement>(null);
  const activeAppearance = appearanceOverride ?? data?.event.appearance_settings ?? event.appearance_settings;

  useEffect(() => {
    const interval = window.setInterval(() => setPricingNow(Date.now()), 30_000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    if (previewData) {
      setData(previewData);
      if (previewData.categories.length === 1 && ['open', 'closing_soon'].includes(previewData.categories[0].registration_availability)) {
        const defaultCategoryId = previewData.categories[0].id;
        setRegistrants((current) => current.map((registrant) => ({ ...registrant, categoryId: registrant.categoryId || defaultCategoryId })));
      }
      setMessage("");
      return;
    }
    idempotencyKey.current = crypto.randomUUID();
    let cancelled = false;
    setShowLoadingFeedback(false);
    const feedbackTimer = window.setTimeout(() => setShowLoadingFeedback(true), 350);
    void (async () => {
      try {
        const info = await getPublicRegistrationInfo<RegistrationInfo>(params.eventId);
        if (cancelled) return;
        if (!Array.isArray(info.categories) || !Array.isArray(info.fields)) throw new Error("Registration details are incomplete. Please try again later.");
        if (info.categories.length === 1 && ['open', 'closing_soon'].includes(info.categories[0].registration_availability)) {
          const defaultCategoryId = info.categories[0].id;
          setRegistrants((current) => current.map((registrant) => ({ ...registrant, categoryId: registrant.categoryId || defaultCategoryId })));
        }
        setData(info);
        setShowLoadingFeedback(false);
        setMessage("");
      } catch (error) {
        if (!cancelled) {
          window.clearTimeout(feedbackTimer);
          setShowLoadingFeedback(false);
          setMessage(error instanceof Error ? error.message : "Registration details could not be loaded");
        }
      }
    })();
    return () => { cancelled = true; window.clearTimeout(feedbackTimer); };
  }, [params.eventId, loadAttempt, previewData]);

  useEffect(() => {
    const availableMethods = data?.available_payment_methods ?? [];
    if (availableMethods.length > 0 && !availableMethods.includes(paymentMethod)) {
      setPaymentMethod(availableMethods[0]);
    }
  }, [data?.available_payment_methods, paymentMethod]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (previewData) return;
    if (!data || busy) return;
    if (step === 1) {
      if (!formRef.current?.reportValidity()) return;
      if (!registrants.every((registrant) => registrant.categoryId)) {
        setMessage("Choose a race category for each registrant before continuing.");
        return;
      }
      const requiredKitOutOfStock = registrants.some((registrant) => data.kits
        .filter((kit) => kit.category_id === null || kit.category_id === registrant.categoryId)
        .flatMap((kit) => kit.race_kit_items ?? [])
        .some((item) => {
          if (!item.is_active || !item.is_required || !item.unavailable_variants?.length) return false;
          const details = item.details && typeof item.details === "object" && !Array.isArray(item.details) ? item.details as Record<string, unknown> : {};
          const options = parseVariantOptions(details.variants).map((option) => option.name);
          return options.length > 0 && options.every((option) => item.unavailable_variants?.includes(option));
        }));
      if (requiredKitOutOfStock) {
        setMessage("A required included item is out of stock in every available size. Please contact the event organizer.");
        return;
      }
      setMessage("");
      setStep(2);
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    if (step === 2) {
      if (!allWaiversAccepted) {
        setMessage("Please check I Agree to accept the Participant Waiver for all participants.");
        return;
      }
      if (!acceptPlatformTerms) {
        setMessage("Please accept the Platform Disclaimer and Terms and Conditions to continue.");
        return;
      }
      const healthFieldIds = new Set(data.fields.filter((field) => field.section_key === "health").map((field) => field.id));
      const missingHealthConsent = registrants.findIndex((registrant) =>
        Object.entries(registrant.answers).some(([fieldId, value]) => healthFieldIds.has(fieldId) && value.trim())
        && !registrant.acceptHealthDataConsent,
      );
      if (missingHealthConsent >= 0) {
        setMessage(`Please provide separate health-information consent for Registrant ${missingHealthConsent + 1}, or clear their health answers.`);
        return;
      }
      setMessage("");
      setStep(3);
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    if (step === 3) {
      setMessage("");
      setStep(4);
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    if (registrants.some((registrant) => !registrant.categoryId)) {
      setMessage("Choose a race category for each registrant before continuing.");
      return;
    }
    const unavailable = registrants.map((registrant) => data.categories.find((category) => category.id === registrant.categoryId)).find((category) => !category || !['open', 'closing_soon'].includes(category.registration_availability));
    if (unavailable) {
      setMessage(unavailable?.availability_reason ?? 'This race distance is no longer available. Refresh the page and choose an open distance.');
      return;
    }
    setBusy(true);
    setRegistrationReference(null);
    setRegistrationSaved(false);
    setMessage("Saving your registration and preparing the next step...");
    try {
      const response = await fetch(`/api/events/${params.eventId}/register/group`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          registrants: registrants.map((registrant) => ({
            category_id: registrant.categoryId,
            answers: registrant.answers,
            race_kit_selections: registrant.kitSelections,
            delivery_details: {
              ...registrant.deliveryDetails,
              contactPerson: registrant.deliveryDetails.contactPerson || [registrant.answers.first_name, registrant.answers.last_name].filter(Boolean).join(" "),
              mobileNumber: registrant.deliveryDetails.mobileNumber || registrant.answers.contact_number || "",
              address: registrant.deliveryDetails.address || registrant.answers.address || "",
              deliveryRateId: registrant.deliveryDetails.deliveryRateId,
            },
            merchandise: Object.entries(registrant.merchandiseSelections).filter(([, selection]) => selection.quantity > 0).map(([item_id, selection]) => ({ item_id, quantity: selection.quantity, variant: selection.variant || null })),
            accept_waiver: registrant.acceptWaiver,
            accept_sensitive_information: registrant.acceptHealthDataConsent,
          })),
          promo_code: promoCode.trim() || undefined,
          payment_method: paymentMethod,
          fee_configuration_version: data.payment_fee_config?.version,
          idempotency_key: idempotencyKey.current,
          accept_platform_terms: acceptPlatformTerms,
          acknowledge_privacy_notice: acknowledgedPrivacyNotice,
        }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        // Keep the key on server/network errors so a retry can recover an
        // already-created registration instead of opening a duplicate slot.
        if (response.status < 500) idempotencyKey.current = crypto.randomUUID();
        setMessage(body.error ?? "Registration could not be started. Please try again.");
        return;
      }
      setRegistrationSaved(true);
      const reference = Array.isArray(body.registration_numbers) ? body.registration_numbers[0] : null;
      if (typeof reference === "string") setRegistrationReference(reference);
      // An idempotent retry may return an old URL for a completed or cancelled
      // payment. Only active pending payments may launch hosted checkout.
      if (body.status === "pending" && typeof body.checkout_url === "string" && body.checkout_url) {
        window.location.assign(body.checkout_url);
        return;
      }
      if (body.status === "pending" || body.status === "processing") {
        setMessage(body.payment_setup_pending
          ? "Your registration details were saved. Online payment is not set up yet, so your place is not confirmed. Keep your registration reference for follow-up."
          : "Your registration is saved. Keep your registration reference for payment follow-up.");
        return;
      }
      if (body.status === "succeeded") {
        setMessage("Payment is already confirmed. Keep your registration reference for your records.");
        return;
      }
      if (body.status) {
        idempotencyKey.current = crypto.randomUUID();
        setMessage("The previous payment session is no longer active. Review your details and start a new secure checkout.");
        return;
      }
      setMessage("Your registration is saved. Keep your registration reference for follow-up.");
    } catch {
      setMessage("We could not reach RaceDeck. Your entered details are still here; please try again.");
    } finally {
      setBusy(false);
    }
  }

  if (!data)
    return (
      <main className={`${previewDevice ? 'min-h-full' : 'min-h-screen'} px-4 pb-8 pt-0 transition-colors sm:px-6`} style={{ ...eventAccentCssVariables(resolveEventAccent(activeAppearance, bannerTheme)), background: resolveAppearanceBackground(activeAppearance, bannerTheme), color: resolveAppearanceForeground(activeAppearance, bannerTheme) }}>
        <div className="mx-auto w-full max-w-[1296px]">
          <EventBanner variant={previewDevice ? 'contained' : 'full'} bannerUrl={event.banner_url} alt={`${event.name} banner`} fallbackText={event.name} posterFallback={event.poster_fallback} positionX={event.banner_position_x} positionY={event.banner_position_y} zoom={event.banner_zoom} appearanceSettings={activeAppearance} onThemeChange={setBannerTheme} coverOnMobile={!previewDevice} forceCover={Boolean(event.banner_url)} topLeftContent={<Link href={`/events/${params.eventId}`} className="inline-flex min-h-9 items-center rounded-md bg-white/95 px-3 text-sm font-semibold text-orange-700 shadow-sm">← Back to event details</Link>} />
          <section className="mt-4 space-y-5 rounded-none border border-slate-200 bg-white p-4 shadow-sm sm:p-6" aria-label="Event registration">
            <header className="text-center"><h1 className="text-[22px] font-bold leading-7 text-slate-900">{event.name}</h1><p className="mt-1 text-xs text-slate-500">{event.venue ?? event.address ?? 'Venue to be announced'}</p><p className="text-xs text-slate-500">{manilaEventDate(event.event_date)}</p></header>
            <ol aria-label="Registration progress" className="flex min-w-0 flex-nowrap items-center justify-start gap-x-3 overflow-x-auto overscroll-x-contain whitespace-nowrap pb-1 sm:flex-wrap sm:overflow-visible sm:whitespace-normal sm:pb-0 sm:gap-x-4">{(['Personal Information', 'Waiver Agreement', 'Review', 'Checkout'] as const).map((label, index) => <li key={label} aria-current={index === 0 ? 'step' : undefined} className="flex shrink-0 items-center gap-2 whitespace-nowrap"><span className="inline-flex min-h-8 items-center gap-2"><span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full text-[11px] font-bold ${index === 0 ? 'bg-[var(--event-accent)] text-[var(--event-accent-foreground)]' : 'bg-slate-500 text-white'}`}>{index + 1}</span><span className={`text-xs leading-tight sm:text-sm ${index === 0 ? 'font-semibold text-slate-700' : 'font-normal text-slate-500'}`}>{label}</span></span>{index < 3 && <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0 text-slate-400" />}</li>)}</ol>
            <div role="progressbar" aria-label="Registration progress" aria-valuemin={1} aria-valuemax={4} aria-valuenow={1} className="relative mt-2 h-3.5 overflow-hidden rounded-full bg-slate-200"><div className="h-full w-1/4 rounded-full bg-[var(--event-accent)]" /><span className="absolute inset-0 flex items-center justify-center text-[10px] font-medium leading-none text-slate-900">Step 1 of 4</span></div>
            {message === 'Loading registration details...' ? <div className="min-h-20 rounded-lg border border-slate-100 bg-slate-50 p-4" aria-busy="true">{showLoadingFeedback && <p role="status" className="text-center text-sm text-slate-500">Loading current categories and registration options…</p>}</div> : <div role="alert" className="rounded-xl border border-slate-200 bg-white p-5"><p className="text-sm text-slate-700">{message}{registrationReference && <> Reference: <strong>{registrationReference}</strong>.</>}</p><button type="button" onClick={() => { setMessage('Loading registration details...'); setLoadAttempt((attempt) => attempt + 1); }} className="mt-3 rounded-lg bg-[#0b2b5b] px-4 py-2 text-sm font-semibold text-white hover:bg-[#123b78]">Try again</button></div>}
          </section>
        </div>
      </main>
    );
  const selectedDeliveryRateFor = (registrant: RegistrantDraft): RaceKitDeliveryRate | null => {
    const claimingItem = data.kits.filter((kit) => kit.category_id === null || kit.category_id === registrant.categoryId).flatMap((kit) => kit.race_kit_items ?? []).find((item) => item.item_name.trim().toLocaleLowerCase() === "race kit claiming" && registrant.kitSelections[item.id]?.toLocaleLowerCase().includes("delivery"));
    if (!claimingItem) return null;
    return kitDetails(claimingItem.details).deliveryRates.find((rate) => rate.id === registrant.deliveryDetails.deliveryRateId) ?? null;
  };
  const registrationSubtotal = registrants.reduce((total, registrant) => {
    const category = data.categories.find((item) => item.id === registrant.categoryId);
    const merchandise = data.merchandise.reduce((sum, item) => sum + item.unit_price * (registrant.merchandiseSelections[item.id]?.quantity ?? 0), 0);
    const earlyBirdActive = Boolean(category?.early_bird_fee !== null && category?.early_bird_fee !== undefined && category.early_bird_deadline && Date.parse(category.early_bird_deadline) > pricingNow);
    return total + Number(earlyBirdActive ? category?.early_bird_fee : category?.regular_registration_fee ?? category?.registration_fee ?? 0) + merchandise + (selectedDeliveryRateFor(registrant)?.price_cents ?? 0) / 100;
  }, 0);
  const paidParticipantCount = registrants.filter((registrant) => {
    const category = data.categories.find((item) => item.id === registrant.categoryId);
    const earlyBirdActive = Boolean(category?.early_bird_fee !== null && category?.early_bird_fee !== undefined && category.early_bird_deadline && Date.parse(category.early_bird_deadline) > pricingNow);
    return Number(earlyBirdActive ? category?.early_bird_fee : category?.regular_registration_fee ?? category?.registration_fee ?? 0) > 0;
  }).length;
  const enabledMethods = data.available_payment_methods;
  const activePaymentMethod = enabledMethods.includes(paymentMethod)
    ? paymentMethod
    : enabledMethods.includes("qrph")
      ? "qrph"
      : enabledMethods[0] ?? paymentMethod;
  const selectedFeeMethod = enabledMethods.includes(activePaymentMethod)
    || (enabledMethods.length === 0 && data.payment_method_preview?.includes(activePaymentMethod))
    ? feeMethodForCheckout(activePaymentMethod)
    : undefined;
  const feeQuote = data.payment_fee_config ? calculatePaymentFeeQuote({
    registrationSubtotalCents: Math.round(registrationSubtotal * 100),
    participantCount: paidParticipantCount,
    paymentMethod: selectedFeeMethod,
  }, data.payment_fee_config) : null;
  const serviceFee = feeQuote ? feeQuote.serviceFeeCents / 100 : paidParticipantCount * Number(data.service_fee_per_paid_participant_cents ?? 3000) / 100;
  const selectedProcessingFeeEstimate = feeQuote?.processingFeeEstimates.find((estimate) => estimate.method === feeMethodForCheckout(activePaymentMethod));
  const selectedProcessingFeeCents = selectedProcessingFeeEstimate?.totalProcessingFeeCents ?? 0;
  const selectedTotal = feeQuote ? feeQuote.totalPayableCents / 100 : registrationSubtotal + serviceFee;
  const hasPendingPromo = Boolean(promoCode.trim());
  const registrationSummaryLines: Array<{ categoryId: string; name: string; participantCount: number; unitPrice: number }> = [];
  for (const registrant of registrants) {
    const category = data.categories.find((item) => item.id === registrant.categoryId);
    if (!category) continue;
    const earlyBird = Boolean(category.early_bird_fee !== null && category.early_bird_fee !== undefined && category.early_bird_deadline && Date.parse(category.early_bird_deadline) > pricingNow);
    const unitPrice = Number(earlyBird ? category.early_bird_fee : category.regular_registration_fee ?? category.registration_fee ?? 0);
    const line = registrationSummaryLines.find((item) => item.categoryId === category.id && item.unitPrice === unitPrice);
    if (line) line.participantCount += 1;
    else registrationSummaryLines.push({
      categoryId: category.id,
      name: category.distance_km !== null ? `${category.distance_km}K registration` : `${category.name} registration`,
      participantCount: 1,
      unitPrice,
    });
  }
  const registrationAppearance = appearanceOverride ?? data.event.appearance_settings;
  const eventAccent = resolveEventAccent(registrationAppearance, bannerTheme);
  const selectedCategories = registrants.map((registrant) => data.categories.find((category) => category.id === registrant.categoryId));
  const selectedCategoriesAvailable = selectedCategories.length > 0 && selectedCategories.every((category) => category && ['open', 'closing_soon'].includes(category.registration_availability));
  const allWaiversAccepted = registrants.length > 0 && registrants.every((registrant) => registrant.acceptWaiver);
  const canReviewPayment = allWaiversAccepted && acceptPlatformTerms;
  const anyCategoryAvailable = data.categories.some((category) => ['open', 'closing_soon'].includes(category.registration_availability));
  const updateRegistrant = (id: string, changes: Partial<RegistrantDraft>) => setRegistrants((current) => current.map((registrant) => registrant.id === id ? { ...registrant, ...changes } : registrant));
  const addRegistrant = () => setRegistrants((current) => current.length >= 10 ? current : [...current, { ...blankRegistrant(crypto.randomUUID()), categoryId: data && data.categories.length === 1 && ['open', 'closing_soon'].includes(data.categories[0].registration_availability) ? data.categories[0].id : "" }]);
  const participantWaiverSections = [
    { title: "1. Voluntary Participation & Physical Fitness", content: `I voluntarily choose to participate in ${data.event.name}, organized by ${data.event.organizer_name}. I confirm that I am physically able to take part and will seek medical advice if I have concerns about my fitness or health.` },
    { title: "2. Assumption of Risk", content: "I understand that running and event activities involve inherent risks, including falls, collisions, traffic, uneven surfaces, weather, heat, dehydration, illness, and other physical injury. I knowingly accept these inherent risks and will stop if I feel unwell or unsafe." },
    { title: "3. Release of Liability & Waiver", content: `To the extent permitted by Philippine law, I release ${data.event.organizer_name}, its event staff, volunteers, and service providers from claims arising from the inherent risks of participation or my own acts or omissions. This does not waive liability that cannot legally be excluded, including liability for fraud, willful misconduct, or gross negligence.` },
    { title: "4. Medical Consent", content: "If I become ill or injured, I authorize event personnel to seek reasonable emergency assistance for me when they consider it necessary. I understand that medical care and transport may involve costs for which I may be responsible, subject to applicable law." },
    { title: "5. Event Rules & Safety", content: `I will follow the event rules, route instructions, safety notices, and directions of ${data.event.organizer_name}'s staff, marshals, and authorities. I will not participate while impaired or behave in a way that endangers others.` },
    { title: "6. Personal Responsibility", content: "I am responsible for pacing myself, carrying any personal medication or supplies I need, and promptly telling event staff if I need help. I understand that event staff may remove me from the course for safety reasons." },
    { title: "7. Event Changes & Cancellation", content: `${data.event.organizer_name} may change the schedule, route, venue, or event arrangements, postpone, or cancel the event when needed for safety, weather, permits, public-authority directions, or circumstances beyond reasonable control. Refunds or credits will follow the event's published policy and applicable law.` },
    { title: "8. Registration Accuracy", content: "I confirm that the information submitted for this registration is accurate and belongs to the participant. I will promptly correct any material error and will not transfer a race number or registration unless the organizer permits it." },
    { title: "9. Personal Belongings", content: `${data.event.organizer_name} is not responsible for personal belongings that are lost, stolen, or damaged, except to the extent responsibility cannot legally be excluded.` },
    { title: "10. Photography & Media", content: "The event may be photographed or recorded for event documentation. Any optional use of an identifiable participant's image for promotional or marketing purposes requires the separate optional consent below and is not a condition of registration." },
    { title: "11. Data Privacy", content: `${data.event.organizer_name} and RaceDeck PH use registration information to administer the event, communicate essential updates, support safety, and process payment and registration records. Information will be handled under applicable Philippine data-protection law and the published Privacy Notice.` },
    { title: "12. Minor Participants & Guardian Consent", content: "A participant who will be under 18 on the event date may take part only with authorization from a parent or legal guardian. The guardian must provide their details and separately confirm authorization below for each minor participant." },
    { title: "13. Electronic Agreement", content: "By selecting “I Agree,” I confirm that I have read and understood this Participant Waiver and agree to it electronically for the participant(s) listed in this registration. The acceptance is recorded with this event registration." },
  ];
  return (
    <main className={`${previewDevice ? 'min-h-full px-0' : 'min-h-screen px-4 sm:px-6'} bg-slate-100 pb-5 pt-0 transition-colors sm:pb-8 sm:pt-0`} style={{ ...eventAccentCssVariables(eventAccent), background: resolveAppearanceBackground(registrationAppearance, bannerTheme), color: resolveAppearanceForeground(registrationAppearance, bannerTheme) }}>
      <EventBanner
          variant={previewDevice ? 'contained' : 'full'}
          bannerUrl={data.event.banner_url}
          alt={`${data.event.name} banner`}
          fallbackText={data.event.name}
          posterFallback={data.event.poster_fallback}
          positionX={data.event.banner_position_x}
          positionY={data.event.banner_position_y}
          zoom={data.event.banner_zoom}
          appearanceSettings={registrationAppearance}
          onThemeChange={setBannerTheme}
          coverOnMobile={!previewDevice}
          forceCover={Boolean(data.event.banner_url)}
          topLeftContent={
            <Link
              href={`/events/${params.eventId}`}
              className="inline-flex min-h-9 items-center rounded-md bg-white/95 px-3 text-sm font-semibold text-orange-700 shadow-sm transition hover:bg-white hover:text-orange-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 focus-visible:ring-offset-2"
            >
              ← Back to event details
            </Link>
          }
        />
      <div className="mx-auto w-full max-w-[1296px] px-4 sm:px-6">
      <div className="mt-5">
        <section className="min-w-0">
          {!anyCategoryAvailable && data.categories.length > 0 && <div role="status" className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-950"><p className="font-bold">Registration is unavailable</p><p>{data.categories[0]?.availability_reason || registrationAvailabilityMessage(data.event)}</p></div>}
          <form
            ref={formRef}
            onSubmit={submit}
            className={`space-y-5 rounded-none border border-slate-200 bg-white p-4 shadow-sm sm:p-6 ${step === 2 ? "mt-2" : "mt-4"} ${step === 4 ? "pb-28 sm:pb-6" : ""}`}
          >
            <header className="text-center">
              <h1 className="text-[22px] font-bold leading-7 text-slate-900">{data.event.name}</h1>
              <p className="mt-1 flex items-center justify-center gap-1 text-xs text-slate-500">
                <MapPin aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                <span>{data.event.venue ?? data.event.address ?? "Venue to be announced"}</span>
              </p>
              <p className="text-xs text-slate-500">{manilaEventDate(data.event.event_date)}</p>
            </header>
            <div>
              <ol aria-label="Registration progress" tabIndex={0} className="flex min-w-0 flex-nowrap items-center justify-start gap-x-3 overflow-x-auto overscroll-x-contain whitespace-nowrap pb-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--event-accent-focus)] sm:flex-wrap sm:overflow-visible sm:whitespace-normal sm:pb-0 sm:gap-x-4">
                {(["Personal Information", "Waiver Agreement", "Review", "Checkout"] as const).map((label, index) => {
                  const itemStep = index + 1;
                  const visualStep = Math.min(step, 4);
                  const isCurrent = visualStep === itemStep;
                  const isComplete = visualStep > itemStep;
                  const stepIndicator = <>
                    <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full text-[11px] font-bold transition-colors ${isCurrent || isComplete ? "bg-[var(--event-accent)] text-[var(--event-accent-foreground)]" : "bg-slate-500 text-white"}`}>{itemStep}</span>
                    <span className={`text-xs leading-tight sm:text-sm ${isCurrent ? "font-semibold text-slate-700" : isComplete ? "font-medium text-slate-700" : "font-normal text-slate-500"}`}>{label}</span>
                  </>;
                  return (
                    <li key={label} aria-current={isCurrent ? "step" : undefined} className="flex shrink-0 items-center gap-2 whitespace-nowrap">
                      {isComplete ? (
                        <button
                          type="button"
                          aria-label={`Go back to ${label}`}
                          disabled={busy || registrationSaved}
                          onClick={() => {
                            setMessage("");
                            setStep(itemStep as 1 | 2 | 3);
                            window.scrollTo({ top: 0, behavior: "smooth" });
                          }}
                          className="inline-flex min-h-8 items-center gap-2 rounded-md text-left transition-colors hover:text-[var(--event-accent)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--event-accent-focus)] disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          {stepIndicator}
                        </button>
                      ) : <span className="inline-flex min-h-8 items-center gap-2">{stepIndicator}</span>}
                      {index < 3 && <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0 text-slate-400" />}
                    </li>
                  );
                })}
              </ol>
              <div role="progressbar" aria-label="Registration progress" aria-valuemin={1} aria-valuemax={4} aria-valuenow={Math.min(step, 4)} className="relative mt-2 h-3.5 overflow-hidden rounded-full bg-slate-200">
                <div className="h-full rounded-full bg-[var(--event-accent)] transition-[width] duration-300" style={{ width: `${(Math.min(step, 4) / 4) * 100}%` }} />
                <span className="absolute inset-0 flex items-center justify-center text-[10px] font-medium leading-none text-slate-900">Step {Math.min(step, 4)} of 4</span>
              </div>
            </div>
            {step === 1 && <div className="space-y-5">
              {registrants.map((registrant, index) => (
                <RegistrantFields
                  key={registrant.id}
                  data={data}
                  registrant={registrant}
                  index={index}
                  step={step}
                  pricingNow={pricingNow}
                  onChange={(changes) => updateRegistrant(registrant.id, changes)}
                  onRemove={registrants.length > 1 ? () => setRegistrants((current) => current.filter((item) => item.id !== registrant.id)) : undefined}
                />
              ))}
            </div>}
            {step === 2 && <section aria-labelledby="participant-waiver-heading" className="space-y-4">
              <div>
                <div className="mx-auto flex w-full max-w-5xl flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                  <div>
                    <h2 id="participant-waiver-heading" className="text-lg font-bold text-[#071b41]">Participant waiver</h2>
                  </div>
                  <span className="inline-flex w-fit shrink-0 rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-600">Version {data.waiver?.version ?? 1}</span>
                </div>
                <div role="region" aria-label="Complete participant waiver" tabIndex={0} className="mx-auto h-[min(46vh,420px)] min-h-64 w-full max-w-5xl overflow-x-hidden overflow-y-auto overscroll-contain rounded-xl border border-slate-200 bg-slate-50 p-4 text-[15px] leading-7 text-slate-700 break-words focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-500 sm:h-[min(54vh,520px)] sm:p-6">
                  <div className="space-y-5">
                    {participantWaiverSections.map((section) => <section key={section.title}>
                      <h3 className="font-bold text-slate-900">{section.title}</h3>
                      <p className="mt-1">{section.content}{section.title.startsWith("11.") && <> <Link href="/legal/privacy" target="_blank" rel="noreferrer" className="font-semibold text-orange-700 underline underline-offset-2">Read the Privacy Notice</Link>.</>}</p>
                    </section>)}
                    {data.waiver?.content?.trim() && <section>
                      <h3 className="font-bold text-slate-900">Additional Event-Specific Terms · {data.waiver.title}</h3>
                      <p className="mt-1 whitespace-pre-wrap">{data.waiver.content}</p>
                    </section>}
                  </div>
                </div>
                <p className="mx-auto mt-2 w-full max-w-5xl text-xs text-slate-500">Scroll within the waiver to read all terms before agreeing.</p>
              </div>

              <fieldset className="mx-auto w-full max-w-5xl space-y-1 rounded-lg bg-slate-50 px-4 py-3 sm:px-5">
                <legend className="sr-only">Required agreements</legend>
                <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">Required agreements</p>
                <div className="mx-auto w-full space-y-1">
                  <label className="flex min-h-9 cursor-pointer items-center gap-2 py-1 text-[13px] leading-5 text-slate-600">
                    <input type="checkbox" checked={allWaiversAccepted} onChange={(event) => setRegistrants((current) => current.map((registrant) => ({ ...registrant, acceptWaiver: event.target.checked })))} className="relative h-4 w-4 shrink-0 appearance-none rounded-[4px] border border-green-700 bg-white checked:bg-green-700 checked:after:absolute checked:after:left-[5px] checked:after:top-[1px] checked:after:h-2.5 checked:after:w-1 checked:after:rotate-45 checked:after:border-b-2 checked:after:border-r-2 checked:after:border-white checked:after:content-[''] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-700" />
                    <span className="min-w-0 break-words lg:whitespace-nowrap">I have read and understood the terms of the <span className="font-semibold text-slate-700">{data.event.name}</span> waiver, and agree on behalf of the participant(s) in this registration.</span>
                  </label>
                  <label className="flex min-h-9 cursor-pointer items-center gap-2 py-1 text-[13px] leading-5 text-slate-600">
                    <input type="checkbox" checked={acceptPlatformTerms} onChange={(event) => setAcceptPlatformTerms(event.target.checked)} className="relative h-4 w-4 shrink-0 appearance-none rounded-[4px] border border-green-700 bg-white checked:bg-green-700 checked:after:absolute checked:after:left-[5px] checked:after:top-[1px] checked:after:h-2.5 checked:after:w-1 checked:after:rotate-45 checked:after:border-b-2 checked:after:border-r-2 checked:after:border-white checked:after:content-[''] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-700" />
                    <span className="min-w-0 break-words lg:whitespace-nowrap">I agree to RaceDeck’s <Link href="/legal/terms" target="_blank" rel="noreferrer" className="font-medium text-orange-700 underline underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-600">Terms of Service</Link>. This is separate from the event waiver and Privacy Policy acknowledgment.</span>
                  </label>
                </div>
              </fieldset>

              {(() => {
                const healthFieldIds = new Set(data.fields.filter((field) => field.section_key === "health").map((field) => field.id));
                const registrantsWithHealthAnswers = registrants.map((registrant, index) => ({ registrant, index })).filter(({ registrant }) => Object.entries(registrant.answers).some(([fieldId, value]) => healthFieldIds.has(fieldId) && value.trim()));
                return registrantsWithHealthAnswers.length > 0 && <section aria-label="Health information consent" className="mx-auto w-full max-w-5xl space-y-3 rounded-lg bg-amber-50/70 px-4 py-3 sm:px-5">
                  <div><h3 className="text-sm font-bold text-slate-900">Health information for event safety</h3><p className="mt-1 text-sm leading-6 text-slate-700">You provided health information. Consent is required for the organizer and authorized event personnel to use it for event safety and emergency response.</p></div>
                  {registrantsWithHealthAnswers.map(({ registrant, index }) => <label key={registrant.id} className="flex cursor-pointer items-start gap-2 text-sm leading-6 text-slate-800">
                    <input type="checkbox" checked={registrant.acceptHealthDataConsent} onChange={(event) => setRegistrants((current) => current.map((item) => item.id === registrant.id ? { ...item, acceptHealthDataConsent: event.target.checked } : item))} className="mt-1 h-4 w-4 shrink-0 accent-orange-600" />
                    <span>I consent to using the health information I provided for Registrant {index + 1}. <span className="font-semibold text-orange-700">Required</span></span>
                  </label>)}
                </section>;
              })()}

            </section>}
            {step === 3 && <section aria-labelledby="payment-review-heading" className="mx-auto w-full max-w-5xl space-y-4">
              <div className="min-w-0 space-y-4">
                <header className="px-1 pb-1">
                  <h2 id="payment-review-heading" className="text-xl font-extrabold text-[#071b41] sm:text-2xl">Review your registration</h2>
                  <p className="mt-1 text-sm text-slate-600">Please review your details below before proceeding with payment.</p>
                </header>

                <section aria-labelledby="review-category-heading" className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
                  <div className="flex items-center justify-between gap-3"><h3 id="review-category-heading" className="flex items-center gap-2 font-bold text-[#071b41]"><Zap className="h-5 w-5" aria-hidden="true" />Selected Category</h3><button type="button" onClick={() => { setStep(1); window.scrollTo({ top: 0, behavior: "smooth" }); }} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-300 px-3 text-xs font-semibold text-[#0b2b5b] hover:bg-slate-50"><Pencil className="h-3.5 w-3.5" aria-hidden="true" />Edit</button></div>
                  <div className="mt-3 space-y-3">
                    {registrants.map((registrant, index) => {
                      const category = data.categories.find((item) => item.id === registrant.categoryId);
                      const earlyBird = Boolean(category?.early_bird_fee !== null && category?.early_bird_fee !== undefined && category.early_bird_deadline && Date.parse(category.early_bird_deadline) > pricingNow);
                      const amount = Number(earlyBird ? category?.early_bird_fee : category?.regular_registration_fee ?? category?.registration_fee ?? 0);
                      const includedItems = data.kits
                        .filter((kitConfig) => kitConfig.category_id === null || kitConfig.category_id === category?.id)
                        .flatMap((kitConfig) => kitConfig.race_kit_items ?? [])
                        .filter((item) => item.is_active && item.item_name.trim().toLocaleLowerCase() !== "race kit claiming")
                        .sort((a, b) => a.display_order - b.display_order);
                      const selectedKitOptions = includedItems.filter((item) => registrant.kitSelections[item.id]);
                      const label = category?.distance_km ? `${category.distance_km}K` : category?.name ?? "Race category";
                      return <article key={registrant.id} className="grid gap-3 rounded-xl border border-orange-200 bg-orange-50/40 p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start">
                        <div className="min-w-0"><p className="font-bold text-slate-900">{registrants.length > 1 ? `Participant ${index + 1} · ` : ""}{label}</p><p className="mt-1 text-sm font-semibold text-orange-700">{peso(amount)}{earlyBird ? " · Early bird" : ""}</p><div className="mt-3 text-xs text-slate-600"><p className="font-semibold">INCLUSIONS</p>{includedItems.length > 0 ? <ul className="mt-1 list-inside list-disc">{includedItems.map((item) => <li key={item.id}>{item.item_name}</li>)}</ul> : <p className="mt-1">No kit inclusions listed for this category.</p>}{selectedKitOptions.length > 0 && <><p className="mt-2 font-semibold">YOUR KIT SELECTIONS</p><ul className="mt-1 list-inside list-disc">{selectedKitOptions.map((item) => <li key={item.id}>{item.item_name}: {registrant.kitSelections[item.id]}</li>)}</ul></>}</div></div>
                        <div className="rounded-lg border border-slate-200 bg-white p-3 text-sm sm:min-w-40"><p className="flex items-center gap-2 font-semibold text-[#071b41]"><CalendarDays className="h-4 w-4" aria-hidden="true" />Race Schedule</p><p className="mt-2 font-semibold text-slate-800">{manilaShortDate(data.event.event_date)}</p><p className="mt-1 text-xs text-slate-500">Event date</p><p className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-slate-700"><Clock3 className="h-3.5 w-3.5" aria-hidden="true" />Assembly: {manilaClockTime(data.event.assembly_time)}</p></div>
                      </article>;
                    })}
                  </div>
                </section>

                <section aria-labelledby="review-participant-heading" className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
                  <div className="flex items-center justify-between gap-3"><h3 id="review-participant-heading" className="flex items-center gap-2 font-bold text-[#071b41]"><Users className="h-5 w-5" aria-hidden="true" />Registrant Information</h3><button type="button" onClick={() => { setStep(1); window.scrollTo({ top: 0, behavior: "smooth" }); }} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-300 px-3 text-xs font-semibold text-[#0b2b5b] hover:bg-slate-50"><Pencil className="h-3.5 w-3.5" aria-hidden="true" />Edit</button></div>
                  <div className="mt-4 grid gap-x-4 gap-y-3 sm:grid-cols-2 xl:grid-cols-3">{registrants.map((registrant, index) => <div key={registrant.id} className="contents">
                    {registrants.length > 1 && <p className="col-span-full border-t border-slate-100 pt-3 text-xs font-bold uppercase tracking-wide text-slate-500">Participant {index + 1}</p>}
                    {[ ["First name", "first_name"], ["Middle name", "middle_name"], ["Last name", "last_name"], ["Birthdate", "birthdate"], ["Gender", "gender"], ["Email", "email"], ["Contact number", "contact_number"], ["Address", "address"] ].filter(([, key]) => data.event.registration_personal_fields.includes(key)).map(([label, key]) => <div key={key} className="min-w-0"><p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">{label}</p><p className="mt-1 break-words text-sm font-medium text-slate-800">{registrant.answers[key] || "—"}</p></div>)}
                    {data.fields.filter((field) => registrant.answers[field.id]).map((field) => <div key={field.id} className="min-w-0"><p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">{field.label}</p><p className="mt-1 break-words text-sm font-medium text-slate-800">{reviewAnswer(field, registrant.answers[field.id])}</p></div>)}
                  </div>)}</div>
                </section>

                {registrants.some((registrant) => Object.values(registrant.merchandiseSelections).some((selection) => selection.quantity > 0)) && <section aria-labelledby="review-merch-heading" className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
                  <div className="flex items-center justify-between gap-3"><h3 id="review-merch-heading" className="flex items-center gap-2 font-bold text-[#071b41]"><ShoppingCart className="h-5 w-5" aria-hidden="true" />Optional Merchandise</h3><button type="button" onClick={() => { setStep(1); window.scrollTo({ top: 0, behavior: "smooth" }); }} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-300 px-3 text-xs font-semibold text-[#0b2b5b] hover:bg-slate-50"><Pencil className="h-3.5 w-3.5" aria-hidden="true" />Edit</button></div>
                  <div className="mt-3 divide-y divide-slate-100">{registrants.map((registrant) => data.merchandise.filter((item) => (registrant.merchandiseSelections[item.id]?.quantity ?? 0) > 0).map((item) => { const selection = registrant.merchandiseSelections[item.id]; return <div key={`${registrant.id}-${item.id}`} className="flex items-center justify-between gap-3 py-3"><div className="flex min-w-0 items-center gap-3">{item.image_urls[0] && <Image src={item.image_urls[0]} alt="" width={56} height={56} unoptimized className="h-14 w-14 shrink-0 rounded-lg object-cover" />}<div className="min-w-0"><p className="break-words text-sm font-semibold text-slate-800">{item.name}{selection.variant ? ` · ${selection.variant}` : ""}</p><p className="text-xs text-slate-500">Qty {selection.quantity} · {peso(item.unit_price)} each</p></div></div><strong className="shrink-0 text-sm text-slate-800">{peso(item.unit_price * selection.quantity)}</strong></div>; }))}</div>
                </section>}

                {data.event.registration_personal_fields.some((field) => ["emergency_contact", "emergency_contact_phone", "emergency_contact_relationship"].includes(field)) && <section aria-labelledby="review-emergency-heading" className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
                  <div className="flex items-center justify-between gap-3"><h3 id="review-emergency-heading" className="flex items-center gap-2 font-bold text-[#071b41]"><PhoneCall className="h-5 w-5" aria-hidden="true" />Emergency Contact</h3><button type="button" onClick={() => { setStep(1); window.scrollTo({ top: 0, behavior: "smooth" }); }} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-300 px-3 text-xs font-semibold text-[#0b2b5b] hover:bg-slate-50"><Pencil className="h-3.5 w-3.5" aria-hidden="true" />Edit</button></div>
                  <div className="mt-3 space-y-2">{registrants.map((registrant, index) => <p key={registrant.id} className="break-words text-sm leading-6 text-slate-700">{registrants.length > 1 && <strong className="text-slate-900">Participant {index + 1}: </strong>}{data.event.registration_personal_fields.includes("emergency_contact") && <strong className="font-semibold text-slate-900">{registrant.answers.emergency_contact || "—"}</strong>}{data.event.registration_personal_fields.includes("emergency_contact_phone") && <span>{data.event.registration_personal_fields.includes("emergency_contact") ? " · " : ""}{registrant.answers.emergency_contact_phone || "—"}</span>}{data.event.registration_personal_fields.includes("emergency_contact_relationship") && <span>{data.event.registration_personal_fields.includes("emergency_contact") || data.event.registration_personal_fields.includes("emergency_contact_phone") ? " · " : ""}{registrant.answers.emergency_contact_relationship || "—"}</span>}</p>)}</div>
                </section>}

              </div>

            </section>}
            {step === 4 && <section aria-label="Checkout payment and order summary" className="mx-auto grid w-full max-w-6xl items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(340px,420px)]">
              <div className="space-y-4">
                <section aria-labelledby="secure-payment-heading" className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
                  <h3 id="secure-payment-heading" className="font-bold text-[#071b41]">Choose a payment method</h3>
                  <p className="mt-2 text-sm leading-6 text-slate-600">Select how you would like to pay. You will continue to secure checkout to complete payment.</p>
                  {PAYMENT_METHOD_OPTIONS.some((method) => method.id !== "card" && data.available_payment_methods.includes(method.id)) && <fieldset className="mt-4 overflow-hidden rounded-md border border-slate-300 bg-white">
                    <legend className="sr-only">E-wallet payment options</legend>
                    <div className="flex items-center justify-between gap-3 px-3 py-3">
                      <div className="min-w-0"><h4 className="text-xs font-medium text-slate-700">E-Wallet <span className="text-slate-500">(Select payment option)</span></h4><div className="mt-2 flex items-center gap-3" aria-hidden="true">{PAYMENT_METHOD_OPTIONS.filter((method) => method.id !== "card" && data.available_payment_methods.includes(method.id)).map((method) => <span key={method.id}><PaymentBrandMark method={method.id} compact /></span>)}</div></div>
                      {activePaymentMethod !== "card" && data.available_payment_methods.includes(activePaymentMethod) && <span aria-label="E-wallet selected" className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[#a8320b] text-white"><Check className="h-4 w-4" aria-hidden="true" /></span>}
                    </div>
                    <div role="radiogroup" aria-label="E-wallet payment option" className="space-y-2 border-t border-slate-200 bg-white p-2">
                      {PAYMENT_METHOD_OPTIONS.filter((method) => method.id !== "card" && data.available_payment_methods.includes(method.id)).map((method) => {
                        const selected = activePaymentMethod === method.id;
                        return <label key={method.id} className="cursor-pointer">
                          <input className="peer sr-only" type="radio" name="payment-method" value={method.id} checked={selected} onChange={() => setPaymentMethod(method.id)} />
                          <span className={`flex min-h-[64px] items-center gap-4 rounded-md px-4 py-3 transition ${selected ? "bg-slate-100" : "bg-[#f1f1f1] hover:bg-slate-100"} peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--event-accent-focus)]`}>
                            <span aria-hidden="true" className="w-12 shrink-0"><PaymentBrandMark method={method.id} /></span>
                            <span className="text-sm font-medium text-slate-800">{method.label}{method.id === "qrph" && <span className="ml-2 inline-flex rounded-full bg-emerald-50 px-2 py-0.5 align-middle text-[10px] font-semibold text-emerald-700">Recommended</span>}</span>
                            <span aria-hidden="true" className={`ml-auto grid h-5 w-5 shrink-0 place-items-center rounded-full border-2 ${selected ? "border-[var(--event-accent)] bg-[var(--event-accent)]" : "border-slate-500"}`}><span className={`h-2 w-2 rounded-full bg-white ${selected ? "opacity-100" : "opacity-0"}`} /></span>
                          </span>
                        </label>;
                      })}
                    </div>
                  </fieldset>}
                  {data.available_payment_methods.includes("card") && <div role="radiogroup" aria-label="Card payment option" className="mt-3">
                    {(() => {
                      const selected = activePaymentMethod === "card";
                      return <label className="block cursor-pointer overflow-hidden rounded-md border border-slate-300 bg-white">
                        <input className="peer sr-only" type="radio" name="payment-method" value="card" checked={selected} onChange={() => setPaymentMethod("card")} />
                        <span className={`flex min-h-[88px] items-center justify-between gap-4 px-3 py-3 transition ${selected ? "bg-slate-50" : "bg-white hover:bg-slate-50"} peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-inset peer-focus-visible:outline-[var(--event-accent-focus)]`}>
                          <span><span className="block text-xs font-medium text-slate-700">Debit/Credit Card</span><span aria-hidden="true" className="mt-3 flex items-center gap-2.5 text-[10px] font-extrabold"><span className="relative flex h-4 w-8 items-center"><span className="absolute left-0 h-4 w-4 rounded-full bg-[#eb001b]" /><span className="absolute left-2.5 h-4 w-4 rounded-full bg-[#f79e1b]/95" /></span><span className="text-sm text-[#1434cb]">VISA</span><span className="grid h-5 w-7 place-items-center rounded-sm bg-[#2557a7] px-0.5 text-center text-[5px] leading-[6px] text-white">AMERICAN<br />EXPRESS</span><span className="text-slate-800">DISCOVER</span></span></span>
                          <span className="flex shrink-0 items-center gap-2"><span aria-hidden="true" className={`grid h-6 w-6 place-items-center rounded-full border-2 ${selected ? "border-[var(--event-accent)] bg-[var(--event-accent)] text-white" : "border-slate-400 text-transparent"}`}>{selected && <Check className="h-4 w-4" />}</span></span>
                        </span>
                      </label>;
                    })()}
                  </div>}
                  {data.available_payment_methods.length === 0 && data.payment_method_preview?.length ? <div role="group" aria-label="Payment method preview" className="mt-4">
                    <div className="grid grid-cols-1 gap-2">
                      {PAYMENT_METHOD_OPTIONS.filter((method) => data.payment_method_preview?.includes(method.id)).map((method) => <label key={method.id} className="cursor-pointer">
                        <input className="peer sr-only" type="radio" name="payment-method-preview" value={method.id} checked={paymentMethod === method.id} onChange={() => setPaymentMethod(method.id)} />
                        <span className={`flex min-h-[68px] min-w-0 items-center gap-3 rounded-lg border bg-white px-3 py-2.5 transition ${paymentMethod === method.id ? "border-[var(--event-accent)] ring-1 ring-[var(--event-accent)]/30" : "border-slate-200 hover:border-slate-300"} peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--event-accent-focus)]`}>
                          <span aria-hidden="true" className="grid h-9 w-12 shrink-0 place-items-center rounded-md border border-slate-100 bg-slate-50 px-1"><PaymentBrandMark method={method.id} compact /></span>
                          <span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-slate-800">{method.label}{method.id === "qrph" && <span className="ml-2 inline-flex rounded-full bg-emerald-50 px-2 py-0.5 align-middle text-[10px] font-semibold text-emerald-700">Recommended</span>}</span><span className="mt-0.5 block text-xs text-slate-500">{method.detail}</span></span>
                          <span className="shrink-0 rounded-full bg-amber-50 px-2 py-1 text-[10px] font-bold text-amber-800">Setup pending</span>
                          <span aria-hidden="true" className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border-2 ${paymentMethod === method.id ? "border-[var(--event-accent)]" : "border-slate-400"}`}><span className={`h-2.5 w-2.5 rounded-full bg-[var(--event-accent)] ${paymentMethod === method.id ? "opacity-100" : "opacity-0"}`} /></span>
                        </span>
                      </label>)}
                    </div>
                    <p className="mt-3 text-xs leading-5 text-slate-600">Select a method to preview the choice. Payment remains disabled until PayMongo setup is complete.</p>
                  </div> : null}
                  {data.available_payment_methods.length === 0 && <p role="status" className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Online payments are not available yet while PayMongo setup is pending. Please try again after setup, or contact the organizer about other registration options.</p>}
                  <p className="mt-3 text-xs leading-5 text-slate-500">Payment is processed securely by the payment provider. RaceDeck does not collect your wallet or card credentials.</p>
                </section>
                {registrants.map((registrant, index) => {
                  const claimingItem = data.kits.filter((kit) => kit.category_id === null || kit.category_id === registrant.categoryId).flatMap((kit) => kit.race_kit_items ?? []).find((item) => item.item_name.trim().toLocaleLowerCase() === "race kit claiming" && registrant.kitSelections[item.id]?.toLocaleLowerCase().includes("delivery"));
                  if (!claimingItem) return null;
                  const deliveryRates = kitDetails(claimingItem.details).deliveryRates;
                  const updateDelivery = (key: keyof RegistrantDraft["deliveryDetails"], value: string) => setRegistrants((current) => current.map((item) => item.id === registrant.id ? { ...item, deliveryDetails: { ...item.deliveryDetails, [key]: value } } : item));
                  const inputClass = "min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-100";
                  return <section key={`delivery-${registrant.id}`} aria-labelledby={`delivery-heading-${registrant.id}`} className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
                    <div><h3 id={`delivery-heading-${registrant.id}`} className="text-lg font-bold text-[#071b41]">Delivery information{registrants.length > 1 ? ` · Participant ${index + 1}` : ""}</h3><p className="mt-1 text-sm text-slate-600">Provide the address where this race kit should be delivered.</p></div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      {deliveryRates.length > 0 && <label className="text-sm font-semibold text-slate-700 sm:col-span-2">Delivery area and fee *<select required value={registrant.deliveryDetails.deliveryRateId} onChange={(event) => updateDelivery("deliveryRateId", event.target.value)} className={`mt-1.5 ${inputClass}`}><option value="">Choose a delivery area</option>{deliveryRates.map((rate) => <option key={rate.id} value={rate.id}>{rate.name} — {peso(rate.price_cents / 100)}</option>)}</select>{registrant.deliveryDetails.deliveryRateId && deliveryRates.find((rate) => rate.id === registrant.deliveryDetails.deliveryRateId)?.description && <span className="mt-1 block text-xs font-normal text-slate-500">{deliveryRates.find((rate) => rate.id === registrant.deliveryDetails.deliveryRateId)?.description}</span>}</label>}
                      <label className="text-sm font-semibold text-slate-700">Contact person *<input required value={registrant.deliveryDetails.contactPerson || [registrant.answers.first_name, registrant.answers.last_name].filter(Boolean).join(" ")} onChange={(event) => updateDelivery("contactPerson", event.target.value)} className={`mt-1.5 ${inputClass}`} /></label>
                      <label className="text-sm font-semibold text-slate-700">Mobile number *<input required type="tel" value={registrant.deliveryDetails.mobileNumber || registrant.answers.contact_number || ""} onChange={(event) => updateDelivery("mobileNumber", event.target.value)} className={`mt-1.5 ${inputClass}`} /></label>
                      <label className="text-sm font-semibold text-slate-700 sm:col-span-2">Barangay, city/municipality, province *<input required value={registrant.deliveryDetails.locality} onChange={(event) => updateDelivery("locality", event.target.value)} className={`mt-1.5 ${inputClass}`} placeholder="Barangay, City/Municipality, Province" /></label>
                      <label className="text-sm font-semibold text-slate-700 sm:col-span-2">Complete address *<textarea required value={registrant.deliveryDetails.address || registrant.answers.address || ""} onChange={(event) => updateDelivery("address", event.target.value)} className={`mt-1.5 min-h-20 ${inputClass}`} placeholder="House No./Unit No., street, subdivision" /></label>
                      <label className="text-sm font-semibold text-slate-700 sm:col-span-2">Special delivery instructions <textarea value={registrant.deliveryDetails.instructions} onChange={(event) => updateDelivery("instructions", event.target.value)} maxLength={500} className={`mt-1.5 min-h-20 ${inputClass}`} placeholder="Optional" /></label>
                    </div>
                  </section>;
                })}
                {registrationSaved && <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-950"><p className="font-bold">Registration details saved</p><p>{message}</p>{registrationReference && <p className="mt-1">Reference: <strong>{registrationReference}</strong></p>}</div>}
              </div>
              <aside aria-label="Order summary" className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm lg:sticky lg:top-6">
                <div className="flex items-center gap-2 border-b border-slate-100 px-4 py-4 sm:px-5">
                  <h3 className="text-xl font-extrabold text-[#071b41]">Order summary</h3>
                  <span className="shrink-0 rounded border border-slate-200 px-2 py-0.5 text-xs font-medium text-slate-600">{registrants.length} {registrants.length === 1 ? "participant" : "participants"}</span>
                </div>
                <div className="px-4 pb-2 pt-3 sm:px-5">
                  <p className="line-clamp-1 text-sm font-semibold text-[#071b41]">{data.event.name}</p>
                  <p className="mt-0.5 text-xs text-slate-500">{manilaEventDate(data.event.event_date)}</p>
                </div>
                <div className="space-y-2 px-4 pb-4 pt-2 text-sm text-slate-700 sm:px-5">
                  {registrationSummaryLines.map((line) => <div key={`${line.categoryId}-${line.unitPrice}`} className="flex items-center gap-3 rounded-lg border border-slate-100 p-2.5">
                    {data.event.banner_url && <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-md bg-slate-100"><Image src={data.event.banner_url} alt="" fill sizes="56px" unoptimized className="object-cover" /></div>}
                    <div className="min-w-0 flex-1"><p className="font-semibold text-slate-800">{line.name}</p><p className="mt-0.5 text-xs leading-4 text-slate-500">{line.participantCount} {line.participantCount === 1 ? "participant" : "participants"} × {peso(line.unitPrice)}</p></div>
                    <span className="shrink-0 whitespace-nowrap text-right font-semibold tabular-nums text-slate-900">{peso(line.unitPrice * line.participantCount)}</span>
                  </div>)}
                  {registrants.map((registrant, index) => {
                    const merchandiseChoices = data.merchandise.filter((item) => (registrant.merchandiseSelections[item.id]?.quantity ?? 0) > 0);
                    const selectedKitChoices = data.kits
                      .filter((kit) => kit.category_id === null || kit.category_id === registrant.categoryId)
                      .flatMap((kit) => kit.race_kit_items ?? [])
                      .filter((item) => Boolean(registrant.kitSelections[item.id]));
                    const deliveryRate = selectedDeliveryRateFor(registrant);
                    return <Fragment key={registrant.id}>
                      {selectedKitChoices.map((item) => <div key={item.id} className="flex items-start justify-between gap-3"><span className="min-w-0 flex-1 text-slate-600">{item.item_name}{registrants.length > 1 ? ` - Participant ${index + 1}` : ""}</span><span className="shrink-0 whitespace-nowrap text-right text-xs font-medium text-slate-700">{registrant.kitSelections[item.id]}</span></div>)}
                      {deliveryRate && <div className="flex items-start justify-between gap-3"><span className="min-w-0 flex-1">Race kit delivery - {deliveryRate.name}{registrants.length > 1 ? ` - Participant ${index + 1}` : ""}</span><span className="shrink-0 whitespace-nowrap text-right font-medium tabular-nums text-slate-900">{peso(deliveryRate.price_cents / 100)}</span></div>}
                      {merchandiseChoices.map((item) => <div key={item.id} className="flex items-start justify-between gap-3"><span className="min-w-0 flex-1">{item.name} × {registrant.merchandiseSelections[item.id].quantity}</span><span className="shrink-0 whitespace-nowrap text-right font-medium tabular-nums text-slate-900">{peso(item.unit_price * registrant.merchandiseSelections[item.id].quantity)}</span></div>)}
                    </Fragment>;
                  })}
                  <div className="flex items-center justify-between gap-3 border-t border-slate-200 pt-3 font-semibold text-slate-800"><span>Registration subtotal</span><span className="shrink-0 whitespace-nowrap tabular-nums">{peso(registrationSubtotal)}</span></div>
                  {serviceFee > 0 && <div className="flex items-center justify-between gap-3 pt-1"><span className="font-medium text-slate-700">RaceDeck Service Fee</span><span className="shrink-0 whitespace-nowrap text-right font-medium tabular-nums text-slate-900">{peso(serviceFee)}</span></div>}
                  <div className="flex items-center justify-between gap-3 pt-1"><span className="font-medium text-slate-700">Payment Processing Fee</span><span className="shrink-0 whitespace-nowrap text-right font-medium tabular-nums text-slate-900">{peso(selectedProcessingFeeEstimate?.includedInParticipantTotal ? selectedProcessingFeeCents / 100 : 0)}</span></div>
                </div>
                <section aria-labelledby="promo-code-heading" className="border-t border-slate-100 px-4 py-4 sm:px-5">
                  <label id="promo-code-heading" htmlFor="registration-promo-code" className="sr-only">Promo code</label>
                  <div className="flex gap-2"><input id="registration-promo-code" value={promoCode} onChange={(event) => { setPromoCode(event.target.value.toUpperCase()); setPromoStatus(""); }} maxLength={64} autoComplete="off" placeholder="Promo code" className="h-11 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-[var(--event-accent)] focus:ring-2 focus:ring-blue-100" /><button type="button" onClick={() => setPromoStatus(promoCode.trim() ? "This code will be checked when secure checkout starts." : "Enter a promo code first.")} className="h-11 shrink-0 rounded-lg border border-[var(--event-accent)] px-4 text-sm font-semibold text-[var(--event-accent-text)] transition hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--event-accent-focus)]">Apply</button></div>
                  {promoStatus && <p role="status" className="mt-2 text-xs leading-5 text-slate-500">{promoStatus}</p>}
                </section>
                <div className="mx-4 mb-3 flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-3 py-4 text-lg font-extrabold text-[#071b41] sm:mx-5 sm:px-4"><span>Total payable</span><span className="shrink-0 whitespace-nowrap text-right tabular-nums text-[var(--event-accent-text)]">{peso(selectedTotal)}</span></div>
                {hasPendingPromo && <p className="mx-4 mb-3 text-xs leading-5 text-slate-500 sm:mx-5">The promo code will be validated in secure checkout; the displayed total is before any verified discount.</p>}
                {!registrationSaved && <button type="submit" disabled={busy || !selectedCategoriesAvailable || !canReviewPayment || !data.available_payment_methods.includes(activePaymentMethod)} className="hidden mx-4 min-h-12 w-[calc(100%-2rem)] items-center justify-center gap-2 rounded-lg bg-[var(--event-accent)] px-4 py-3 text-sm font-bold text-[var(--event-accent-foreground)] shadow-sm transition hover:bg-[var(--event-accent-hover)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--event-accent-focus)] disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600 sm:inline-flex">{busy ? "Preparing secure checkout..." : "Checkout"}<ChevronRight className="h-5 w-5" aria-hidden="true" /></button>}
                {data.available_payment_methods.length > 0 && <p className="mt-2 hidden text-center text-xs text-slate-500 sm:block">Secure payment powered by PayMongo</p>}
                <button type="button" onClick={() => { setStep(3); setMessage(""); window.scrollTo({ top: 0, behavior: "smooth" }); }} disabled={busy || registrationSaved} className="mx-4 mt-3 min-h-9 w-[calc(100%-2rem)] sm:mx-5 sm:w-[calc(100%-2.5rem)] text-center text-sm font-semibold text-[var(--event-accent-text)] transition hover:underline disabled:cursor-not-allowed disabled:opacity-50">← Back to review</button>
              </aside>
            </section>}
            {step === 4 && !registrationSaved && <div className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 px-4 pt-3 shadow-[0_-8px_24px_rgba(15,23,42,0.12)] backdrop-blur sm:hidden" style={{ paddingBottom: "calc(0.75rem + env(safe-area-inset-bottom))" }}>
              <button type="submit" disabled={busy || !selectedCategoriesAvailable || !canReviewPayment || !data.available_payment_methods.includes(activePaymentMethod)} className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-lg bg-[var(--event-accent)] px-4 py-3 text-sm font-bold text-[var(--event-accent-foreground)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--event-accent-focus)] disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600">{busy ? "Preparing secure checkout..." : "Checkout"}<ChevronRight className="h-5 w-5" aria-hidden="true" /></button>
              {data.available_payment_methods.length > 0 && <p className="mt-1 text-center text-xs text-slate-500">Secure payment powered by PayMongo</p>}
            </div>}
            {step === 2 ? <div className="mx-auto flex w-full max-w-5xl flex-col-reverse items-stretch gap-3 sm:flex-row sm:items-center sm:justify-start">
              <button type="button" onClick={() => { setStep(1); setMessage(""); window.scrollTo({ top: 0, behavior: "smooth" }); }} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-slate-500 px-5 py-3 text-sm font-semibold text-white transition hover:bg-slate-600 sm:w-auto"><span aria-hidden="true">←</span> Back</button>
              <button disabled={busy || !selectedCategoriesAvailable || !canReviewPayment} className="inline-flex min-h-11 w-full min-w-[220px] items-center justify-center gap-2 rounded-lg bg-[var(--event-accent)] px-6 py-3 text-sm font-bold text-[var(--event-accent-foreground)] shadow-sm transition hover:bg-[var(--event-accent-hover)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--event-accent-focus)] disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600 sm:w-auto">{busy ? "Preparing review..." : <>Review Registration <span aria-hidden="true">›</span></>}</button>
            </div> : step === 3 ? <div className="mx-auto flex w-full max-w-5xl flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
              <button type="button" onClick={() => { setStep(2); setMessage(""); window.scrollTo({ top: 0, behavior: "smooth" }); }} className="inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50">Back to waiver</button>
              <button disabled={busy || !selectedCategoriesAvailable} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-[var(--event-accent)] px-6 py-3 text-sm font-bold text-[var(--event-accent-foreground)] shadow-sm transition hover:bg-[var(--event-accent-hover)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--event-accent-focus)] disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600">Continue to Payment <span aria-hidden="true">›</span></button>
            </div> : step === 4 ? null : <div className="flex flex-col-reverse items-stretch gap-3 sm:flex-row sm:items-center sm:justify-end">
              {step === 1 && <button
                type="button"
                onClick={addRegistrant}
                disabled={registrants.length >= 10}
                className="inline-flex min-h-11 w-full items-center justify-center rounded-lg border border-[#0b2b5b] px-4 py-2.5 text-sm font-bold text-[#0b2b5b] transition hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
              >
                + Add another registrant{registrants.length >= 10 ? " (maximum 10)" : ""}
              </button>}
              <button
                disabled={busy || (step === 1 ? registrants.some((registrant) => !registrant.categoryId) : !selectedCategoriesAvailable)}
                className="min-h-11 w-full min-w-[220px] rounded-lg bg-[var(--event-accent)] px-6 py-3 text-sm font-bold text-[var(--event-accent-foreground)] shadow-sm transition hover:bg-[var(--event-accent-hover)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--event-accent-focus)] disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600 sm:w-auto"
              >
                {busy
                  ? step === 1 ? "Continuing..." : "Opening secure payment..."
                  : step === 1 && registrants.some((registrant) => !registrant.categoryId)
                    ? "Choose a race distance to continue"
                    : !selectedCategoriesAvailable
                      ? "Selected race distance unavailable"
                      : step === 1 ? "Continue" : `Continue to payment · ${peso(selectedTotal)}`}
              </button>
            </div>}
            {message && !(step === 4 && registrationSaved) && (
              <p role="status" aria-live="polite" className="text-center text-sm text-slate-600">
                {message}
              </p>
            )}
          </form>
        </section>
      </div>
      </div>
    </main>
  );
}
