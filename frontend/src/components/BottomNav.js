'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth, isPublicPath } from './AuthProvider';
import Icon from './Icon';

// Schwebende Navigationsleiste auf Handy und Tablet, mit "Neu" in der Mitte.
export default function BottomNav() {
  const pathname = usePathname();
  const { user } = useAuth();

  if (!user || isPublicPath(pathname)) return null;

  const items = [
    { href: '/dashboard', label: 'Start', icon: 'home' },
    { href: '/vehicles', label: 'Fahrzeuge', icon: 'car' },
    { href: '/vehicles/new', label: 'Neu', icon: 'plus', fab: true },
    { href: '/notifications', label: 'Meldungen', icon: 'bell' },
    user.role === 'ADMIN'
      ? { href: '/admin/users', label: 'Verwaltung', icon: 'users' }
      : { href: '/account', label: 'Konto', icon: 'user' },
  ];

  return (
    <nav aria-label="Hauptnavigation" className="fixed inset-x-0 bottom-0 z-40 px-3 pb-[calc(env(safe-area-inset-bottom)+0.6rem)] lg:hidden">
      <div className="mx-auto flex max-w-xl justify-around rounded-3xl border border-gray-200 bg-surface/95 shadow-[0_10px_30px_rgba(28,25,23,0.18)] backdrop-blur">
        {items.map((item) => {
          let active = pathname === item.href;
          if (!active && item.href === '/vehicles') {
            active = pathname.startsWith('/vehicles/') && pathname !== '/vehicles/new';
          }
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? 'page' : undefined}
              className={`flex min-w-0 flex-1 flex-col items-center gap-0.5 py-2 short:py-1 text-[11px] transition active:scale-95 ${
                active ? 'font-semibold text-brand-600' : 'text-gray-500'
              }`}
            >
              {item.fab ? (
                <span className="-mt-6 flex h-12 w-12 items-center justify-center rounded-full bg-brand-600 text-white shadow-[0_8px_18px_rgba(255,90,31,0.45)] short:mt-0 short:h-7 short:w-7">
                  <Icon name="plus" className="h-6 w-6" strokeWidth={2.4} />
                </span>
              ) : (
                <Icon name={item.icon} className="h-6 w-6" strokeWidth={active ? 2 : 1.7} />
              )}
              <span className="max-w-full truncate short:sr-only">{item.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
