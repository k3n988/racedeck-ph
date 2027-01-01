"use client";

import { ToastFeedback } from '@/components/toast-feedback';
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { ContentEditor } from "@/components/organizer/content-editor";
import { MAX_RICH_CONTENT_LENGTH, richContentLength } from "@/lib/rich-text-content";
import { OptionalEventLinks } from "@/components/organizer/optional-event-links";
import { eventPlatformLinkIsValid, type OptionalEventLinkPlatform } from "@/lib/events/event-social-links";
import { composeEventDescription } from "@/lib/events/event-description";
import { DEFAULT_PERSONAL_INFORMATION_FIELDS, PERSONAL_INFORMATION_FIELDS as personalInformationFields } from "@/lib/registration-form/personal-information-fields";
import { Check, Copy, X } from "lucide-react";
import { BannerFrameEditor, type BannerFrame } from "@/components/organizer/banner-frame-editor";
import { manilaDateTimeToIso } from "@/lib/events/category-pricing";
import { variantOptionsPayload } from "@/lib/events/variant-options";
import { RACE_KIT_CLAIMING_ITEM, RACE_KIT_DELIVERY_OPTION } from "@/lib/events/race-kit";
import { DEFAULT_PARTICIPANT_WAIVER_CONTENT, DEFAULT_PARTICIPANT_WAIVER_TITLE, eventWaiverContentForTitle } from "@/lib/events/default-participant-waiver";
import { eventAssetUploadUrl } from "@/lib/events/event-asset-upload";

type KitItem = { kind: "product" | "inclusion"; name: string; description: string; quantity: number; variants: string[]; variantSlots: Record<string, string>; productImages: UploadValue[]; referenceImage: UploadValue; deliveryRates?: Array<{ id: string; name: string; description: string; price_cents: number }> };
type IncludedProduct = KitItem & { id: string; appliesTo: "all" | "selected"; categoryIds: string[] };
type DeliveryRateDraft = { id: string; name: string; description: string; price: string };
type SimpleInclusionDraft = { name: string; description: string; editingIndex: number | null };
type MerchandiseItem = { name: string; description: string; unitPrice: string; variants: string[]; variantSlots: Record<string, string>; images: UploadValue[] };
type Category = {
  id: string;
  // Persisted as the participant-facing category group name when group mode is selected.
  name: string;
  groupId: string | null;
  distance: string;
  capacity: string;
  fee: string;
  earlyBirdEnabled: boolean;
  earlyBirdFee: string;
  earlyBirdDeadline: string;
  gunStart: string;
  cutoff: string;
  kitItems: KitItem[];
};
type CategoryGroup = { id: string; name: string };
type UploadValue = { url: string; file: File | null };
type Sponsor = { name: string; logo: UploadValue };

function configuredPublicSiteOrigin() {
  const productionFallback = "https://racedeck-ph.vercel.app";
  const configuredUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (!configuredUrl) return process.env.NODE_ENV === "production" ? productionFallback : "";
  try {
    const url = new URL(configuredUrl);
    if (process.env.NODE_ENV === "production" && (url.protocol !== "https:" || url.hostname === "localhost" || url.hostname === "127.0.0.1")) {
      return productionFallback;
    }
    return url.origin;
  } catch {
    return process.env.NODE_ENV === "production" ? productionFallback : "";
  }
}

