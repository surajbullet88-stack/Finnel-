CREATE TABLE public.app_state (id int PRIMARY KEY, data jsonb NOT NULL DEFAULT '{}'::jsonb, updated_at timestamptz NOT NULL DEFAULT now());
GRANT ALL ON public.app_state TO service_role;
ALTER TABLE public.app_state ENABLE ROW LEVEL SECURITY;
INSERT INTO public.app_state (id, data) VALUES (1, '{}'::jsonb);