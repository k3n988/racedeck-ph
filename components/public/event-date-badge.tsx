function getCalendarDate(value: string) {
  const date = new Date(`${value.slice(0, 10)}T00:00:00+08:00`);
  if (Number.isNaN(date.getTime())) return null;

  return {
    month: new Intl.DateTimeFormat('en-PH', { month: 'short', timeZone: 'Asia/Manila' }).format(date).toUpperCase(),
    day: new Intl.DateTimeFormat('en-PH', { day: 'numeric', timeZone: 'Asia/Manila' }).format(date),
  };
}

export function EventDateBadge({ date }: { date: string }) {
  const calendarDate = getCalendarDate(date);
  if (!calendarDate) return null;

  return (
    <div aria-hidden="true" className="absolute left-3 top-3 z-20 h-16 w-14 drop-shadow-[0_5px_7px_rgba(8,24,48,0.28)] sm:h-[76px] sm:w-[68px]">
      <div className="relative h-full overflow-hidden rounded-[15px] bg-white ring-1 ring-white/80 sm:rounded-[17px]">
        <div className="relative z-10 flex h-[28px] items-center justify-center bg-gradient-to-r from-orange-500 via-red-500 to-red-600 px-1 sm:h-[31px]">
          <span className="relative z-20 whitespace-nowrap text-xs font-black uppercase tracking-[0.09em] text-white sm:text-sm">{calendarDate.month}</span>
          <svg aria-hidden="true" viewBox="0 0 100 12" preserveAspectRatio="none" className="absolute inset-x-0 -bottom-px z-10 h-2.5 w-full fill-white">
            <path d="M0 12 C5 4 10 1 19 1 H88 C94 1 97 1 100 0 V12 Z" />
          </svg>
        </div>
        <span className="absolute inset-x-0 bottom-0 z-10 flex h-[36px] items-center justify-center pb-0.5 text-3xl font-black leading-none tracking-tight text-[#14243e] sm:h-[45px] sm:text-4xl">{calendarDate.day}</span>
      </div>
      <span className="absolute -top-2 left-[20%] z-30 h-[11px] w-1.5 rounded-full bg-[#151923] shadow-sm after:absolute after:-bottom-0.5 after:left-1/2 after:h-2.5 after:w-2.5 after:-translate-x-1/2 after:rounded-full after:border-2 after:border-slate-300/80 after:bg-[#151923] sm:h-[13px] sm:w-[7px]" />
      <span className="absolute -top-2 right-[20%] z-30 h-[11px] w-1.5 rounded-full bg-[#151923] shadow-sm after:absolute after:-bottom-0.5 after:left-1/2 after:h-2.5 after:w-2.5 after:-translate-x-1/2 after:rounded-full after:border-2 after:border-slate-300/80 after:bg-[#151923] sm:h-[13px] sm:w-[7px]" />
    </div>
  );
}
