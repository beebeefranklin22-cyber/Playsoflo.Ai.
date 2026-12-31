-- DriverProfileSetup.jsx / DriverProfileModal.jsx both read and write
-- driver_vehicle_type on the signed-in user's own profile (via
-- base44.auth.updateMe -> profiles table), and DriverHub.jsx gates whether
-- to show the setup modal on this same field -- but the column was never
-- added to profiles. Every attempt to save a driver profile failed with a
-- "column does not exist" error from PostgREST, surfaced to the user as
-- "Failed to update profile", and because the save never succeeded,
-- DriverHub kept re-showing the setup modal on every visit.
alter table public.profiles add column if not exists driver_vehicle_type text;
