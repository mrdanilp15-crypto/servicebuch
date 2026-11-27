'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from './AuthProvider';
import Icon from './Icon';

// Seitenkopf. Mobil: dunkle, mitscrollende Leiste. Desktop: große Überschrift
// auf dem Papierhintergrund (die Navigation liegt dort in der TopNav).
export default function Header({ title, back = false, actions = null, hideOnDesktop = false }) {
  const { user } = useAuth();
  const router = useRouter();

  return (
    <header
      className={`sticky short:static top-0 z-30 flex h-[57px] items-center justify-between gap-3 bg-ink px-4 text-white md:px-6 lg:static lg:h-auto lg:bg-transparent lg:px-8 lg:pt-8 lg:text-ink ${
        hideOnDesktop ? 'lg:hidden' : ''
      }`}
    >
      <div className="flex min-w-0 items-center gap-2">
        {back && (
          <button onClick={() => router.back()} className="-ml-1 rounded-lg p-1.5 hover:bg-white/10 lg:hover:bg-gray-200" aria-label="Zurück">
            <Icon name="arrowLeft" className="h-5 w-5" />
          </button>
        )}
        <h1 className="truncate text-lg font-bold lg:text-3xl lg:font-extrabold">{title}</h1>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {actions}
        {user && (
          <Link href="/account" aria-label="Mein Konto" className="rounded-full p-1.5 text-white/70 hover:bg-white/10 lg:hidden">
            <Icon name="user" className="h-6 w-6" />
          </Link>
        )}
      </div>
    </header>
  );
}
