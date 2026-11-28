'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import ErrorReporter from './ErrorReporter';
import { signOut } from '@/app/actions';
import { UiProvider } from './ui';
import { AccountsProvider } from './accounts';
import type { Account } from '@/lib/domain';
import { motionNow, preloadMotion, reducedMotion } from '@/lib/motion';
import { useDocTitle, useNow, useStoredFlag } from './time';
import { applyTheme, originOf, useTheme } from '@/lib/theme';
import dynamic from 'next/dynamic';
import { GUIDE_EVENT, ONBOARD_EVENT, TOUR_EVENT, onboardKey, tourKey, toursOffKey } from '@/lib/onboard';
import { INTRO, PAGES, PAGE_TITLE, pageOf } from './tours';
import type { TourEnd } from './Tour';

// Fetched only when the welcome or a replay actually shows.
const Tour = dynamic(() => import('./Tour'), { ssr: false });
const Guide = dynamic(() => import('./Guide'), { ssr: false });

const NAV = [
  { href: '/', key: 'dashboard', icon: 'ph-house', label: 'Dashboard', tab: 'Beranda' },
  { href: '/pesanan', key: 'pesanan', icon: 'ph-receipt', label: 'Pesanan', tab: 'Pesanan' },
  { href: '/pembelian', key: 'pembelian', icon: 'ph-storefront', label: 'Pembelian', tab: '' },
  { href: '/kas', key: 'kas', icon: 'ph-wallet', label: 'Buku Kas', tab: 'Kas', group: 'Keuangan' },
  { href: '/laporan', key: 'laporan', icon: 'ph-chart-line-up', label: 'Laporan Laba', tab: 'Laba' },
  { href: '/pajak', key: 'pajak', icon: 'ph-bank', label: 'Pembukuan Pajak', tab: 'Pajak' },
  { href: '/data', key: 'data', icon: 'ph-address-book', label: 'Data master', tab: '', group: 'Data' },
];
// The phone tab bar keeps five tabs; Pembelian and Data live in the menu.
const TABS = NAV.filter(n => n.tab);
const TITLES: Record<string, string> = { pengaturan: 'Pengaturan', dashboard: 'Dashboard', pesanan: 'Pesanan', kas: 'Buku Kas', laporan: 'Laporan Laba', pajak: 'Pembukuan Pajak', pembelian: 'Pembelian', data: 'Data master' };

/** Marks <html> once the page has scrolled (topbar shadow) and scrolled far (back-to-top button). No React state, no re-render. */
function useScrollMarks() {
  useEffect(() => {
    const el = document.documentElement;
    let raf = 0;
    const mark = () => { raf = 0; const y = scrollY; el.toggleAttribute('data-scrolled', y > 8); el.toggleAttribute('data-far', y > innerHeight * 1.2); };
    const on = () => { raf ||= requestAnimationFrame(mark); };
    mark();
    addEventListener('scroll', on, { passive: true });
    return () => { removeEventListener('scroll', on); cancelAnimationFrame(raf); };
  }, []);
}

/** Segmented controls (ranges, years, Grafik/Tabel, Titip Beli/Jual...): the thumb slides from the old choice
 *  to the new one. One capturing listener for the whole app; the thumb itself is a CSS ::before. */
function useSegSlide() {
  useEffect(() => {
    const on = (e: MouseEvent) => {
      const btn = (e.target as HTMLElement).closest?.('.seg button');
      const seg = btn?.closest('.seg');
      const old = seg?.querySelector<HTMLElement>('button.on');
      if (!seg || !old || old === btn || reducedMotion()) return;
      const was = old.getBoundingClientRect();
      // React commits the new "on" class before the next frame.
      requestAnimationFrame(() => {
        const now = seg.querySelector<HTMLElement>('button.on');
        if (!now || now === old) return;
        const r = now.getBoundingClientRect();
        now.style.setProperty('--sl', `${was.left - r.left}px`);
        now.style.setProperty('--sr', `${r.right - was.right}px`);
        now.classList.remove('slide'); void now.offsetWidth; now.classList.add('slide');
        old.classList.remove('slide');
      });
    };
    addEventListener('click', on, true);
    return () => removeEventListener('click', on, true);
  }, []);
}

