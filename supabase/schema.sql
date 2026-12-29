-- =====================================================================
-- Club Atlético Aldosivi — Campaña de Socios 2026-2027
-- Esquema Supabase (PostgreSQL + RLS + RPC anti-duplicados)
-- Ejecutar completo en: Supabase Dashboard → SQL Editor → New query
-- =====================================================================

-- Extensión para gen_random_uuid() (habitualmente ya está habilitada)
create extension if not exists pgcrypto;

-- 1. Tabla principal de respuestas de encuestas
create table if not exists public.survey_responses (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  email text not null,
  dni text not null unique,
  member_status text not null check (
    member_status in ('soy_socio', 'no_soy_pero_fui', 'soy_pero_debo', 'nunca_fui')
  ),
  numero_socio text,
  form_slug text not null check (
    form_slug in ('socios-activos', 'leads-potenciales', 'ex-socios', 'deudores-regularizacion')
  ),
  consent text,
  fields jsonb not null default '{}'::jsonb,
  answers jsonb not null default '{}'::jsonb,
  answers_readable jsonb not null default '[]'::jsonb,
  nps_score integer check (nps_score is null or (nps_score >= 0 and nps_score <= 10)),
  synced_to_sheets boolean not null default false
);

-- Índice único parcial: el N° de socio no puede repetirse cuando se informa
create unique index if not exists survey_responses_numero_socio_unique
  on public.survey_responses (numero_socio)
  where numero_socio is not null and numero_socio <> '';

-- Índices para acelerar filtros en el panel Admin
create index if not exists survey_responses_created_at_idx
  on public.survey_responses (created_at desc);

create index if not exists survey_responses_form_slug_idx
  on public.survey_responses (form_slug);

create index if not exists survey_responses_member_status_idx
  on public.survey_responses (member_status);

-- 2. Validación estricta de elegibilidad antes de responder (sin exponer datos)
create or replace function public.check_respondent_eligibility(
  p_dni text,
  p_numero_socio text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_dni text := regexp_replace(coalesce(p_dni, ''), '\D', '', 'g');
  v_socio text := regexp_replace(coalesce(p_numero_socio, ''), '\D', '', 'g');
begin
  if v_dni = '' then
    return jsonb_build_object('eligible', false, 'reason', 'invalid_dni');
  end if;

  if exists (select 1 from public.survey_responses where dni = v_dni) then
    return jsonb_build_object('eligible', false, 'reason', 'dni');
  end if;

  if v_socio <> '' and exists (select 1 from public.survey_responses where numero_socio = v_socio) then
    return jsonb_build_object('eligible', false, 'reason', 'numero_socio');
  end if;

  return jsonb_build_object('eligible', true);
end;
$$;

grant execute on function public.check_respondent_eligibility(text, text) to anon, authenticated;

-- 3. Row Level Security (RLS)
alter table public.survey_responses enable row level security;

-- Cualquier visitante público puede enviar UNA respuesta (bloqueada por UNIQUE en DNI y N° socio)
drop policy if exists "Public insert survey responses" on public.survey_responses;
create policy "Public insert survey responses"
  on public.survey_responses
  for insert
  to anon, authenticated
  with check (true);

-- Solo administradores autenticados (Supabase Auth) pueden leer, actualizar o borrar
drop policy if exists "Admin select survey responses" on public.survey_responses;
create policy "Admin select survey responses"
  on public.survey_responses
  for select
  to authenticated
  using (true);

drop policy if exists "Admin update survey responses" on public.survey_responses;
create policy "Admin update survey responses"
  on public.survey_responses
  for update
  to authenticated
  using (true)
  with check (true);

drop policy if exists "Admin delete survey responses" on public.survey_responses;
create policy "Admin delete survey responses"
  on public.survey_responses
  for delete
  to authenticated
  using (true);

-- =====================================================================
-- Nota: para crear tu usuario administrador, ve a:
-- Supabase Dashboard → Authentication → Users → Add user → Create new user
-- (Email y contraseña). Con esas credenciales ingresás a #admin.
-- =====================================================================
