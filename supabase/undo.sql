-- Use this only if you roll the website back to the old version.
-- It switches off the new rules so the old site works again. No data is deleted:
-- the new tables stay, with their payments, balances and posts.
begin;
drop trigger if exists am_payment_guard on public.payments;
drop trigger if exists am_offering_guard on public.offerings;
drop trigger if exists am_enroll_guard on public.enrollments;
drop trigger if exists am_enrollment_lock on public.enrollments;
drop trigger if exists am_sessions_changed on public.class_sessions;
drop trigger if exists am_request_guard on public.course_requests;
drop trigger if exists am_profile_guard on public.profiles;
grant select on public.class_sessions to anon, authenticated;
notify pgrst, 'reload schema';
commit;
select 'UNDONE. The old website will work again.' as result;
