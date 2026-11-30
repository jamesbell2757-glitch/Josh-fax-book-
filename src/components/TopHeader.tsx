import React from 'react';
import { Clock, Menu, User as UserIcon } from 'lucide-react';
import type { User } from 'firebase/auth';
import type { EatSessionStatus } from '../utils/trading';
import { BrandMark } from './BrandMark';

interface TopHeaderProps {
  user: User | null;
  eatStatus: EatSessionStatus;
  onOpenDrawer: () => void;
  onAvatarClick: () => void;
}

export const TopHeader: React.FC<TopHeaderProps> = ({
  user,
  eatStatus,
  onOpenDrawer,
  onAvatarClick,
}) => {
  const sessionBadgeStyle =
    eatStatus.session === 'London Killzone'
      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
      : eatStatus.session === 'New York Killzone'
      ? 'bg-sky-500/15 text-sky-300 border-sky-500/30'
      : eatStatus.session === 'Asian'
      ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
      : 'bg-slate-800/80 text-slate-300 border-slate-700';

  const shortSession =
    eatStatus.session === 'London Killzone'
      ? 'London KZ'
      : eatStatus.session === 'New York Killzone'
      ? 'NY KZ'
      : eatStatus.session;

  const initials = user?.displayName
    ? user.displayName
        .split(' ')
        .map((p) => p[0])
        .slice(0, 2)
        .join('')
        .toUpperCase()
    : user?.email?.[0]?.toUpperCase() ?? '';

  return (
    <header className="sticky top-0 z-30 bg-[#090D16]/90 backdrop-blur-md border-b border-[#1E293B] pt-safe">
      <div className="max-w-6xl mx-auto h-14 px-3 sm:px-5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onOpenDrawer}
            aria-label="Open navigation menu"
            className="min-w-[44px] min-h-[44px] -ml-1.5 flex items-center justify-center rounded-xl text-slate-300 hover:text-white hover:bg-slate-800/70 transition-colors cursor-pointer shrink-0"
          >
            <Menu className="w-5 h-5" />
          </button>

          <div className="flex items-center gap-2 min-w-0">
            <BrandMark className="w-7 h-7 shrink-0" />
            <span className="font-display font-bold text-sm sm:text-base tracking-tight text-slate-100 whitespace-nowrap truncate">
              Josh FX Book
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div
            className="flex items-center gap-1.5 sm:gap-2 px-2 sm:px-2.5 py-1 rounded-xl bg-[#111827] border border-[#1E293B]"
            title={`Kampala EAT ${eatStatus.timeFormatted} · ${eatStatus.session} · ${eatStatus.countdownLabel}`}
          >
            <Clock className="w-3.5 h-3.5 text-slate-400 hidden sm:block shrink-0" />
            <div className="flex flex-col sm:flex-row sm:items-center sm:gap-2 leading-none">
              <div className="flex items-center gap-1.5">
                <span className="font-mono-num text-[11px] sm:text-xs font-semibold text-slate-100 whitespace-nowrap">
                  {eatStatus.timeFormatted.replace(' EAT', '')}{' '}
                  <span className="text-slate-500 font-normal">EAT</span>
                </span>
                <span
                  className={`px-1.5 py-0.5 rounded-md border text-[10px] font-semibold whitespace-nowrap ${sessionBadgeStyle}`}
                >
                  <span className="sm:hidden">{shortSession}</span>
                  <span className="hidden sm:inline">{eatStatus.session}</span>
                </span>
              </div>
              <span className="font-mono-num text-[10px] text-slate-400 whitespace-nowrap mt-0.5 sm:mt-0">
                {eatStatus.countdownLabel}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onAvatarClick}
            aria-label={user ? `Profile: ${user.displayName || user.email}` : 'Sign in with Google'}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl hover:bg-slate-800/60 transition-colors cursor-pointer shrink-0"
          >
            {user?.photoURL ? (
              <img
                src={user.photoURL}
                alt={user.displayName || 'Trader avatar'}
                referrerPolicy="no-referrer"
                className="w-8 h-8 rounded-full object-cover border border-emerald-500/40"
              />
            ) : user ? (
              <div className="w-8 h-8 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 font-display font-bold text-xs flex items-center justify-center">
                {initials || 'JF'}
              </div>
            ) : (
              <div className="w-8 h-8 rounded-full bg-[#111827] border border-[#1E293B] text-slate-300 flex items-center justify-center">
                <UserIcon className="w-4 h-4" />
              </div>
            )}
          </button>
        </div>
      </div>
    </header>
  );
};
