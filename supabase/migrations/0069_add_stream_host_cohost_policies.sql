-- co_stream_participants only ever had "_own" policies, which let a row be
-- written solely by the person named in participant_email -- the viewer
-- requesting/accepting, never the stream's host. That silently blocked
-- every host-side action on this table: approving/denying a join request
-- (an update targeting the viewer's row), removing a co-host (a delete on
-- the viewer's row), and inviting a co-host (an insert where
-- participant_email is the invitee, not the host). Each one failed with
-- 0 rows affected after RLS discarded it, every time, for every host.
-- Add host-scoped policies (checked via the stream's own created_by) so a
-- host can manage participants on their own stream; the existing "_own"
-- policies stay so a viewer can still send/cancel/accept their own request.
drop policy if exists "co_stream_participants_host_insert" on public.co_stream_participants;
create policy "co_stream_participants_host_insert" on public.co_stream_participants
  for insert to authenticated with check (
    exists (
      select 1 from public.streaming_contents sc
      where sc.id = co_stream_participants.stream_id and sc.created_by = auth.email()
    )
  );

drop policy if exists "co_stream_participants_host_update" on public.co_stream_participants;
create policy "co_stream_participants_host_update" on public.co_stream_participants
  for update to authenticated using (
    exists (
      select 1 from public.streaming_contents sc
      where sc.id = co_stream_participants.stream_id and sc.created_by = auth.email()
    )
  ) with check (true);

drop policy if exists "co_stream_participants_host_delete" on public.co_stream_participants;
create policy "co_stream_participants_host_delete" on public.co_stream_participants
  for delete to authenticated using (
    exists (
      select 1 from public.streaming_contents sc
      where sc.id = co_stream_participants.stream_id and sc.created_by = auth.email()
    )
  );
