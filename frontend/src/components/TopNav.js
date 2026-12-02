'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth, isPublicPath } from './AuthProvider';
import Icon from './Icon';

// Desktop-Navigation (dunkle Leiste oben). Auf Mobilgeräten unsichtbar -
// dort übernimmt BottomNav dieselbe Funktion.
export default function TopNav() {
  const pathname = usePathname();
  const { user, logout } = useAuth();

  if (!user || isPublicPath(pathname)) return null;

  const items = [
    { href: '/dashboard', label: 'Werkstatt' },
    { href: '/vehicles', label: 'Fahrzeuge' },
    { href: '/stats', label: 'Auswertung' },
    { href: '/notifications', label: 'Meldungen' },
    { href: '/account', label: 'Konto' },
  ];
  if (user.role === 'ADMIN') items.push({ href: '/admin/users', label: 'Benutzer' });

  return (
    <header className="sticky top-0 z-40 hidden h-16 items-center gap-8 bg-ink px-8 text-white lg:flex">
      <Link href="/dashboard" className="text-lg font-extrabold tracking-tight">
        SERVICE<span className="text-brand-500">BUCH</span>
      </Link>
      <nav aria-label="Hauptnavigation" className="flex h-full flex-1 items-stretch gap-6 text-sm font-semibold">
        {items.map((item) => {
          const active =
            pathname === item.href || (item.href === '/vehicles' && pathname.startsWith('/vehicles/') && pathname !== '/vehicles/new');
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? 'page' : undefined}
              className={`flex items-center border-b-[3px] pt-[3px] transition ${
                active ? 'border-brand-500 text-brand-500' : 'border-transparent text-white/60 hover:text-white'
              }`}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>
      <span className="hidden text-xs text-white/50 xl:block">
        <Link href="/impressum" className="hover:text-white">
          Impressum
        </Link>
        {' · '}
        <Link href="/datenschutz" className="hover:text-white">
          Datenschutz
        </Link>
      </span>
      <Link href="/vehicles/new" className="btn-primary !py-2 text-sm">
        + Fahrzeug
      </Link>
      <button onClick={logout} className="p-1 text-white/60 hover:text-white" aria-label={`${user.name} abmelden`} title="Abmelden">
        <Icon name="logout" className="h-5 w-5" />
      </button>
    </header>
  );
}
