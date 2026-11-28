import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth/session';
import { readDb } from '@/lib/data/db';
import { loadDbFromSupabase } from '@/lib/data/supabase-store';
import { demoMode } from '@/lib/env';
import { getAdminData } from '@/lib/data/queries';
import { isLocale } from '@/i18n/config';

export const dynamic = 'force-dynamic';

export default async function AdminGlobalSearch({
  params, searchParams,
}: {
  params: Promise<{locale:string}>;
  searchParams: Promise<{q?:string; type?:string}>;
}) {
  const {locale: raw}=await params;
  if(!isLocale(raw)) redirect('/en');
  const locale=raw, ar=locale==='ar';
  const user=await getSessionUser();
  if(!user) redirect(`/${locale}/login`);
  if(user.roles.length===0) redirect(`/${locale}`);
  const filters=await searchParams;
  const q=(filters.q??'').trim().slice(0,120);
  const query=q.toLocaleLowerCase();
  const type=['all','tracks','artists','users'].includes(filters.type??'all') ? (filters.type??'all') : 'all';
  const canManage=user.roles.includes('admin')||user.roles.includes('super_admin');
  const db=demoMode?readDb():await loadDbFromSupabase();
  const data=getAdminData(db,user.roles[0]!);
  const artistNames=new Map(db.artists.map(artist=>[artist.id,artist.name]));
  const matches=(...parts:(string|null|undefined)[])=>parts.some(p=>(p??'').toLocaleLowerCase().includes(query));
  const tracks=query?db.tracks.filter(track=>matches(track.title,track.id,artistNames.get(track.artistId))).slice(0,40):[];
  const artists=query?db.artists.filter(a=>matches(a.name,a.id)).slice(0,40):[];
  const users=canManage&&query?data.users.filter(u=>matches(u.displayName,u.handle,u.email,u.id)).slice(0,40):[];
  const selectedTracks=type==='all'||type==='tracks'?tracks:[];
  const selectedArtists=type==='all'||type==='artists'?artists:[];
  const selectedUsers=type==='all'||type==='users'?users:[];
  const total=selectedTracks.length+selectedArtists.length+selectedUsers.length;
  const link=`/${locale}/admin/search`;
  return <div className="admin-workspace space-y-5">
    <header className="rounded-[20px] border border-[#355663] bg-[linear-gradient(135deg,#1c3540,#11232b)] p-5 sm:p-6">
      <p className="mb-2 text-[10px] font-extrabold tracking-[.19em] text-[#9bcedd]">DISCOVER / GLOBAL SEARCH</p>
      <h2 className="text-2xl font-black text-white">{ar?'البحث الشامل':'Search across Oddio'}<span className="text-[#75b7ca]">.</span></h2>
      <p className="mt-2 text-xs text-[#a3b9c3]">{ar?'ابحث في الأغاني والفنانين والمستخدمين بحسب صلاحيتك.':'Find songs, artists and users within your staff permissions.'}</p>
      <form method="get" className="mt-5 flex flex-wrap items-end gap-3">
        <label className="min-w-0 flex-[2_1_230px] text-xs text-[#b4cbd3]">{ar?'العنوان أو الاسم أو المعرّف':'Title, name or ID'}
          <input name="q" type="search" maxLength={120} autoFocus defaultValue={q} placeholder={ar?'ابحث هنا...':'Search the catalog...'} className="mt-2 min-h-11 w-full rounded-xl border border-[#48717f] bg-[#0b1d25] px-3 text-sm text-white outline-none focus:border-[#9ad8e7]" />
        </label>
        <label className="flex-1 text-xs text-[#b4cbd3]">{ar?'النوع':'Category'}
          <select name="type" defaultValue={type} className="mt-2 min-h-11 w-full rounded-xl border border-[#48717f] bg-[#102630] px-3 text-sm text-white">
            <option value="all">{ar?'الكل':'All categories'}</option><option value="tracks">{ar?'الأغاني':'Tracks'}</option><option value="artists">{ar?'الفنانون':'Artists'}</option>{canManage?<option value="users">{ar?'المستخدمون':'Users'}</option>:null}
          </select>
        </label>
        <button type="submit" className="min-h-11 rounded-xl border border-[#4c8ba0] bg-[#185b70] px-6 text-sm font-bold text-white">{ar?'بحث':'Search'}</button>
      </form>
      {q?<p className="mt-3 text-xs text-[#92b9c6]">{total} {ar?'نتائج معروضة (حتى ٤٠ في كل مجموعة)':'results displayed (up to 40 per category)'}</p>:null}
    </header>
    {!q?<div className="rounded-2xl border border-[#35505a] bg-[#152931] p-8 text-center text-sm text-[#a8c0c9]">{ar?'اكتب كلمة للبحث في قاعدة البيانات.':'Enter a search to explore catalog records.'}</div>:null}
    {q&&total===0?<div className="rounded-2xl border border-[#35505a] bg-[#152931] p-8 text-center text-sm text-[#a8c0c9]">{ar?'لا توجد نتائج مطابقة.':'No matching records found.'}</div>:null}
    {selectedTracks.length>0?<section className="overflow-hidden rounded-[18px] border border-[#345463] bg-[#162b35]">
      <h3 className="border-b border-white/10 px-5 py-4 text-sm font-bold text-white">{ar?'الأغاني':'Tracks'} <span className="ms-2 text-[#9dc7d3]">({selectedTracks.length})</span></h3>
      {selectedTracks.map(track=><div key={track.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[.07] px-5 py-3 last:border-0">
        <div className="min-w-0"><strong dir="auto" className="block truncate text-sm text-white">{track.title}</strong><span className="mt-1 block text-xs text-[#91acb8]">{artistNames.get(track.artistId)??'—'} · {track.publishStatus}</span></div>
        <div className="flex gap-2"><Link className="rounded-lg border border-[#466879] px-3 py-2 text-xs font-bold text-[#c0e3ec]" href={`/${locale}/admin/review?q=${encodeURIComponent(track.id)}`}>{ar?'المراجعة':'Review'}</Link><Link className="rounded-lg border border-[#466879] px-3 py-2 text-xs font-bold text-[#c0e3ec]" href={`/${locale}/tracks/${track.id}-${track.slug}`}>{ar?'الأغنية':'View track'}</Link></div>
      </div>)}
    </section>:null}
    {selectedArtists.length>0?<section className="overflow-hidden rounded-[18px] border border-[#345463] bg-[#162b35]"><h3 className="border-b border-white/10 px-5 py-4 text-sm font-bold text-white">{ar?'الفنانون':'Artists'} ({selectedArtists.length})</h3>
      {selectedArtists.map(artist=><div key={artist.id} className="flex items-center justify-between gap-3 border-b border-white/[.07] px-5 py-3 last:border-0"><strong dir="auto" className="min-w-0 truncate text-sm">{artist.name}</strong><Link href={`/${locale}/admin/review?q=${encodeURIComponent(artist.name)}`} className="shrink-0 rounded-lg border border-[#466879] px-3 py-2 text-xs text-[#c0e3ec]">{ar?'أغاني الفنان':'Artist tracks'}</Link></div>)}
    </section>:null}
    {selectedUsers.length>0?<section className="overflow-hidden rounded-[18px] border border-[#345463] bg-[#162b35]"><h3 className="border-b border-white/10 px-5 py-4 text-sm font-bold text-white">{ar?'المستخدمون':'Users'} ({selectedUsers.length})</h3>
      {selectedUsers.map(u=><div key={u.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[.07] px-5 py-3 last:border-0"><div className="min-w-0"><strong className="block truncate text-sm">{u.displayName}</strong><span className="block truncate text-xs text-[#9cb7c1]">@{u.handle} · {u.email??''}</span></div><Link href={`/${locale}/admin/users?q=${encodeURIComponent(u.id)}`} className="shrink-0 rounded-lg border border-[#466879] px-3 py-2 text-xs text-[#c0e3ec]">{ar?'إدارة المستخدم':'Manage user'}</Link></div>)}
    </section>:null}
    {q?<p className="text-xs text-[#809ba6]">{ar?'النتائج مطابقة لبيانات المنصة وقت فتح الصفحة.':'Results are based on the platform snapshot at page load.'}</p>:null}
  </div>;
}
