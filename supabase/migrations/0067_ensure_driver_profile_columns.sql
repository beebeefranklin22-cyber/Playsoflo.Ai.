-- After adding driver_vehicle_type (0065), the live database's error
-- shifted to "Could not find the 'driver_profile_picture' column of
-- 'profiles' in the schema cache" -- a column the baseline schema
-- (0001_baseline_schema.sql) always expected to exist on profiles. This
-- means the live database has drifted from what's in this migrations
-- folder: at least one, possibly more, of the columns
-- DriverProfileSetup.jsx/DriverProfileModal.jsx write were never actually
-- created there. Re-assert every column that single save call touches,
-- defensively -- IF NOT EXISTS makes this a no-op for any that are
-- already correct, and the DDL itself (not a bare NOTIFY) is what
-- reliably makes PostgREST refresh its schema cache for this table.
alter table public.profiles add column if not exists driver_profile_picture text;
alter table public.profiles add column if not exists driver_vehicle_type text;
alter table public.profiles add column if not exists driver_vehicle_info jsonb;
