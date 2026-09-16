-- 0018: `rls_auto_enable()` — function el Supabase dashboard el 3amalha
-- (lel Force RLS feature), m3mlnash el migration el create. Ma-fee-ha ta-fa
-- trigger, fa bn-revoke el EXECUTE men el public/anon/authenticated 3ashan
-- advisor warnings 0028/0029 8alou — el service_role/postgres b-yefdal
-- 3and-hom el access (el dashboard by-stakhdem-hom).
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