export default function Shell({ children, email, waiting, demo, accounts }: { children: ReactNode; email: string; waiting: number; demo: boolean; accounts: Account[] }) {
  const path = usePathname();
  useScrollMarks();
  useSegSlide();
  const router = useRouter();
  const section = path === '/' ? 'dashboard' : path.split('/')[1];
  const [guide, setGuide] = useState(false);
  useEffect(() => { const on = () => setGuide(true); addEventListener(GUIDE_EVENT, on); return () => removeEventListener(GUIDE_EVENT, on); }, []);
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
      if (e.key === '?' && !/INPUT|TEXTAREA|SELECT/.test((document.activeElement as HTMLElement)?.tagName)) { e.preventDefault(); setGuide(true); }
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
  const routeIndex = TABS.findIndex(n => n.key === section); // -1 on pages outside the tab bar (Pengaturan)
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
  const crumb = path === '/pesanan/baru' ? 'Pesanan baru' : path === '/pesanan/impor' ? 'Impor perincian' : path.startsWith('/pesanan/') ? (/^EMS-/.test(head) ? head : '…') : null;

  return (
    <UiProvider><AccountsProvider accounts={accounts}>
      <div className={`app ${collapsed ? 'collapsed' : ''} ${open ? 'open' : ''}`}>
        <aside className="side" aria-label="Menu admin">
          <div className="side-tile brand">
            <div className="brand-mark" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M3.5 17 7 8.5h10l3.5 8.5h-17Z" style={{ fill: "var(--c-FFFFFF)" }} /><path d="M7 8.5 8.6 6h6.8L17 8.5" style={{ stroke: "var(--c-FFFFFF)" }} strokeWidth="1.6" strokeLinejoin="round" opacity=".55" /></svg></div>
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
            <ThemeToggle />
            <form action={signOut} onSubmit={() => { if ('caches' in window) caches.keys().then(k => k.forEach(n => caches.delete(n))); }}><button className="logout" title="Keluar"><i className="ph ph-sign-out" /><span className="lbl">Keluar</span></button></form>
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
            <button className={`help-btn ${guide ? 'on' : ''}`} onClick={() => setGuide(true)} onMouseEnter={() => import('./Guide')} aria-label="Panduan" aria-haspopup="dialog" title="Panduan (tekan ?)"><i className="ph ph-question" /><span>Panduan</span></button>
            {demo && <span className="sample" title="Supabase belum terhubung: semua angka adalah data contoh."><i className="ph ph-flask" />Data contoh</span>}
          </header>
          <main className="page view-enter" key={path}>{children}</main>
          <OnboardGate email={email} />
          {!demo && <ErrorReporter />}
          {guide && <Guide onClose={() => setGuide(false)} />}
          <button className="to-top" aria-label="Kembali ke atas" onClick={() => scrollTo({ top: 0, behavior: reducedMotion() ? 'auto' : 'smooth' })}><i className="ph ph-caret-right" aria-hidden="true" /></button>
          <nav className={`tabbar ${tabIndex < 0 ? 'none' : ''}`} aria-label="Navigasi utama" style={{ '--i': Math.max(0, tabIndex) } as React.CSSProperties}>
            <span className="tab-pill" aria-hidden="true" />
            {TABS.map((n, i) => (
              <Link key={n.key} href={n.href} className={i === tabIndex ? 'active' : ''} aria-current={section === n.key ? 'page' : undefined} onClick={() => setTapped(i)}>
                <i className={`${i === tabIndex ? 'ph-fill' : 'ph'} ${n.icon}`} /><span>{n.tab}</span>
                {n.key === 'pesanan' && waiting > 0 && <span className="dotc">{waiting}</span>}
              </Link>
            ))}
          </nav>
        </div>
      </div>
    </AccountsProvider></UiProvider>
  );
}

/** Sidebar quick switch between light and dark (Pengaturan also offers "ikuti sistem"). */
function ThemeToggle() {
  const [, theme] = useTheme();
  const dark = theme === 'dark';
  return (
    <button className="side-set theme-t" onClick={e => applyTheme(dark ? 'light' : 'dark', originOf(e))} title={dark ? 'Mode terang' : 'Mode gelap'} aria-label={dark ? 'Ganti ke mode terang' : 'Ganti ke mode gelap'}>
      <i key={theme} className={`ph ${dark ? 'ph-sun' : 'ph-moon'} theme-ic`} /><span className="lbl">{dark ? 'Mode terang' : 'Mode gelap'}</span>
    </button>
  );
}

/** The welcome once per admin per device, then each page's own tour the first time that page is opened.
 *  Panduan can replay the menu tour or the current page's tour at any time (TOUR_EVENT, detail 'intro' | 'page'). */
function OnboardGate({ email }: { email: string }) {
  const path = usePathname();
  const page = pageOf(path);
  const auto = useSyncExternalStore(
    cb => { addEventListener(ONBOARD_EVENT, cb); addEventListener('storage', cb); return () => { removeEventListener(ONBOARD_EVENT, cb); removeEventListener('storage', cb); }; },
    () => !localStorage.getItem(onboardKey(email)) ? 'welcome'
      : page && !localStorage.getItem(toursOffKey(email)) && !localStorage.getItem(tourKey(email, page)) ? 'page' : '',
    () => '');
  const [manual, setManual] = useState<{ kind: 'intro' | 'page'; path: string } | null>(null);
  useEffect(() => {
    const on = (e: Event) => setManual({ kind: (e as CustomEvent).detail === 'page' ? 'page' : 'intro', path: location.pathname });
    addEventListener(TOUR_EVENT, on); return () => removeEventListener(TOUR_EVENT, on);
  }, []);
  const kind = manual && manual.path === path ? manual.kind : auto || null;
  const done = useCallback((how: TourEnd) => {
    if (how === 'none') { setManual(null); return; }
    if (kind === 'welcome' || kind === 'intro') localStorage.setItem(onboardKey(email), '1');
    if (how === 'skip') localStorage.setItem(toursOffKey(email), '1');
    // A finished page tour, or leaving the welcome for Panduan, counts as having seen this page.
    if (page && (kind === 'page' || how === 'guide')) localStorage.setItem(tourKey(email, page), '1');
    setManual(null);
    dispatchEvent(new Event(ONBOARD_EVENT));
  }, [kind, email, page]);
  if (!kind || (kind === 'page' && !page)) return null;
  if (kind === 'page') return <Tour key={`p${path}`} welcome={false} steps={PAGES[page!]} label={PAGE_TITLE[page!]} onDone={done} />;
  return <Tour key={`${kind}${path}`} welcome={kind === 'welcome'} steps={INTRO} onDone={done} />;
}
