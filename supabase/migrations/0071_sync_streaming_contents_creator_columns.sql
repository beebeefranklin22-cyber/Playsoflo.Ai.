-- streaming_contents has two synonym ownership columns, created_by and
-- creator_email. Migration 0052 did a one-time backfill to sync them, but
-- nothing kept them in sync going forward -- GoLiveNowModal.jsx (the actual
-- "go live" flow) only ever sets creator_email, so every stream created
-- since then has created_by = null. That one gap silently broke a lot at
-- once: LivestreamViewer.jsx's isStreamCreator check (so the real host saw
-- "Waiting for broadcaster..." on their own stream, with no End Stream or
-- Pause control reachable), api/_handlers/agora-token.js's publish
-- authorization (so the host's camera/mic were never actually allowed to
-- publish even once recognized as host), and several creatorEmail="..."
-- props on this page (LiveTippingOverlay's gift recipient, ProductShowcase,
-- the Follow button) that read only created_by and would have silently
-- sent gifts/follows at a null recipient.
--
-- A trigger closes this permanently for every current and future insert
-- path, rather than relying on every one of the ~9 places that create a
-- streaming_contents row to remember to set both columns themselves.
create or replace function public.sync_streaming_contents_creator()
returns trigger
language plpgsql
as $$
begin
  if new.created_by is null and new.creator_email is not null then
    new.created_by := new.creator_email;
  elsif new.creator_email is null and new.created_by is not null then
    new.creator_email := new.created_by;
  end if;
  return new;
end;
$$;

drop trigger if exists sync_streaming_contents_creator_trigger on public.streaming_contents;
create trigger sync_streaming_contents_creator_trigger
  before insert or update on public.streaming_contents
  for each row execute function public.sync_streaming_contents_creator();

-- Backfill every row created since migration 0052's one-time sync,
-- including whatever streams are currently stuck "live" with no way to
-- end them.
update public.streaming_contents set created_by = creator_email where created_by is null and creator_email is not null;
update public.streaming_contents set creator_email = created_by where creator_email is null and created_by is not null;
