import { Outlet, useNavigate, useLocation, Link } from 'react-router-dom'
import {
  Award,
  Bell,
  BookOpenCheck,
  Building2,
  ChevronDown,
  FileBarChart,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Menu,
  Search,
  Settings2,
  TableProperties,
  Trophy,
  Users,
  KeyRound,
  Loader2,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import { useToast } from '@/contexts/ToastContext'
import * as notificationsApi from '@/api/notifications'
import * as dashboardApi from '@/api/dashboard'
import CommandPalette from '@/components/CommandPalette'
import AiAssistantBubble from '@/components/AiAssistantBubble'
import Modal from '@/components/ui/Modal'
import * as authApi from '@/api/auth'
import { ApiRequestError } from '@/api/client'
import type { NotificationItem } from '@/types'

import type { Role } from '@/types'

const ROLE_LABELS: Record<string, string> = {
  super_admin: 'Super Admin',
  registrar: 'Registrar',
  hod: 'HOD',
  faculty: 'Faculty',
  student: 'Student',
}

interface NavigationItem {
  label: string
  path: string
  icon: typeof LayoutDashboard
  roles: Role[]
  badgeKey?: 'students' | 'regulations' | 'departments'
}

interface NavigationGroup {
  sectionTitle?: string
  items: NavigationItem[]
}

const navigationGroups: NavigationGroup[] = [
  {
    items: [
      { label: 'Command center', path: '/', icon: LayoutDashboard, roles: ['super_admin', 'registrar', 'hod', 'faculty', 'student'] },
    ],
  },
  {
    sectionTitle: 'Academic Core',
    items: [
      { label: 'Academic structure', path: '/academic-structure', icon: Building2, roles: ['super_admin', 'registrar', 'hod'], badgeKey: 'departments' },
      { label: 'Regulation Studio', path: '/regulations', icon: BookOpenCheck, roles: ['super_admin', 'registrar', 'hod'], badgeKey: 'regulations' },
      { label: 'Students', path: '/students', icon: GraduationCap, roles: ['super_admin', 'registrar', 'hod', 'faculty'], badgeKey: 'students' },
    ],
  },
  {
    sectionTitle: 'Evaluation & Results',
    items: [
      { label: 'Gradebook', path: '/gradebook', icon: TableProperties, roles: ['super_admin', 'registrar', 'hod', 'faculty'] },
      { label: 'Final results', path: '/results', icon: Award, roles: ['super_admin', 'registrar', 'hod', 'faculty', 'student'] },
      { label: 'University ranks', path: '/ranks', icon: Trophy, roles: ['super_admin', 'registrar', 'hod', 'faculty', 'student'] },
    ],
  },
  {
    sectionTitle: 'Analytics & Admin',
    items: [
      { label: 'Reports', path: '/reports', icon: FileBarChart, roles: ['super_admin', 'registrar', 'hod'] },
      { label: 'Users & roles', path: '/users', icon: Users, roles: ['super_admin', 'registrar', 'hod'] },
    ],
  },
]

export default function MainLayout() {
  const navigate = useNavigate()
  const location = useLocation()
  const { user, logout } = useAuth()
  const { showToast } = useToast()
  const [mobileNavigationOpen, setMobileNavigationOpen] = useState(false)
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [userMenuOpen, setUserMenuOpen] = useState(false)
  const [notifications, setNotifications] = useState<NotificationItem[]>([])
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const [changePasswordOpen, setChangePasswordOpen] = useState(false)
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [passwordError, setPasswordError] = useState('')
  const [isChangingPassword, setIsChangingPassword] = useState(false)

  async function handlePasswordSubmit(e: React.FormEvent) {
    e.preventDefault()
    setPasswordError('')
    if (newPassword.length < 6) {
      setPasswordError('New password must be at least 6 characters.')
      return
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('New passwords do not match.')
      return
    }
    setIsChangingPassword(true)
    try {
      await authApi.changePassword(currentPassword, newPassword)
      showToast('Password updated successfully! Future logins will use your new password.')
      setChangePasswordOpen(false)
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
    } catch (err) {
      setPasswordError(err instanceof ApiRequestError ? err.message : 'Failed to update password.')
    } finally {
      setIsChangingPassword(false)
    }
  }

  const [sidebarCounts, setSidebarCounts] = useState<{ students?: number; regulations?: number; departments?: number }>({
    students: 750,
    regulations: 50,
    departments: 8,
  })

  useEffect(() => {
    async function loadSidebarCounts() {
      try {
        const s = await dashboardApi.summary()
        setSidebarCounts({
          students: s.students?.total ?? 750,
          regulations: s.regulations?.total ?? 50,
          departments: s.departments?.total ?? 8,
        })
      } catch {
        // Fallback to seeded counts
      }
    }
    loadSidebarCounts()
  }, [])

  const canAdminister = user?.role === 'super_admin' || user?.role === 'registrar' || user?.role === 'hod'
  const unreadCount = notifications.filter((n) => !n.read).length
  const userNavigationGroups = navigationGroups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => user && item.roles.includes(user.role)),
    }))
    .filter((group) => group.items.length > 0)

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setCommandPaletteOpen((open) => !open)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  async function loadNotifications() {
    try {
      const data = await notificationsApi.list()
      setNotifications(data)
    } catch {
      // Fallback silently if offline
    }
  }

  useEffect(() => {
    loadNotifications()
    const timer = setInterval(loadNotifications, 15000)
    return () => clearInterval(timer)
  }, [])

  function selectNavigation(path: string) {
    navigate(path)
    setMobileNavigationOpen(false)
  }

  async function markAllRead() {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })))
    try {
      await notificationsApi.markAllRead()
    } catch {
      // Ignore
    }
  }

  function handleLogout() {
    setUserMenuOpen(false)
    logout()
    navigate('/login', { replace: true })
  }

  return (
    <main className="min-h-screen w-full max-w-full bg-[#f8fafc] text-[#0f172a]">
      {/* Mobile Navigation */}
      {mobileNavigationOpen && (
        <div
          className="fixed inset-0 z-40 bg-[#0f172a]/40 lg:hidden"
          onClick={() => setMobileNavigationOpen(false)}
        >
          <aside
            className="h-full w-[280px] overflow-y-auto no-scrollbar bg-[#0f172a] p-5 text-white"
            style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-8 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-white p-1 overflow-hidden">
                  <img src="/lj-logo.png" alt="LJ University" className="h-full w-full object-cover object-left" />
                </div>
                <div>
                  <p className="font-display text-base font-bold leading-none">LJ Result Engine</p>
                  <p className="text-[10px] text-amber-300 font-medium tracking-wide">LJ University</p>
                </div>
              </div>
              <button
                onClick={() => setMobileNavigationOpen(false)}
                className="text-2xl text-[#94a3b8]"
                aria-label="Close navigation"
              >
                ×
              </button>
            </div>
            <nav className="space-y-4">
              {userNavigationGroups.map((group, groupIdx) => (
                <div key={group.sectionTitle || `m-group-${groupIdx}`} className="space-y-1">
                  {group.sectionTitle && (
                    <p className="px-4 pt-1.5 pb-1 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500">
                      {group.sectionTitle}
                    </p>
                  )}
                  {group.items.map(({ label, path, icon: Icon, badgeKey }) => (
                    <button
                      key={path}
                      onClick={() => selectNavigation(path)}
                      className={`group flex w-full items-center gap-3 rounded-lg px-4 py-2.5 text-left text-[13px] font-medium transition-all ${
                        location.pathname === path
                          ? 'bg-[#1e293b] text-white font-semibold'
                          : 'text-[#94a3b8] hover:bg-white/[0.04] hover:text-white'
                      }`}
                    >
                      <Icon size={17} />
                      <span>{label}</span>
                      {badgeKey && sidebarCounts[badgeKey] !== undefined && (
                        <span className="ml-auto rounded-full bg-white/[0.08] px-2 py-0.5 text-[10px] font-semibold text-slate-400">
                          {sidebarCounts[badgeKey]}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              ))}
              {canAdminister && (
                <div className="border-t border-white/[0.08] pt-3">
                  <button
                    onClick={() => selectNavigation('/administration')}
                    className={`group flex w-full items-center gap-3 rounded-lg px-4 py-2.5 text-left text-[13px] font-medium transition-all ${
                      location.pathname === '/administration'
                        ? 'bg-[#1e293b] text-white font-semibold'
                        : 'text-[#94a3b8] hover:bg-white/[0.04] hover:text-white'
                    }`}
                  >
                    <Settings2 size={17} />
                    <span>Administration</span>
                  </button>
                </div>
              )}
            </nav>
          </aside>
        </div>
      )}

      <div className="flex min-h-screen w-full">
        {/* Desktop Sidebar (Permanently Fixed to Viewport) */}
        <aside className="hidden w-[252px] shrink-0 flex-col bg-[#0a0d14] text-white lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:flex lg:h-screen lg:overflow-hidden border-r border-white/[0.08] print:hidden">
          <div className="flex shrink-0 items-center gap-3 px-6 pb-6 pt-6 border-b border-white/[0.08] mb-2">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white p-1 shadow-sm overflow-hidden ring-1 ring-white/20">
              <img src="/lj-logo.png" alt="LJ University" className="h-full w-full object-cover object-left" />
            </div>
            <div>
              <p className="font-display text-[15px] font-bold tracking-tight text-white leading-tight">
                LJ Result Engine
              </p>
              <p className="text-[10px] font-semibold uppercase tracking-widest text-[#e2b77a]">
                LJ University
              </p>
            </div>
          </div>
          <nav
            className="flex-1 space-y-3.5 overflow-y-auto no-scrollbar px-3 py-2"
            style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
          >
            {userNavigationGroups.map((group, groupIdx) => (
              <div key={group.sectionTitle || `group-${groupIdx}`} className="space-y-1">
                {group.sectionTitle && (
                  <p className="px-3.5 pt-2 pb-1 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500/90">
                    {group.sectionTitle}
                  </p>
                )}
                {group.items.map(({ label, path, icon: Icon, badgeKey }) => (
                  <button
                    key={path}
                    onClick={() => selectNavigation(path)}
                    className={`group flex w-full items-center gap-3 rounded-lg px-3.5 py-2.5 text-left text-[13px] font-medium transition-all duration-150 ${
                      location.pathname === path
                        ? 'bg-indigo-600/20 text-white font-semibold ring-1 ring-indigo-500/35 border-l-2 border-indigo-400 shadow-[inset_0_1px_1px_rgba(255,255,255,0.06)]'
                        : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-100'
                    }`}
                  >
                    <Icon
                      size={17}
                      strokeWidth={location.pathname === path ? 2.2 : 1.7}
                      className={location.pathname === path ? 'text-indigo-400' : 'text-slate-400'}
                    />
                    <span>{label}</span>
                    {badgeKey && sidebarCounts[badgeKey] !== undefined && (
                      <span className="ml-auto rounded-full bg-white/[0.08] px-2 py-0.5 text-[10px] font-semibold text-slate-400 group-hover:bg-white/[0.12] group-hover:text-slate-200 transition-colors">
                        {sidebarCounts[badgeKey]}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            ))}
          </nav>
          {canAdminister && (
            <div className="shrink-0 px-3 pb-6">
              <div className="border-t border-white/[0.08] pt-4">
                <button
                  onClick={() => selectNavigation('/administration')}
                  className={`flex w-full items-center gap-3 rounded-lg px-3.5 py-2.5 text-left text-[13px] font-medium transition-all duration-150 ${
                    location.pathname === '/administration'
                      ? 'bg-indigo-600/20 text-white font-semibold ring-1 ring-indigo-500/35 border-l-2 border-indigo-400 shadow-[inset_0_1px_1px_rgba(255,255,255,0.06)]'
                      : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-100'
                  }`}
                >
                  <Settings2
                    size={16}
                    strokeWidth={location.pathname === '/administration' ? 2.2 : 1.7}
                    className={location.pathname === '/administration' ? 'text-indigo-400' : 'text-slate-400'}
                  />
                  <span>Administration</span>
                </button>
              </div>
            </div>
          )}
        </aside>

        {/* Main Content */}
        <section className="min-w-0 flex-1 w-full max-w-full lg:pl-[252px] print:pl-0">
          {/* Header (Sticky at top of screen) */}
          <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-slate-200/80 bg-white/85 px-6 backdrop-blur-md shadow-[0_1px_2px_rgba(0,0,0,0.02)] print:hidden">
            <div className="flex items-center gap-3">
              <button
                onClick={() => setMobileNavigationOpen(true)}
                className="text-[#475569] lg:hidden"
                aria-label="Open navigation"
              >
                <Menu size={21} />
              </button>
              <Link to="/" className="flex items-center gap-2 font-display text-sm font-bold text-[#0f172a] lg:hidden">
                <img src="/lj-logo.png" alt="LJ University" className="h-6 w-auto object-contain" />
                <span>LJ Result Engine</span>
              </Link>
              <span className="hidden text-xs font-medium text-slate-500 sm:inline">
                {new Date().toLocaleDateString('en-US', {
                  weekday: 'long',
                  year: 'numeric',
                  month: 'long',
                  day: 'numeric',
                })}
              </span>
            </div>
            <div className="flex items-center gap-4">
              <button
                onClick={() => setCommandPaletteOpen(true)}
                className="hidden h-9 items-center gap-2.5 rounded-lg border border-slate-200/90 bg-slate-50/80 px-3 text-xs text-slate-500 hover:border-slate-300 hover:bg-slate-100/80 hover:text-slate-700 md:flex transition-all shadow-[0_1px_2px_rgba(0,0,0,0.02)]"
              >
                <Search size={14} className="text-slate-400" />
                <span className="text-[12px]">Quick actions & navigation</span>
                <kbd className="ml-8 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-400 shadow-xs">
                  ⌘ K
                </kbd>
              </button>
              <button
                onClick={() => setCommandPaletteOpen(true)}
                className="flex h-9 w-9 items-center justify-center text-[#475569] md:hidden"
                aria-label="Search"
              >
                <Search size={19} />
              </button>
              <div className="relative flex h-9 items-center">
                <button
                  onClick={() => setNotificationsOpen(!notificationsOpen)}
                  className="relative flex h-9 w-9 items-center justify-center text-[#475569]"
                  aria-label="Notifications"
                  aria-haspopup="menu"
                  aria-expanded={notificationsOpen}
                >
                  <Bell size={19} />
                  {unreadCount > 0 && (
                    <span className="absolute -right-1 -top-1 flex h-3.5 w-3.5 items-center justify-center rounded-full border-2 border-[#ffffff] bg-[#818cf8] text-[8px] font-bold text-[#0f172a]">
                      {unreadCount}
                    </span>
                  )}
                </button>
                {notificationsOpen && (
                  <div className="absolute right-0 top-9 z-50 w-80 rounded-xl border border-[#e2e8f0] bg-[#ffffff] text-xs shadow-xl">
                    <div className="flex items-center justify-between border-b border-[#e2e8f0] px-4 py-3">
                      <p className="font-bold text-[#0f172a]">Notifications</p>
                      <button onClick={markAllRead} className="font-semibold text-[#4f46e5]">
                        Mark all read
                      </button>
                    </div>
                    <div className="max-h-72 overflow-y-auto">
                      {notifications.map((n) => (
                        <div
                          key={n.id}
                          className={`border-b border-[#e2e8f0] px-4 py-3 last:border-b-0 ${!n.read ? 'bg-[#fffbeb]' : ''}`}
                        >
                          <p className="font-semibold text-[#0f172a]">{n.title}</p>
                          <p className="mt-0.5 text-[#64748b]">{n.detail}</p>
                          <p className="mt-1 text-[10px] text-[#94a3b8]">{n.time}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
              <div className="hidden h-7 w-px bg-[#e2e8f0] sm:block" />
              <div className="hidden sm:flex items-center gap-2.5 rounded-xl border border-slate-200/90 bg-slate-50/80 px-3 py-1.5 shadow-2xs">
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white p-0.5 shadow-xs overflow-hidden border border-slate-200">
                  <img src="/lj-logo.png" alt="LJ University" className="h-full w-full object-cover object-left" />
                </div>
                <div className="flex flex-col">
                  <span className="font-display text-[13px] font-bold leading-tight text-slate-900 tracking-tight">
                    LJ University
                  </span>
                  <span className="text-[10px] font-medium leading-none text-slate-500">
                    Lok Jagruti Kendra
                  </span>
                </div>
              </div>
              <div className="hidden h-7 w-px bg-[#e2e8f0] sm:block" />
              <div className="relative flex h-9 items-center">
                <button
                  onClick={() => setUserMenuOpen(!userMenuOpen)}
                  className="flex h-9 items-center gap-2.5"
                  aria-haspopup="menu"
                  aria-expanded={userMenuOpen}
                >
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-indigo-600 to-indigo-800 text-xs font-bold text-white shadow-xs ring-1 ring-black/10">
                    {user?.avatarInitials ?? '—'}
                  </div>
                  <div className="hidden text-left sm:block">
                    <p className="truncate text-[13px] font-semibold leading-tight text-[#0f172a]">{user?.name ?? 'Guest'}</p>
                    <p className="truncate text-[10px] capitalize leading-tight text-[#94a3b8]">
                      {user?.role.replace('_', ' ') ?? ''}
                    </p>
                  </div>
                  <ChevronDown size={14} className="hidden text-[#64748b] sm:block" />
                </button>
                {userMenuOpen && (
                  <div className="absolute right-0 top-11 z-50 w-48 rounded-xl border border-[#e2e8f0] bg-[#ffffff] p-2 text-xs shadow-xl">
                    <button
                      onClick={() => {
                        setUserMenuOpen(false)
                        setProfileOpen(true)
                      }}
                      className="w-full px-3 py-2 text-left text-[#475569] hover:bg-[#f1f5f9]"
                    >
                      View profile
                    </button>
                    <button
                      onClick={() => {
                        setUserMenuOpen(false)
                        setPasswordError('')
                        setCurrentPassword('')
                        setNewPassword('')
                        setConfirmPassword('')
                        setChangePasswordOpen(true)
                      }}
                      className="flex w-full items-center gap-2 px-3 py-2 text-left text-[#475569] hover:bg-[#f1f5f9]"
                    >
                      <KeyRound size={13} /> Change password
                    </button>
                    <button
                      onClick={handleLogout}
                      className="w-full px-3 py-2 text-left text-[#dc2626] hover:bg-[#fee2e2]"
                    >
                      <LogOut size={13} className="mr-2 inline" /> Logout
                    </button>
                  </div>
                )}
              </div>
            </div>
          </header>

          {/* Page Content */}
          <Outlet />
        </section>
      </div>

      <CommandPalette open={commandPaletteOpen} onClose={() => setCommandPaletteOpen(false)} />
      <AiAssistantBubble />

      <Modal open={profileOpen} title="My profile" onClose={() => setProfileOpen(false)} widthClassName="max-w-sm">
        <div className="flex flex-col items-center text-center">
          <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-indigo-600 to-indigo-800 text-lg font-bold text-white shadow-sm ring-2 ring-indigo-100">
            {user?.avatarInitials ?? '—'}
          </div>
          <p className="font-display text-lg font-bold text-[#0f172a]">{user?.name ?? 'Guest'}</p>
          <p className="text-xs text-[#64748b]">{user?.email}</p>
        </div>
        <dl className="mt-5 space-y-3 text-sm">
          <div className="flex justify-between border-b border-[#e2e8f0] pb-2">
            <dt className="text-[#64748b]">Role</dt>
            <dd className="font-semibold text-[#0f172a]">{user ? ROLE_LABELS[user.role] ?? user.role : '—'}</dd>
          </div>
          {user?.department && (
            <div className="flex justify-between border-b border-[#e2e8f0] pb-2">
              <dt className="text-[#64748b]">Department</dt>
              <dd className="font-semibold text-[#0f172a]">{user.department}</dd>
            </div>
          )}
          <div className="flex justify-between">
            <dt className="text-[#64748b]">Organization</dt>
            <dd className="font-semibold text-[#0f172a]">LJ University</dd>
          </div>
        </dl>
        <button
          onClick={() => {
            setProfileOpen(false)
            handleLogout()
          }}
          className="mt-6 flex w-full items-center justify-center gap-2 rounded-lg border border-[#e2e8f0] px-4 py-2.5 text-xs font-semibold text-[#dc2626] hover:bg-[#fee2e2]"
        >
          <LogOut size={14} /> Log out
        </button>
      </Modal>

      <Modal open={changePasswordOpen} title="Change password" onClose={() => setChangePasswordOpen(false)} widthClassName="max-w-sm">
        <form onSubmit={handlePasswordSubmit} className="space-y-4">
          <p className="text-xs text-[#64748b]">
            Your new password will be encrypted and saved in the central university database.
          </p>
          {passwordError && (
            <div className="rounded-lg border-l-4 border-[#dc2626] bg-[#fee2e2] p-2.5 text-xs font-semibold text-[#dc2626]">
              {passwordError}
            </div>
          )}
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#475569]">Current password</label>
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full rounded-lg border border-[#cbd5e1] px-3 py-2 text-xs text-[#0f172a] outline-none focus:border-[#4f46e5]"
              placeholder="Enter current password"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#475569]">New password</label>
            <input
              type="password"
              required
              minLength={6}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full rounded-lg border border-[#cbd5e1] px-3 py-2 text-xs text-[#0f172a] outline-none focus:border-[#4f46e5]"
              placeholder="At least 6 characters"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#475569]">Confirm new password</label>
            <input
              type="password"
              required
              minLength={6}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full rounded-lg border border-[#cbd5e1] px-3 py-2 text-xs text-[#0f172a] outline-none focus:border-[#4f46e5]"
              placeholder="Repeat new password"
            />
          </div>
          <div className="mt-4 flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setChangePasswordOpen(false)}
              className="rounded-lg border border-[#e2e8f0] px-3 py-2 text-xs font-semibold text-[#475569] hover:bg-[#f1f5f9]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isChangingPassword}
              className="flex items-center gap-1.5 rounded-lg bg-[#0f172a] px-4 py-2 text-xs font-semibold text-white shadow hover:bg-[#1e293b] disabled:opacity-60"
            >
              {isChangingPassword && <Loader2 size={13} className="animate-spin" />}
              Update password
            </button>
          </div>
        </form>
      </Modal>
    </main>
  )
}
