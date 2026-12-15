-- Store organizer-saved appearance overrides per event. The empty object keeps
-- existing events in automatic mode and does not change public appearance.
ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS appearance_settings jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.events
  ADD CONSTRAINT events_appearance_settings_object
  CHECK (jsonb_typeof(appearance_settings) = 'object');