type RegistrationQuestion = {
  id: string;
  section_key: 'additional' | 'health';
  label: string;
  description: string;
  field_type: 'short_text' | 'long_text' | 'yes_no' | 'dropdown' | 'radio' | 'multi_select' | 'file_upload';
  is_required: boolean;
  options: string[];
  other_option: boolean;
  optionDraft: string;
};
function RegistrationQuestionPreview({ question }: { question: RegistrationQuestion }) {
  const [answer, setAnswer] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const choices = [...question.options, ...(question.field_type === "multi_select" && question.other_option ? ["Other (please specify)"] : [])];
  const isOtherSelected = selected.includes("Other (please specify)");

  return (
    <fieldset className="min-w-0 text-sm text-slate-800">
      <legend className="font-semibold">{question.label.trim() || "Enter a question above to preview it"}{question.is_required && <span className="text-orange-600"> *</span>}</legend>
      {question.description.trim() && <p className="mt-1 whitespace-pre-wrap text-xs text-slate-500">{question.description}</p>}
      {question.field_type === "short_text" && <input aria-label={`Preview answer for ${question.label || "question"}`} value={answer} onChange={(event) => setAnswer(event.target.value)} placeholder="Enter your answer" className={input} />}
      {question.field_type === "long_text" && <textarea aria-label={`Preview answer for ${question.label || "question"}`} value={answer} onChange={(event) => setAnswer(event.target.value)} placeholder="Enter your answer" rows={3} className={input} />}
      {question.field_type === "file_upload" && <input aria-label={`Preview file upload for ${question.label || "question"}`} type="file" className="mt-2 block w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />}
      {question.field_type === "dropdown" && <select aria-label={`Preview answer for ${question.label || "question"}`} value={answer} onChange={(event) => setAnswer(event.target.value)} className={input}><option value="">Select an option</option>{choices.map((choice) => <option key={choice} value={choice}>{choice}</option>)}</select>}
      {(question.field_type === "radio" || question.field_type === "yes_no") && (
        <div className="mt-2 space-y-2">
          {(question.field_type === "yes_no" ? ["Yes", "No"] : choices).map((choice) => (
            <label key={choice} className="flex w-fit cursor-pointer items-center gap-2 font-normal text-slate-700">
              <input type="radio" name={`preview-${question.id}`} value={choice} checked={answer === choice} onChange={() => setAnswer(choice)} className="h-5 w-5 accent-orange-600" />
              <span>{choice}</span>
            </label>
          ))}
        </div>
      )}
      {question.field_type === "multi_select" && (
        <div className="mt-2 flex flex-wrap gap-2">
          {choices.map((choice) => (
            <label key={choice} className="cursor-pointer">
              <input type="checkbox" checked={selected.includes(choice)} onChange={(event) => setSelected((current) => event.target.checked ? [...current, choice] : current.filter((item) => item !== choice))} className="peer sr-only" />
              <span className="inline-flex min-h-10 items-center rounded-lg border border-slate-300 bg-white px-4 py-2 font-medium text-slate-700 transition hover:border-orange-400 peer-checked:border-orange-600 peer-checked:bg-orange-50 peer-checked:text-orange-800 peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-orange-500">{choice}</span>
            </label>
          ))}
          {isOtherSelected && <input aria-label="Other preview answer" placeholder="Please specify" className={input} />}
        </div>
      )}
      {["radio", "dropdown", "multi_select"].includes(question.field_type) && choices.length === 0 && <p className="mt-2 text-xs font-normal text-slate-500">Add answer choices above to see them here.</p>}
    </fieldset>
  );
}
type EventPage = {
  id: string;
  title: string;
  type: "system" | "custom";
  visible: boolean;
  content: string;
};
const steps = [
  "Event Profile",
  "Dates & Location",
  "Categories, Pricing & Race Kit",
  "Content & Media",
  "Registration Setup",
  "Event Waiver",
  "Sponsors & Review",
];
const input =
  "mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal text-slate-900 caret-slate-900 outline-none [color-scheme:light] placeholder:text-slate-400 focus:border-orange-500 focus:ring-2 focus:ring-orange-100 disabled:bg-slate-100 disabled:text-slate-500";
const emptyUpload = (): UploadValue => ({ url: "", file: null });
const emptyKitItem = (kind: KitItem["kind"] = "product"): KitItem => ({ kind, name: "", description: "", quantity: 1, variants: [], variantSlots: {}, productImages: [], referenceImage: emptyUpload() });
const emptyIncludedProduct = (): IncludedProduct => ({ ...emptyKitItem("product"), id: crypto.randomUUID(), appliesTo: "all", categoryIds: [] });
const emptyMerchandiseItem = (): MerchandiseItem => ({ name: "", description: "", unitPrice: "", variants: [], variantSlots: {}, images: [] });
const hasValidOptionalVariantSlots = (variants: string[], variantSlots: Record<string, string>) => variants.every((variant) => {
  const value = variantSlots[variant]?.trim();
  return !value || (Number.isSafeInteger(Number(value)) && Number(value) >= 0 && Number(value) <= 1000000);
});
const hasRichContent = (value: string) => Boolean(value.replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").trim());
const toEventSlug = (value: string) => value.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const emptyCategory = (groupId: string | null = null, name = ""): Category => ({
  id: crypto.randomUUID(),
  name,
  groupId,
  distance: "",
  capacity: "",
  fee: "",
  earlyBirdEnabled: false,
  earlyBirdFee: "",
  earlyBirdDeadline: "",
  gunStart: "",
  cutoff: "",
  kitItems: [],
});

function TextField({
  label,
  value,
  onChange,
  error,
  type = "text",
  required = false,
  min,
  max,
  maxLength,
  step,
  placeholder,
  hint,
  onBlur,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  type?: string;
  required?: boolean;
  min?: string;
  max?: string;
  maxLength?: number;
  step?: string;
  placeholder?: string;
  hint?: string;
  onBlur?: () => void;
}) {
  return (
    <label className="block text-sm font-semibold text-slate-700">
      {label}
      {required && <span className="ml-1 text-orange-600">*</span>}
      <input
        required={required}
        type={type}
        min={min}
        max={max}
        maxLength={maxLength}
        step={step}
        placeholder={placeholder}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onBlur={onBlur}
        aria-invalid={Boolean(error)}
        className={`${input} ${error ? "border-red-500 focus:border-red-500 focus:ring-red-100" : ""}`}
      />
      {hint && <span className="mt-1.5 block text-xs font-normal leading-5 text-slate-500">{hint}</span>}
    </label>
  );
}
function Upload({
  label,
  value,
  onChange,
  wide = false,
  multiple = false,
  onRemove,
  frame,
  onFrameChange,
  profilePreview = false,
  required = false,
  error,
}: {
  label: string;
  value: UploadValue | UploadValue[];
  onChange: (file: File, url: string) => void;
  wide?: boolean;
  multiple?: boolean;
  onRemove?: (index: number) => void;
  frame?: BannerFrame;
  onFrameChange?: (value: BannerFrame) => void;
  profilePreview?: boolean;
  required?: boolean;
  error?: string;
}) {
  const [uploadError, setUploadError] = useState("");
  const previews = Array.isArray(value) ? value : [value];
  const containPreview = /chart|guide|logo/i.test(label);
  return (
    <div>
      <label className="block text-sm font-semibold text-slate-700">
        {label}
        {required && <span className="ml-1 text-orange-600">*</span>}
        <input
          type="file"
          multiple={multiple}
          accept="image/jpeg,image/png,image/webp"
          onChange={(event) => {
            const files = Array.from(event.target.files ?? []);
            const invalid = files.find((file) => !["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 10 * 1024 * 1024 || file.size === 0);
            if (invalid) {
              setUploadError(invalid.size > 10 * 1024 * 1024 ? `${invalid.name} is over 10 MB. Choose a smaller image.` : `${invalid.name} must be a JPG, PNG, or WEBP image.`);
              event.currentTarget.value = "";
              return;
            }
            setUploadError("");
            files.forEach((file) => onChange(file, URL.createObjectURL(file)));
            event.currentTarget.value = "";
          }}
          aria-required={required || undefined}
          aria-invalid={Boolean(uploadError || error)}
          className={`${input} ${uploadError || error ? "border-red-500 focus:border-red-500 focus:ring-red-100" : ""} file:mr-3 file:rounded-md file:border-0 file:bg-slate-100 file:px-3 file:py-1.5 file:text-sm file:font-semibold file:text-slate-700`}
        />
      </label>
      <p className="mt-1 text-xs text-slate-500">JPG, PNG, or WEBP · up to 10 MB{label.toLowerCase().includes("banner") ? " · landscape images work best" : label.toLowerCase().includes("logo") ? " · square images work best" : ""}</p>
      {uploadError && <p role="alert" className="mt-1 text-xs font-medium text-red-700">{uploadError}</p>}
      {!uploadError && error && <p role="alert" className="mt-1 text-xs font-medium text-red-700">{error}</p>}
      {!profilePreview && <div className="mt-2 flex flex-wrap gap-2">
        {previews
          .filter((item) => item.url)
          .filter((_, index) => !(wide && /banner/i.test(label) && frame && onFrameChange && index === 0))
          .map((item, index) => (
            <div key={`${item.url}-${index}`} className="relative">
              <Image src={item.url} alt={`${label} preview ${index + 1}`} width={wide ? 1200 : 96} height={wide ? 400 : 96} unoptimized className={`rounded-lg border ${containPreview ? "bg-slate-50 object-contain" : "object-cover"} ${wide ? "aspect-[3/1] w-full" : "h-24 w-24"}`} />
              {onRemove && <button type="button" onClick={() => onRemove(index)} aria-label={`Remove ${label.toLowerCase()} ${index + 1}`} className="absolute -right-2 -top-2 grid h-6 w-6 place-items-center rounded-full bg-white text-sm font-bold text-red-600 shadow ring-1 ring-slate-200">×</button>}
            </div>
          ))}
      </div>}
      {wide && /banner/i.test(label) && previews[0]?.url && frame && onFrameChange && <BannerFrameEditor src={previews[0].url} value={frame} onChange={onFrameChange} />}
      {profilePreview && /logo/i.test(label) && previews[0]?.url && frame && onFrameChange && <BannerFrameEditor src={previews[0].url} value={frame} onChange={onFrameChange} variant="logo" title="Event logo framing" />}
    </div>
  );
}

function KitItemEditor({ item, onChange, onRemove }: { item: KitItem; onChange: (item: KitItem) => void; onRemove: () => void }) {
  const [variantDraft, setVariantDraft] = useState("");
  const addVariant = () => {
    const variant = variantDraft.trim();
    if (!variant || item.variants.some((value) => value.toLowerCase() === variant.toLowerCase())) return;
    onChange({ ...item, variants: [...item.variants, variant], variantSlots: { ...item.variantSlots, [variant]: "" } });
    setVariantDraft("");
  };
  return <article className="mt-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
    <div className="mb-3 flex items-center justify-between gap-3"><div><h4 className="font-bold text-[#071b41]">{item.kind === "inclusion" ? "Simple inclusion" : "Included product"}</h4>{item.kind === "product" && <p className="text-xs text-slate-500">Participants choose a size, color, or other option.</p>}</div><button type="button" onClick={onRemove} className="rounded-lg px-2 py-1 text-sm font-bold text-red-600 hover:bg-red-50">Remove</button></div>
    <div className="grid gap-3 md:grid-cols-2">
      <label className="block text-sm font-semibold text-slate-700">{item.kind === "inclusion" ? "Inclusion name" : "Product name"}<input value={item.name} onChange={(event) => onChange({ ...item, name: event.target.value })} placeholder={item.kind === "inclusion" ? "e.g. E-certificate or Sports headband" : "e.g. Race singlet"} maxLength={160} className={input} /></label>
      <label className="block text-sm font-semibold text-slate-700">Description <span className="font-normal text-slate-400">(optional)</span><input value={item.description} onChange={(event) => onChange({ ...item, description: event.target.value })} placeholder={item.kind === "inclusion" ? "Add any helpful details" : "Add fabric, fit, or other helpful details"} maxLength={1000} className={input} /></label>
    </div>
    {item.kind === "product" && <><div className="mt-4">
      <label className="block text-sm font-semibold text-slate-700">Available variants <span className="font-normal text-slate-400">(sizes, colors, or other options)</span></label>
      <div className="mt-2 space-y-2">{item.variants.map((variant) => <div key={variant} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2"><span className="min-w-0 break-words text-sm font-semibold text-slate-700">{variant}</span><label className="flex shrink-0 items-center gap-2 whitespace-nowrap text-xs font-semibold text-slate-600">Slots (optional)<input type="number" min="0" max="1000000" step="1" inputMode="numeric" value={item.variantSlots[variant] ?? ""} onChange={(event) => onChange({ ...item, variantSlots: { ...item.variantSlots, [variant]: event.target.value } })} aria-label={`Optional private slot count for ${variant}`} placeholder="No limit" className="w-24 rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm font-normal outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-100" /></label><button type="button" onClick={() => { const variantSlots = { ...item.variantSlots }; delete variantSlots[variant]; onChange({ ...item, variants: item.variants.filter((value) => value !== variant), variantSlots }); }} className="rounded px-2 py-1 text-slate-600 hover:bg-white" aria-label={`Remove ${variant}`}>×</button></div>)}</div>
      <div className="mt-2 grid min-w-0 grid-cols-[minmax(0,1fr)_auto] gap-2"><input value={variantDraft} maxLength={80} onChange={(event) => setVariantDraft(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); addVariant(); } }} placeholder="Add a variant, e.g. Kids Small" className={`${input} mt-0`} /><button type="button" onClick={addVariant} disabled={!variantDraft.trim()} className="shrink-0 rounded-lg border border-orange-300 px-3 text-sm font-bold text-orange-700 disabled:opacity-50">Add</button></div>
    </div>
    <div className="mt-4 grid gap-4 lg:grid-cols-2">
      <Upload label="Product photos" value={item.productImages} multiple onChange={(file, url) => onChange({ ...item, productImages: [...item.productImages, { file, url }] })} onRemove={(imageIndex) => { const image = item.productImages[imageIndex]; if (image?.url.startsWith("blob:")) URL.revokeObjectURL(image.url); onChange({ ...item, productImages: item.productImages.filter((_, index) => index !== imageIndex) }); }} />
      <Upload label="Size chart or reference guide" value={item.referenceImage} onChange={(file, url) => { if (item.referenceImage.url.startsWith("blob:")) URL.revokeObjectURL(item.referenceImage.url); onChange({ ...item, referenceImage: { file, url } }); }} onRemove={() => { if (item.referenceImage.url.startsWith("blob:")) URL.revokeObjectURL(item.referenceImage.url); onChange({ ...item, referenceImage: emptyUpload() }); }} />
    </div>
    </>}
  </article>;
}

function MerchandiseEditor({ item, onChange, onRemove }: { item: MerchandiseItem; onChange: (item: MerchandiseItem) => void; onRemove: () => void }) {
  const descriptionId = useId();
  const [variantDraft, setVariantDraft] = useState("");
  const addVariant = () => { const variant = variantDraft.trim(); if (!variant || item.variants.some((value) => value.toLowerCase() === variant.toLowerCase())) return; onChange({ ...item, variants: [...item.variants, variant], variantSlots: { ...item.variantSlots, [variant]: "" } }); setVariantDraft(""); };
  return <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
    <div className="flex items-start justify-between gap-3"><div><p className="text-xs text-slate-500">Optional paid add-on available to every category.</p></div><button type="button" onClick={onRemove} className="rounded-lg px-2 py-1 text-sm font-bold text-red-600 hover:bg-red-50">Remove</button></div>
    <div className="mt-3 grid gap-3 md:grid-cols-2"><label className="block text-sm font-semibold text-slate-700">Product name<input value={item.name} onChange={(event) => onChange({ ...item, name: event.target.value })} placeholder="e.g. Event finisher shirt" className={input} /></label><label className="block text-sm font-semibold text-slate-700">Price (PHP)<input type="number" min="0.01" step="0.01" value={item.unitPrice} onChange={(event) => onChange({ ...item, unitPrice: event.target.value })} placeholder="450.00" className={input} /></label></div>
<div className="mt-3 grid min-w-0 gap-4 md:grid-cols-2"><div className="min-w-0"><label htmlFor={descriptionId} className="mb-1 block text-sm font-semibold text-slate-700">Description <span className="font-normal text-slate-400">(optional)</span></label><div className="min-w-0"><input id={descriptionId} value={item.description} onChange={(event) => onChange({ ...item, description: event.target.value })} placeholder="Add fabric, fit, or other helpful details" type="text" maxLength={1000} className={`${input} mt-0 min-w-0`} /><span className="mt-1 block text-xs font-normal text-slate-500">Leave blank if the product name, size options, and photos are enough.</span></div></div>
<div className="min-w-0"><label className="mb-1 block text-sm font-semibold text-slate-700">Variants <span className="font-normal text-slate-400">(optional, e.g. size or color)</span></label><div className="min-w-0"><div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] gap-2"><input value={variantDraft} onChange={(event) => setVariantDraft(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); addVariant(); } }} placeholder="Add option, e.g. Medium" className={`${input} mt-0 min-w-0`} /><button type="button" onClick={addVariant} disabled={!variantDraft.trim()} className="min-h-11 shrink-0 rounded-lg border border-orange-300 px-3 text-sm font-bold text-orange-700 disabled:opacity-50">Add</button></div><div className="mt-2 space-y-2">{item.variants.map((variant) => <div key={variant} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2"><span className="min-w-0 break-words text-sm font-semibold text-slate-700">{variant}</span><label className="flex shrink-0 items-center gap-2 whitespace-nowrap text-xs font-semibold text-slate-600">Slots (optional)<input type="number" min="0" max="1000000" step="1" inputMode="numeric" value={item.variantSlots[variant] ?? ""} onChange={(event) => onChange({ ...item, variantSlots: { ...item.variantSlots, [variant]: event.target.value } })} aria-label={`Optional private slot count for ${variant}`} placeholder="No limit" className="w-24 rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm font-normal outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-100" /></label><button type="button" onClick={() => { const variantSlots = { ...item.variantSlots }; delete variantSlots[variant]; onChange({ ...item, variants: item.variants.filter((value) => value !== variant), variantSlots }); }} aria-label={`Remove ${variant}`} className="rounded px-2 py-1 text-slate-600 hover:bg-white">×</button></div>)}</div></div></div>
    </div>
    <div className="mt-4"><Upload label="Merchandise photos" value={item.images} multiple onChange={(file, url) => onChange({ ...item, images: [...item.images, { file, url }] })} onRemove={(imageIndex) => { const image = item.images[imageIndex]; if (image?.url.startsWith("blob:")) URL.revokeObjectURL(image.url); onChange({ ...item, images: item.images.filter((_, index) => index !== imageIndex) }); }} /></div>
  </article>;
}

export default function CreateEventPage() {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [reviewedSteps, setReviewedSteps] = useState<boolean[]>(() => steps.map(() => false));
  const [attemptedSteps, setAttemptedSteps] = useState<boolean[]>([]);
  const [touchedFields, setTouchedFields] = useState<Record<string, boolean>>({});
  const [submissionAttempted, setSubmissionAttempted] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [saveProgress, setSaveProgress] = useState(0);
  const saveProgressTracker = useRef({ completed: 0, total: 1 });
  const [draftEventId, setDraftEventId] = useState<string | null>(null);
  const publicSiteOrigin = configuredPublicSiteOrigin();
  const [eventUrlCopyStatus, setEventUrlCopyStatus] = useState<"idle" | "copied" | "error">("idle");
  const [slugManuallyEdited, setSlugManuallyEdited] = useState(false);
  const [organizationSlug, setOrganizationSlug] = useState("");
  const [form, setForm] = useState({
    name: "",
    slug: "",
    tagline: "",
    facebook: "",
    description: "",
    eventDate: "",
    assemblyTime: "",
    registrationOpen: "",
    registrationClose: "",
    venue: "",
    address: "",
    mechanics: "",
    logo: emptyUpload(),
    banner: emptyUpload(),
  });
  const publicEventPath = form.slug ? `/events/${encodeURIComponent(form.slug)}` : "/events/your-event-name";
  const publicEventUrl = publicSiteOrigin ? `${publicSiteOrigin}${publicEventPath}` : publicEventPath;
  const validEventSlug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(form.slug) && form.slug.length <= 180;
  async function copyPublicEventUrl() {
    try {
      await navigator.clipboard.writeText(publicEventUrl);
      setEventUrlCopyStatus("copied");
      window.setTimeout(() => setEventUrlCopyStatus("idle"), 2000);
    } catch {
      setEventUrlCopyStatus("error");
    }
  }
  const [optionalLinks, setOptionalLinks] = useState<Partial<Record<OptionalEventLinkPlatform, string>>>({});
  const [bannerFrame, setBannerFrame] = useState<BannerFrame>({ x: 50, y: 50, zoom: 1 });
  const [logoFrame, setLogoFrame] = useState<BannerFrame>({ x: 50, y: 50, zoom: 1 });
  const [categories, setCategories] = useState<Category[]>([]);
  const [includedProducts, setIncludedProducts] = useState<IncludedProduct[]>([]);
  const [simpleInclusionDrafts, setSimpleInclusionDrafts] = useState<Record<number, SimpleInclusionDraft>>({});
  const [categoryMode, setCategoryMode] = useState<"groups" | "distances" | "general" | null>(null);
  const [categoryGroups, setCategoryGroups] = useState<CategoryGroup[]>([]);
  const [kitClaimingLocations, setKitClaimingLocations] = useState<string[]>([]);
  const [kitClaimingLocationDraft, setKitClaimingLocationDraft] = useState("");
  const [raceKitDeliveryEnabled, setRaceKitDeliveryEnabled] = useState(false);
  const [raceKitDeliveryRates, setRaceKitDeliveryRates] = useState<DeliveryRateDraft[]>([]);
  const [merchandise, setMerchandise] = useState<MerchandiseItem[]>([]);
  const [registrationQuestions, setRegistrationQuestions] = useState<RegistrationQuestion[]>([]);
  const [additionalInformationEnabled, setAdditionalInformationEnabled] = useState(false);
  const [registrationPersonalFields, setRegistrationPersonalFields] = useState<string[]>(DEFAULT_PERSONAL_INFORMATION_FIELDS);
  const [waiverContent, setWaiverContent] = useState(DEFAULT_PARTICIPANT_WAIVER_CONTENT);
  const [posters, setPosters] = useState<UploadValue[]>([]);
  const [eventPages, setEventPages] = useState<EventPage[]>([
    {
      id: "event-details",
      title: "Event Details",
      type: "system",
      visible: true,
      content: "",
    },
  ]);
  const [activePage, setActivePage] = useState("event-details");
  const [sponsors, setSponsors] = useState<Record<string, Sponsor[]>>({
    "Presented By": [],
    "Official Partners": [],
    "Supported By": [],
  });
  const saveSimpleInclusion = (categoryIndex: number) => {
    const draft = simpleInclusionDrafts[categoryIndex] ?? { name: "", description: "", editingIndex: null };
    const name = draft.name.trim();
    if (!name) return;
    setCategories((current) => current.map((category, index) => {
      if (index !== categoryIndex) return category;
      const kitItems = [...category.kitItems];
      const existing = draft.editingIndex === null ? null : kitItems[draft.editingIndex];
      if (existing) kitItems[draft.editingIndex!] = { ...existing, name, description: draft.description.trim() };
      else kitItems.push({ ...emptyKitItem("inclusion"), name, description: draft.description.trim() });
      return { ...category, kitItems };
    }));
    setSimpleInclusionDrafts((current) => ({ ...current, [categoryIndex]: { name: "", description: "", editingIndex: null } }));
  };
  useEffect(() => {
    let active = true;
    fetch("/api/organizer/organization", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) return null;
        return response.json() as Promise<{ slug?: string | null; name?: string | null }>;
      })
      .then((organization) => {
        if (!active || !organization) return;
        const slug = organization.slug?.trim() || (organization.name ? toEventSlug(organization.name) : "");
        setOrganizationSlug(slug);
      })
      .catch(() => {
        // Keep the URL preview usable while organization details are unavailable.
      });
    return () => { active = false; };
  }, []);
  const update = <K extends keyof typeof form>(
    key: K,
    value: (typeof form)[K],
  ) => setForm((current) => ({ ...current, [key]: value }));
  const completeSaveTask = () => {
    const tracker = saveProgressTracker.current;
    tracker.completed = Math.min(tracker.completed + 1, tracker.total);
    setSaveProgress(Math.min(99, Math.max(1, Math.floor((tracker.completed / tracker.total) * 100))));
  };
  const touchField = (key: string) => setTouchedFields((current) => current[key] ? current : { ...current, [key]: true });
  const shouldShowFieldError = (key: string, stepIndex: number) => Boolean(touchedFields[key] || attemptedSteps[stepIndex]);
  const addRegistrationQuestion = (section_key: RegistrationQuestion['section_key']) => setRegistrationQuestions((current) => [...current, {
    id: crypto.randomUUID(), section_key,
    label: section_key === 'health' ? 'Do you have any medical conditions or allergies we should know about?' : 'What running club or team are you part of?', description: '',
    field_type: section_key === 'health' ? 'multi_select' : 'radio', is_required: false, options: [], other_option: false, optionDraft: '',
  }]);
  const updateRegistrationQuestion = (id: string, changes: Partial<RegistrationQuestion>) => setRegistrationQuestions((current) => current.map((question) => question.id === id ? { ...question, ...changes } : question));
  const updatePage = (id: string, changes: Partial<EventPage>) =>
    setEventPages((current) =>
      current.map((page) => (page.id === id ? { ...page, ...changes } : page)),
    );
  const addCategoryGroup = () => setCategoryGroups((current) => [...current, { id: crypto.randomUUID(), name: "" }]);
  const addDistanceToGroup = (group: CategoryGroup) => setCategories((current) => [...current, emptyCategory(group.id, group.name)]);
  const removeCategory = (index: number) => {
    const remainingIds = categories.filter((_, categoryIndex) => categoryIndex !== index).map((category) => category.id);
    setCategories((current) => current.filter((_, categoryIndex) => categoryIndex !== index));
    if (categoryMode === "general" && categories.length === 1) setCategoryMode(null);
    setIncludedProducts((current) => current.map((product) => product.appliesTo === "selected" ? { ...product, categoryIds: product.categoryIds.filter((id) => remainingIds.includes(id)) } : product));
  };
  const updateCategoryGroup = (groupId: string, changes: Partial<CategoryGroup>) => {
    setCategoryGroups((current) => current.map((group) => group.id === groupId ? { ...group, ...changes } : group));
    if (changes.name !== undefined) setCategories((current) => current.map((category) => category.groupId === groupId ? { ...category, name: changes.name! } : category));
  };
  const capacity = useMemo(
    () => categories.length > 0 && categories.every((category) => category.capacity.trim())
      ? categories.reduce((sum, category) => sum + Number(category.capacity), 0)
      : null,
    [categories],
  );
  const productAppliesToCategory = (product: IncludedProduct, categoryId: string) => product.appliesTo === "all" || product.categoryIds.includes(categoryId);
  const categoryHasRequiredInclusion = (category: Category) => category.kitItems.some((item) => Boolean(item.name.trim())) || includedProducts.some((product) => Boolean(product.name.trim()) && productAppliesToCategory(product, category.id));
  const categoryIsValid = (category: Category) => {
    const opensLocal = form.registrationOpen ? `${form.registrationOpen}T00:00` : '';
    const closesLocal = form.registrationClose ? `${form.registrationClose}T23:59` : '';
    const earlyBirdPriceValid = !category.earlyBirdEnabled || Boolean(
      category.earlyBirdFee.trim() && Number.isFinite(Number(category.earlyBirdFee)) &&
      Number(category.earlyBirdFee) >= 0 && Number(category.earlyBirdFee) < Number(category.fee) &&
      category.earlyBirdDeadline && manilaDateTimeToIso(category.earlyBirdDeadline),
    );
    const earlyBirdWindowValid = !category.earlyBirdEnabled || Boolean(
      category.earlyBirdDeadline && manilaDateTimeToIso(category.earlyBirdDeadline) &&
      (!opensLocal || category.earlyBirdDeadline > opensLocal) &&
      (!closesLocal || category.earlyBirdDeadline <= closesLocal) &&
      (!form.eventDate || category.earlyBirdDeadline < `${form.eventDate}T23:59`),
    );
    return Boolean(
      category.name.trim().length <= 120 && (categoryMode === "general" || (category.distance.trim() && Number.isFinite(Number(category.distance)) && Number(category.distance) > 0 && Number(category.distance) <= 9999.99)) &&
      (!category.capacity.trim() || (Number.isInteger(Number(category.capacity)) && Number(category.capacity) > 0 && Number(category.capacity) <= 2147483647)) &&
      category.fee.trim() && Number.isFinite(Number(category.fee)) && Number(category.fee) >= 0 && Number(category.fee) <= 99999999.99 &&
      (categoryMode === "general" || categoryHasRequiredInclusion(category)) &&
      earlyBirdPriceValid &&
      earlyBirdWindowValid,
    );
  };
  const hasPhysicalRaceKit = includedProducts.some((item) => Boolean(item.name.trim())) || categories.flatMap((category) => category.kitItems).some((item) => item.kind === "product" && Boolean(item.name.trim())) || merchandise.some((item) => Boolean(item.name.trim()));
  const pickupLocationsReady = !hasPhysicalRaceKit || kitClaimingLocations.length > 0 || raceKitDeliveryEnabled;
  const categoriesReady = Boolean(categoryMode) && categories.length > 0 && (categoryMode !== "general" || categories.length === 1) && categories.every(categoryIsValid) && (categoryMode !== "groups" || categoryGroups.every((group) => group.name.trim() && categories.some((category) => category.groupId === group.id))) && pickupLocationsReady;
  const manilaToday = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const registrationWindowValid = Boolean(form.registrationOpen && form.registrationClose && form.registrationOpen < form.registrationClose && form.eventDate && form.registrationClose <= form.eventDate);
  const registrationFieldsValid = (!form.registrationOpen && !form.registrationClose) || registrationWindowValid;
  const optionalLinksValid = Object.entries(optionalLinks).every(([key, value]) => eventPlatformLinkIsValid(key as OptionalEventLinkPlatform, value ?? ""));
  const contactFieldsValid = eventPlatformLinkIsValid("facebook", form.facebook) && optionalLinksValid;
  const capacityValid = capacity === null || capacity <= 2147483647;
  const activeRegistrationQuestions = registrationQuestions.filter((question) => question.section_key !== 'additional' || additionalInformationEnabled);
  const registrationQuestionsReady = activeRegistrationQuestions.length <= 30 && activeRegistrationQuestions.every((question) => {
    const label = question.label.trim();
    if (!label || label.length > 160) return false;
    if (!["dropdown", "radio", "multi_select"].includes(question.field_type)) return true;
    const choices = [...question.options, ...(question.field_type === "multi_select" && question.other_option ? ["Other (please specify)"] : [])];
    return !question.optionDraft.trim() && choices.length >= 2 && choices.every((choice) => Boolean(choice.trim()) && choice.length <= 160) && new Set(choices.map((choice) => choice.trim().toLowerCase())).size === choices.length;
  });
  const normalizedCategoryKeys = categories.map((category) => `${(categoryMode === "groups" ? categoryGroups.find((group) => group.id === category.groupId)?.name : "")?.trim().toLocaleLowerCase() || ""}|${Number(category.distance) || ""}`);
  const hasDuplicateCategoryNames = normalizedCategoryKeys.some((key, index) => key.endsWith("|") ? false : normalizedCategoryKeys.indexOf(key) !== index);
  const categoryEntries = categories.map((category, index) => ({ category, index }));
  const categorySections: Array<{ group: CategoryGroup | null; entries: typeof categoryEntries }> = categoryMode === "groups"
    ? categoryGroups.map((group) => ({ group, entries: categoryEntries.filter(({ category }) => category.groupId === group.id) }))
    : [{ group: null, entries: categoryEntries }];
  const categoryErrorName = (category: Category, index: number) => {
    if (categoryMode === "general") return category.name.trim() || "General registration";
    const groupName = categoryMode === "groups" ? categoryGroups.find((group) => group.id === category.groupId)?.name.trim() : "";
    const distanceName = category.distance.trim() ? `${category.distance}K` : `Distance ${index + 1}`;
    return [groupName, distanceName].filter(Boolean).join(" · ");
  };
  const missing = [
    (!form.name.trim() || form.name.trim().length > 160) && "an event name (up to 160 characters)",
    (!form.slug.trim() || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(form.slug) || form.slug.length > 180) && "a valid public event URL slug",
    !form.eventDate && "event date",
    !categoryMode && "choose how to organize race categories",
    categoryMode === "groups" && categoryGroups.some((group) => !group.name.trim() || !categories.some((category) => category.groupId === group.id)) && "add a name and at least one distance to every category group",
    !registrationFieldsValid && "a valid registration date range",
    !eventPlatformLinkIsValid("facebook", form.facebook) && "a valid Facebook URL",
    !optionalLinksValid && "valid optional links",
    !capacityValid && "a total capacity below 2,147,483,647",
    !registrationQuestionsReady && "complete or remove unfinished registration questions",
    eventWaiverContentForTitle(waiverContent, form.name).length > 10000 && "event waiver content within 10,000 characters",
  ].filter(Boolean) as string[];
  const ready = missing.length === 0;
  const submissionChecks = [
    { label: "Event name", stepIndex: 0, complete: Boolean(form.name.trim() && form.name.trim().length <= 160) },
    { label: "Event date is today or later", stepIndex: 1, complete: Boolean(form.eventDate && form.eventDate >= manilaToday) },
    { label: "Venue and complete address", stepIndex: 1, complete: Boolean(form.venue.trim() && form.address.trim()) },
    { label: "Event description", stepIndex: 3, complete: Boolean((eventPages.find((page) => page.id === "event-details")?.content || form.description).replace(/<[^>]*>/g, ' ').replace(/&nbsp;|&#160;/gi, ' ').trim()) },
    { label: "At least one event poster", stepIndex: 3, complete: posters.length >= 1 },
    { label: "Registration opening and closing dates are valid", stepIndex: 1, complete: registrationWindowValid },
    { label: "Race categories and inclusions are complete", stepIndex: 2, complete: categoriesReady },
    { label: "Facebook link is provided; any extra contact links are valid", stepIndex: 0, complete: contactFieldsValid },
    { label: "Total category capacity is within the supported limit", stepIndex: 2, complete: capacityValid },
    { label: "Registration questions are complete (if added)", stepIndex: 4, complete: registrationQuestionsReady },
    { label: "Event waiver is complete or skipped", stepIndex: 5, complete: eventWaiverContentForTitle(waiverContent, form.name).length <= 10000 },
  ];
  const submissionReady = submissionChecks.every((check) => check.complete);
  const fieldCompletedSteps = [
    Boolean(form.name.trim() && contactFieldsValid),
    Boolean(form.eventDate && form.venue.trim() && form.address.trim()),
    categoriesReady,
    hasRichContent(eventPages.find((page) => page.id === "event-details")?.content || "") && posters.length >= 1,
    registrationQuestionsReady,
    eventWaiverContentForTitle(waiverContent, form.name).length <= 10000,
    ready && submissionReady,
  ];
  const validImage = (upload: UploadValue) => !upload.file || (upload.file.size > 0 && upload.file.size <= 10 * 1024 * 1024 && ["image/jpeg", "image/png", "image/webp"].includes(upload.file.type));
  const validateSetupStep = (stepIndex: number): string[] => {
    if (stepIndex === 0) {
      const errors: string[] = [];
      if (!form.name.trim()) errors.push("Enter an event name.");
      else if (form.name.trim().length > 160) errors.push("Event name must be 160 characters or fewer.");
      if (!form.slug.trim() || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(form.slug) || form.slug.length > 180) errors.push("Public URL slug must use lowercase letters, numbers, and single hyphens (up to 180 characters).");
      if (!form.facebook.trim()) errors.push("Enter the event Facebook link.");
      else if (!eventPlatformLinkIsValid("facebook", form.facebook)) errors.push("Facebook link must point to Facebook (for example, https://facebook.com/your-page).");
      if (!optionalLinksValid) errors.push("Complete or remove each optional link. The URL must match its selected platform.");
      if (!form.logo.url) errors.push("Upload an event logo or thumbnail.");
      if (!validImage(form.logo)) errors.push("Event logo must be a JPG, PNG, or WEBP image up to 10 MB.");
      if (!form.banner.url) errors.push("Upload an event banner image.");
      if (!validImage(form.banner)) errors.push("Banner must be a JPG, PNG, or WEBP image up to 10 MB.");
      return errors;
    }
    if (stepIndex === 1) {
      const errors: string[] = [];
      if (!form.eventDate) errors.push("Choose the event date.");
      else if (form.eventDate < manilaToday) errors.push("Event date cannot be in the past.");
      if (!form.registrationOpen) errors.push("Choose when registration opens.");
      if (!form.registrationClose) errors.push("Choose when registration closes.");
      if (form.registrationOpen && form.registrationClose && !registrationWindowValid) errors.push("Set registration opening before closing, and close registration no later than the event date.");
      if (!form.venue.trim()) errors.push("Enter the venue name.");
      if (!form.address.trim()) errors.push("Enter the complete event address.");
      return errors;
    }
    if (stepIndex === 2) {
      const errors: string[] = [];
      if (!categoryMode) errors.push("Choose grouped distances, distances only, or general registration without a distance.");
      if (categoryMode === "general" && categories.length !== 1) errors.push("Add one general registration option, or remove it to choose another format.");
      if (categoryMode === "groups") categoryGroups.forEach((group, index) => {
        const groupLabel = group.name.trim() || `Group ${index + 1}`;
        if (!group.name.trim()) errors.push(`${groupLabel}: enter a group name.`);
        if (!categories.some((category) => category.groupId === group.id)) errors.push(`${groupLabel}: add at least one race distance.`);
      });
      if (!categories.length) errors.push("Add at least one race category.");
      categories.forEach((category, index) => {
        const categoryLabel = categoryErrorName(category, index);
        if (category.name.trim().length > 120) errors.push(`${categoryLabel}: group name must be 120 characters or fewer.`);
        if (categoryMode !== "general" && (!category.distance.trim() || !Number.isFinite(Number(category.distance)) || Number(category.distance) <= 0 || Number(category.distance) > 9999.99)) errors.push(`${categoryLabel}: enter a distance greater than 0 and no more than 9,999.99 km.`);
        if (category.capacity.trim() && (!Number.isInteger(Number(category.capacity)) || Number(category.capacity) <= 0 || Number(category.capacity) > 2147483647)) errors.push(`${categoryLabel}: capacity must be a positive whole number or left blank for unlimited slots.`);
        if (!category.fee.trim() || !Number.isFinite(Number(category.fee)) || Number(category.fee) < 0 || Number(category.fee) > 99999999.99) errors.push(`${categoryLabel}: enter a registration fee from PHP 0 to PHP 99,999,999.99.`);
        if (categoryMode !== "general" && !categoryHasRequiredInclusion(category)) errors.push(`${categoryLabel}: add a simple inclusion or apply an included product to this race option.`);
        if (category.earlyBirdEnabled) {
          if (!category.earlyBirdFee.trim() || !Number.isFinite(Number(category.earlyBirdFee)) || Number(category.earlyBirdFee) < 0 || Number(category.earlyBirdFee) >= Number(category.fee)) errors.push(`${categoryLabel}: Early Bird price must be a valid amount lower than the regular registration fee.`);
          const deadline = manilaDateTimeToIso(category.earlyBirdDeadline);
          if (!deadline) errors.push(`${categoryLabel}: choose a valid Early Bird deadline.`);
          else {
            const deadlineLocal = category.earlyBirdDeadline;
            const opensAt = form.registrationOpen ? `${form.registrationOpen}T00:00` : "";
            const closesAt = form.registrationClose ? `${form.registrationClose}T23:59` : "";
            if (opensAt && deadlineLocal <= opensAt) errors.push(`${categoryLabel}: Early Bird deadline must be after event registration opens.`);
            if (closesAt && deadlineLocal > closesAt) errors.push(`${categoryLabel}: Early Bird deadline must be on or before event registration closes.`);
            if (form.eventDate && deadlineLocal >= `${form.eventDate}T23:59`) errors.push(`${categoryLabel}: Early Bird deadline must be before the event date ends.`);
          }
        }
        if (category.gunStart && !/^([01]\d|2[0-3]):[0-5]\d$/.test(category.gunStart)) errors.push(`${categoryLabel}: enter a valid 24-hour start time.`);
        if (category.cutoff && !/^([01]\d|2[0-3]):[0-5]\d$/.test(category.cutoff)) errors.push(`${categoryLabel}: enter a valid 24-hour cut-off time.`);
      });
      if (hasDuplicateCategoryNames) errors.push(categoryMode === "groups" ? "A race distance is duplicated within its group. Change the distance or group." : "A race distance is duplicated. Change the distance.");
      if (!capacityValid) errors.push("Combined category capacity exceeds the supported maximum. Lower one or more category capacities.");
      categories.forEach((category, categoryIndex) => category.kitItems.forEach((item, itemIndex) => {
        const itemLabel = `${categoryErrorName(category, categoryIndex)} · ${item.kind === "inclusion" ? `Simple inclusion ${itemIndex + 1}` : `Included product ${itemIndex + 1}`}${item.name.trim() ? ` “${item.name.trim()}”` : ""}`;
        const started = Boolean(item.name.trim() || item.description.trim() || item.variants.length || item.productImages.length || item.referenceImage.file || item.referenceImage.url);
        if (started && !item.name.trim()) errors.push(`${itemLabel}: enter a name or remove this empty item.`);
        if (item.name.trim().length > 160) errors.push(`${itemLabel}: name must be 160 characters or fewer.`);
        if (item.description.trim().length > 1000) errors.push(`${itemLabel}: description must be 1,000 characters or fewer.`);
        if (item.kind === "product") {
          if (item.variants.some((variant) => !variant.trim())) errors.push(`${itemLabel}: remove or complete each blank choice.`);
          if (item.name.trim().toLowerCase() !== "race kit claiming" && item.variants.some((variant) => variant.length > 80)) errors.push(`${itemLabel}: each choice must be 80 characters or fewer.`);
          if (new Set(item.variants.map((variant) => variant.trim().toLowerCase())).size !== item.variants.length) errors.push(`${itemLabel}: remove duplicate choices.`);
          if (item.variants.length > 40) errors.push(`${itemLabel}: use no more than 40 choices.`);
          if (!hasValidOptionalVariantSlots(item.variants, item.variantSlots)) errors.push(`${itemLabel}: each entered slot count must be a whole number from 0 to 1,000,000.`);
          if (item.productImages.length > 8) errors.push(`${itemLabel}: upload no more than 8 product photos.`);
          if (!item.productImages.every(validImage) || !validImage(item.referenceImage)) errors.push(`${itemLabel}: images must be JPG, PNG, or WEBP and no larger than 10 MB each.`);
        }
      }));
      includedProducts.forEach((item, index) => {
        const itemLabel = `Included product ${index + 1}${item.name.trim() ? ` “${item.name.trim()}”` : ""}`;
        const started = Boolean(item.name.trim() || item.description.trim() || item.variants.length || item.productImages.length || item.referenceImage.file || item.referenceImage.url);
        if (started && !item.name.trim()) errors.push(`${itemLabel}: enter a product name or remove this product.`);
        if (item.name.trim().length > 160) errors.push(`${itemLabel}: name must be 160 characters or fewer.`);
        if (item.description.trim().length > 1000) errors.push(`${itemLabel}: description must be 1,000 characters or fewer.`);
        if (item.appliesTo === "selected" && !categories.some((category) => item.categoryIds.includes(category.id))) errors.push(`${itemLabel}: choose at least one race option or apply it to all options.`);
        if (item.variants.some((variant) => !variant.trim())) errors.push(`${itemLabel}: remove or complete each blank choice.`);
        if (item.variants.some((variant) => variant.length > 80)) errors.push(`${itemLabel}: each choice must be 80 characters or fewer.`);
        if (new Set(item.variants.map((variant) => variant.trim().toLowerCase())).size !== item.variants.length) errors.push(`${itemLabel}: remove duplicate choices.`);
        if (item.variants.length > 40) errors.push(`${itemLabel}: use no more than 40 choices.`);
        if (!hasValidOptionalVariantSlots(item.variants, item.variantSlots)) errors.push(`${itemLabel}: each entered slot count must be a whole number from 0 to 1,000,000.`);
        if (item.productImages.length > 8) errors.push(`${itemLabel}: upload no more than 8 product photos.`);
        if (!item.productImages.every(validImage) || !validImage(item.referenceImage)) errors.push(`${itemLabel}: images must be JPG, PNG, or WEBP and no larger than 10 MB each.`);
      });
      if (hasPhysicalRaceKit && kitClaimingLocationDraft.trim()) errors.push("Race kit claiming: add the typed location to the options list or clear the input.");
      if (hasPhysicalRaceKit && kitClaimingLocations.length === 0 && !raceKitDeliveryEnabled) errors.push("Race kit claiming: add at least one pickup location or enable Race Kit Delivery for included products or optional merchandise.");
      if (hasPhysicalRaceKit && kitClaimingLocations.length > 40) errors.push("Race kit claiming: use no more than 40 pickup locations.");
      if (hasPhysicalRaceKit && kitClaimingLocations.some((location) => location.length > 160)) errors.push("Race kit claiming: each pickup location must be 160 characters or fewer.");
      if (raceKitDeliveryEnabled && raceKitDeliveryRates.length === 0) errors.push("Race Kit Delivery: add at least one delivery area and fee.");
      if (raceKitDeliveryEnabled && raceKitDeliveryRates.length > 30) errors.push("Race Kit Delivery: add no more than 30 delivery areas.");
      if (raceKitDeliveryEnabled && raceKitDeliveryRates.some((rate) => !rate.name.trim() || !rate.description.trim() || !rate.price.trim() || !Number.isFinite(Number(rate.price)) || Number(rate.price) < 0 || Number(rate.price) > 1000000)) errors.push("Race Kit Delivery: complete each area, description, and valid fee from PHP 0 to PHP 1,000,000.");
      if (raceKitDeliveryEnabled && new Set(raceKitDeliveryRates.map((rate) => rate.name.trim().toLowerCase())).size !== raceKitDeliveryRates.length) errors.push("Race Kit Delivery: each delivery area must have a unique name.");
      if (kitClaimingLocations.some((location) => location.toLowerCase() === RACE_KIT_DELIVERY_OPTION.toLowerCase())) errors.push(`Race kit pickup: “${RACE_KIT_DELIVERY_OPTION}” is reserved for the delivery option. Choose a different pickup location name.`);
      merchandise.forEach((item, index) => {
        const itemLabel = `Optional merchandise ${index + 1}${item.name.trim() ? ` “${item.name.trim()}”` : ""}`;
        const started = Boolean(item.name.trim() || item.description.trim() || item.unitPrice.trim() || item.variants.length || item.images.length);
        if (started && !item.name.trim()) errors.push(`${itemLabel}: enter a product name or remove this empty item.`);
        if (item.name.trim().length > 160) errors.push(`${itemLabel}: name must be 160 characters or fewer.`);
        if (item.description.trim().length > 1000) errors.push(`${itemLabel}: description must be 1,000 characters or fewer.`);
        if (started && (!item.unitPrice.trim() || !Number.isFinite(Number(item.unitPrice)) || Number(item.unitPrice) <= 0 || Number(item.unitPrice) > 1000000)) errors.push(`${itemLabel}: enter a price greater than PHP 0 and no more than PHP 1,000,000.`);
        if (item.variants.some((variant) => variant.length > 80)) errors.push(`${itemLabel}: each choice must be 80 characters or fewer.`);
        if (item.variants.some((variant) => !variant.trim())) errors.push(`${itemLabel}: remove or complete each blank choice.`);
        if (new Set(item.variants.map((variant) => variant.trim().toLowerCase())).size !== item.variants.length) errors.push(`${itemLabel}: remove duplicate choices.`);
        if (item.variants.length > 40) errors.push(`${itemLabel}: use no more than 40 choices.`);
        if (!hasValidOptionalVariantSlots(item.variants, item.variantSlots)) errors.push(`${itemLabel}: each entered slot count must be a whole number from 0 to 1,000,000.`);
        if (item.images.length > 8) errors.push(`${itemLabel}: upload no more than 8 photos.`);
        if (!item.images.every(validImage)) errors.push(`${itemLabel}: images must be JPG, PNG, or WEBP and no larger than 10 MB each.`);
      });
      return errors;
    }
    if (stepIndex === 3) {
      const errors: string[] = [];
      if (eventPages.some((page) => page.title.trim().length === 0 || page.title.trim().length > 80)) errors.push("Each content tab title must be 1 to 80 characters.");
      if (eventPages.some((page) => richContentLength(page.content) > MAX_RICH_CONTENT_LENGTH)) errors.push("Each content page must be 50,000 characters or fewer, excluding temporary image upload data.");
      if (posters.length < 1) errors.push("Upload at least one event poster.");
      if (!posters.every(validImage)) errors.push("Event posters must be JPG, PNG, or WEBP images up to 10 MB each.");
      const contentWithDataImages = eventPages.flatMap((page) => Array.from(page.content.matchAll(/src=[\"'](data:image\/[^\"']+)[\"']/gi), (match) => ({ page: page.title, source: match[1] })));
      for (const item of contentWithDataImages) {
        const match = item.source.match(/^data:image\/(jpeg|png|webp);base64,([a-z0-9+/=]+)$/i);
        if (!match) errors.push(`${item.page}: embedded images must be JPG, PNG, or WEBP. Remove the image and upload it using the event poster field.`);
        else if (Math.floor(match[2].length * 3 / 4) > 10 * 1024 * 1024) errors.push(`${item.page}: embedded images must be 10 MB or smaller.`);
      }
      return errors;
    }
    if (stepIndex === 4) {
      const errors: string[] = [];
      if (activeRegistrationQuestions.length > 30) errors.push("Add no more than 30 registration questions.");
      activeRegistrationQuestions.forEach((question, index) => {
        const number = index + 1;
        if (!question.label.trim()) errors.push(`Question ${number}: enter a question label.`);
        if (question.label.trim().length > 160) errors.push(`Question ${number}: keep the label to 160 characters or fewer.`);
        if (['dropdown', 'radio', 'multi_select'].includes(question.field_type)) {
          const choices = [...question.options, ...(question.field_type === 'multi_select' && question.other_option ? ['Other (please specify)'] : [])];
          if (question.optionDraft.trim()) errors.push(`Question ${number}: save or clear the unfinished answer choice.`);
          if (choices.length < 2) errors.push(`Question ${number}: add at least two answer choices.`);
          if (choices.some((choice) => !choice.trim() || choice.length > 160)) errors.push(`Question ${number}: choices must be 1 to 160 characters long.`);
          if (new Set(choices.map((choice) => choice.trim().toLowerCase())).size !== choices.length) errors.push(`Question ${number}: remove duplicate answer choices.`);
        }
      });
      return errors;
    }
    if (stepIndex === 5) {
      const errors: string[] = [];
      if (waiverContent.trim() && !eventWaiverContentForTitle(waiverContent, form.name).trim()) errors.push("Enter the event waiver terms or clear the waiver to skip it.");
      if (eventWaiverContentForTitle(waiverContent, form.name).length > 10000) errors.push("Event waiver content must be 10,000 characters or fewer.");
      return errors;
    }
    if (stepIndex === 6) {
      const errors: string[] = [];
      for (const [tier, list] of Object.entries(sponsors)) list.forEach((sponsor, index) => {
        if ((sponsor.logo.file || sponsor.logo.url) && !sponsor.name.trim()) errors.push(`${tier}, sponsor ${index + 1}: enter the sponsor name or remove the logo.`);
        if (sponsor.name.trim().length > 160) errors.push(`${tier}, sponsor ${index + 1}: name must be 160 characters or fewer.`);
        if (!validImage(sponsor.logo)) errors.push(`${tier}, sponsor ${index + 1}: logo must be a JPG, PNG, or WEBP image up to 10 MB.`);
      });
      return errors;
    }
    return [];
  };
  const currentStepErrors = validateSetupStep(step);
  const finalStepFeedback = steps.map((title, index) => ({
    title,
    index,
    errors: validateSetupStep(index),
    unmetChecks: submissionChecks.filter((check) => check.stepIndex === index && !check.complete).map((check) => check.label),
  })).filter((entry) => entry.errors.length > 0 || entry.unmetChecks.length > 0);
  const updateAttemptedStep = (index: number) => setAttemptedSteps((current) => current.map((attempted, currentIndex) => currentIndex === index ? true : attempted).concat(current.length <= index ? [true] : []));
  const navigateToStep = (target: number) => {
    if (busy) return;
    if (target > step && step <= 1) {
      const errors = validateSetupStep(step);
      if (errors.length > 0) {
        updateAttemptedStep(step);
        requestAnimationFrame(() => {
          const firstInvalid = document.querySelector<HTMLElement>('[aria-invalid="true"]');
          firstInvalid?.focus({ preventScroll: true });
          (firstInvalid ?? document.querySelector<HTMLElement>("[data-step-error]"))?.scrollIntoView({ behavior: "smooth", block: "center" });
        });
        return;
      }
    }
    setMessage("");
    setStep(target);
  };
  const continueToNextStep = () => {
    if (busy) return;
    setMessage("");
    const errors = validateSetupStep(step);
    if (errors.length > 0) {
      updateAttemptedStep(step);
      requestAnimationFrame(() => {
        const firstInvalid = document.querySelector<HTMLElement>('[aria-invalid="true"]');
        firstInvalid?.focus({ preventScroll: true });
        (firstInvalid ?? document.querySelector<HTMLElement>("[data-step-error]"))?.scrollIntoView({ behavior: "smooth", block: "center" });
      });
      return;
    }
    const nextStep = Math.min(steps.length - 1, step + 1);
    setReviewedSteps((current) => current.map((reviewed, index) => index === step ? true : reviewed));
    setStep(nextStep);
  };

  async function uploadAsset(
    eventId: string,
    kind: "logo" | "banner" | "poster" | "content_image" | "sponsor_logo" | "size_chart" | "race_kit_image" | "merchandise",
    file: File,
  ) {
    const data = new FormData();
    data.append("file", file);
    data.append("kind", kind);
    const response = await fetch(eventAssetUploadUrl(eventId, kind), {
      method: "POST",
      body: data,
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.error ?? `${kind} upload failed`);
    if (typeof body.url !== "string" || !body.url) throw new Error(`${kind} upload completed without a usable image URL.`);
    completeSaveTask();
    return body.url as string;
  }
  async function uploadInlineContentImages(eventId: string, content: string, pageKey: string) {
    const matches = Array.from(content.matchAll(/src=(["'])(data:image\/(jpeg|png|webp);base64,[^"']+)\1/gi));
    let result = content;
    for (let index = 0; index < matches.length; index += 1) {
      const match = matches[index];
      const source = match[2];
      const mime = `image/${match[3].toLowerCase()}`;
      const blob = await fetch(source).then((response) => response.blob());
      if (blob.size > 10 * 1024 * 1024) throw new Error("Images inserted into event content must be 10 MB or smaller.");
      const extension = mime === "image/jpeg" ? "jpg" : match[3].toLowerCase();
      const file = new File([blob], `${pageKey}-inline-${index + 1}.${extension}`, { type: mime });
      const url = await uploadAsset(eventId, "content_image", file);
      result = result.replace(match[0], `src=${match[1]}${url}${match[1]}`);
    }
    if (/src=["']data:image\//i.test(result)) throw new Error("Inline images must be JPG, PNG, or WEBP. Remove the unsupported image and upload it as a poster instead.");
    return result;
  }
  async function saveKit(
    eventId: string,
    categoryId: string | null,
    name: string,
    items: KitItem[],
    uploadedAssets = new Map<File, Promise<string>>(),
  ) {
    const uploadOnce = (upload: UploadValue, kind: Parameters<typeof uploadAsset>[1]) => {
      if (!upload.file) return Promise.resolve(upload.url || null);
      let saved = uploadedAssets.get(upload.file);
      if (!saved) {
        saved = uploadAsset(eventId, kind, upload.file);
        uploadedAssets.set(upload.file, saved);
      }
      return saved;
    };
    const payloadItems = await Promise.all(items.map(async (item, index) => {
      const itemName = item.name.trim();
      const referenceImageUrl = item.kind === "product"
        ? await uploadOnce(item.referenceImage, "size_chart")
        : null;
      const productImageUrls = item.kind === "product"
        ? await Promise.all(item.productImages.map((image) => uploadOnce(image, "race_kit_image")))
        : [];
      return {
        item_code: `${categoryId ?? "shared"}-${index + 1}-${itemName.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 30)}`,
        item_name: itemName,
        quantity: 1,
        details: { kind: item.kind === "inclusion" ? "text_inclusion" : "product", description: item.description.trim() || null, variants: item.kind === "product" ? variantOptionsPayload(item.variants, item.variantSlots) : [], product_image_urls: productImageUrls, reference_image_url: referenceImageUrl, ...(item.deliveryRates ? { delivery_rates: item.deliveryRates } : {}) },
        is_required: item.kind === "product" && item.variants.length > 0,
        is_active: true,
        display_order: index,
      };
    }));
    const configResponse = await fetch(`/api/organizer/events/${eventId}/race-kit-config`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ category_id: categoryId, name, description: null, status: "active", items: payloadItems }),
    });
    const config = await configResponse.json().catch(() => ({}));
    if (!configResponse.ok || !config.id) throw new Error(config.error ?? "Race kit configuration could not be saved.");
    if ((config.race_kit_items ?? []).length !== payloadItems.length) throw new Error("The database did not confirm all race kit items. Reopen the event and retry saving the kit.");
    completeSaveTask();
    const verifyResponse = await fetch(`/api/organizer/events/${eventId}/race-kit-config`);
    const verifyBody = await verifyResponse.json().catch(() => ({}));
    const savedConfig = (verifyBody.configs ?? []).find((entry: { id: string; category_id: string | null }) => entry.id === config.id && entry.category_id === categoryId);
    if (!verifyResponse.ok || !savedConfig || (savedConfig.race_kit_items ?? []).length !== payloadItems.length) {
      throw new Error("Race kit inclusions were not confirmed in the event setup. Reopen Categories & Pricing and save the kit again.");
    }
    completeSaveTask();
  }
  async function createEvent() {
    if (draftEventId) {
      router.push(`/organizer/events/${draftEventId}`);
      return;
    }
    setSubmissionAttempted(true);
    const firstInvalidStep = steps.findIndex((_, index) => validateSetupStep(index).length > 0);
    if (firstInvalidStep >= 0) {
      updateAttemptedStep(firstInvalidStep);
      setMessage("");
      setStep(firstInvalidStep);
      return;
    }
    if (!ready) {
      const targetStep = missing.includes("event date") || missing.includes("a valid registration date range") ? 1 : missing.includes("complete or remove the unfinished race category") || missing.some((item) => item.includes("total capacity")) ? 2 : 0;
      updateAttemptedStep(targetStep);
      setMessage("");
      setStep(targetStep);
      return;
    }
    const incompleteMerchandise = merchandise.some((item) => {
      const started = item.name.trim() || item.description.trim() || item.unitPrice.trim() || item.variants.length || item.images.length;
      return Boolean(started && (!item.name.trim() || !Number.isFinite(Number(item.unitPrice)) || Number(item.unitPrice) <= 0 || item.variants.length > 40 || !hasValidOptionalVariantSlots(item.variants, item.variantSlots) || item.images.length > 8));
    });
    if (incompleteMerchandise) {
      updateAttemptedStep(2);
      setMessage("");
      setStep(2);
      return;
    }
    const incompleteKit = includedProducts.some((item) => item.name.trim() && (item.variants.length > 40 || !hasValidOptionalVariantSlots(item.variants, item.variantSlots) || item.productImages.length > 8));
    if (incompleteKit) {
      updateAttemptedStep(2);
      setMessage("");
      setStep(2);
      return;
    }
    const plannedCategoryItems = categories.map((category) => [
      ...category.kitItems,
      ...includedProducts.filter((product) => product.name.trim() && productAppliesToCategory(product, category.id)),
    ].filter((item) => item.name.trim()));
    const kitFiles = new Set<File>();
    for (const item of plannedCategoryItems.flat()) {
      if (item.kind !== "product") continue;
      if (item.referenceImage.file) kitFiles.add(item.referenceImage.file);
      for (const image of item.productImages) if (image.file) kitFiles.add(image.file);
    }
    const contentPagesWillSave = eventPages.some((page) => page.type === "custom" || page.content.trim());
    const inlineImageUploads = eventPages.reduce((count, page) => count + Array.from(page.content.matchAll(/src=(["'])data:image\/(jpeg|png|webp);base64,[^"']+\1/gi)).length, 0);
    const savedMerchandise = merchandise.filter((item) => item.name.trim());
    const savedSponsors = Object.values(sponsors).flat().filter((sponsor) => sponsor.name.trim());
    const registrationOptionRequests = activeRegistrationQuestions.reduce((count, question) => count + question.options.length + (question.field_type === "multi_select" && question.other_option ? 1 : 0), 0);
    const plannedSaveTasks = 1
      + (waiverContent.trim() ? 2 : 0)
      + Number(Boolean(form.logo.file)) + Number(Boolean(form.banner.file))
      + 1 + inlineImageUploads + Number(contentPagesWillSave)
      + categories.length
      + plannedCategoryItems.filter((items) => items.length > 0).length * 2 + kitFiles.size
      + activeRegistrationQuestions.length + registrationOptionRequests
      + (hasPhysicalRaceKit ? 2 : 0)
      + savedMerchandise.reduce((count, item) => count + 1 + item.images.filter((image) => image.file).length, 0)
      + posters.filter((poster) => poster.file).length
      + savedSponsors.reduce((count, sponsor) => count + 1 + Number(Boolean(sponsor.logo.file)), 0);
    saveProgressTracker.current = { completed: 0, total: Math.max(1, plannedSaveTasks) };
    setSaveProgress(1);
    setBusy(true);
    setMessage("Creating event...");
    let createdEventId: string | null = null;
    try {
      const response = await fetch("/api/organizer/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: form.name,
          slug: form.slug || `event-${form.eventDate}-${Date.now()}`,
          description: null,
          event_date: form.eventDate,
          assembly_time: form.assemblyTime || null,
          venue: form.venue.trim() || null,
          address: form.address.trim() || null,
          social_links: {
            facebook: form.facebook.trim(),
            ...Object.fromEntries(Object.entries(optionalLinks).map(([key, value]) => [key, value.trim()])),
          },
          registration_opens_at: form.registrationOpen
            ? `${form.registrationOpen}T00:00:00+08:00`
            : null,
          registration_closes_at: form.registrationClose
            ? `${form.registrationClose}T23:59:59+08:00`
            : null,
          overall_capacity: capacity || null,
        }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok || !body.event?.id)
        throw new Error(body.error ?? "Event could not be created.");
      completeSaveTask();
      const eventId = body.event.id as string;
      createdEventId = eventId;
      setDraftEventId(eventId);
      if (waiverContent.trim()) {
        setMessage("Saving event waiver...");
        const waiverResponse = await fetch(`/api/organizer/events/${eventId}/waiver`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title: DEFAULT_PARTICIPANT_WAIVER_TITLE, content: eventWaiverContentForTitle(waiverContent, form.name).trim() }),
        });
        const waiver = await waiverResponse.json().catch(() => ({}));
        if (!waiverResponse.ok || !waiver.id) throw new Error(waiver.error ?? "Event waiver could not be saved.");
        completeSaveTask();
        const publishResponse = await fetch(`/api/organizer/events/${eventId}/waiver`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: waiver.id, action: "publish" }),
        });
        const publishedWaiver = await publishResponse.json().catch(() => ({}));
        if (!publishResponse.ok || publishedWaiver.status !== "published") throw new Error(publishedWaiver.error ?? "Event waiver could not be activated.");
        completeSaveTask();
      }
      setMessage("Saving event logo and banner...");
      // Save primary artwork immediately after the draft exists. Later setup
      // failures must not prevent the event logo or banner reaching storage.
      for (const [field, kind] of [["logo", "logo"], ["banner", "banner"]] as const) {
        const asset = form[field];
        if (!asset.file) continue;
        try {
          const url = await uploadAsset(eventId, kind, asset.file);
          if (asset.url.startsWith("blob:")) URL.revokeObjectURL(asset.url);
          update(field, { url, file: null });
        } catch (error) {
          const detail = error instanceof Error ? error.message : "upload failed";
          throw new Error(`${field === "logo" ? "Event logo" : "Banner image"} upload failed: ${detail}`);
        }
      }
      setMessage("Saving event setup...");
      const savedPages = await Promise.all(eventPages.map(async (page) => ({
        ...page,
        content: await uploadInlineContentImages(eventId, page.content, page.id),
      })));
      const detailsPage = savedPages.find((page) => page.id === "event-details")?.content ?? "";
      const descriptionContent = hasRichContent(detailsPage) ? detailsPage : form.description.trim();
      const combinedDescription = composeEventDescription(form.tagline, hasRichContent(descriptionContent) ? descriptionContent : "");
      const description = combinedDescription || null;
      const detailsResponse = await fetch(`/api/organizer/events/${eventId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ description, banner_position_x: bannerFrame.x, banner_position_y: bannerFrame.y, banner_zoom: bannerFrame.zoom, logo_position_x: logoFrame.x, logo_position_y: logoFrame.y, logo_zoom: logoFrame.zoom, registration_personal_fields: registrationPersonalFields }),
      });
      const detailsBody = await detailsResponse.json().catch(() => ({}));
      if (!detailsResponse.ok) throw new Error(detailsBody.error ?? "Event description could not be saved.");
      completeSaveTask();
      if (detailsBody.banner_frame_saved === false && (bannerFrame.x !== 50 || bannerFrame.y !== 50 || bannerFrame.zoom !== 1)) {
        throw new Error("The selected banner position was not saved. Apply the pending Supabase banner framing migration, then reopen the draft to set its position.");
      }
      if (detailsBody.logo_frame_saved === false && (logoFrame.x !== 50 || logoFrame.y !== 50 || logoFrame.zoom !== 1)) {
        throw new Error("The selected logo crop was not saved. Apply the pending Supabase logo framing migration, then reopen the draft to set its position.");
      }
      if (savedPages.some((page) => page.type === "custom" || page.content.trim())) {
        const contentResponse = await fetch(`/api/organizer/events/${eventId}/content-pages`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ pages: savedPages }),
        });
        const contentBody = await contentResponse.json().catch(() => ({}));
        if (!contentResponse.ok) throw new Error(contentBody.error ?? "Event content could not be saved.");
        completeSaveTask();
      }
      // Reuse uploaded asset URLs when an organizer selects the same local
      // file for more than one category item.
      const uploadedKitAssets = new Map<File, Promise<string>>();
      for (const category of categories) {
        const categoryGroup = categoryMode === "groups" ? categoryGroups.find((group) => group.id === category.groupId) : null;
        const categoryResponse = await fetch(
          `/api/organizer/events/${eventId}/categories`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              name: category.distance ? `${Number(category.distance)}K` : category.name.trim(),
              category_group_name: categoryGroup?.name.trim() || null,
              distance_km: category.distance.trim() ? Number(category.distance) : null,
              registration_fee: Number(category.fee),
              early_bird_fee: category.earlyBirdEnabled ? Number(category.earlyBirdFee) : null,
              early_bird_deadline: category.earlyBirdEnabled ? manilaDateTimeToIso(category.earlyBirdDeadline) : null,
              max_slots: category.capacity.trim() ? Number(category.capacity) : null,
              gun_start_time: category.gunStart || null,
              cutoff_time: category.cutoff || null,
              registration_availability: "not_yet_open",
            }),
          },
        );
        const categoryBody = await categoryResponse.json().catch(() => ({}));
        if (!categoryResponse.ok || !categoryBody.id)
          throw new Error(
            categoryBody.error ?? "A category could not be saved.",
          );
        completeSaveTask();
        const sharedProducts = includedProducts
          .filter((product) => product.name.trim() && productAppliesToCategory(product, category.id))
          .map(({ kind, name, description, quantity, variants, variantSlots, productImages, referenceImage }) => ({ kind, name, description, quantity, variants, variantSlots, productImages, referenceImage }));
        const items = [...category.kitItems, ...sharedProducts].filter((item) => item.name.trim());
        const categoryLabel = category.distance.trim() ? `${Number(category.distance)}K` : category.name.trim();
        const kitName = [categoryGroup?.name.trim(), categoryLabel].filter(Boolean).join(" · ");
        if (items.length) await saveKit(eventId, categoryBody.id, `${kitName} Race Kit`, items, uploadedKitAssets);
      }
      for (let index = 0; index < activeRegistrationQuestions.length; index += 1) {
        const question = activeRegistrationQuestions[index];
        const fieldResponse = await fetch(`/api/organizer/events/${eventId}/registration-form`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            label: question.label.trim(),
            description: question.description.trim(),
            field_type: question.field_type,
            section_key: question.section_key,
            is_required: question.is_required,
            is_active: true,
            display_order: index,
          }),
        });
        const savedField = await fieldResponse.json().catch(() => ({}));
        if (!fieldResponse.ok || !savedField.id) throw new Error(savedField.error ?? `Registration question “${question.label.trim()}” could not be saved.`);
        completeSaveTask();
        const optionLabels = [...question.options, ...(question.field_type === 'multi_select' && question.other_option ? ['Other (please specify)'] : [])];
        for (let optionIndex = 0; optionIndex < optionLabels.length; optionIndex += 1) {
          const label = optionLabels[optionIndex];
          const optionResponse = await fetch(`/api/organizer/events/${eventId}/registration-form/${savedField.id}/options`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ label, value: label, display_order: optionIndex }),
          });
          const savedOption = await optionResponse.json().catch(() => ({}));
          if (!optionResponse.ok) throw new Error(savedOption.error ?? `An answer choice for “${question.label.trim()}” could not be saved.`);
          completeSaveTask();
        }
      }
      if (hasPhysicalRaceKit) {
        await saveKit(eventId, null, RACE_KIT_CLAIMING_ITEM, [{
          kind: "product",
          name: RACE_KIT_CLAIMING_ITEM,
          description: raceKitDeliveryEnabled
            ? "Choose a pickup location or delivery to the address entered during registration."
            : "Choose where you plan to claim your included race kit.",
          quantity: 1,
          variants: [...kitClaimingLocations, ...(raceKitDeliveryEnabled ? [RACE_KIT_DELIVERY_OPTION] : [])],
          deliveryRates: raceKitDeliveryEnabled ? raceKitDeliveryRates.map((rate) => ({ id: rate.id, name: rate.name.trim(), description: rate.description.trim(), price_cents: Math.round(Number(rate.price) * 100) })) : [],
          variantSlots: {},
          productImages: [],
          referenceImage: emptyUpload(),
        }]);
      }
      for (const [index, item] of Array.from(merchandise.filter((entry) => entry.name.trim()).entries())) {
        const imageUrls = await Promise.all(item.images.map((image) => image.file ? uploadAsset(eventId, "merchandise", image.file) : image.url));
        const saved = await fetch(`/api/organizer/events/${eventId}/merchandise`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: item.name.trim(), description: item.description.trim() || null, unit_price: Number(item.unitPrice), variants: variantOptionsPayload(item.variants, item.variantSlots), image_urls: imageUrls, display_order: index }) });
        const savedBody = await saved.json().catch(() => ({}));
        if (!saved.ok) throw new Error(savedBody.error ?? "Additional merchandise could not be saved.");
        completeSaveTask();
      }
      for (const poster of posters)
        if (poster.file) await uploadAsset(eventId, "poster", poster.file);
      for (const [tier, list] of Object.entries(sponsors))
        for (const sponsor of list.filter((item) => item.name.trim())) {
          const logoUrl = sponsor.logo.file
            ? await uploadAsset(eventId, "sponsor_logo", sponsor.logo.file)
            : null;
          const saved = await fetch(
            `/api/organizer/events/${eventId}/partners`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                name: sponsor.name.trim(),
                partner_type: tier,
                logo_url: logoUrl,
              }),
            },
          );
          if (!saved.ok) {
            const body = await saved.json().catch(() => ({}));
            throw new Error(
              `${sponsor.name.trim()} (${tier}) could not be saved: ${body.error ?? "check the event's Sponsors & Partners setup and retry."}`,
            );
          }
          completeSaveTask();
        }
      setSaveProgress(100);
      setMessage("Draft created. Review the event, then submit it for RaceDeck approval.");
      router.push(`/organizer/events/${eventId}/preview`);
    } catch (error) {
      const rawDetail = error instanceof Error ? error.message : "Event could not be created.";
      const detail = rawDetail === "Event slug already exists"
        ? "That public event URL is already in use. Change the Public event URL in Event Profile, then try again."
        : rawDetail;
      setMessage(createdEventId ? `Draft event was saved, but setup is incomplete: ${detail} Open the draft to finish setup.` : detail);
    } finally {
      setBusy(false);
    }
  }
  const addSponsor = (tier: string) =>
    setSponsors((current) => ({
      ...current,
      [tier]: [...current[tier], { name: "", logo: emptyUpload() }],
    }));
  const editSponsor = (
    tier: string,
    index: number,
    changes: Partial<Sponsor>,
  ) =>
    setSponsors((current) => ({
      ...current,
      [tier]: current[tier].map((item, itemIndex) =>
        itemIndex === index ? { ...item, ...changes } : item,
      ),
    }));

  return (
    <main className="mx-auto w-full min-w-0 max-w-[1500px] space-y-6 p-4 sm:p-6">
      {message && (
        <ToastFeedback message={String(message)} tone="info"><p
          role="status"
          className="rounded-lg bg-slate-50 p-3 text-sm text-slate-700"
        >
          {message}
        </p></ToastFeedback>
      )}
      {draftEventId && <Link href={`/organizer/events/${draftEventId}`} className="inline-block rounded-lg border border-orange-300 bg-white px-3 py-2 text-sm font-bold text-orange-700">Open saved draft</Link>}
      <div className="grid w-full min-w-0 items-start gap-5 lg:grid-cols-[380px_minmax(0,1fr)]">
        <aside className="h-fit w-full min-w-0 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm lg:sticky lg:top-24">
          <p className="px-3 pb-3 text-xs font-bold uppercase tracking-widest text-slate-400">
            Event setup
          </p>
          {steps.map((item, index) => {
            const complete = reviewedSteps[index] && fieldCompletedSteps[index] && validateSetupStep(index).length === 0;
            return (
              <button
                key={item}
                disabled={busy}
                onClick={() => navigateToStep(index)}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-3 text-left text-sm font-bold disabled:cursor-wait disabled:opacity-60 ${step === index ? "bg-[#071b41] text-white" : "text-slate-600 hover:bg-slate-50"}`}
              >
                <span
                  className={`grid h-7 w-7 place-items-center rounded-full text-xs ${complete ? "bg-emerald-500 text-white" : step === index ? "bg-orange-500 text-white" : "bg-slate-100 text-slate-500"}`}
                >
                  {complete ? <Check size={15} strokeWidth={3} /> : index + 1}
                </span>
                <span className={`min-w-0 flex-1 ${index === 2 ? "whitespace-nowrap" : ""}`}>
                  {item}
                </span>
              </button>
            );
          })}
        </aside>
        <section className="flex w-full min-w-0 max-w-full flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7 lg:min-h-[700px] [&>*]:min-w-0">
          <p className="text-xs font-bold uppercase tracking-widest text-orange-600">
            Step {step + 1} of {steps.length}
          </p>
          <h2 className="mt-1 text-2xl font-black text-[#071b41]">
            {steps[step]}
          </h2>
          {attemptedSteps[step] && currentStepErrors.length > 0 && <div data-step-error role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900"><p className="font-bold">Fix these items before continuing:</p><ul className="mt-2 list-disc space-y-1 pl-5">{currentStepErrors.map((error) => <li key={error}>{error}</li>)}</ul></div>}
          {step === 0 && (
            <div className="mt-6 flex-1 space-y-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <TextField
                  label="Event name"
                  value={form.name}
                  onChange={(value) => {
                    update("name", value);
                    if (!slugManuallyEdited) update("slug", toEventSlug(value));
                  }}
                  maxLength={160}
                  required
                  onBlur={() => touchField("eventName")}
                  error={shouldShowFieldError("eventName", 0) ? (!form.name.trim() ? "Event name is required." : form.name.trim().length > 160 ? "Event name must be 160 characters or fewer." : undefined) : undefined}
                />
                <TextField
                  label="Event URL slug"
                  value={form.slug}
                  onChange={(value) => {
                    setSlugManuallyEdited(true);
                    update("slug", toEventSlug(value));
                  }}
                  maxLength={180}
                  onBlur={() => touchField("eventSlug")}
                  error={shouldShowFieldError("eventSlug", 0) && (!form.slug.trim() || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(form.slug) || form.slug.length > 180) ? "Use lowercase letters, numbers, and single hyphens (up to 180 characters)." : undefined}
                />
                <div className="-mt-3 min-w-0 space-y-2 text-xs text-slate-500 sm:col-span-2">
                  <div className="min-w-0 rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-slate-700">Public event details URL</span>
                      <button type="button" onClick={copyPublicEventUrl} disabled={!validEventSlug || !publicSiteOrigin} className="inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 font-semibold text-slate-700 transition hover:border-orange-400 hover:text-orange-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 disabled:cursor-not-allowed disabled:opacity-50" aria-label="Copy public event URL">
                        {eventUrlCopyStatus === "copied" ? <Check aria-hidden="true" className="h-3.5 w-3.5" /> : <Copy aria-hidden="true" className="h-3.5 w-3.5" />}
                        {eventUrlCopyStatus === "copied" ? "Copied" : "Copy link"}
                      </button>
                    </div>
                    <p className="mt-2 min-w-0 overflow-x-auto whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-2 font-medium text-[#071b41]" aria-label="Public event URL preview">{publicEventUrl}</p>
                    <p className="mt-1 text-slate-500">The public page becomes available after the event is published.</p>
                    <p aria-live="polite" className={eventUrlCopyStatus === "error" ? "mt-1 text-red-700" : "sr-only"}>{eventUrlCopyStatus === "error" ? "Could not copy the link. Select and copy the URL above." : ""}</p>
                  </div>
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <span className="shrink-0">Participant registration URL</span>
                    <p className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap rounded-lg bg-slate-50 px-3 py-2 font-medium text-slate-700">{publicSiteOrigin}/register/{organizationSlug || "your-organization"}/{form.slug || "your-event-name"}</p>
                  </div>
                </div>
                <TextField
                  label="Tagline (optional)"
                  value={form.tagline}
                  onChange={(value) => update("tagline", value)}
                  maxLength={180}
                />
                <TextField
                  label="Facebook link"
                  type="url"
                  required
                  value={form.facebook}
                  onChange={(value) => update("facebook", value)}
                  maxLength={2048}
                  onBlur={() => touchField("facebook")}
                  error={shouldShowFieldError("facebook", 0) ? (!form.facebook.trim() ? "Facebook link is required." : !eventPlatformLinkIsValid("facebook", form.facebook) ? "Enter a valid Facebook page URL." : undefined) : undefined}
                />
              </div>
              <div className="mt-5"><OptionalEventLinks links={optionalLinks} onChange={setOptionalLinks} /></div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Upload
                  label="Event logo / thumbnail"
                  required
                  value={form.logo}
                  error={shouldShowFieldError("eventLogo", 0) && !form.logo.url ? "Upload an event logo or thumbnail before continuing." : undefined}
                  onChange={(file, url) => {
                    if (form.logo.url.startsWith("blob:")) URL.revokeObjectURL(form.logo.url);
                    update("logo", { file, url });
                    setLogoFrame({ x: 50, y: 50, zoom: 1 });
                  }}
                  onRemove={() => {
                    if (form.logo.url.startsWith("blob:")) URL.revokeObjectURL(form.logo.url);
                    update("logo", emptyUpload());
                    setLogoFrame({ x: 50, y: 50, zoom: 1 });
                  }}
                  profilePreview
                  frame={logoFrame}
                  onFrameChange={setLogoFrame}
                />
                <Upload
                  label="Banner image"
                  required
                  value={form.banner}
                  error={shouldShowFieldError("eventBanner", 0) && !form.banner.url ? "Upload an event banner image before continuing." : undefined}
                  onChange={(file, url) => {
                    if (form.banner.url.startsWith("blob:")) URL.revokeObjectURL(form.banner.url);
                    update("banner", { file, url });
                    setBannerFrame({ x: 50, y: 50, zoom: 1 });
                  }}
                  onRemove={() => {
                    if (form.banner.url.startsWith("blob:")) URL.revokeObjectURL(form.banner.url);
                    update("banner", emptyUpload());
                    setBannerFrame({ x: 50, y: 50, zoom: 1 });
                  }}
                  frame={bannerFrame}
                  onFrameChange={setBannerFrame}
                  wide
                />
              </div>
            </div>
          )}
          {step === 1 && (
            <div className="mt-6 flex-1 space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <TextField
                  label="Event date"
                  type="date"
                  value={form.eventDate}
                  onChange={(value) => update("eventDate", value)}
                  min={manilaToday}
                  required
                  onBlur={() => touchField("eventDate")}
                  error={shouldShowFieldError("eventDate", 1) ? (!form.eventDate ? "Event date is required." : form.eventDate < manilaToday ? "Choose today or a future date." : undefined) : undefined}
                />
                <TextField
                  label="Assembly time (optional)"
                  type="time"
                  value={form.assemblyTime}
                  onChange={(value) => update("assemblyTime", value)}
                  hint="Participant arrival time before the race starts."
                />
                <TextField
                  label="Registration open"
                  type="date"
                  value={form.registrationOpen}
                  onChange={(value) => update("registrationOpen", value)}
                  required
                  onBlur={() => touchField("registrationOpen")}
                  error={shouldShowFieldError("registrationOpen", 1) ? (!form.registrationOpen ? "Registration opening date is required." : form.registrationClose && form.registrationOpen >= form.registrationClose ? "Choose an opening date before the closing date." : undefined) : undefined}
                  max={form.registrationClose || form.eventDate || undefined}
                />
                <TextField
                  label="Registration close"
                  type="date"
                  value={form.registrationClose}
                  onChange={(value) => update("registrationClose", value)}
                  required
                  onBlur={() => touchField("registrationClose")}
                  error={shouldShowFieldError("registrationClose", 1) ? (!form.registrationClose ? "Registration closing date is required." : form.registrationOpen && form.registrationClose <= form.registrationOpen ? "Choose a closing date after registration opens." : form.eventDate && form.registrationClose > form.eventDate ? "Registration must close no later than the event date." : undefined) : undefined}
                  max={form.eventDate || undefined}
                />
                {(shouldShowFieldError("registrationOpen", 1) || shouldShowFieldError("registrationClose", 1)) && form.registrationOpen && form.registrationClose && form.registrationOpen > form.registrationClose && (
                  <p className="sm:col-span-2 rounded bg-red-50 p-3 text-sm text-red-700">
                    Registration must open before it closes.
                  </p>
                )}
                {(shouldShowFieldError("registrationOpen", 1) || shouldShowFieldError("registrationClose", 1)) && form.registrationClose && form.eventDate && form.registrationClose > form.eventDate && <p className="sm:col-span-2 rounded bg-red-50 p-3 text-sm text-red-700">Registration must close no later than the event date.</p>}
              </div>
              <p className="text-xs text-slate-500">Set both registration dates before submitting for review.</p>
              <TextField label="Venue name" value={form.venue} onChange={(value) => update("venue", value)} required onBlur={() => touchField("venue")} error={shouldShowFieldError("venue", 1) && !form.venue.trim() ? "Venue name is required." : undefined} />
              <label className="block text-sm font-semibold text-slate-700">
                Complete address<span className="ml-1 text-orange-600">*</span>
                <textarea
                  value={form.address}
                  onChange={(event) => update("address", event.target.value)}
                  onBlur={() => touchField("address")}
                  required
                  aria-required="true"
                  aria-invalid={Boolean(shouldShowFieldError("address", 1) && !form.address.trim())}
                  placeholder="Enter the complete event location and address"
                  className={`${input} min-h-32 resize-y leading-6 ${shouldShowFieldError("address", 1) && !form.address.trim() ? "border-red-500 focus:border-red-500 focus:ring-red-100" : ""}`}
                />
                {shouldShowFieldError("address", 1) && !form.address.trim() && <span role="alert" className="mt-1 block text-xs font-medium text-red-700">Complete address is required.</span>}
              </label>
            </div>
          )}
          {step === 2 && (
            <div className="mt-6 flex-1 space-y-5">
              <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
                <fieldset className="border-b border-slate-200 pb-4">
                  <legend className="text-base font-semibold text-slate-800">Registration format</legend>
                  <div className="mt-3 space-y-3">
                    <label className={`flex w-fit items-center gap-3 text-base text-slate-700 ${categories.length > 0 || categoryGroups.length > 0 ? "cursor-not-allowed opacity-60" : "cursor-pointer"}`}>
                      <input type="radio" name="category-mode" value="groups" checked={categoryMode === "groups"} disabled={categories.length > 0 || categoryGroups.length > 0} onChange={() => setCategoryMode("groups")} className="h-5 w-5 shrink-0 accent-orange-600" />
                      <span>Group + distances</span>
                    </label>
                    <label className={`flex w-fit items-center gap-3 text-base text-slate-700 ${categories.length > 0 || categoryGroups.length > 0 ? "cursor-not-allowed opacity-60" : "cursor-pointer"}`}>
                      <input type="radio" name="category-mode" value="distances" checked={categoryMode === "distances"} disabled={categories.length > 0 || categoryGroups.length > 0} onChange={() => setCategoryMode("distances")} className="h-5 w-5 shrink-0 accent-orange-600" />
                      <span>Distances only</span>
                    </label>
                    <label className={`flex w-fit items-center gap-3 text-base text-slate-700 ${categories.length > 0 || categoryGroups.length > 0 ? "cursor-not-allowed opacity-60" : "cursor-pointer"}`}>
                      <input type="radio" name="category-mode" value="general" checked={categoryMode === "general"} disabled={categories.length > 0 || categoryGroups.length > 0} onChange={() => { setCategoryMode("general"); setCategoryGroups([]); setCategories([emptyCategory(null, "General registration")]); }} className="h-5 w-5 shrink-0 accent-orange-600" />
                      <span>No distance (general registration)</span>
                    </label>
                  </div>
                  {(categories.length > 0 || categoryGroups.length > 0) && <p className="mt-2 text-xs text-slate-500">The format is locked after you add an option. Remove the option to change it.</p>}
                </fieldset>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-orange-600">Registration options</p>
                    <p className="mt-1 max-w-3xl text-sm text-slate-600">Choose grouped race distances, individual distances, or one general registration option with no distance.</p>
                  </div>
                </div>
              {!categoryMode && <div className="rounded-xl border border-dashed border-slate-300 bg-white px-5 py-7 text-center"><p className="font-bold text-[#071b41]">Choose a format to begin</p><p className="mt-1 text-sm text-slate-600">Your race option fields will appear after you choose a format above.</p></div>}
              {categoryMode === "general" ? categories.map((category, index) => <section key={category.id} className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-wider text-slate-500">General registration</p><h3 className="mt-1 font-bold text-[#071b41]">No distance required</h3><p className="mt-1 max-w-2xl text-sm text-slate-600">Participants are automatically assigned this single registration option, so they won’t need to choose a race category.</p></div><button type="button" onClick={() => removeCategory(index)} className="text-sm font-bold text-red-600 hover:text-red-700">Remove option</button></div>
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <TextField label="Registration fee (PHP)" type="number" min="0" max="99999999.99" step="0.01" value={category.fee} onBlur={() => touchField(`category-${index}-fee`)} error={shouldShowFieldError(`category-${index}-fee`, 2) && (!category.fee.trim() || !Number.isFinite(Number(category.fee)) || Number(category.fee) < 0 || Number(category.fee) > 99999999.99) ? "Enter a fee from PHP 0 to PHP 99,999,999.99." : undefined} onChange={(value) => setCategories((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, fee: value } : item))} required />
                  <TextField label="Capacity (optional)" type="number" min="1" max="2147483647" step="1" value={category.capacity} onBlur={() => touchField(`category-${index}-capacity`)} error={shouldShowFieldError(`category-${index}-capacity`, 2) && Boolean(category.capacity.trim()) && (!Number.isInteger(Number(category.capacity)) || Number(category.capacity) <= 0 || Number(category.capacity) > 2147483647) ? "Use a positive whole number, or leave blank for unlimited slots." : undefined} onChange={(value) => setCategories((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, capacity: value } : item))} />
                  <p className="text-xs text-slate-500 sm:col-span-2">Set the fee to PHP 0.00 for free registration. Leave capacity blank for unlimited slots.</p>
                </div>
                <div className="mt-4 border-t border-slate-200 pt-4">
                  <h4 className="text-sm font-bold text-[#071b41]">Simple inclusions <span className="font-normal text-slate-500">(optional)</span></h4>
                  <p className="mt-1 text-xs text-slate-500">Add items covered by the general registration fee, such as an e-certificate or event materials.</p>
                  <div className="mt-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
                    <label className="block text-sm font-semibold text-slate-700">Inclusion name<input value={simpleInclusionDrafts[index]?.name ?? ""} onChange={(event) => setSimpleInclusionDrafts((current) => ({ ...current, [index]: { ...(current[index] ?? { name: "", description: "", editingIndex: null }), name: event.target.value } }))} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); saveSimpleInclusion(index); } }} placeholder="e.g. E-certificate" maxLength={160} className={`${input} mt-1`} /></label>
                    <div className="flex gap-2"><button type="button" disabled={!simpleInclusionDrafts[index]?.name.trim()} onClick={() => saveSimpleInclusion(index)} className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50">{simpleInclusionDrafts[index]?.editingIndex !== null && simpleInclusionDrafts[index]?.editingIndex !== undefined ? "Save" : "+ Add inclusion"}</button>{simpleInclusionDrafts[index]?.editingIndex !== null && simpleInclusionDrafts[index]?.editingIndex !== undefined && <button type="button" onClick={() => setSimpleInclusionDrafts((current) => ({ ...current, [index]: { name: "", description: "", editingIndex: null } }))} className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-600">Cancel</button>}</div>
                  </div>
                  {category.kitItems.some((item) => item.kind === "inclusion") ? <div className="mt-3 flex flex-wrap gap-2" aria-label="Added general registration inclusions">{category.kitItems.map((item, itemIndex) => item.kind === "inclusion" ? <span key={`general-inclusion-${itemIndex}`} className="inline-flex max-w-full items-center gap-1 rounded-full border border-slate-200 bg-white py-1 pl-3 pr-1 text-sm text-slate-700"><span className="max-w-64 truncate">{item.name || "Unnamed inclusion"}</span><button type="button" onClick={() => setSimpleInclusionDrafts((current) => ({ ...current, [index]: { name: item.name, description: item.description, editingIndex: itemIndex } }))} aria-label={`Edit ${item.name || "inclusion"}`} className="rounded-full px-2 py-1 text-xs font-semibold text-[#0b2b5b] hover:bg-slate-100">Edit</button><button type="button" onClick={() => setCategories((current) => current.map((entry, categoryIndex) => categoryIndex === index ? { ...entry, kitItems: entry.kitItems.filter((_, kitIndex) => kitIndex !== itemIndex) } : entry))} aria-label={`Remove ${item.name || "inclusion"}`} className="grid h-7 w-7 place-items-center rounded-full text-slate-500 hover:bg-red-50 hover:text-red-600"><X size={14} aria-hidden="true" /></button></span> : null)}</div> : <p className="mt-3 text-xs text-slate-500">No inclusions added.</p>}
                </div>
              </section>) : categorySections.map(({ group, entries }) => (
                <div key={group?.id ?? "distance-options"} className={group ? "space-y-4 rounded-xl border border-slate-200 bg-white p-4" : "space-y-4"}>
                  {group && <div className="rounded-lg border border-slate-200 bg-white p-4">
                    <div className="flex flex-wrap items-end gap-3">
                      <div className="min-w-60 flex-1"><TextField label={`Group ${categoryGroups.findIndex((entry) => entry.id === group.id) + 1} name`} value={group.name} maxLength={120} placeholder="e.g. Regular, Student, or VIP" error={shouldShowFieldError(`group-${group.id}-name`, 2) ? (!group.name.trim() ? "Enter a name for this group." : group.name.trim().length > 120 ? "Group name must be 120 characters or fewer." : undefined) : undefined} onBlur={() => touchField(`group-${group.id}-name`)} onChange={(value) => updateCategoryGroup(group.id, { name: value })} /></div>
                      <button type="button" onClick={() => addDistanceToGroup(group)} className="min-h-10 rounded-lg border border-orange-300 px-4 py-2 text-sm font-bold text-orange-700">+ Add distance</button>
                      <button type="button" onClick={() => { setCategoryGroups((current) => current.filter((entry) => entry.id !== group.id)); setCategories((current) => current.filter((category) => category.groupId !== group.id)); }} className="min-h-10 rounded-lg px-3 py-2 text-sm font-bold text-red-600 hover:bg-red-50">Remove group</button>
                    </div>
                  </div>}
                  {entries.map(({ category, index }) => (
                <div
                  key={index}
                  className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 sm:p-5"
                >
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
                    <div>
                      <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Race option {index + 1}</p>
                      <p className="mt-0.5 font-bold text-[#071b41]">{group?.name.trim() ? `${group.name.trim()} · ` : ""}{category.distance.trim() ? `${category.distance} km` : "Distance not set"}</p>
                    </div>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="sm:col-span-2">
                      <h4 className="text-sm font-bold text-[#071b41]">Race distance and capacity</h4>
                    </div>
                    <TextField
                      label="Distance (km)"
                      type="number"
                      min="0.01"
                      max="9999.99"
                      step="0.01"
                      value={category.distance}
                      onBlur={() => touchField(`category-${index}-distance`)}
                      error={shouldShowFieldError(`category-${index}-distance`, 2) && (!category.distance.trim() || !Number.isFinite(Number(category.distance)) || Number(category.distance) <= 0 || Number(category.distance) > 9999.99) ? "Enter a distance greater than 0 and no more than 9,999.99 km." : undefined}
                      onChange={(value) =>
                        setCategories((current) =>
                          current.map((item, itemIndex) =>
                            itemIndex === index
                              ? { ...item, distance: value }
                              : item,
                          ),
                        )
                      }
                      required
                    />
                    <TextField
                      label="Capacity (optional)"
                      type="number"
                      min="1"
                      max="2147483647"
                      step="1"
                      value={category.capacity}
                      onBlur={() => touchField(`category-${index}-capacity`)}
                      error={shouldShowFieldError(`category-${index}-capacity`, 2) && Boolean(category.capacity.trim()) && (!Number.isInteger(Number(category.capacity)) || Number(category.capacity) <= 0 || Number(category.capacity) > 2147483647) ? "Use a positive whole number, or leave blank for unlimited slots." : undefined}
                      onChange={(value) =>
                        setCategories((current) =>
                          current.map((item, itemIndex) =>
                            itemIndex === index
                              ? { ...item, capacity: value }
                              : item,
                          ),
                        )
                      }
                    />
                    <p className="-mt-2 text-xs text-slate-500 sm:col-span-2">Leave capacity blank for unlimited registration slots.</p>
                    <div className="sm:col-span-2 border-t border-slate-200 pt-4">
                      <h4 className="text-sm font-bold text-[#071b41]">Pricing &amp; registration dates</h4>
                      <p className="mt-1 text-xs text-slate-500">Set a regular fee and optionally add an early-bird price.</p>
                    </div>
                    <TextField
                      label="Registration Fee (PHP)"
                      type="number"
                      min="0"
                      max="99999999.99"
                      step="0.01"
                      value={category.fee}
                      onBlur={() => touchField(`category-${index}-fee`)}
                      error={shouldShowFieldError(`category-${index}-fee`, 2) && (!category.fee.trim() || !Number.isFinite(Number(category.fee)) || Number(category.fee) < 0 || Number(category.fee) > 99999999.99) ? "Enter a fee from PHP 0 to PHP 99,999,999.99." : undefined}
                      onChange={(value) =>
                        setCategories((current) =>
                          current.map((item, itemIndex) =>
                            itemIndex === index
                              ? { ...item, fee: value }
                              : item,
                          ),
                        )
                      }
                      required
                    />
                    <div className="flex min-h-[72px] items-center">
                      <label className="flex cursor-pointer items-center gap-2 text-sm font-bold text-[#071b41]">
                        <input type="checkbox" checked={category.earlyBirdEnabled} onChange={(event) => { touchField(`category-${index}-early-bird`); setCategories((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, earlyBirdEnabled: event.target.checked, earlyBirdFee: event.target.checked ? item.earlyBirdFee : "", earlyBirdDeadline: event.target.checked ? item.earlyBirdDeadline : "" } : item)); }} className="h-4 w-4 accent-orange-600" />
                        Early Bird pricing
                      </label>
                    </div>
                    {category.earlyBirdEnabled && <div className="sm:col-span-2 grid gap-4 sm:grid-cols-2">
                        <TextField label="Early Bird price (PHP)" type="number" min="0" max="99999999.99" step="0.01" value={category.earlyBirdFee} onBlur={() => touchField(`category-${index}-early-bird-fee`)} error={shouldShowFieldError(`category-${index}-early-bird-fee`, 2) && category.earlyBirdEnabled && (!category.earlyBirdFee.trim() || !Number.isFinite(Number(category.earlyBirdFee)) || Number(category.earlyBirdFee) < 0 || Number(category.earlyBirdFee) >= Number(category.fee)) ? "Enter an Early Bird price lower than the regular fee." : undefined} onChange={(value) => setCategories((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, earlyBirdFee: value } : item))} required />
                        <TextField label="Early Bird deadline" type="datetime-local" value={category.earlyBirdDeadline} onBlur={() => touchField(`category-${index}-early-bird-deadline`)} error={shouldShowFieldError(`category-${index}-early-bird-deadline`, 2) && category.earlyBirdEnabled && !manilaDateTimeToIso(category.earlyBirdDeadline) ? "Choose a valid Early Bird deadline." : undefined} onChange={(value) => setCategories((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, earlyBirdDeadline: value } : item))} required />
                    </div>}
                    <div className="sm:col-span-2 border-t border-slate-200 pt-4">
                      <h4 className="text-sm font-bold text-[#071b41]">Race-day timing <span className="font-normal text-slate-500">(optional)</span></h4>
                    </div>
                    <TextField
                      label="Category start time (optional)"
                      type="time"
                      value={category.gunStart}
                      onBlur={() => touchField(`category-${index}-gun-start`)}
                      onChange={(value) => setCategories((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, gunStart: value } : item))}
                      error={shouldShowFieldError(`category-${index}-gun-start`, 2) && category.gunStart && !/^([01]\d|2[0-3]):[0-5]\d$/.test(category.gunStart) ? "Enter a valid 24-hour time." : undefined}
                    />
                    <TextField
                      label="Category course cut-off (optional)"
                      type="time"
                      value={category.cutoff}
                      onBlur={() => touchField(`category-${index}-cutoff`)}
                      onChange={(value) => setCategories((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, cutoff: value } : item))}
                      error={shouldShowFieldError(`category-${index}-cutoff`, 2) && category.cutoff && !/^([01]\d|2[0-3]):[0-5]\d$/.test(category.cutoff) ? "Enter a valid 24-hour time." : undefined}
                    />
                    <p className="-mt-2 text-xs text-slate-500 sm:col-span-2">Category start and course cut-off times are optional. Leave them blank when the category follows the event schedule.</p>
                  </div>
                  <div className="mt-4 rounded-xl border border-slate-200 bg-white p-4">
                    <h3 className="font-bold text-[#071b41]">Simple inclusions for {[group?.name.trim(), category.distance.trim() ? `${category.distance}K` : ""].filter(Boolean).join(" · ") || "this race option"} <span className="text-orange-600">*</span></h3>
                    <p className="mt-1 text-sm text-slate-600">Add items included in the registration fee that do not need a size or option.</p>
                    <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3 sm:p-4">
                      <p className="mb-3 text-xs text-slate-600">Examples: finisher medal, race bib, and e-certificate.</p>
                      <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
                        <label className="block text-sm font-semibold text-slate-700">Inclusion name<input value={simpleInclusionDrafts[index]?.name ?? ""} onChange={(event) => setSimpleInclusionDrafts((current) => ({ ...current, [index]: { ...(current[index] ?? { name: "", description: "", editingIndex: null }), name: event.target.value } }))} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); saveSimpleInclusion(index); } }} placeholder="e.g. Finisher medal, race bib, e-certificate" maxLength={160} className={`${input} mt-1`} /></label>
                        <div className="flex gap-2"><button type="button" disabled={!simpleInclusionDrafts[index]?.name.trim()} onClick={() => saveSimpleInclusion(index)} className="min-h-10 rounded-lg border border-orange-300 bg-white px-3 py-2 text-sm font-bold text-orange-700 hover:bg-orange-50 disabled:cursor-not-allowed disabled:opacity-50">{simpleInclusionDrafts[index]?.editingIndex !== null && simpleInclusionDrafts[index]?.editingIndex !== undefined ? "Save" : "+ Add inclusion"}</button>{simpleInclusionDrafts[index]?.editingIndex !== null && simpleInclusionDrafts[index]?.editingIndex !== undefined && <button type="button" onClick={() => setSimpleInclusionDrafts((current) => ({ ...current, [index]: { name: "", description: "", editingIndex: null } }))} className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-600">Cancel</button>}</div>
                      </div>
                      {category.kitItems.some((item) => item.kind === "inclusion") ? <div className="mt-3 flex flex-wrap gap-2" aria-label="Added simple inclusions">{category.kitItems.map((item, itemIndex) => item.kind === "inclusion" ? <span key={`inclusion-chip-${itemIndex}`} className="inline-flex max-w-full items-center gap-1 rounded-full border border-slate-200 bg-white py-1 pl-3 pr-1 text-sm text-slate-700 shadow-sm"><span className="max-w-64 truncate">{item.name || "Unnamed inclusion"}</span><button type="button" onClick={() => setSimpleInclusionDrafts((current) => ({ ...current, [index]: { name: item.name, description: item.description, editingIndex: itemIndex } }))} aria-label={`Edit ${item.name || "inclusion"}`} className="rounded-full px-2 py-1 text-xs font-semibold text-[#0b2b5b] hover:bg-slate-100">Edit</button><button type="button" onClick={() => { setCategories((current) => current.map((entry, categoryIndex) => categoryIndex === index ? { ...entry, kitItems: entry.kitItems.filter((_, kitIndex) => kitIndex !== itemIndex) } : entry)); setSimpleInclusionDrafts((current) => current[index]?.editingIndex === itemIndex ? { ...current, [index]: { name: "", description: "", editingIndex: null } } : current); }} aria-label={`Remove ${item.name || "inclusion"}`} className="grid h-7 w-7 place-items-center rounded-full text-slate-500 hover:bg-red-50 hover:text-red-600"><X size={14} aria-hidden="true" /></button></span> : null)}</div> : <p className="mt-3 text-xs text-slate-500">Added inclusions will appear here.</p>}
                    </div>
                    {attemptedSteps[2] && !categoryHasRequiredInclusion(category) && <p className="mt-3 text-sm font-semibold text-red-600" role="alert">Add at least one simple inclusion or included product.</p>}
                  </div>
                  <button
                    type="button"
                    onClick={() => removeCategory(index)}
                    className="mt-4 text-left text-sm font-bold text-red-600"
                  >
                    Remove distance
                  </button>
                </div>
              ))}
                </div>
              ))}
              {categoryMode === "groups" ? <button type="button" onClick={addCategoryGroup} className="rounded-lg border border-orange-300 px-4 py-2 text-sm font-bold text-orange-700">+ {categoryGroups.length === 0 ? "Add first group" : "Add another group"}</button> : categoryMode === "distances" && <button
                type="button"
                onClick={() =>
                  setCategories((current) => [...current, emptyCategory()])
                }
                className="rounded-lg border border-orange-300 px-4 py-2 text-sm font-bold text-orange-700"
              >
                + {categories.length === 0 ? "Add first distance" : "Add another distance"}
              </button>}
              </section>

              {categoryMode && categories.length > 0 && <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div><h3 className="font-bold text-[#071b41]">Included products with choices</h3><p className="mt-1 max-w-2xl text-sm text-slate-600">Add each product once, then choose all race options or only the distances that include it. Use this for a finisher shirt or singlet with participant-selected sizes.</p></div>
                  <button type="button" onClick={() => setIncludedProducts((current) => [...current, emptyIncludedProduct()])} className="min-h-10 rounded-lg bg-orange-600 px-4 py-2 text-sm font-bold text-white hover:bg-orange-700">+ Add included product</button>
                </div>
                {includedProducts.length === 0 ? <p className="mt-4 rounded-xl border border-dashed border-slate-200 bg-slate-50 p-4 text-sm text-slate-500">No shared products yet. Add a product once to apply it across one or more race options.</p> : <div className="mt-4 space-y-4">{includedProducts.map((product) => <div key={product.id} className="rounded-xl border border-slate-200 bg-white p-3 sm:p-4">
                  <div className="grid gap-3 sm:grid-cols-[minmax(0,16rem)_1fr] sm:items-end">
                    <label className="block text-sm font-semibold text-slate-700">Applies to<select value={product.appliesTo} onChange={(event) => setIncludedProducts((current) => current.map((item) => item.id === product.id ? { ...item, appliesTo: event.target.value as IncludedProduct["appliesTo"] } : item))} className={input}><option value="all">All race options</option><option value="selected">Selected race options</option></select></label>
                    <p className="text-xs text-slate-500">Included in the registration fee. Participants choose a size or option during registration.</p>
                  </div>
                  {product.appliesTo === "selected" && <fieldset className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3"><legend className="px-1 text-sm font-semibold text-slate-700">Choose race options</legend><div className="flex flex-wrap gap-2">{categories.map((category, categoryIndex) => <label key={category.id} className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"><input type="checkbox" checked={product.categoryIds.includes(category.id)} onChange={(event) => setIncludedProducts((current) => current.map((item) => item.id === product.id ? { ...item, categoryIds: event.target.checked ? [...item.categoryIds, category.id] : item.categoryIds.filter((id) => id !== category.id) } : item))} className="h-4 w-4 accent-orange-600" />{categoryErrorName(category, categoryIndex)}</label>)}</div>{!categories.some((category) => product.categoryIds.includes(category.id)) && <p className="mt-2 text-xs font-medium text-red-700">Select at least one race option.</p>}</fieldset>}
                  <KitItemEditor item={product} onChange={(value) => setIncludedProducts((current) => current.map((item) => item.id === product.id ? { ...item, ...value } : item))} onRemove={() => setIncludedProducts((current) => current.filter((item) => item.id !== product.id))} />
                </div>)}</div>}
              </section>}

              {categoryMode && <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="font-bold text-[#071b41]">Race Kit Claiming</h3><p className="mt-1 max-w-2xl text-sm text-slate-600">Add the places where participants can collect their included race kit. You can also let them choose delivery to their registration address.</p></div><span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">{kitClaimingLocations.length} locations</span></div>
                <div className="mt-4 grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
                  <label className="block text-sm font-semibold text-slate-700" htmlFor="kit-claiming-location">Pickup location{hasPhysicalRaceKit && <span className="ml-1 text-orange-600">*</span>}<input id="kit-claiming-location" value={kitClaimingLocationDraft} maxLength={160} onChange={(event) => setKitClaimingLocationDraft(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); const next = kitClaimingLocationDraft.trim(); if (next && next.toLowerCase() !== RACE_KIT_DELIVERY_OPTION.toLowerCase() && kitClaimingLocations.length < 40 && !kitClaimingLocations.some((location) => location.toLowerCase() === next.toLowerCase())) { setKitClaimingLocations((current) => [...current, next]); setKitClaimingLocationDraft(""); } } }} placeholder="e.g. Bacolod City Government Center" className={input} /></label>
                  <button type="button" disabled={!kitClaimingLocationDraft.trim() || kitClaimingLocationDraft.trim().toLowerCase() === RACE_KIT_DELIVERY_OPTION.toLowerCase() || kitClaimingLocations.length >= 40 || kitClaimingLocations.some((location) => location.toLowerCase() === kitClaimingLocationDraft.trim().toLowerCase())} onClick={() => { const next = kitClaimingLocationDraft.trim(); if (!next || next.toLowerCase() === RACE_KIT_DELIVERY_OPTION.toLowerCase() || kitClaimingLocations.some((location) => location.toLowerCase() === next.toLowerCase())) return; setKitClaimingLocations((current) => [...current, next]); setKitClaimingLocationDraft(""); }} className="min-h-11 rounded-lg border border-orange-300 bg-white px-4 text-sm font-bold text-orange-700 disabled:cursor-not-allowed disabled:opacity-50">+ Add location</button>
                  <label className="inline-flex min-h-11 cursor-pointer items-center gap-2.5 text-sm font-semibold text-slate-800"><input type="checkbox" checked={raceKitDeliveryEnabled} onChange={(event) => { const enabled = event.target.checked; setRaceKitDeliveryEnabled(enabled); if (enabled && raceKitDeliveryRates.length === 0) setRaceKitDeliveryRates([{ id: crypto.randomUUID(), name: "", description: "", price: "" }]); }} className="h-4 w-4 shrink-0 accent-orange-600" /><span>Enable Race Kit Delivery</span></label>
                </div>
                {raceKitDeliveryEnabled && <div className="mt-4 space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2"><div><h4 className="text-sm font-bold text-[#071b41]">Delivery areas and fees</h4><p className="mt-1 text-xs leading-5 text-slate-600">Participants choosing delivery will select an area. Its fee is added to their checkout total.</p></div><button type="button" disabled={raceKitDeliveryRates.length >= 30} onClick={() => setRaceKitDeliveryRates((current) => [...current, { id: crypto.randomUUID(), name: "", description: "", price: "" }])} className="min-h-9 rounded-lg border border-orange-300 bg-white px-3 text-xs font-bold text-orange-800 disabled:opacity-50">+ Add delivery area</button></div>
                  {raceKitDeliveryRates.map((rate, rateIndex) => <div key={rate.id} className="grid gap-3 rounded-lg border border-slate-200 bg-white p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)_10rem_auto] sm:items-end">
                    <label className="block text-xs font-semibold text-slate-700">Area or rate name<input value={rate.name} maxLength={100} onChange={(event) => setRaceKitDeliveryRates((current) => current.map((item) => item.id === rate.id ? { ...item, name: event.target.value } : item))} placeholder="e.g. Around Luzon" className={input} /></label>
                    <label className="block text-xs font-semibold text-slate-700">Description<input value={rate.description} maxLength={240} onChange={(event) => setRaceKitDeliveryRates((current) => current.map((item) => item.id === rate.id ? { ...item, description: event.target.value } : item))} placeholder="e.g. Delivery to Luzon addresses" className={input} /></label>
                    <label className="block text-xs font-semibold text-slate-700">Delivery fee (PHP)<input type="number" min="0" max="1000000" step="0.01" inputMode="decimal" value={rate.price} onChange={(event) => setRaceKitDeliveryRates((current) => current.map((item) => item.id === rate.id ? { ...item, price: event.target.value } : item))} placeholder="150.00" className={input} /></label>
                    <button type="button" disabled={raceKitDeliveryRates.length <= 1} onClick={() => setRaceKitDeliveryRates((current) => current.filter((item) => item.id !== rate.id))} aria-label={`Remove delivery rate ${rate.name || rateIndex + 1}`} className="min-h-10 rounded-lg px-3 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40">Remove</button>
                  </div>)}
                </div>}
                {kitClaimingLocations.length > 0 ? <ul className="mt-3 flex flex-wrap gap-2" aria-label="Race kit pickup locations">{kitClaimingLocations.map((location, locationIndex) => <li key={`${location}-${locationIndex}`} className="inline-flex max-w-full items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm text-slate-700"><span className="break-words">{location}</span><button type="button" onClick={() => setKitClaimingLocations((current) => current.filter((_, index) => index !== locationIndex))} aria-label={`Remove ${location}`} className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-slate-500 hover:bg-orange-50 hover:text-orange-700"><X size={14} aria-hidden="true" /></button></li>)}</ul> : <p className={`mt-3 text-sm ${attemptedSteps[2] && hasPhysicalRaceKit && !raceKitDeliveryEnabled ? "font-semibold text-red-600" : "text-slate-500"}`} role={attemptedSteps[2] && hasPhysicalRaceKit && !raceKitDeliveryEnabled ? "alert" : undefined}>{hasPhysicalRaceKit ? raceKitDeliveryEnabled ? "Delivery is enabled; participants may choose it at registration." : "Add a pickup location or enable delivery to continue." : "Pickup locations are optional until you add a physical race kit item or paid merchandise."}</p>}
              </section>}

              <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-wider text-orange-700">Optional add-ons</p><p className="mt-1 max-w-2xl text-sm text-slate-600">Optional paid products sold separately from each category’s included race kit. Participants can choose these during registration.</p></div><button type="button" onClick={() => setMerchandise((current) => [...current, emptyMerchandiseItem()])} className="rounded-lg bg-orange-600 px-3 py-2 text-sm font-bold text-white hover:bg-orange-700">+ Add merchandise</button></div>
                {merchandise.length === 0 ? <div className="mt-4 rounded-lg border border-dashed border-slate-200 bg-white p-5 text-center text-sm text-slate-500">No additional merchandise. Your category inclusions remain unchanged.</div> : <div className="mt-4 space-y-3">{merchandise.map((item, index) => <MerchandiseEditor key={index} item={item} onChange={(value) => setMerchandise((current) => current.map((entry, itemIndex) => itemIndex === index ? value : entry))} onRemove={() => setMerchandise((current) => current.filter((_, itemIndex) => itemIndex !== index))} />)}</div>}
              </section>
            </div>
          )}
          {step === 3 && (
            <div className="mt-6 flex-1 space-y-5">
              <div className="relative">
                <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
                  {eventPages.map((page) => (
                    <button
                      type="button"
                      key={page.id}
                      onClick={() => setActivePage(page.id)}
                      className={`rounded-lg border px-3 py-2 text-sm font-bold ${activePage === page.id ? "border-orange-500 bg-orange-50 text-orange-700" : "border-slate-200 text-slate-600"}`}
                    >
                      {page.title}
                      {!page.visible && " (Hidden)"}
                    </button>
                  ))}
                </div>
              </div>
              {eventPages
                .filter((page) => page.id === activePage)
                .map((page) => (
                  <div
                    key={page.id}
                    className="rounded-xl border border-slate-200 p-4"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <h3 className="font-bold text-[#071b41]">{page.title}</h3>
                      <div className="flex gap-2">
                        {page.type === "custom" && (
                          <button
                            type="button"
                            onClick={() =>
                              setEventPages((current) =>
                                current.filter((item) => item.id !== page.id),
                              )
                            }
                            className="text-xs font-bold text-red-600"
                          >
                            Delete
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            updatePage(page.id, { visible: !page.visible })
                          }
                          className="text-xs font-bold text-slate-600"
                        >
                          {page.visible ? "Hide" : "Show"}
                        </button>
                      </div>
                    </div>
                    <ContentEditor
                      value={page.content}
                      onChange={(value) =>
                        updatePage(page.id, { content: value })
                      }
                    />
                  </div>
                ))}
              <div className="rounded-xl border border-slate-200 p-4">
                <Upload label="Event posters" value={posters} required error={attemptedSteps[3] && posters.length < 1 ? "Upload at least one event poster." : undefined} multiple onChange={(file, url) => setPosters((current) => [...current, { file, url }])} onRemove={(index) => setPosters((current) => { const removed = current[index]; if (removed?.url.startsWith("blob:")) URL.revokeObjectURL(removed.url); return current.filter((_, currentIndex) => currentIndex !== index); })} />
                {posters.length > 0 && <div className="mt-3 flex flex-wrap gap-2">{posters.map((poster, index) => <button type="button" key={`${poster.url}-${index}`} onClick={() => setPosters((current) => current.filter((_, itemIndex) => itemIndex !== index))} className="rounded border border-red-200 px-2 py-1 text-xs font-bold text-red-700">Remove poster {index + 1}</button>)}</div>}
              </div>
            </div>
          )}
          {step === 4 && (
            <div className="mt-6 flex-1 space-y-5">
              <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                <div className="bg-slate-100 px-4 py-3 text-xs font-bold uppercase tracking-wide text-[#071b41]">Personal Information</div>
                <div className="p-4 sm:p-5">
                  <p className="text-sm text-slate-600">Choose which standard details to collect. Required fields stay required when selected; optional fields can be left blank. Add event-specific questions below.</p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <label className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-slate-100 px-3 py-2 text-xs font-medium text-slate-700">
                      <input type="checkbox" checked={personalInformationFields.every((field) => registrationPersonalFields.includes(field.key))} onChange={(event) => setRegistrationPersonalFields(event.target.checked ? personalInformationFields.map((field) => field.key) : [])} className="h-4 w-4 accent-orange-600" />
                      Select all
                    </label>
                    {personalInformationFields.map((field) => (
                      <label key={field.key} className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-slate-100 px-3 py-2 text-xs font-medium text-slate-700">
                        <input type="checkbox" checked={registrationPersonalFields.includes(field.key)} onChange={(event) => setRegistrationPersonalFields((current) => event.target.checked ? [...current, field.key] : current.filter((key) => key !== field.key))} className="h-4 w-4 accent-orange-600" />
                        <span>{field.label}</span>
                        <span className={`text-xs font-semibold ${field.required ? "text-orange-700" : "text-slate-500"}`}>{field.required ? "Required" : "Optional"}</span>
                      </label>
                    ))}
                  </div>
                </div>
              </section>
              {(["health", "additional"] as const).map((sectionKey) => {
                const sectionQuestions = registrationQuestions.filter((question) => question.section_key === sectionKey);
                const sectionTitle = sectionKey === "health" ? "Health Information" : "Additional Information";
                return (
                  <section key={sectionKey} className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:p-5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2"><h3 className="font-bold text-[#071b41]">{sectionTitle}</h3>{sectionKey === 'additional' && <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-slate-600">Optional</span>}</div>
                        <p className="mt-1 text-sm text-slate-600">{sectionKey === "health" ? "Add medical or safety questions. Choose how participants answer each one." : "Add event-specific questions. Choose text, single-choice, or multiple-choice answers for each one."}</p>
                        {sectionKey === 'additional' && <label className="mt-2 inline-flex cursor-pointer items-center gap-2 text-sm font-semibold text-slate-700"><input type="checkbox" checked={additionalInformationEnabled} onChange={(event) => setAdditionalInformationEnabled(event.target.checked)} className="h-4 w-4 accent-orange-600" />Include this section in participant registration</label>}
                        {sectionKey === 'additional' && !additionalInformationEnabled && <p className="mt-1 text-xs text-slate-500">This section will be skipped unless you turn it on.</p>}
                      </div>
                      <button type="button" disabled={registrationQuestions.length >= 30} onClick={() => { if (sectionKey === 'additional') setAdditionalInformationEnabled(true); addRegistrationQuestion(sectionKey); }} className="min-h-10 rounded-lg border border-orange-300 bg-white px-4 py-2 text-sm font-bold text-orange-700 hover:bg-orange-50 disabled:cursor-not-allowed disabled:opacity-50">+ Add question</button>
                    </div>
                    <div className="space-y-4">
                      {sectionQuestions.map((question, index) => {
                        const hasChoices = ["dropdown", "radio", "multi_select"].includes(question.field_type);
                        const choices = [...question.options, ...(question.field_type === "multi_select" && question.other_option ? ["Other (please specify)"] : [])];
                        return (
                          <article key={question.id} className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
                            <div className="flex flex-wrap items-center justify-between gap-3">
                              <h4 className="font-bold text-[#071b41]">Question {index + 1}</h4>
                              <button type="button" onClick={() => setRegistrationQuestions((current) => current.filter((item) => item.id !== question.id))} className="rounded-lg px-3 py-2 text-sm font-semibold text-red-700 hover:bg-red-50">Remove</button>
                            </div>
                            <div className="mt-3 grid gap-4 sm:grid-cols-2">
                              <label className="block text-sm font-semibold text-slate-700">Question<input maxLength={160} value={question.label} onBlur={() => touchField(`question-${question.id}-label`)} aria-invalid={Boolean(shouldShowFieldError(`question-${question.id}-label`, 4) && (!question.label.trim() || question.label.trim().length > 160))} onChange={(event) => updateRegistrationQuestion(question.id, { label: event.target.value })} placeholder={sectionKey === "health" ? "e.g. Select any medical conditions that apply" : "e.g. Which running club are you part of?"} className={`${input} ${shouldShowFieldError(`question-${question.id}-label`, 4) && (!question.label.trim() || question.label.trim().length > 160) ? "border-red-500 focus:border-red-500 focus:ring-red-100" : ""}`} />{shouldShowFieldError(`question-${question.id}-label`, 4) && !question.label.trim() && <span role="alert" className="mt-1 block text-xs font-medium text-red-700">Enter a question.</span>}{shouldShowFieldError(`question-${question.id}-label`, 4) && question.label.trim().length > 160 && <span role="alert" className="mt-1 block text-xs font-medium text-red-700">Keep the question to 160 characters or fewer.</span>}</label>
                              <label className="block text-sm font-semibold text-slate-700">Answer type<select value={question.field_type} onChange={(event) => updateRegistrationQuestion(question.id, { field_type: event.target.value as RegistrationQuestion["field_type"] })} className={input}><option value="short_text">Short answer</option><option value="long_text">Paragraph</option><option value="yes_no">Yes / No</option><option value="dropdown">Dropdown list (choose one)</option><option value="radio">Radio choices (choose one)</option><option value="multi_select">Multiple-choice buttons (choose any)</option>{sectionKey === 'additional' && <option value="file_upload">File upload</option>}</select></label>
                            </div>
                            <label className="mt-4 block text-sm font-semibold text-slate-700">Instructions for participants<textarea maxLength={1000} rows={2} value={question.description} onChange={(event) => updateRegistrationQuestion(question.id, { description: event.target.value })} placeholder="Explain what participants should provide or upload." className={`${input} mt-1 resize-y`} /></label>
                            {question.field_type === "file_upload" && <p className="mt-2 text-xs text-slate-500">Participants can attach up to 5 files, 10 MB each. The organizer can download them from the registration details.</p>}
                            <label className="mt-4 inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-700"><input type="checkbox" checked={question.is_required} onChange={(event) => updateRegistrationQuestion(question.id, { is_required: event.target.checked })} className="h-4 w-4 accent-orange-600" /> Require participants to answer</label>
                            {question.field_type === "yes_no" && <p className="mt-3 text-sm text-slate-600">Yes and No are added automatically. See the participant preview below.</p>}
                            {hasChoices && <div className="mt-4 rounded-lg bg-slate-50 p-3">
                              <p className="text-sm font-bold text-[#071b41]">Answer choices <span className="font-normal text-slate-500">(add at least two)</span></p>
                              {choices.length > 0 && <ul className="mt-2 flex flex-wrap gap-2">{choices.map((choice, choiceIndex) => <li key={`${choice}-${choiceIndex}`} className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-700">{choice}{question.field_type === "multi_select" && question.other_option && choiceIndex === choices.length - 1 ? <span className="text-xs text-slate-400">(opens text answer)</span> : <button type="button" onClick={() => updateRegistrationQuestion(question.id, { options: question.options.filter((_, optionIndex) => optionIndex !== choiceIndex) })} aria-label={`Remove choice ${choice}`} className="font-bold text-red-600">×</button>}</li>)}</ul>}
                              <div className="mt-3 flex flex-col gap-2 sm:flex-row"><input maxLength={160} value={question.optionDraft} onChange={(event) => updateRegistrationQuestion(question.id, { optionDraft: event.target.value })} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); const value = question.optionDraft.trim(); if (value && !choices.some((choice) => choice.toLowerCase() === value.toLowerCase())) updateRegistrationQuestion(question.id, { options: [...question.options, value], optionDraft: "" }); } }} placeholder="Add an answer choice" className={`${input} mt-0`} /><button type="button" disabled={!question.optionDraft.trim() || choices.some((choice) => choice.toLowerCase() === question.optionDraft.trim().toLowerCase())} onClick={() => updateRegistrationQuestion(question.id, { options: [...question.options, question.optionDraft.trim()], optionDraft: "" })} className="min-h-10 shrink-0 rounded-lg border border-orange-300 px-4 text-sm font-bold text-orange-700 disabled:opacity-50">Add choice</button></div>
                              {question.field_type === "multi_select" && <label className="mt-3 inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-700"><input type="checkbox" checked={question.other_option} onChange={(event) => updateRegistrationQuestion(question.id, { other_option: event.target.checked })} className="h-4 w-4 accent-orange-600" /> Include an &quot;Other (please specify)&quot; option with a text field</label>}
                            </div>}
                          </article>
                        );
                      })}
                    </div>
                    {sectionQuestions.length > 0 && (
                      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                        <div className="bg-slate-100 px-4 py-3 text-xs font-bold uppercase tracking-wide text-[#071b41]">{sectionTitle} · participant preview</div>
                        <div className="grid gap-6 p-4 sm:grid-cols-2 lg:grid-cols-3 sm:p-5">
                          {sectionQuestions.map((question) => <RegistrationQuestionPreview key={`${question.id}-${question.field_type}`} question={question} />)}
                        </div>
                      </div>
                    )}
                  </section>
                );
              })}
            </div>
          )}
          {step === 5 && (
            <div className="mt-6 flex-1 space-y-5">
              <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div><h2 className="font-bold text-[#071b41]">Event waiver</h2><p className="mt-1 max-w-3xl text-sm text-slate-600">Participants review and accept this waiver during registration. Edit the provided terms, or clear the content to skip the waiver.</p></div>
                  <div className="flex flex-wrap gap-2"><button type="button" onClick={() => setWaiverContent(DEFAULT_PARTICIPANT_WAIVER_CONTENT)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">Restore default</button><button type="button" onClick={() => setWaiverContent('')} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">{waiverContent === DEFAULT_PARTICIPANT_WAIVER_CONTENT ? 'Delete default waiver content' : 'Clear waiver'}</button></div>
                </div>
                <label className="block text-sm font-semibold text-slate-700">Waiver terms and conditions<textarea value={waiverContent} onChange={(event) => setWaiverContent(event.target.value)} maxLength={10000} rows={18} placeholder="Write the terms participants must review and accept." className={`${input} min-h-72 resize-y leading-6`} /><span className="mt-1 block text-xs font-normal text-slate-500">Use {"{{EVENT_NAME}}"} where the event name should appear. It is filled automatically when the waiver is saved. {waiverContent.length}/10,000 characters.</span></label>
              </section>
            </div>
          )}
          {step === 6 && (
            <div className="mt-6 flex-1 space-y-5">
              <div className="grid gap-4 md:grid-cols-3">
                {Object.entries(sponsors).map(([tier, list]) => (
                  <div key={tier} className="rounded-xl border p-4">
                    <h3 className="font-bold text-[#071b41]">{tier}</h3>
                    {list.map((sponsor, index) => (
                      <div
                        key={index}
                        className="mt-3 space-y-2 rounded-lg bg-slate-50 p-3"
                      >
                        <TextField
                          label="Sponsor name"
                          value={sponsor.name}
                          onBlur={() => touchField(`sponsor-${tier}-${index}-name`)}
                          error={shouldShowFieldError(`sponsor-${tier}-${index}-name`, 6) ? ((sponsor.logo.file || sponsor.logo.url) && !sponsor.name.trim() ? "Enter the sponsor name or remove the logo." : sponsor.name.trim().length > 160 ? "Sponsor name must be 160 characters or fewer." : undefined) : undefined}
                          onChange={(value) =>
                            editSponsor(tier, index, { name: value })
                          }
                        />
                        <Upload
                          label="Sponsor logo file"
                          value={sponsor.logo}
                          onChange={(file, url) => {
                            if (sponsor.logo.url.startsWith("blob:")) URL.revokeObjectURL(sponsor.logo.url);
                            editSponsor(tier, index, { logo: { file, url } })
                          }}
                          onRemove={() => {
                            if (sponsor.logo.url.startsWith("blob:")) URL.revokeObjectURL(sponsor.logo.url);
                            editSponsor(tier, index, { logo: emptyUpload() });
                          }}
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setSponsors((current) => ({
                              ...current,
                              [tier]: list.filter(
                                (_, itemIndex) => itemIndex !== index,
                              ),
                            }))
                          }
                          className="text-sm font-bold text-red-600"
                        >
                          Remove sponsor
                        </button>
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() => addSponsor(tier)}
                      className="mt-3 rounded-lg border border-orange-300 px-3 py-2 text-sm font-bold text-orange-700"
                    >
                      + Add sponsor
                    </button>
                  </div>
                ))}
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-5 text-sm">
                <h3 className="font-bold text-[#071b41]">Ready to submit for review</h3>
                <p className="mt-1 text-slate-600">You can save a draft now and finish these items later. RaceDeck requires all checks before the event can be submitted.</p>
                <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                  {submissionChecks.map((check) => <li key={check.label} className={`flex items-center gap-2 ${check.complete ? "text-emerald-700" : "text-slate-600"}`}><span aria-hidden="true" className="font-bold">{check.complete ? "✓" : "○"}</span>{check.label}</li>)}
                </ul>
                {submissionReady && <p className="mt-3 font-semibold text-emerald-700">Event details are complete for review.</p>}
                {!submissionReady && !submissionAttempted && <p className="mt-3 text-sm text-slate-600">Required details will be checked when you create the draft. You can go back to any step to update your information.</p>}
                {submissionAttempted && missing.length > 0 && <p role="alert" className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm font-semibold text-amber-900">Fix before creating the draft: {missing.join(", ")}.</p>}
                {submissionAttempted && finalStepFeedback.length > 0 && <div role="alert" className="mt-3 space-y-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
                  <p className="font-bold">Complete these items before submitting for review:</p>
                  {finalStepFeedback.map(({ title, index, errors, unmetChecks }) => <div key={title} className="rounded-lg border border-amber-200 bg-white p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2"><h4 className="font-bold">Step {index + 1}: {title}</h4><button type="button" onClick={() => { setStep(index); window.scrollTo({ top: 0, behavior: "smooth" }); }} className="rounded-md border border-amber-300 px-2.5 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-100">Go to step</button></div>
                    {unmetChecks.length > 0 && <ul className="mt-2 list-disc space-y-1 pl-5">{unmetChecks.map((check) => <li key={check}>{check}</li>)}</ul>}
                    {errors.length > 0 && <ul className="mt-2 list-disc space-y-1 pl-5">{errors.map((error, errorIndex) => <li key={`${errorIndex}-${error}`}>{error}</li>)}</ul>}
                  </div>)}
                </div>}
                <p className="mt-2 text-xs leading-5 text-slate-600">RaceDeck can accept the review request only when your organization is approved and active. You can save this as a draft and finish optional setup later.</p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => void createEvent()}
                className="rounded-lg bg-orange-600 px-4 py-2 text-sm font-bold text-white disabled:bg-slate-400"
              >
                {busy ? "Creating..." : "Create Draft Event"}
              </button>
              {busy && <section aria-label="Event creation progress" aria-live="polite" className="mt-4 max-w-2xl rounded-xl border border-slate-200 bg-white p-4">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-sm font-semibold text-slate-800">{message || "Creating your event draft..."}</p>
                  <span className="shrink-0 text-sm font-bold tabular-nums text-orange-700">{saveProgress}%</span>
                </div>
                <div role="progressbar" aria-label="Event creation progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={saveProgress} className="mt-3 h-2.5 overflow-hidden rounded-full bg-slate-100">
                  <div className="h-full rounded-full bg-orange-600 transition-[width] duration-300 ease-out" style={{ width: `${saveProgress}%` }} />
                </div>
                <p className="mt-2 text-xs text-slate-600">Keep this page open while RaceDeck saves your event and uploads its images.</p>
              </section>}
            </div>
          )}
          <div className="mt-8 flex justify-between border-t pt-5">
            <button
              type="button"
              disabled={step === 0 || busy}
              onClick={() => setStep((current) => current - 1)}
              className="rounded-lg border px-4 py-2 text-sm font-bold disabled:opacity-40"
            >
              &larr; Back
            </button>
            {step < steps.length - 1 && (
              <button
                type="button"
                onClick={() => {
                  continueToNextStep();
                }}
                className="rounded-lg bg-[#071b41] px-4 py-2 text-sm font-bold text-white"
              >
                Next &rarr;
              </button>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
