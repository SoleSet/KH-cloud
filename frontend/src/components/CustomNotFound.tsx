'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { getDomainUrl } from '@/lib/api';

export default function CustomNotFound() {
  const [hostInfo, setHostInfo] = useState<string>('');

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setHostInfo(`${window.location.hostname}${window.location.pathname}`);
    }
  }, []);

  return (
    <div className="min-h-screen w-full bg-[#090b10] text-zinc-100 flex flex-col items-center justify-center p-6">
      <div className="max-w-md w-full rounded-2xl border border-white/10 bg-[#11141c] p-8 text-center shadow-2xl space-y-5">
        <div className="mx-auto w-14 h-14 rounded-2xl bg-purple-500/10 border border-purple-500/30 flex items-center justify-center text-purple-400 text-2xl font-extrabold">
          404
        </div>
        <div className="space-y-2">
          <h1 className="text-xl font-bold text-white tracking-tight">
            Deployment or Page Not Found
          </h1>
          <p className="text-xs text-zinc-400 leading-relaxed">
            The subdomain or route you requested does not exist, has been deleted, or is not currently running on KH-Cloud.
          </p>
        </div>

        {hostInfo && (
          <div className="rounded-lg bg-black/40 border border-white/5 px-3 py-2 font-mono text-[11px] text-zinc-400 break-all">
            {hostInfo}
          </div>
        )}

        <div className="flex items-center justify-center gap-3 pt-2">
          <Link
            href={getDomainUrl('cloud')}
            className="h-9 px-4 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold flex items-center justify-center transition-all"
          >
            Go to KH-Cloud Dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}
