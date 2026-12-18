-- SES acceptance is not inbox delivery. Keep each provider state distinct.
alter type public.email_status add value if not exists 'accepted';
alter type public.email_status add value if not exists 'uncertain';
alter type public.email_status add value if not exists 'complained';
alter type public.email_delivery_event_type add value if not exists 'accepted';
alter type public.email_delivery_event_type add value if not exists 'complained';
alter type public.email_delivery_event_type add value if not exists 'delivery_delay';
