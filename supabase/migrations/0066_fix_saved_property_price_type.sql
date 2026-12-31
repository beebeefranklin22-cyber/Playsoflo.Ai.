-- SavePropertyButton.jsx has always written a pre-formatted display string
-- here ("$300/night", "$2,500/mo") -- never a raw number -- and
-- SavedProperties.jsx renders it back out verbatim, with no arithmetic done
-- on it anywhere in the app. The column being numeric meant every single
-- "save property" attempt failed with a Postgres type error (text can't
-- cast to numeric), silently (the mutation has no onError), so the feature
-- never worked at all. Match the column to how it's actually used.
alter table public.saved_properties alter column property_price type text;
