'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { signOut } from '@/app/actions';
import { UiProvider } from './ui';
import { motionNow, preloadMotion, reducedMotion } from '@/lib/motion';
import { useDocTitle, useNow, useStoredFlag } from './time';

const NAV = [
  { href: '/', key: 'dashboard', icon: 'ph-house', label: 'Dashboard', tab: 'Beranda' },
  { href: '/pesanan', key: 'pesanan', icon: 'ph-receipt', label: 'Pesanan', tab: 'Pesanan' },
  { href: '/kas', key: 'kas', icon: 'ph-wallet', label: 'Buku Kas', tab: 'Kas', group: 'Keuangan' },
  { href: '/laporan', key: 'laporan', icon: 'ph-chart-line-up', label: 'Laporan Margin', tab: 'Margin' },
  { href: '/pajak', key: 'pajak', icon: 'ph-bank', label: 'Pembukuan Pajak', tab: 'Pajak' },
];
const TITLES: Record<string, string> = { pengaturan: 'Pengaturan', dashboard: 'Dashboard', pesanan: 'Pesanan', kas: 'Buku Kas', laporan: 'Laporan Margin', pajak: 'Pembukuan Pajak' };

export default function Shell({ children, email, waiting, demo }: { children: ReactNode; email: string; waiting: number; demo: boolean }) {
  const path = usePathname();
  const router = useRouter();
  const section = path === '/' ? 'dashboard' : path.split('/')[1];
  const [collapsed, setCollapsed] = useStoredFlag('lantak.side', 'collapsed');
  // The mobile drawer belongs to the page it was opened on; navigating closes it.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === path;
  const setOpen = (v: boolean) => setOpenOn(v ? path : null);
  const t = useNow();
  const now = t === null ? null : new Date(t);
  const q = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test((document.activeElement as HTMLElement)?.tagName)) { e.preventDefault(); q.current?.focus(); q.current?.select(); }
    };
    addEventListener('keydown', onKey); return () => removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => { preloadMotion(); }, []);
  // Flip: on collapse/expand the column switches at once and every card glides from its old box to
  // its new one, instead of the whole page re-laying out on each frame of a width transition.
  const shiftState = useRef<unknown>(null);
  const toggle = () => {
    const m = motionNow();
    if (m && !reducedMotion() && matchMedia('(min-width: 881px)').matches)
      shiftState.current = m.Flip.getState('.side, .page .card, .page .kpi, .page .strip > *, .page .table-wrap, .page .head', { props: 'borderRadius' });
    setCollapsed(!collapsed);
  };
  useLayoutEffect(() => {
    const m = motionNow(), state = shiftState.current;
    shiftState.current = null;
    if (!m || !state) return;
    document.documentElement.classList.add('flip-shift');
    m.Flip.from(state as Parameters<typeof m.Flip.from>[0], { duration: .45, ease: 'power3.inOut', nested: true, onComplete: () => document.documentElement.classList.remove('flip-shift') });
  }, [collapsed]);
  // Tab bar: the pill moves on tap, before the next page has loaded, then follows the route.
  const routeIndex = Math.max(0, NAV.findIndex(n => n.key === section));
  const [tapped, setTapped] = useState<number | null>(null);
  const [seenPath, setSeenPath] = useState(path);
  if (seenPath !== path) { setSeenPath(path); setTapped(null); }
  const tabIndex = tapped ?? routeIndex;
  // Detail pages are addressed by id; show the order code, which the page puts first in its <title>.
  const head = useDocTitle().split(' · ')[0];
  // Sliding ink indicator behind the active menu item: measured and moved directly on the DOM
  // (transform only), so navigating never re-renders the sidebar just to animate it.
  const navRef = useRef<HTMLElement>(null), indRef = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const nav = navRef.current, ind = indRef.current;
    if (!nav || !ind) return;
    const place = () => {
      const a = nav.querySelector<HTMLElement>('a.active');
      if (a) moveInd(a);
      else ind.style.opacity = '0';
    };
    place();
    const ro = new ResizeObserver(place); ro.observe(nav);
    return () => ro.disconnect();
  }, [section, collapsed]);
  function moveInd(a: HTMLElement) {
    const ind = indRef.current; if (!ind) return;
    ind.style.opacity = '1';
    ind.style.height = `${a.offsetHeight}px`;
    ind.style.transform = `translateY(${a.offsetTop}px)`;
  }
  const crumb = path === '/pesanan/baru' ? 'Pesanan baru' : path.startsWith('/pesanan/') ? (/^EMS-/.test(head) ? head : '…') : null;

  return (
    <UiProvider>
      <div className={`app ${collapsed ? 'collapsed' : ''} ${open ? 'open' : ''}`}>
        <aside className="side" aria-label="Menu admin">
          <div className="side-tile brand">
            <div className="brand-mark" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M3.5 17 7 8.5h10l3.5 8.5h-17Z" fill="#FFFFFF" /><path d="M7 8.5 8.6 6h6.8L17 8.5" stroke="#FFFFFF" strokeWidth="1.6" strokeLinejoin="round" opacity=".55" /></svg></div>
            <div className="lbl"><div className="brand-name">Lantak</div><div className="brand-sub">Jasa titip logam mulia</div></div>
            <button className="collapse" onClick={toggle} aria-label={collapsed ? 'Lebarkan menu' : 'Ciutkan menu'} title={collapsed ? 'Lebarkan menu' : 'Ciutkan menu'}><i className={`ph ${collapsed ? 'ph-sidebar' : 'ph-sidebar-simple'}`} /></button>
          </div>
          <Link className="side-tile side-date" href="/" aria-label="Hari ini" title={now?.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}>
            {now && <><span className="sd-n"><span>{now.getDate()}</span></span><span className="lbl"><b>{now.toLocaleDateString('id-ID', { weekday: 'long' })}</b><span>{now.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' })}</span></span></>}
          </Link>
          <nav className="side-tile nav" aria-label="Navigasi utama" ref={navRef}>
            <span className="nav-ind" ref={indRef} aria-hidden="true" />
            {NAV.map((n, i) => (
              <div key={n.key} style={{ display: 'contents' }}>
                {n.group && <div className="nav-label"><span className="lbl">{n.group}</span></div>}
                <Link href={n.href} title={collapsed ? undefined : n.label} aria-label={n.label} data-label={n.label} style={{ '--n': i } as React.CSSProperties}
                  className={section === n.key ? 'active' : ''} aria-current={section === n.key ? 'page' : undefined} onClick={e => moveInd(e.currentTarget)}>
                  <i className={`${section === n.key ? 'ph-fill' : 'ph'} ${n.icon}`} /><span className="lbl">{n.label}</span>
                  {n.key === 'pesanan' && waiting > 0 && <span className="count" key={waiting} title="Menunggu pembayaran">{waiting}</span>}
                </Link>
              </div>
            ))}
          </nav>
          <div className="side-tile side-foot">
            <div className="who"><div className="avatar">{email.slice(0, 2).toUpperCase()}</div><div className="lbl" style={{ minWidth: 0 }}><div className="who-mail">{email}</div><div className="who-role">Admin</div></div></div>
            <Link className={`side-set ${section === 'pengaturan' ? 'active' : ''}`} href="/pengaturan" title="Pengaturan" aria-current={section === 'pengaturan' ? 'page' : undefined}><i className="ph ph-gear-six" /><span className="lbl">Pengaturan</span></Link>
            <form action={signOut}><button className="logout" title="Keluar"><i className="ph ph-sign-out" /><span className="lbl">Keluar</span></button></form>
          </div>
        </aside>
        <div className="scrim" onClick={() => setOpen(false)} />
        <div className="main">
          <header className="topbar">
            <button className="menu-btn" onClick={() => setOpen(true)} aria-label="Buka menu"><i className="ph ph-list" /></button>
            <div className="crumbs">
              {crumb ? <><Link href="/pesanan">Pesanan</Link><i className="ph ph-caret-right crumb-sep" /><span className="cur mono">{crumb}</span></> : <span className="cur">{TITLES[section] ?? 'Lantak'}</span>}
            </div>
            <div className="spacer" />
            <form className="gsearch" role="search" onSubmit={e => { e.preventDefault(); router.push(`/pesanan?q=${encodeURIComponent(q.current?.value ?? '')}`); }}>
              <i className="ph ph-magnifying-glass" />
              <input ref={q} type="search" placeholder="Cari pesanan, nama, No HP" autoComplete="off" aria-label="Cari pesanan" />
              <kbd>/</kbd>
            </form>
            {demo && <span className="sample" title="Supabase belum terhubung: semua angka adalah data contoh."><i className="ph ph-flask" />Data contoh</span>}
          </header>
          <main className="page view-enter" key={path}>{children}</main>
          <nav className="tabbar" aria-label="Navigasi utama" style={{ '--i': tabIndex } as React.CSSProperties}>
            <span className="tab-pill" aria-hidden="true" />
            {NAV.map((n, i) => (
              <Link key={n.key} href={n.href} className={i === tabIndex ? 'active' : ''} aria-current={section === n.key ? 'page' : undefined} onClick={() => setTapped(i)}>
                <i className={`${i === tabIndex ? 'ph-fill' : 'ph'} ${n.icon}`} /><span>{n.tab}</span>
                {n.key === 'pesanan' && waiting > 0 && <span className="dotc">{waiting}</span>}
              </Link>
            ))}
          </nav>
        </div>
      </div>
    </UiProvider>
  );
}
