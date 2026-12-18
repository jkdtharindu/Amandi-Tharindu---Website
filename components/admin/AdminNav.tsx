'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useToast } from '@/components/Toast';

const LINKS = [
  { href: '/admin/dashboard', label: 'Dashboard' },
  { href: '/admin/guests', label: 'Guests' },
  { href: '/admin/messages', label: 'Messages' },
  { href: '/admin/theme', label: 'Theme' },
  { href: '/admin/events', label: 'Events' },
  { href: '/admin/sections', label: 'Sections' },
  { href: '/admin/site-wording', label: 'Site wording' },
  { href: '/admin/gallery', label: 'Gallery' },
  { href: '/admin/table-arrangement', label: 'Table Arrangement' },
  { href: '/admin/attendance', label: 'Attendance' },
];

export default function AdminNav({ email }: { email: string }) {
  const pathname = usePathname();
  const router = useRouter();
  const [loggingOut, setLoggingOut] = useState(false);
  // Seated guests whose family asked to decline: shown as a count on Table Arrangement.
  const [declineRequests, setDeclineRequests] = useState(0);
  const showToast = useToast();

  useEffect(() => {
    let cancelled = false;
    fetch('/api/admin/table-arrangement/decline-requests', { cache: 'no-store' })
      .then((res) => res.json())
      .then((data) => {
        if (!cancelled && data.success) setDeclineRequests(data.count);
      })
      .catch(() => {
        // A missing badge is not worth an error message.
      });
    return () => {
      cancelled = true;
    };
  }, [pathname]);

  // Fails loudly rather than silently (Next Action 31): without the res.ok
  // check a server error redirected as though the sign-out had worked, and
  // without the catch a network blip left the button stuck on "Signing out…"
  // forever. The token is fetched right before use rather than on mount —
  // /api/csrf reuses a still-valid cookie (Action 19a), so this costs one
  // request per sign-out instead of one per page load.
  async function handleLogout() {
    setLoggingOut(true);
    try {
      const { token } = await fetch('/api/csrf').then((res) => res.json());
      const res = await fetch('/api/admin/logout', {
        method: 'POST',
        headers: { 'x-csrf-token': token },
      });

      if (!res.ok) {
        showToast({ kind: 'error', text: 'Could not sign out. Please try again.' });
        setLoggingOut(false);
        return;
      }

      router.replace('/admin');
      router.refresh();
    } catch {
      showToast({ kind: 'error', text: 'Could not reach the server to sign out.' });
      setLoggingOut(false);
    }
  }

  return (
    <header className="bg-white border-b border-slate-200">
      <div className="max-w-6xl mx-auto px-4 py-3 flex flex-wrap items-center gap-4">
        <span className="font-bold tracking-widest text-xs uppercase text-slate-500">
          Amandi &amp; Tharindu
        </span>

        {/* Must wrap: without it the row overflows below ~600px and the last
            links are unreachable, since the nav does not scroll either. */}
        <nav className="flex flex-wrap gap-1">
          {LINKS.map((link) => {
            const active = pathname === link.href;
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={active ? 'page' : undefined}
                className={`px-3 py-1.5 rounded-lg text-sm font-semibold transition-colors ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {link.label}
                {link.href === '/admin/table-arrangement' && declineRequests > 0 && (
                  <span
                    className="ml-2 inline-flex min-w-5 items-center justify-center rounded-full bg-red-600 px-1.5 text-xs font-bold text-white"
                    aria-label={`${declineRequests} decline ${declineRequests === 1 ? 'request' : 'requests'}`}
                  >
                    {declineRequests}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        <div className="ml-auto flex items-center gap-3">
          <span className="text-sm text-slate-500 hidden sm:inline">{email}</span>
          <button
            type="button"
            onClick={handleLogout}
            disabled={loggingOut}
            className="px-3 py-1.5 rounded-lg text-sm font-semibold border border-slate-300 hover:bg-slate-100 disabled:opacity-50"
          >
            {loggingOut ? 'Signing out…' : 'Log out'}
          </button>
        </div>
      </div>
    </header>
  );
}
