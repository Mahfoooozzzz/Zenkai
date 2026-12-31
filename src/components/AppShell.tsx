import { useRef } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { BookOpen, CalendarDays, Clapperboard, Compass, House, Library, List, Menu, MessageCircle, Search, Trophy, User, Users, Wallet, Sparkles, ScrollText, type LucideIcon } from 'lucide-react'
import { useSearch } from '../context/SearchContext'
import { NotificationsBell } from './NotificationsBell'
import { ThemeToggle } from './ThemeToggle'
import { ZkText } from './ZkText'

type Item = [label: string, to: string, icon: LucideIcon]
const MAIN: Item[] = [['Anime', '/home', House], ['Manga', '/manga', BookOpen], ['Novels', '/novel', ScrollText], ['Movies', '/movies', Clapperboard]]
const MORE: Item[] = [['Browse', '/browse', Compass], ['Schedule', '/schedule', CalendarDays], ['Ranking', '/ranking', Trophy], ['My list', '/list', List], ['Community', '/hub', Users], ['Messages', '/messages', MessageCircle], ['Zenka AI', '/ai', Sparkles], ['Wallet', '/wallet', Wallet], ['Get the app', '/app', Library], ['Profile', '/profile', User]]

function Links({ items }: { items: Item[] }) {
  return items.map(([label, to, Icon]) => (
    <NavLink key={to} to={to} className="m3-item">
      <span className="m3-pill"><Icon className="size-5" aria-hidden /></span>
      <span>{label}</span>
    </NavLink>
  ))
}

/** Full-screen chats switch off the phone bars so the message box stays reachable. */
export function AppShell({ top = true, bottom = true }: { top?: boolean; bottom?: boolean }) {
  const { openSearch } = useSearch()
  const { pathname } = useLocation()
  const sheet = useRef<HTMLDialogElement>(null)
  const search = <button type="button" className="m3-icon" aria-label="Search" onClick={() => openSearch()}><Search className="size-5" /></button>
  const more = <button type="button" className="m3-item" onClick={() => sheet.current?.showModal()}><span className="m3-pill"><Menu className="size-5" aria-hidden /></span><span>More</span></button>

  return (
    <>
      {top && <header className={`m3-top md:hidden ${pathname === '/home' || pathname === '/movies' ? 'm3-clear' : ''}`}>
        <NavLink to="/" aria-label="Zenkai homepage" className=""><ZkText className="text-xl font-extrabold">ZENKAI</ZkText></NavLink>
        <div className="flex gap-1">{search}<NotificationsBell className="m3-icon" /><ThemeToggle /></div>
      </header>}
      <nav aria-label="Main" className="m3-side">
        <NavLink to="/" aria-label="Zenkai homepage" className="m3-brand"><ZkText className="">ZENKAI</ZkText></NavLink>
        <div className="flex justify-center gap-1 lg:justify-start">{search}<span className="hidden lg:contents"><NotificationsBell className="m3-icon" /><ThemeToggle /></span></div>
        <Links items={MAIN} />
        <div className="m3-extra"><Links items={MORE} /></div>
        <div className="lg:hidden">{more}</div>
      </nav>
      {bottom && <nav aria-label="Sections" className="m3-bottom md:hidden"><Links items={MAIN} />{more}</nav>}
      <dialog ref={sheet} key={pathname} className="m3-sheet" aria-label="More pages" onClick={(e) => { if (e.target === e.currentTarget || (e.target as Element).closest('a')) sheet.current?.close() }}>
        <div className="grid grid-cols-3 gap-2 p-4"><Links items={MORE} /></div>
      </dialog>
    </>
  )
}
