const icons = {
  sun: <><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19m-14 0 1.5-1.5m11-11L19 5"/></>,
  moon: <path d="M20.7 14A9.1 9.1 0 0 1 10 3.3 9 9 0 1 0 20.7 14Z"/>,
  language: <><path d="M2 5h12M8 2v3m3.5 0C10.7 10 7 14 3 16M5 9c1.1 2.2 3.2 4.4 5.5 5.7M12 21l4.7-12L22 21m-8.3-4h6.5"/></>,
  image: <><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="9.5" r="1.6"/><path d="m4 17 4-4 3.6 3.6 4.9-6L21 15"/></>,
  fit: <path d="M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5"/>,
  plus: <path d="M12 5v14M5 12h14"/>,
  minus: <path d="M5 12h14"/>,
  search: <><circle cx="10.5" cy="10.5" r="6.8"/><path d="m16 16 5 5"/></>,
  right: <path d="m9 6 6 6-6 6"/>,
  left: <path d="m15 6-6 6 6 6"/>,
  close: <path d="m6 6 12 12M6 18 18 6"/>,
  info: <><circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9v.3"/></>,
  lock: <><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 5v2"/></>,
  pin: <><path d="M19 10c0 4.5-7 11-7 11S5 14.5 5 10a7 7 0 0 1 14 0Z"/><circle cx="12" cy="10" r="2.5"/></>,
  check: <path d="m5 12 4.5 4.5L19 7"/>,
}
export function Icon({name,size=19}: {name:keyof typeof icons; size?:number}) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8">{icons[name]}</svg>
}
