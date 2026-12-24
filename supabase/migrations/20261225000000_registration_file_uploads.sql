ALTER TYPE public.custom_field_type ADD VALUE IF NOT EXISTS 'file_upload';

ALTER TABLE public.event_registration_fields
  ADD COLUMN IF NOT EXISTS description text NOT NULL DEFAULT '';

ALTER TABLE public.event_registration_fields
  ADD CONSTRAINT event_registration_fields_description_length_check
  CHECK (char_length(description) <= 1000);
