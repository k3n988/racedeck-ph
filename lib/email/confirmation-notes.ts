type ContentPage = { page_key?: string | null; title?: string | null; content?: string | null };
type Schedule = { label?: string | null; scheduled_at?: string | null; notes?: string | null };
type Reminder = { reminder_type?: string | null; custom_schedule_at?: string | null; instructions?: string | null };
type KitConfig = { race_kit_items?: Array<{ item_name?: string | null; is_active?: boolean | null; details?: unknown }> | null };
const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

const normalize = (value: string) => value.toLocaleLowerCase().replace(/[^a-z0-9]/g, '');
const dateTime = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString('en-PH', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Asia/Manila' });
};

/** Pull only organizer-authored operational notes and race-kit claiming details. */
export function buildConfirmationAdditionalNotes({
  pages = [], kits = [], reminders = [], schedules = [],
}: {
  pages?: ContentPage[];
  kits?: KitConfig[];
  reminders?: Reminder[];
  schedules?: Schedule[];
} = {}): string {
  const entries: string[] = [];
  const seen = new Set<string>();
  const add = (value: unknown) => {
    if (typeof value !== 'string') return;
    const text = value.trim();
    if (!text || seen.has(text)) return;
    seen.add(text);
    entries.push(text);
  };

  for (const page of pages) {
    const identity = normalize(`${page.page_key ?? ''} ${page.title ?? ''}`);
    const titledAsNotes = /additionalnotes|racekitclaiming|racekitpickup/.test(identity);
    const customOperationalNotes = !/eventdetails|racemechanics|faqs/.test(identity)
      && /race[ -]?kit|claim(?:ing)?|pick[ -]?up|pre[ -]?race|race day/i.test(page.content ?? '');
    if (titledAsNotes || customOperationalNotes) add(page.content);
  }

  const locations = new Set<string>();
  for (const kit of kits) for (const item of kit.race_kit_items ?? []) {
    if (item.is_active === false || item.item_name?.trim().toLocaleLowerCase() !== 'race kit claiming') continue;
    const details = isRecord(item.details) ? item.details : {};
    add(details.description);
    for (const variant of Array.isArray(details.variants) ? details.variants : []) {
      const value = typeof variant === 'string' ? variant : variant && typeof variant === 'object' && 'name' in variant ? String(variant.name) : '';
      if (value.trim()) locations.add(value.trim());
    }
  }
  if (locations.size) add(`Race kit claiming locations: ${Array.from(locations).join(', ')}.`);

  for (const schedule of schedules) {
    if (!/race[ -]?kit|claim(?:ing)?|pick[ -]?up/i.test(schedule.label ?? '')) continue;
    const scheduleText = [schedule.label, schedule.scheduled_at ? dateTime(schedule.scheduled_at) : '', schedule.notes?.trim() ?? ''].filter(Boolean).join(' — ');
    add(scheduleText);
  }
  for (const reminder of reminders) {
    if (reminder.reminder_type !== 'race_kit_claiming_deadline') continue;
    if (reminder.custom_schedule_at) add(`Race kit claiming reminder: ${dateTime(reminder.custom_schedule_at)}.`);
    add(reminder.instructions);
  }
  return entries.join('\n\n');
}
