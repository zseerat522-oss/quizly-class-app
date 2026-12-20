import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ChangeEvent, FormEvent, ReactNode } from 'react'
import { api, authenticatedImageUrl, deleteProfilePhoto, downloadAuthenticatedFile, getError, uploadProfilePhoto } from './api'
import type { AppTheme, Assignment, AssignmentSubmission, Attempt, BankQuestion, Question, Quiz, QuizBattle, Role, Subject, TeacherInvite, User, WeeklyLeaderboard } from './api'
import NoVAChat from './NoVAChat'
import './App.css'
import './nova.css'
import './luxury.css'

type View = 'overview' | 'quizzes' | 'results' | 'people' | 'subjects' | 'question-bank' | 'assignments' | 'battles' | 'leaderboard' | 'nova' | 'settings'
type QuizSession = { attempt: Attempt; quiz: Quiz }
type GeneratedQuestion = Omit<BankQuestion, '_id' | 'subjectId' | 'marks'>
type InstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

function App() {
  const [user, setUser] = useState<User | null>(null)
  const [checkingSession, setCheckingSession] = useState(Boolean(localStorage.getItem('quiz-token')))
  const [authError, setAuthError] = useState('')
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null)
  const [isInstalled, setIsInstalled] = useState(() => window.matchMedia('(display-mode: standalone)').matches
    || (navigator as Navigator & { standalone?: boolean }).standalone === true)
  const activeTheme = user?.theme

  useEffect(() => {
    if (user) document.documentElement.dataset.appTheme = activeTheme || 'midnight'
    else delete document.documentElement.dataset.appTheme
  }, [user, activeTheme])

  useEffect(() => {
    const handleInstallAvailable = (event: Event) => {
      event.preventDefault()
      setInstallPrompt(event as InstallPromptEvent)
    }
    const handleInstalled = () => {
      setInstallPrompt(null)
      setIsInstalled(true)
    }
    window.addEventListener('beforeinstallprompt', handleInstallAvailable)
    window.addEventListener('appinstalled', handleInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', handleInstallAvailable)
      window.removeEventListener('appinstalled', handleInstalled)
    }
  }, [])

  useEffect(() => {
    if (!localStorage.getItem('quiz-token')) return
    api<{ user: User }>('/auth/me')
      .then(({ user: currentUser }) => setUser(currentUser))
      .catch(() => localStorage.removeItem('quiz-token'))
      .finally(() => setCheckingSession(false))
  }, [])

  async function signIn(
    email: string,
    password: string,
    registerName?: string,
    department = '',
    semester = '',
    role: 'student' | 'teacher' = 'student',
    teacherInviteCode = '',
  ) {
    setAuthError('')
    try {
      const route = registerName ? '/auth/register' : '/auth/login'
      const data = await api<{ token: string; user: User }>(route, {
        method: 'POST',
        body: JSON.stringify(registerName
          ? { name: registerName, email, password, department, semester, role, teacherInviteCode }
          : { email, password }),
      })
      localStorage.setItem('quiz-token', data.token)
      setUser(data.user)
    } catch (error) {
      setAuthError(getError(error))
    }
  }

  function signOut() {
    localStorage.removeItem('quiz-token')
    setUser(null)
  }

  async function installApp() {
    if (!installPrompt) return false
    await installPrompt.prompt()
    await installPrompt.userChoice
    setInstallPrompt(null)
    return true
  }

  if (checkingSession) return <div className="page-loader"><span className="spinner" /> Loading your workspace</div>
  if (!user) return <LoginScreen onSubmit={signIn} error={authError} />
  return <Workspace user={user} onUserUpdated={setUser} onSignOut={signOut} isInstalled={isInstalled} onInstallApp={installApp} />
}

function LoginScreen({ onSubmit, error }: {
  onSubmit: (
    email: string,
    password: string,
    name?: string,
    department?: string,
    semester?: string,
    role?: 'student' | 'teacher',
    teacherInviteCode?: string,
  ) => Promise<void>
  error: string
}) {
  const [mode, setMode] = useState<'login' | 'register' | 'forgot' | 'reset'>(() => (
    new URLSearchParams(window.location.hash.slice(1)).has('resetToken') ? 'reset' : 'login'
  ))
  const [signupRole, setSignupRole] = useState<'student' | 'teacher'>('student')
  const [busy, setBusy] = useState(false)
  const [formError, setFormError] = useState('')
  const [message, setMessage] = useState('')

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setBusy(true)
    setFormError('')
    setMessage('')
    try {
      if (mode === 'forgot') {
        const result = await api<{ message: string }>('/auth/forgot-password', {
          method: 'POST',
          body: JSON.stringify({ email: form.get('email') }),
        })
        setMessage(result.message)
      } else if (mode === 'reset') {
        const password = String(form.get('password') || '')
        if (password !== form.get('confirmPassword')) {
          setFormError('The passwords do not match.')
          return
        }
        const token = new URLSearchParams(window.location.hash.slice(1)).get('resetToken')
        await api<{ message: string }>('/auth/reset-password', {
          method: 'POST',
          body: JSON.stringify({ token, password }),
        })
        window.history.replaceState({}, '', window.location.pathname)
        setMode('login')
        setMessage('Password reset successfully. Sign in with your new password.')
      } else {
        await onSubmit(
          String(form.get('email')),
          String(form.get('password')),
          mode === 'register' ? String(form.get('name')) : undefined,
          String(form.get('department') || ''),
          String(form.get('semester') || ''),
          signupRole,
          String(form.get('teacherInviteCode') || ''),
        )
      }
    } catch (cause) {
      setFormError(getError(cause))
    } finally {
      setBusy(false)
    }
  }

  const registering = mode === 'register'
  const recovery = mode === 'forgot' || mode === 'reset'
  const title = mode === 'register'
    ? signupRole === 'teacher' ? 'Create your teacher account' : 'Start learning today'
    : mode === 'forgot' ? 'Reset your password'
      : mode === 'reset' ? 'Choose a new password' : 'Sign in to Quizly'

  return (
    <main className="auth-layout">
      <section className="auth-visual">
        <div className="brand brand-light"><span className="brand-mark">Q</span> quizly</div>
        <div className="auth-copy">
          <span className="eyebrow">A smarter way to assess</span>
          <h1>Learning, measured<br />one quiz at a time.</h1>
          <p>Bring your classrooms, assessments and progress together in one calm, focused space.</p>
          <div className="auth-proof">
            <div className="avatar-stack"><span>AM</span><span>SK</span><span>RJ</span><span>+</span></div>
            <span>Made for curious minds<br /><strong>Teachers & learners</strong></span>
          </div>
        </div>
        <div className="visual-foot">Thoughtful assessments. Better outcomes.</div>
      </section>
      <section className="auth-panel">
        <div className="mobile-brand brand"><span className="brand-mark">Q</span> quizly</div>
        <div className="auth-form-wrap">
          <span className="eyebrow">{registering ? 'Create your account' : recovery ? 'ACCOUNT RECOVERY' : 'Welcome back'}</span>
          <h2>{title}</h2>
          <p className="muted">{registering
            ? signupRole === 'teacher'
              ? 'Join Quizly as an educator and build engaging classroom assessments.'
              : 'Set up your student account in a few seconds.'
            : mode === 'forgot' ? 'Enter your registered email and we’ll send you a reset link.'
              : mode === 'reset' ? 'Choose a new password for your Quizly account.'
                : 'Enter your details to access your workspace.'}</p>
          <form className="stack-form" onSubmit={handleSubmit}>
            {registering && <>
              <fieldset className="signup-role-picker">
                <legend>I’m joining Quizly as a</legend>
                <div className="signup-role-options">
                  {(['student', 'teacher'] as const).map(role => (
                    <label className={`signup-role-option${signupRole === role ? ' selected' : ''}`} key={role}>
                      <input
                        type="radio"
                        name="signupRole"
                        value={role}
                        checked={signupRole === role}
                        onChange={() => setSignupRole(role)}
                      />
                      <span className="signup-role-icon" aria-hidden="true">{role === 'teacher' ? '✳' : '✦'}</span>
                      <span><strong>{role === 'teacher' ? 'Teacher' : 'Student'}</strong><small>{role === 'teacher' ? 'Create and manage classes' : 'Learn and take quizzes'}</small></span>
                    </label>
                  ))}
                </div>
              </fieldset>
              <label>Full name<input name="name" placeholder="e.g. Ayesha Khan" required autoComplete="name" /></label>
              {signupRole === 'teacher'
                ? <label>Teacher invite code<input name="teacherInviteCode" type="password" placeholder="Enter your institution's code" autoComplete="off" required /></label>
                : <>
                  <label>Department<input name="department" placeholder="e.g. Computer Science" /></label>
                  <label>Semester<input name="semester" placeholder="e.g. Semester 1" /></label>
                </>}
            </>}
            {(mode === 'login' || mode === 'register' || mode === 'forgot') && <label>Email address<input name="email" type="email" placeholder="you@university.edu" required autoComplete="email" /></label>}
            {(mode === 'login' || registering || mode === 'reset') && <label>{mode === 'reset' ? 'New password' : 'Password'}<input name="password" type="password" placeholder={registering || mode === 'reset' ? 'At least 8 characters' : 'Enter your password'} minLength={registering || mode === 'reset' ? 8 : undefined} maxLength={registering || mode === 'reset' ? 72 : undefined} required autoComplete={mode === 'login' ? 'current-password' : 'new-password'} /></label>}
            {mode === 'reset' && <label>Confirm new password<input name="confirmPassword" type="password" minLength={8} maxLength={72} required autoComplete="new-password" /></label>}
            {(formError || (mode === 'login' || registering ? error : '')) && <div className="alert">{formError || error}</div>}
            {message && <div className="auth-message" role="status">{message}</div>}
            <button className="button button-primary button-wide" disabled={busy}>{busy
              ? 'Please wait…'
              : mode === 'register' ? 'Create account'
                : mode === 'forgot' ? 'Send reset link'
                  : mode === 'reset' ? 'Save new password' : 'Sign in'} <span aria-hidden="true">→</span></button>
          </form>
          {mode === 'login' && <p className="auth-switch"><button onClick={() => { setMode('forgot'); setFormError(''); setMessage('') }}>Forgot password?</button></p>}
          {mode !== 'reset' && <p className="auth-switch">{registering ? 'Already have an account?' : mode === 'forgot' ? 'Remembered your password?' : mode === 'login' ? 'New to Quizly?' : ''} {mode !== 'forgot' && <button onClick={() => { setMode(registering ? 'login' : 'register'); setFormError(''); setMessage('') }}>{registering ? 'Sign in' : 'Create a student account'}</button>} {mode === 'forgot' && <button onClick={() => { setMode('login'); setFormError(''); setMessage('') }}>Sign in</button>}</p>}
          {mode === 'login' && <p className="auth-note">Create a student account or join as a teacher with your institution’s invite code.</p>}
        </div>
      </section>
    </main>
  )
}

function Workspace({ user, onUserUpdated, onSignOut, isInstalled, onInstallApp }: {
  user: User
  onUserUpdated: (user: User) => void
  onSignOut: () => void
  isInstalled: boolean
  onInstallApp: () => Promise<boolean>
}) {
  const [view, setView] = useState<View>('overview')
  const [quizzes, setQuizzes] = useState<Quiz[]>([])
  const [subjects, setSubjects] = useState<Subject[]>([])
  const [users, setUsers] = useState<User[]>([])
  const [attempts, setAttempts] = useState<Attempt[]>([])
  const [session, setSession] = useState<QuizSession | null>(null)
  const [completedResult, setCompletedResult] = useState<QuizSession | null>(null)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [profileOpen, setProfileOpen] = useState(false)
  const [profilePhotoUrl, setProfilePhotoUrl] = useState<string | null>(null)
  const [photoReload, setPhotoReload] = useState(0)
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const closeCompletedResult = useCallback(() => setCompletedResult(null), [])

  const refresh = useCallback(async () => {
    setError('')
    try {
      const nextSubjects = await api<Subject[]>('/subjects')
      setSubjects(nextSubjects)
      if (user.role === 'admin') {
        const [nextUsers, nextQuizzes] = await Promise.all([api<User[]>('/users'), api<Quiz[]>('/quizzes')])
        setUsers(nextUsers)
        setQuizzes(nextQuizzes)
      } else if (user.role === 'teacher') {
        setQuizzes(await api<Quiz[]>('/quizzes'))
      } else {
        const [nextQuizzes, nextAttempts] = await Promise.all([api<Quiz[]>('/quizzes'), api<Attempt[]>('/attempts/mine')])
        setQuizzes(nextQuizzes)
        setAttempts(nextAttempts)
      }
    } catch (cause) {
      setError(getError(cause))
    } finally {
      setLoading(false)
    }
  }, [user.role])

  useEffect(() => { void refresh() }, [refresh])
  useEffect(() => {
    if (user.role === 'admin') return
    let active = true
    let objectUrl: string | null = null
    authenticatedImageUrl('/profile/photo')
      .then(url => {
        if (!active) {
          if (url) URL.revokeObjectURL(url)
          return
        }
        objectUrl = url
        setProfilePhotoUrl(url)
      })
      .catch(cause => {
        if (active) setError(getError(cause))
      })
    return () => {
      active = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [user._id, user.role, photoReload])
  useEffect(() => {
    if (!notice) return
    const timeout = window.setTimeout(() => setNotice(''), 3800)
    return () => window.clearTimeout(timeout)
  }, [notice])
  useEffect(() => {
    if (!mobileNavOpen) return
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileNavOpen(false)
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [mobileNavOpen])

  const roleNavItems: { id: View; label: string; icon: string }[] = user.role === 'admin'
    ? [{ id: 'overview', label: 'Overview', icon: '◫' }, { id: 'people', label: 'People', icon: '♙' }, { id: 'subjects', label: 'Subjects', icon: '▤' }, { id: 'quizzes', label: 'All quizzes', icon: '☷' }, { id: 'battles', label: 'Quiz battle', icon: '⚔' }, { id: 'results', label: 'Results & reports', icon: '▥' }]
    : user.role === 'teacher'
      ? [{ id: 'overview', label: 'Overview', icon: '◫' }, { id: 'quizzes', label: 'My quizzes', icon: '☷' }, { id: 'assignments', label: 'Assignments', icon: '✎' }, { id: 'battles', label: 'Quiz battle', icon: '⚔' }, { id: 'question-bank', label: 'Question bank', icon: '▤' }, { id: 'results', label: 'Class results', icon: '▥' }]
      : [{ id: 'overview', label: 'Overview', icon: '◫' }, { id: 'quizzes', label: 'Explore quizzes', icon: '☷' }, { id: 'assignments', label: 'Assignments', icon: '✎' }, { id: 'battles', label: 'Quiz battle', icon: '⚔' }, { id: 'leaderboard', label: 'Weekly ranking', icon: '♛' }, { id: 'results', label: 'My results', icon: '▥' }]
  const navItems = roleNavItems.concat(
    { id: 'nova', label: 'NoVA AI Tutor', icon: '✦' },
    { id: 'settings', label: 'Settings', icon: '⚙' },
  )

  async function startQuiz(quizId: string) {
    setError('')
    try {
      const result = await api<QuizSession>(`/quizzes/${quizId}/attempts`, { method: 'POST' })
      setSession(result)
    } catch (cause) {
      setError(getError(cause))
      await refresh()
    }
  }

  async function finishQuiz() {
    if (!session) return
    try {
      const { attempt } = await api<{ attempt: Attempt }>(`/attempts/${session.attempt._id}/submit`, { method: 'POST' })
      setCompletedResult({ attempt, quiz: session.quiz })
      setSession(null)
      setNotice('Quiz submitted. Your result is ready.')
      setView('results')
      await refresh()
      return attempt
    } catch (cause) {
      setError(getError(cause))
      throw cause
    }
  }

  async function requestInstall() {
    try {
      if (await onInstallApp()) return
      const isAppleMobile = /iPhone|iPad|iPod/i.test(navigator.userAgent)
      setNotice(isAppleMobile
        ? 'To install Quizly, tap Share in Safari, then choose Add to Home Screen.'
        : 'To install Quizly, open your browser menu and choose Install app or Add to Home screen.')
    } catch (cause) {
      setError(getError(cause))
    }
  }

  if (session) return <QuizRunner session={session} onExit={() => setSession(null)} onSubmit={finishQuiz} />

  return (
    <>
    <div className="app-shell">
      {mobileNavOpen && <button className="mobile-nav-backdrop" aria-label="Close navigation menu" onClick={() => setMobileNavOpen(false)} />}
      <aside className={`sidebar${mobileNavOpen ? ' mobile-open' : ''}`} id="workspace-navigation">
        <a className="brand" href="#" onClick={event => event.preventDefault()}><span className="brand-mark">Q</span> quizly</a>
        <div className="workspace-label">WORKSPACE</div>
        <nav className="side-nav">
          {navItems.map(item => <button key={item.id} className={view === item.id ? 'nav-item active' : 'nav-item'} onClick={() => { setView(item.id); setMobileNavOpen(false) }}><span className="nav-icon">{item.icon}</span>{item.label}{item.id === 'quizzes' && user.role === 'student' && <span className="nav-count">{quizzes.length}</span>}</button>)}
        </nav>
        <div className="sidebar-bottom">
          <div className="help-card"><span className="help-spark">✳</span><strong>Need a hand?</strong><span>Take a look at our getting started guide.</span><button onClick={() => setNotice('Ask your institution administrator if you need account or access help.')}>Get help <span>↗</span></button></div>
          <div className="account-row">{user.role === 'admin' ? <><ProfileAvatar name={user.name} photoUrl={null} /><span className="account-info"><strong>{user.name}</strong><span>{capitalize(user.role)}</span></span></> : <button className="account-profile" onClick={() => { setMobileNavOpen(false); setProfileOpen(true) }} title="Edit your profile"><ProfileAvatar name={user.name} photoUrl={profilePhotoUrl} /><span className="account-info"><strong>{user.name}</strong><span>{capitalize(user.role)}</span></span></button>}<button className="icon-button logout" title="Sign out" onClick={onSignOut}>↪</button></div>
        </div>
      </aside>
      <main className={`main-area${view === 'nova' ? ' nova-main-area' : ''}`}>
        <header className="topbar">
          <div className="topbar-leading"><button className="mobile-nav-toggle" aria-label={mobileNavOpen ? 'Close navigation menu' : 'Open navigation menu'} aria-expanded={mobileNavOpen} aria-controls="workspace-navigation" onClick={() => setMobileNavOpen(value => !value)}>☰</button><div className="breadcrumb">Workspace <span>/</span> <strong>{navItems.find(item => item.id === view)?.label}</strong></div></div>
          <div className="topbar-actions">{!isInstalled && <button className="button button-ghost install-button" onClick={() => void requestInstall()}>↓ Install</button>}<span className="today">{new Intl.DateTimeFormat('en', { weekday: 'short', month: 'short', day: 'numeric' }).format(new Date())}</span>{user.role === 'admin' ? <ProfileAvatar name={user.name} photoUrl={null} small /> : <button className="avatar-button" onClick={() => setProfileOpen(true)} title="Edit your profile"><ProfileAvatar name={user.name} photoUrl={profilePhotoUrl} small /></button>}</div>
        </header>
        <div className="content-wrap">
          {notice && <div className="toast success-toast">{notice}<button onClick={() => setNotice('')}>×</button></div>}
          {error && <div className="toast error-toast">{error}<button onClick={() => setError('')}>×</button></div>}
          {loading ? <div className="loading-line"><span className="spinner" /> Loading workspace…</div> : (
            <PageContent
              view={view}
              user={user}
              quizzes={quizzes}
              subjects={subjects}
              users={users}
              attempts={attempts}
              onStart={startQuiz}
              onRefresh={refresh}
              onNotice={setNotice}
              onError={setError}
              onSelectView={setView}
              onUserUpdated={onUserUpdated}
            />
          )}
        </div>
      </main>
    </div>
    {profileOpen && user.role !== 'admin' && <ProfileEditor
      user={user}
      subjects={subjects}
      photoUrl={profilePhotoUrl}
      onClose={() => setProfileOpen(false)}
      onSaved={updatedUser => {
        onUserUpdated(updatedUser)
        setNotice('Your profile has been updated.')
        setProfileOpen(false)
      }}
      onPhotoUpdated={() => setPhotoReload(value => value + 1)}
      onError={setError}
    />}
    {completedResult && <QuizResultCelebration result={completedResult} onClose={closeCompletedResult} />}
    </>
  )
}

function ProfileAvatar({ name, photoUrl, small = false }: { name: string; photoUrl: string | null; small?: boolean }) {
  return <span className={`user-avatar${small ? ' small' : ''}${photoUrl ? ' has-photo' : ''}`}>
    {photoUrl ? <img src={photoUrl} alt="" /> : initials(name)}
  </span>
}

function ProfileEditor({ user, subjects, photoUrl, onClose, onSaved, onPhotoUpdated, onError }: {
  user: User
  subjects: Subject[]
  photoUrl: string | null
  onClose: () => void
  onSaved: (user: User) => void
  onPhotoUpdated: () => void
  onError: (message: string) => void
}) {
  const [name, setName] = useState(user.name)
  const [department, setDepartment] = useState(user.department || '')
  const [semester, setSemester] = useState(user.semester || '')
  const [bio, setBio] = useState(user.bio || '')
  const baseSubjectIds = user.role === 'student' && user.subjectRequestStatus === 'pending'
    ? user.requestedSubjectIds || []
    : user.subjectIds || []
  const [selectedSubjectIds, setSelectedSubjectIds] = useState(baseSubjectIds.map(subject => subject._id))
  const [busy, setBusy] = useState(false)
  const [photoBusy, setPhotoBusy] = useState(false)
  const [profileError, setProfileError] = useState('')

  function reportError(message: string) {
    setProfileError(message)
    onError(message)
  }

  function sameIds(left: string[], right: string[]) {
    return left.length === right.length && left.every(id => right.includes(id))
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setProfileError('')
    setBusy(true)
    const changedSubjects = !sameIds(selectedSubjectIds, baseSubjectIds.map(subject => subject._id))
    const body: Record<string, unknown> = { name, department, semester, bio }
    if (changedSubjects && user.role === 'teacher') body.subjectIds = selectedSubjectIds
    if (changedSubjects && user.role === 'student') body.requestedSubjectIds = selectedSubjectIds
    try {
      const result = await api<{ user: User }>('/profile', {
        method: 'PATCH',
        body: JSON.stringify(body),
      })
      onSaved(result.user)
    } catch (cause) {
      reportError(getError(cause))
    } finally {
      setBusy(false)
    }
  }

  async function changePhoto(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget
    const file = input.files?.[0]
    if (!file) return
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 2 * 1024 * 1024) {
      reportError('Choose a JPG, PNG, or WebP image up to 2 MB.')
      input.value = ''
      return
    }
    setProfileError('')
    setPhotoBusy(true)
    try {
      await uploadProfilePhoto(file)
      onPhotoUpdated()
    } catch (cause) {
      reportError(getError(cause))
    } finally {
      setPhotoBusy(false)
      input.value = ''
    }
  }

  async function removePhoto() {
    setProfileError('')
    setPhotoBusy(true)
    try {
      await deleteProfilePhoto()
      onPhotoUpdated()
    } catch (cause) {
      reportError(getError(cause))
    } finally {
      setPhotoBusy(false)
    }
  }

  return <div className="profile-overlay" role="presentation" onMouseDown={event => {
    if (event.target === event.currentTarget) onClose()
  }}>
    <section className="profile-dialog" role="dialog" aria-modal="true" aria-labelledby="profile-title">
      <header className="profile-dialog-heading">
        <div><span className="eyebrow">YOUR ACCOUNT</span><h2 id="profile-title">Edit profile</h2><p>Update your details and profile photo.</p></div>
        <button className="icon-button profile-close" onClick={onClose} aria-label="Close profile editor">×</button>
      </header>
      {profileError && <p className="profile-error-message" role="alert">{profileError}</p>}
      <div className="profile-photo-section">
        <ProfileAvatar name={name || user.name} photoUrl={photoUrl} />
        <div><strong>Profile photo</strong><span>JPG, PNG, or WebP · up to 2 MB</span></div>
        <label className="button button-ghost button-small">{photoBusy ? 'Updating…' : 'Change photo'}<input type="file" accept="image/jpeg,image/png,image/webp" onChange={event => void changePhoto(event)} disabled={photoBusy} /></label>
        {photoUrl && <button className="table-link" onClick={() => void removePhoto()} disabled={photoBusy}>Remove</button>}
      </div>
      <form className="profile-form" onSubmit={event => void saveProfile(event)}>
        <label>Full name<input value={name} onChange={event => setName(event.target.value)} maxLength={100} required /></label>
        <label>Department<input value={department} onChange={event => setDepartment(event.target.value)} maxLength={120} placeholder="e.g. Computer Science" /></label>
        <label>Semester<input value={semester} onChange={event => setSemester(event.target.value)} maxLength={80} placeholder="e.g. Semester 1" /></label>
        <label className="profile-bio">Bio<textarea value={bio} onChange={event => setBio(event.target.value)} maxLength={500} rows={3} placeholder="A little about you" /></label>
        <label className="profile-subjects">{user.role === 'teacher' ? 'Teaching subjects' : 'My subjects'}
          <select multiple size={Math.min(subjects.length || 2, 5)} value={selectedSubjectIds} onChange={event => setSelectedSubjectIds(Array.from(event.target.selectedOptions, option => option.value))}>
            {subjects.map(subject => <option key={subject._id} value={subject._id}>{subject.name} · {subject.code}</option>)}
          </select>
          <small>{user.role === 'teacher' ? 'Changes apply immediately. Hold Ctrl or Command to select multiple.' : 'Subject changes are sent to an admin for approval; your current access stays unchanged until approved.'}</small>
        </label>
        {user.role === 'student' && user.subjectRequestStatus === 'pending' && <p className="subject-request-status">Your latest subject change is waiting for admin approval.</p>}
        {user.role === 'student' && user.subjectRequestStatus === 'rejected' && <p className="subject-request-status rejected">Your previous subject request was declined. You can update your selection and request again.</p>}
        <footer className="profile-form-actions"><button type="button" className="button button-ghost" onClick={onClose}>Cancel</button><button className="button button-primary" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button></footer>
      </form>
    </section>
  </div>
}

function PageContent(props: {
  view: View
  user: User
  onUserUpdated: (user: User) => void
  quizzes: Quiz[]
  subjects: Subject[]
  users: User[]
  attempts: Attempt[]
  onStart: (id: string) => void
  onRefresh: () => Promise<void>
  onNotice: (message: string) => void
  onError: (message: string) => void
  onSelectView: (view: View) => void
}) {
  const { view, user } = props
  if (view === 'nova') return <NoVAChat />
  if (view === 'settings') return <SettingsPage user={user} onUserUpdated={props.onUserUpdated} onNotice={props.onNotice} onError={props.onError} />
  if (view === 'people') return <PeoplePage {...props} />
  if (view === 'subjects') return <SubjectsPage {...props} />
  if (view === 'question-bank') return <QuestionBankPage {...props} />
  if (view === 'assignments') return <AssignmentsPage {...props} />
  if (view === 'battles') return <QuizBattlePage {...props} />
  if (view === 'leaderboard') return <WeeklyLeaderboardPage {...props} />
  if (view === 'quizzes') return user.role === 'teacher' ? <TeacherQuizzes {...props} /> : user.role === 'admin' ? <AdminQuizzes {...props} /> : <QuizCatalog {...props} />
  if (view === 'results') return user.role === 'teacher' ? <TeacherResults {...props} /> : user.role === 'admin' ? <AdminResults {...props} /> : <StudentResults {...props} />
  return <Overview {...props} />
}

function SettingsPage({ user, onUserUpdated, onNotice, onError }: {
  user: User
  onUserUpdated: (user: User) => void
  onNotice: (message: string) => void
  onError: (message: string) => void
}) {
  const [savingTheme, setSavingTheme] = useState<AppTheme | null>(null)
  const [previewTheme, setPreviewTheme] = useState<AppTheme>(user.theme || 'midnight')
  const selectedTheme = user.theme || 'midnight'
  const themes: { id: AppTheme; title: string; description: string }[] = [
    { id: 'midnight', title: 'Midnight Luxury', description: 'The original espresso and champagne-gold Quizly look.' },
    { id: 'light', title: 'Warm Ivory', description: 'A bright, soft canvas with warm surfaces and dark text.' },
    { id: 'black', title: 'True Black', description: 'Deep black surfaces with comfortable contrast and gold accents.' },
  ]

  async function chooseTheme(theme: AppTheme) {
    if (theme === selectedTheme || savingTheme) return
    const previousTheme = selectedTheme
    setSavingTheme(theme)
    setPreviewTheme(theme)
    try {
      await api<{ theme: AppTheme }>('/profile/preferences', {
        method: 'PATCH',
        body: JSON.stringify({ theme }),
      })
      onUserUpdated({ ...user, theme })
      onNotice(`${themes.find(option => option.id === theme)?.title} theme saved to your account.`)
    } catch (error) {
      setPreviewTheme(previousTheme)
      onError(getError(error))
    } finally {
      setSavingTheme(null)
    }
  }

  useEffect(() => {
    document.documentElement.dataset.appTheme = previewTheme
  }, [previewTheme])

  return <>
    <PageHeading eyebrow="PREFERENCES" title="Settings" description="Make Quizly feel comfortable for you. Your appearance choice is saved to your account." />
    <section className="theme-settings-panel" aria-labelledby="appearance-heading">
      <div className="theme-settings-heading">
        <div><span className="eyebrow">PERSONALIZE YOUR WORKSPACE</span><h2 id="appearance-heading">Appearance</h2><p>Choose a theme. It updates immediately and follows your account across devices.</p></div>
      </div>
      <div className="theme-options">
        {themes.map(theme => <button
          key={theme.id}
          type="button"
          className={`theme-option${selectedTheme === theme.id ? ' selected' : ''}`}
          aria-pressed={selectedTheme === theme.id}
          disabled={savingTheme !== null}
          onClick={() => void chooseTheme(theme.id)}
        >
          <span className={`theme-preview ${theme.id}`} aria-hidden="true"><i /><i /><i /><b /></span>
          <span className="theme-option-copy"><strong>{theme.title}</strong><small>{theme.description}</small></span>
          <span className="theme-option-status">{savingTheme === theme.id ? 'Saving…' : selectedTheme === theme.id ? 'Selected' : 'Select'}</span>
        </button>)}
      </div>
    </section>
  </>
}

function Overview(props: Parameters<typeof PageContent>[0]) {
  const { user, quizzes, users, attempts, onSelectView } = props
  const student = user.role === 'student'
  const completed = student ? attempts.filter(attempt => attempt.submittedAt) : []
  const average = completed.length
    ? Math.round(completed.reduce((sum, attempt) => {
      const total = attempt.quizId?.questions.reduce((quizSum, question) => quizSum + question.marks, 0) || 0
      return sum + (total ? (attempt.obtainedMarks || 0) / total * 100 : 0)
    }, 0) / completed.length)
    : 0
  const greeting = new Date().getHours() < 12 ? 'Good morning' : new Date().getHours() < 18 ? 'Good afternoon' : 'Good evening'
  const latest = student
    ? quizzes.slice(0, 3)
    : quizzes.slice(0, 4)

  return (
    <>
      <section className="welcome-banner">
        <div><span className="eyebrow">{greeting}, {user.name.split(' ')[0]}</span><h1>{student ? 'Ready to learn something new?' : 'Your learning hub, at a glance.'}</h1><p>{student ? 'A little progress each day adds up to big results.' : user.role === 'admin' ? 'Here’s what’s happening across your learning community.' : 'Create engaging assessments and keep your class moving forward.'}</p></div>
        <div className="welcome-art"><div className="orbit orbit-one" /><div className="orbit orbit-two" /><div className="art-card"><span>✦</span><strong>{student ? 'Keep it up!' : 'Make today count'}</strong><small>{student ? 'You’ve got this' : 'One step at a time'}</small></div><span className="art-dot dot-one" /><span className="art-dot dot-two" /></div>
      </section>
      <div className="stats-grid">
        {student ? <>
          <StatCard label="Available quizzes" value={quizzes.filter(quiz => !quiz.attempt).length} icon="☷" tone="lavender" detail="Ready when you are" />
          <StatCard label="Completed" value={completed.length} icon="✓" tone="mint" detail="Quizzes submitted" />
          <StatCard label="Average score" value={`${average}%`} icon="↗" tone="peach" detail="Across your attempts" />
          <StatCard label="Subjects" value={new Set(quizzes.map(quiz => quiz.subjectId?.code)).size} icon="▤" tone="blue" detail="In your workspace" />
        </> : user.role === 'teacher' ? <>
          <StatCard label="Total quizzes" value={quizzes.length} icon="☷" tone="lavender" detail="Created by you" />
          <StatCard label="Published" value={quizzes.filter(quiz => quiz.status === 'published').length} icon="✓" tone="mint" detail="Visible to students" />
          <StatCard label="Drafts" value={quizzes.filter(quiz => quiz.status === 'draft').length} icon="◷" tone="peach" detail="Still in progress" />
          <StatCard label="Subjects" value={props.subjects.length} icon="▤" tone="blue" detail="Available to teach" />
        </> : <>
          <StatCard label="People" value={users.length} icon="♙" tone="lavender" detail={`${users.filter(item => item.active).length} active accounts`} />
          <StatCard label="Teachers" value={users.filter(item => item.role === 'teacher').length} icon="♧" tone="mint" detail="Across your institution" />
          <StatCard label="Subjects" value={props.subjects.length} icon="▤" tone="peach" detail="Academic catalog" />
          <StatCard label="Quizzes" value={quizzes.length} icon="☷" tone="blue" detail="Across all classes" />
        </>}
      </div>
      <section className="section-block">
        <div className="section-heading"><div><h2>{student ? 'Pick up where you left off' : user.role === 'teacher' ? 'Recent quizzes' : 'Recent activity'}</h2><p>{student ? 'Your next small win is just a quiz away.' : user.role === 'teacher' ? 'Your assessments, all in one place.' : 'A snapshot of the Quizly community.'}</p></div><button className="text-button" onClick={() => onSelectView(user.role === 'admin' ? 'people' : 'quizzes')}>{student ? 'Browse quizzes' : user.role === 'admin' ? 'Manage people' : 'View all quizzes'} <span>→</span></button></div>
        {latest.length ? <div className="quiz-card-grid">{latest.map(quiz => <QuizCard key={quiz._id} quiz={quiz} student={student} onStart={props.onStart} onSelect={() => onSelectView('quizzes')} />)}</div> : <EmptyState title={student ? 'No quizzes yet' : 'Nothing here just yet'} text={student ? 'Published quizzes will appear here when they’re ready.' : user.role === 'teacher' ? 'Create your first quiz to get started.' : 'Once teachers publish quizzes, they’ll show up here.'} action={user.role === 'teacher' ? 'Create a quiz' : undefined} onAction={() => onSelectView('quizzes')} />}
      </section>
    </>
  )
}

function StatCard({ label, value, icon, tone, detail }: { label: string; value: string | number; icon: string; tone: string; detail: string }) {
  return <article className="stat-card"><div className={`stat-icon ${tone}`}>{icon}</div><span>{label}</span><strong>{value}</strong><small>{detail}</small></article>
}

function QuizCatalog({ quizzes, onStart }: Parameters<typeof PageContent>[0]) {
  const [filter, setFilter] = useState('All')
  const filters = ['All', 'Available', 'Upcoming', 'Completed']
  const visible = quizzes.filter(quiz => filter === 'All'
    || (filter === 'Available' ? Boolean(quiz.canAttempt && !quiz.isUpcoming) : false)
    || (filter === 'Upcoming' ? Boolean(quiz.isUpcoming) : false)
    || (filter === 'Completed' ? Boolean(quiz.attempt?.submittedAt && !quiz.canAttempt) : false))
  return (
    <>
      <PageHeading eyebrow="LEARN & GROW" title="Explore quizzes" description="Choose a quiz, find your focus, and show what you know." />
      <div className="filter-row">{filters.map(item => <button key={item} className={filter === item ? 'filter-chip selected' : 'filter-chip'} onClick={() => setFilter(item)}>{item}{item === 'All' && <span>{quizzes.length}</span>}</button>)}</div>
      {visible.length ? <div className="quiz-card-grid catalog-grid">{visible.map(quiz => <QuizCard key={quiz._id} quiz={quiz} student onStart={onStart} />)}</div> : <EmptyState title="No quizzes in this view" text="Try another filter or check back later." />}
    </>
  )
}

function QuizCard({ quiz, student, onStart, onSelect }: { quiz: Quiz; student: boolean; onStart: (id: string) => void; onSelect?: () => void }) {
  const submitted = Boolean(quiz.attempt?.submittedAt)
  const canResume = Boolean(quiz.attempt && !submitted)
  const locked = Boolean(quiz.isUpcoming || quiz.isExpired || (quiz.attempt?.submittedAt && !quiz.canAttempt))
  return (
    <article className="quiz-card">
      <div className="quiz-card-top"><span className="subject-pill">{quiz.subjectId?.code || 'SUBJECT'}</span><span className={quiz.status === 'published' ? 'status-dot published' : 'status-dot draft'}>{quiz.status === 'published' ? 'Published' : 'Draft'}</span></div>
      <h3>{quiz.title}</h3><p className="quiz-description">{quiz.description || `Test your knowledge in ${quiz.subjectId?.name || 'this subject'}.`}</p>
      <div className="quiz-meta"><span>◷ {quiz.durationMinutes} min</span><span>☷ {quiz.questions.length} questions</span><span>✦ {quiz.questions.reduce((sum, question) => sum + question.marks, 0)} marks</span></div>
      <div className="quiz-card-footer">
        <span className="quiz-subject">{quiz.subjectId?.name || 'Subject'}{quiz.teacherId?.name ? ` · ${quiz.teacherId.name}` : ''}</span>
        {student
          ? locked ? <span className="completed-label">{quiz.isUpcoming ? 'Upcoming' : quiz.isExpired ? 'Closed' : '✓ Completed'}</span> : <button className="mini-action" onClick={() => onStart(quiz._id)}>{canResume ? 'Resume' : submitted ? 'Try again' : 'Start quiz'} <span>→</span></button>
          : <button className="mini-action" onClick={onSelect}>{quiz.status === 'draft' ? 'Draft' : 'View results'} <span>→</span></button>}
      </div>
    </article>
  )
}

function TeacherQuizzes(props: Parameters<typeof PageContent>[0]) {
  const { quizzes, subjects, onRefresh, onNotice, onError } = props
  const [showForm, setShowForm] = useState(false)
  const [selected, setSelected] = useState<Quiz | null>(null)
  const [editing, setEditing] = useState<Quiz | null>(null)
  const [bankQuestions, setBankQuestions] = useState<BankQuestion[]>([])
  const [students, setStudents] = useState<User[]>([])
  const [busy, setBusy] = useState(false)
  const [questions, setQuestions] = useState<Question[]>([{ prompt: '', options: ['', '', '', ''], correctOption: 0, marks: 1, questionType: 'multiple-choice', difficulty: 'medium' }])
  const [formDefaults, setFormDefaults] = useState<Quiz | null>(null)
  const [aiSubjectId, setAiSubjectId] = useState('')
  const [aiTopic, setAiTopic] = useState('')
  const [aiQuestions, setAiQuestions] = useState<GeneratedQuestion[]>([])
  const [aiSelectedIndexes, setAiSelectedIndexes] = useState<number[]>([])
  const [aiGenerating, setAiGenerating] = useState(false)

  useEffect(() => {
    if (!showForm) return
    Promise.all([api<BankQuestion[]>('/question-bank'), api<User[]>('/students')])
      .then(([bank, roster]) => { setBankQuestions(bank); setStudents(roster) })
      .catch(error => onError(getError(error)))
  }, [showForm, onError])

  function beginCreate() {
    setEditing(null)
    setFormDefaults(null)
    setQuestions([{ prompt: '', options: ['', '', '', ''], correctOption: 0, marks: 1, questionType: 'multiple-choice', difficulty: 'medium' }])
    setAiSubjectId('')
    setAiTopic('')
    setAiQuestions([])
    setAiSelectedIndexes([])
    setShowForm(true)
  }

  function beginEdit(quiz: Quiz) {
    setEditing(quiz)
    setFormDefaults(quiz)
    setQuestions(quiz.questions.map(question => ({ ...question, options: [...question.options] })))
    setAiSubjectId(quiz.subjectId._id)
    setAiTopic('')
    setAiQuestions([])
    setAiSelectedIndexes([])
    setSelected(null)
    setShowForm(true)
  }

  function addQuestion() {
    setQuestions(current => [...current, { prompt: '', options: ['', '', '', ''], correctOption: 0, marks: 1, questionType: 'multiple-choice', difficulty: 'medium' }])
  }

  async function generateQuizQuestions() {
    if (!aiSubjectId) {
      onError('Select the quiz subject before generating questions.')
      return
    }
    if (!aiTopic.trim()) {
      onError('Enter a topic for the AI-generated questions.')
      return
    }
    setAiGenerating(true)
    setAiQuestions([])
    setAiSelectedIndexes([])
    try {
      const result = await api<{ questions: GeneratedQuestion[] }>('/ai/generate-questions', {
        method: 'POST',
        body: JSON.stringify({
          subjectId: aiSubjectId,
          topic: aiTopic.trim(),
          difficulty: 'medium',
          questionType: 'multiple-choice',
          count: 10,
        }),
      })
      setAiQuestions(result.questions)
      onNotice(`${result.questions.length} MCQs generated. Select the questions to add to your quiz.`)
    } catch (error) {
      onError(getError(error))
    } finally {
      setAiGenerating(false)
    }
  }

  function addSelectedAiQuestions() {
    const selected = new Set(aiSelectedIndexes)
    const selectedQuestions = aiQuestions
      .filter((_question, index) => selected.has(index))
      .map(question => ({
        prompt: question.prompt,
        options: [...question.options],
        correctOption: question.correctOption,
        marks: 1,
        questionType: 'multiple-choice' as const,
        topic: aiTopic.trim(),
        difficulty: 'medium' as const,
      }))
    if (!selectedQuestions.length) return
    setQuestions(current => [
      ...current.filter(question => question.prompt.trim() || question.options.some(option => option.trim())),
      ...selectedQuestions,
    ])
    setAiQuestions([])
    setAiSelectedIndexes([])
    onNotice(`${selectedQuestions.length} selected MCQs added to the quiz.`)
  }

  function changeQuestion(index: number, patch: Partial<Question>) {
    setQuestions(current => current.map((question, i) => i === index ? { ...question, ...patch } : question))
  }

  function changeOption(questionIndex: number, optionIndex: number, value: string) {
    setQuestions(current => current.map((question, i) => i === questionIndex
      ? { ...question, options: question.options.map((option, j) => j === optionIndex ? value : option) }
      : question))
  }

  function addQuestionFromBank(id: string) {
    const bankQuestion = bankQuestions.find(question => question._id === id)
    if (!bankQuestion) return
    setQuestions(current => [...current, {
      bankQuestionId: bankQuestion._id,
      prompt: bankQuestion.prompt,
      questionType: bankQuestion.questionType,
      options: [...bankQuestion.options],
      correctOption: bankQuestion.correctOption,
      marks: 1,
      topic: bankQuestion.topic,
      difficulty: bankQuestion.difficulty,
    }])
  }

  async function saveQuiz(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const rawStart = String(form.get('startsAt') || '')
    const rawEnd = String(form.get('endsAt') || '')
    const payload = {
      title: String(form.get('title')),
      description: String(form.get('description')),
      subjectId: String(form.get('subjectId')),
      durationMinutes: Number(form.get('durationMinutes')),
      passingMarks: Number(form.get('passingMarks')),
      startsAt: rawStart ? new Date(rawStart).toISOString() : null,
      endsAt: rawEnd ? new Date(rawEnd).toISOString() : null,
      maxAttempts: Number(form.get('maxAttempts')),
      shuffleQuestions: form.get('shuffleQuestions') === 'on',
      shuffleOptions: form.get('shuffleOptions') === 'on',
      assignedStudentIds: form.getAll('assignedStudentIds').map(String),
      status: String(form.get('status')),
      questions,
    }
    setBusy(true)
    try {
      await api(editing ? `/quizzes/${editing._id}` : '/quizzes', {
        method: editing ? 'PATCH' : 'POST',
        body: JSON.stringify(payload),
      })
      await onRefresh()
      setShowForm(false)
      setEditing(null)
      setFormDefaults(null)
      onNotice(editing ? 'Quiz changes saved.' : 'Your quiz has been saved.')
    } catch (error) {
      onError(getError(error))
    } finally {
      setBusy(false)
    }
  }

  if (showForm) return (
    <>
      <PageHeading eyebrow="QUIZ BUILDER" title={editing ? 'Edit quiz' : 'Create a quiz'} description="Set the assessment rules, schedule and questions." action={<button className="button button-ghost" onClick={() => { setShowForm(false); setEditing(null) }}>← Back to quizzes</button>} />
      <form className="builder-form" onSubmit={saveQuiz}>
        <div className="form-section"><div className="form-section-title"><span>01</span><div><h3>Quiz details</h3><p>Set up the assessment and who can take it.</p></div></div>
          <div className="field-grid"><label>Quiz title<input name="title" defaultValue={formDefaults?.title} placeholder="e.g. Introduction to Biology" required /></label><label>Subject<select name="subjectId" required value={aiSubjectId} onChange={event => { setAiSubjectId(event.target.value); setAiQuestions([]); setAiSelectedIndexes([]) }}><option value="" disabled>Select a subject</option>{subjects.map(subject => <option key={subject._id} value={subject._id}>{subject.name} ({subject.code})</option>)}</select></label>
          <label className="field-span">Description<textarea name="description" rows={2} defaultValue={formDefaults?.description} placeholder="A short note to help students prepare" /></label>
          <label>Duration (minutes)<input name="durationMinutes" type="number" min="1" max="240" defaultValue={formDefaults?.durationMinutes || 20} required /></label><label>Passing marks<input name="passingMarks" type="number" min="0" defaultValue={formDefaults?.passingMarks || 0} required /></label>
          <label>Opens at<input name="startsAt" type="datetime-local" defaultValue={toLocalInput(formDefaults?.startsAt)} /></label><label>Closes at<input name="endsAt" type="datetime-local" defaultValue={toLocalInput(formDefaults?.endsAt)} /></label>
          <label>Maximum attempts<input name="maxAttempts" type="number" min="1" max="10" defaultValue={formDefaults?.maxAttempts || 1} required /></label>
          <label>Publish status<select name="status" defaultValue={formDefaults?.status || 'draft'}><option value="draft">Save as draft</option><option value="published">Publish quiz</option></select></label>
          <label className="field-span">Assign to specific students <select name="assignedStudentIds" multiple size={Math.min(students.length || 2, 5)} defaultValue={formDefaults?.assignedStudentIds || []}>{students.map(student => <option key={student._id} value={student._id}>{student.name} · {student.email}</option>)}</select><small>Leave blank to make it available to all students in the selected subject.</small></label>
          <div className="field-span option-grid"><label className="inline-check"><input name="shuffleQuestions" type="checkbox" defaultChecked={formDefaults?.shuffleQuestions} /> Shuffle question order</label><label className="inline-check"><input name="shuffleOptions" type="checkbox" defaultChecked={formDefaults?.shuffleOptions} /> Shuffle answer options</label></div>
          </div>
        </div>
        <div className="form-section"><div className="form-section-title"><span>02</span><div><h3>Questions</h3><p>Write questions or add items from your question bank.</p></div></div>
          <section className="quiz-ai-generator" aria-label="Generate MCQs with AI">
            <div><strong>Generate 10 MCQs from a topic</strong><p>Enter a topic only. Gemini will create editable suggestions; choose which ones to add.</p></div>
            <label>Topic<input value={aiTopic} onChange={event => { setAiTopic(event.target.value); setAiQuestions([]); setAiSelectedIndexes([]) }} onKeyDown={event => { if (event.key === 'Enter') event.preventDefault() }} maxLength={120} placeholder="e.g. Cell structure" /></label>
            <button type="button" className="button button-primary" onClick={() => void generateQuizQuestions()} disabled={aiGenerating || !aiSubjectId || !aiTopic.trim()}>{aiGenerating ? 'Generating…' : '✦ Generate MCQs'}</button>
            {aiQuestions.length > 0 && <div className="quiz-ai-results">
              <div className="quiz-ai-results-heading"><strong>{aiQuestions.length} generated MCQs</strong><div><button type="button" className="table-link" onClick={() => setAiSelectedIndexes(aiQuestions.map((_question, index) => index))}>Select all</button><button type="button" className="table-link" onClick={() => setAiSelectedIndexes([])}>Clear selection</button></div></div>
              {aiQuestions.map((question, index) => <label className="quiz-ai-choice" key={`${index}-${question.prompt}`}>
                <input type="checkbox" checked={aiSelectedIndexes.includes(index)} onChange={event => setAiSelectedIndexes(current => event.target.checked ? [...current, index] : current.filter(selectedIndex => selectedIndex !== index))} />
                <span><strong>{question.prompt}</strong><span className="quiz-ai-options">{question.options.map((option, optionIndex) => <span className={optionIndex === question.correctOption ? 'correct' : ''} key={`${optionIndex}-${option}`}>{String.fromCharCode(65 + optionIndex)}. {option}{optionIndex === question.correctOption ? ' ✓' : ''}</span>)}</span></span>
              </label>)}
              <button type="button" className="button button-ghost button-small" disabled={!aiSelectedIndexes.length} onClick={addSelectedAiQuestions}>Add {aiSelectedIndexes.length || 'selected'} to quiz</button>
            </div>}
          </section>
          {bankQuestions.length > 0 && <label className="bank-import">Add from question bank<select defaultValue="" onChange={event => { if (event.target.value) addQuestionFromBank(event.target.value); event.target.value = '' }}><option value="">Choose a saved question…</option>{bankQuestions.map(question => <option key={question._id} value={question._id}>{question.prompt.slice(0, 90)}</option>)}</select></label>}
          <div className="question-builder-list">{questions.map((question, index) => <div className="question-builder" key={index}>
            <div className="question-builder-head"><strong>Question {String(index + 1).padStart(2, '0')}</strong><label className="marks-input">Marks <input type="number" min="1" value={question.marks} onChange={event => changeQuestion(index, { marks: Number(event.target.value) })} required /></label>{questions.length > 1 && <button type="button" className="table-link" onClick={() => setQuestions(current => current.filter((_, i) => i !== index))}>Remove</button>}</div>
            <div className="field-grid question-metadata"><label>Question type<select value={question.questionType || 'multiple-choice'} onChange={event => changeQuestion(index, { questionType: event.target.value as Question['questionType'], options: event.target.value === 'true-false' ? ['True', 'False'] : ['', '', '', ''], correctOption: 0 })}><option value="multiple-choice">Multiple choice</option><option value="true-false">True / False</option></select></label><label>Topic<input value={question.topic || ''} onChange={event => changeQuestion(index, { topic: event.target.value })} placeholder="e.g. Cell structure" /></label><label>Difficulty<select value={question.difficulty || 'medium'} onChange={event => changeQuestion(index, { difficulty: event.target.value as Question['difficulty'] })}><option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option></select></label></div>
            <label className="sr-only" htmlFor={`prompt-${index}`}>Question text</label><textarea id={`prompt-${index}`} value={question.prompt} onChange={event => changeQuestion(index, { prompt: event.target.value })} placeholder="Type your question here…" rows={2} required />
            <div className="option-grid">{question.options.map((option, optionIndex) => <label className={question.correctOption === optionIndex ? 'option-edit correct' : 'option-edit'} key={optionIndex}><input type="radio" name={`correct-${index}`} checked={question.correctOption === optionIndex} onChange={() => changeQuestion(index, { correctOption: optionIndex })} aria-label={`Set option ${optionIndex + 1} as correct`} /><span>{String.fromCharCode(65 + optionIndex)}</span><input value={option} onChange={event => changeOption(index, optionIndex, event.target.value)} placeholder={`Answer option ${optionIndex + 1}`} required /></label>)}</div>
          </div>)}</div>
          <button type="button" className="add-question" onClick={addQuestion}>＋ Add another question</button>
        </div>
        <div className="builder-footer"><span className="builder-note">Correct answers are hidden from students and graded on the server.</span><button className="button button-primary" disabled={busy || subjects.length === 0}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Save quiz'} <span>→</span></button></div>
        {subjects.length === 0 && <p className="form-hint">Ask your administrator to add a subject before creating a quiz.</p>}
      </form>
    </>
  )

  if (selected) return <TeacherQuizDetail quiz={selected} onBack={() => setSelected(null)} onEdit={() => beginEdit(selected)} onError={onError} />

  return <>
    <PageHeading eyebrow="ASSESSMENTS" title="My quizzes" description="Create, organize, schedule and publish assessments." action={<button className="button button-primary" onClick={beginCreate}>＋ Create quiz</button>} />
    <div className="quiz-card-grid catalog-grid">{quizzes.map(quiz => <QuizCard key={quiz._id} quiz={quiz} student={false} onStart={() => {}} onSelect={() => setSelected(quiz)} />)}</div>
    {!quizzes.length && <EmptyState title="Your first quiz starts here" text="Build an assessment for your students in just a few steps." action="Create a quiz" onAction={beginCreate} />}
  </>
}

function TeacherQuizDetail({ quiz, onBack, onEdit, onError }: { quiz: Quiz; onBack: () => void; onEdit: () => void; onError: (message: string) => void }) {
  const [attempts, setAttempts] = useState<Attempt[]>([])
  const [analytics, setAnalytics] = useState<{ submissions: number; averageMarks: number; averagePercentage: number; passRate: number; questions: { questionId: string; prompt: string; difficulty: string; correctRate: number; answered: number }[] } | null>(null)
  const [loading, setLoading] = useState(true)
  useEffect(() => {
    Promise.all([
      api<Attempt[]>(`/quizzes/${quiz._id}/attempts`),
      api<typeof analytics>(`/quizzes/${quiz._id}/analytics`),
    ])
      .then(([nextAttempts, nextAnalytics]) => { setAttempts(nextAttempts); setAnalytics(nextAnalytics) })
      .catch(error => onError(getError(error)))
      .finally(() => setLoading(false))
  }, [quiz._id, onError])
  return <>
    <PageHeading eyebrow={quiz.subjectId?.name || 'QUIZ'} title={quiz.title} description={`${quiz.questions.length} questions · ${quiz.durationMinutes} minutes`} action={<div className="heading-actions"><button className="button button-ghost" disabled={Boolean(analytics?.submissions)} title={analytics?.submissions ? 'A quiz with submitted attempts cannot be edited.' : undefined} onClick={onEdit}>Edit quiz</button><button className="button button-ghost" onClick={onBack}>← Back to quizzes</button></div>} />
    {analytics && <div className="result-summary"><div><span>Submissions</span><strong>{analytics.submissions}</strong></div><div><span>Class average</span><strong>{analytics.averageMarks} / {analytics.questions.reduce((sum, _, index) => sum + (quiz.questions[index]?.marks || 0), 0)} <small>({analytics.averagePercentage}%)</small></strong></div><div><span>Pass rate</span><strong>{analytics.passRate}%</strong></div></div>}
    {analytics?.questions.length ? <section className="table-card analytics-card"><div className="table-heading"><div><h3>Question performance</h3><p>Correct response rate among students who answered.</p></div></div><div className="question-analytics">{analytics.questions.map((item, index) => <div className="analytics-row" key={item.questionId}><div className="analytics-question"><span>Q{index + 1}</span><strong>{item.prompt}</strong><small>{capitalize(item.difficulty)} · {item.answered} responses</small></div><div className="analytics-bar"><i style={{ width: `${item.correctRate}%` }} /></div><strong className="analytics-percent">{item.correctRate}%</strong></div>)}</div></section> : null}
    <section className="table-card"><div className="table-heading"><div><h3>Student results</h3><p>{attempts.filter(attempt => attempt.submittedAt).length} submissions</p></div><button className="button button-ghost button-small" onClick={() => downloadCsv(quiz.title, attempts)}>↓ Export CSV</button></div>
      {loading ? <div className="empty-inline"><span className="spinner" /> Loading results…</div> : attempts.length ? <div className="table-scroll"><table><thead><tr><th>Student</th><th>Email</th><th>Submitted</th><th>Time taken</th><th>Score</th><th>Result</th></tr></thead><tbody>{attempts.map(attempt => {
        const total = quiz.questions.reduce((sum, question) => sum + question.marks, 0)
        const score = attempt.obtainedMarks ?? 0
      return <tr key={attempt._id}><td><div className="table-user"><div className="user-avatar tiny">{initials(attempt.studentId?.name || 'S')}</div>{attempt.studentId?.name || 'Student'}</div></td><td>{attempt.studentId?.email || '—'}</td><td>{attempt.submittedAt ? new Date(attempt.submittedAt).toLocaleString() : 'In progress'}</td><td>{formatAttemptDuration(attempt)}</td><td>{attempt.submittedAt ? `${score} / ${total}` : '—'}</td><td><span className={attempt.submittedAt && score >= quiz.passingMarks ? 'result-badge passed' : 'result-badge pending'}>{attempt.submittedAt ? score >= quiz.passingMarks ? 'Passed' : 'Needs review' : 'In progress'}</span></td></tr>
      })}</tbody></table></div> : <EmptyState title="No submissions yet" text="Student attempts and scores will appear here." />}
    </section>
  </>
}

function AdminQuizzes({ quizzes }: Parameters<typeof PageContent>[0]) {
  return <>
    <PageHeading eyebrow="ASSESSMENTS" title="All quizzes" description="Monitor every assessment created in your institution." />
    <div className="table-card"><div className="table-heading"><div><h3>Quiz directory</h3><p>{quizzes.length} quizzes across all classes</p></div></div>
      {quizzes.length ? <div className="table-scroll"><table><thead><tr><th>Quiz</th><th>Subject</th><th>Teacher</th><th>Questions</th><th>Schedule</th><th>Status</th></tr></thead><tbody>{quizzes.map(quiz => <tr key={quiz._id}><td><strong>{quiz.title}</strong></td><td>{quiz.subjectId?.name || '—'}</td><td>{quiz.teacherId?.name || '—'}</td><td>{quiz.questions.length}</td><td>{quiz.startsAt ? new Date(quiz.startsAt).toLocaleString() : 'Anytime'}{quiz.endsAt ? ` – ${new Date(quiz.endsAt).toLocaleString()}` : ''}</td><td><span className={`result-badge ${quiz.status === 'published' ? 'passed' : 'pending'}`}>{capitalize(quiz.status)}</span></td></tr>)}</tbody></table></div> : <EmptyState title="No assessments yet" text="Teacher-created quizzes will appear here." />}
    </div>
  </>
}

function AdminResults({ quizzes, onError }: Parameters<typeof PageContent>[0]) {
  const [quizId, setQuizId] = useState('')
  const [attempts, setAttempts] = useState<Attempt[]>([])
  const [loading, setLoading] = useState(false)
  const quiz = quizzes.find(item => item._id === quizId)
  useEffect(() => {
    if (!quizId) { setAttempts([]); return }
    setLoading(true)
    api<Attempt[]>(`/quizzes/${quizId}/attempts`)
      .then(setAttempts)
      .catch(error => onError(getError(error)))
      .finally(() => setLoading(false))
  }, [quizId, onError])
  return <>
    <PageHeading eyebrow="REPORTING" title="Results & reports" description="Review quiz submissions across teachers and classes." />
    <div className="report-filter"><label>Select a quiz<select value={quizId} onChange={event => setQuizId(event.target.value)}><option value="">Choose an assessment…</option>{quizzes.map(item => <option key={item._id} value={item._id}>{item.title} · {item.subjectId?.name}</option>)}</select></label>{quiz && <button className="button button-ghost button-small" onClick={() => downloadCsv(quiz.title, attempts)}>↓ Export CSV</button>}</div>
    {quiz && <div className="table-card"><div className="table-heading"><div><h3>{quiz.title}</h3><p>{attempts.filter(attempt => attempt.submittedAt).length} submitted attempts</p></div></div>{loading ? <div className="empty-inline">Loading results…</div> : attempts.length ? <div className="table-scroll"><table><thead><tr><th>Student</th><th>Email</th><th>Submitted</th><th>Time taken</th><th>Score</th><th>Status</th></tr></thead><tbody>{attempts.map(attempt => {
      const total = quiz.questions.reduce((sum, question) => sum + question.marks, 0)
      const score = attempt.obtainedMarks ?? 0
      return <tr key={attempt._id}><td>{attempt.studentId?.name || 'Student'}</td><td>{attempt.studentId?.email || '—'}</td><td>{attempt.submittedAt ? new Date(attempt.submittedAt).toLocaleString() : 'In progress'}</td><td>{formatAttemptDuration(attempt)}</td><td>{attempt.submittedAt ? `${score} / ${total} (${total ? Math.round(score / total * 100) : 0}%)` : '—'}</td><td>{attempt.submittedAt ? score >= quiz.passingMarks ? 'Passed' : 'Below pass mark' : 'In progress'}</td></tr>
    })}</tbody></table></div> : <EmptyState title="No attempts found" text="Student results will appear after a quiz attempt." />}</div>}
  </>
}

function QuestionBankPage({ subjects, onNotice, onError }: Parameters<typeof PageContent>[0]) {
  const [questions, setQuestions] = useState<BankQuestion[]>([])
  const [editing, setEditing] = useState<BankQuestion | null>(null)
  const [busy, setBusy] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [difficultyFilter, setDifficultyFilter] = useState('all')
  const [subjectFilter, setSubjectFilter] = useState('all')
  const [questionType, setQuestionType] = useState<'multiple-choice' | 'true-false'>('multiple-choice')
  const [options, setOptions] = useState(['', '', '', ''])
  const [correctOption, setCorrectOption] = useState(0)
  const [loading, setLoading] = useState(true)
  const [generatedQuestions, setGeneratedQuestions] = useState<GeneratedQuestion[]>([])
  const [generatedSubjectId, setGeneratedSubjectId] = useState('')
  const [questionFormDefaults, setQuestionFormDefaults] = useState<Pick<GeneratedQuestion, 'prompt' | 'topic' | 'difficulty'> & { subjectId: string } | null>(null)
  const [questionFormVersion, setQuestionFormVersion] = useState(0)

  const refresh = useCallback(async () => {
    try {
      setQuestions(await api<BankQuestion[]>('/question-bank'))
    } catch (error) {
      onError(getError(error))
    } finally {
      setLoading(false)
    }
  }, [onError])
  useEffect(() => { void refresh() }, [refresh])

  async function addQuestion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setBusy(true)
    try {
      await api(editing ? `/question-bank/${editing._id}` : '/question-bank', {
        method: editing ? 'PATCH' : 'POST',
        body: JSON.stringify({
          prompt: form.get('prompt'),
          subjectId: form.get('subjectId'),
          topic: form.get('topic'),
          difficulty: form.get('difficulty'),
          questionType,
          options,
          correctOption,
        }),
      })
      event.currentTarget.reset()
      setQuestionType('multiple-choice')
      setOptions(['', '', '', ''])
      setCorrectOption(0)
      setEditing(null)
      setQuestionFormDefaults(null)
      setQuestionFormVersion(version => version + 1)
      await refresh()
      onNotice(editing ? 'Question changes saved.' : 'Question added to your bank.')
    } catch (error) {
      onError(getError(error))
    } finally {
      setBusy(false)
    }
  }

  async function generateQuestions(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const subjectId = String(form.get('subjectId'))
    setGenerating(true)
    try {
      const result = await api<{ questions: GeneratedQuestion[] }>('/ai/generate-questions', {
        method: 'POST',
        body: JSON.stringify({
          subjectId,
          topic: form.get('topic'),
          difficulty: form.get('difficulty'),
          questionType: form.get('questionType'),
          count: Number(form.get('count')),
        }),
      })
      setGeneratedQuestions(result.questions)
      setGeneratedSubjectId(subjectId)
      onNotice(`${result.questions.length} AI question drafts generated. Review them before saving.`)
    } catch (error) {
      onError(getError(error))
    } finally {
      setGenerating(false)
    }
  }

  function editGeneratedQuestion(question: GeneratedQuestion) {
    setEditing(null)
    setQuestionType(question.questionType)
    setOptions([...question.options])
    setCorrectOption(question.correctOption)
    setQuestionFormDefaults({
      prompt: question.prompt,
      topic: question.topic,
      difficulty: question.difficulty,
      subjectId: generatedSubjectId,
    })
    setQuestionFormVersion(version => version + 1)
  }

  async function removeQuestion(question: BankQuestion) {
    if (!window.confirm('Remove this question from your question bank? Existing quizzes are not changed.')) return
    try {
      await api(`/question-bank/${question._id}`, { method: 'DELETE' })
      if (editing?._id === question._id) setEditing(null)
      await refresh()
      onNotice('Question removed from the bank.')
    } catch (error) {
      onError(getError(error))
    }
  }

  const visible = questions.filter(question =>
    (difficultyFilter === 'all' || question.difficulty === difficultyFilter)
    && (subjectFilter === 'all' || question.subjectId?._id === subjectFilter))

  return <>
    <PageHeading eyebrow="REUSABLE CONTENT" title="Question bank" description="Organize reusable questions by subject, topic and difficulty." />
    <section className="ai-generator-panel">
      <div className="form-section-title"><span>✦</span><div><h3>Generate questions with AI</h3><p>Create editable drafts with Gemini. Check every answer before adding it to your bank.</p></div></div>
      <form className="ai-generator-form" onSubmit={generateQuestions}>
        <label>Subject<select name="subjectId" required defaultValue=""><option value="" disabled>Select a subject</option>{subjects.map(subject => <option key={subject._id} value={subject._id}>{subject.name}</option>)}</select></label>
        <label>Topic<input name="topic" maxLength={120} placeholder="e.g. Cell structure" /></label>
        <label>Difficulty<select name="difficulty" defaultValue="medium"><option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option></select></label>
        <label>Question type<select name="questionType" defaultValue="multiple-choice"><option value="multiple-choice">Multiple choice</option><option value="true-false">True / False</option></select></label>
        <label>Number of questions (1–50)<input name="count" type="number" min="1" max="50" defaultValue="3" required /></label>
        <button className="button button-primary" disabled={generating || !subjects.length}>{generating ? 'Generating…' : '✦ Generate drafts'}</button>
      </form>
      {generatedQuestions.length > 0 && <div className="ai-draft-list">
        <div className="table-heading"><div><h3>Review generated drafts</h3><p>AI can make mistakes. Edit or discard a draft before saving it.</p></div><button className="table-link" onClick={() => setGeneratedQuestions([])}>Clear drafts</button></div>
        {generatedQuestions.map((question, index) => <article className="bank-question ai-draft" key={`${index}-${question.prompt}`}>
          <div className="bank-question-head"><div className="bank-tags"><span className={`difficulty-tag ${question.difficulty}`}>{capitalize(question.difficulty)}</span><span className="type-tag">{question.questionType === 'true-false' ? 'True / False' : 'Multiple choice'}</span></div><button className="table-link" onClick={() => editGeneratedQuestion(question)}>Edit & review</button></div>
          <h4>{question.prompt}</h4>
          <div className="bank-answer-options">{question.options.map((option, optionIndex) => <span className={optionIndex === question.correctOption ? 'bank-answer correct' : 'bank-answer'} key={`${optionIndex}-${option}`}>{String.fromCharCode(65 + optionIndex)}. {option}{optionIndex === question.correctOption && ' ✓'}</span>)}</div>
          {question.topic && <small className="bank-topic">{question.topic}</small>}
        </article>)}
      </div>}
    </section>
    <div className="bank-layout">
      <form className="subject-form bank-form" key={`${editing?._id || 'new-question'}-${questionFormVersion}`} onSubmit={addQuestion}>
        <div className="form-section-title"><span>{editing ? '✎' : '＋'}</span><div><h3>{editing ? 'Edit question' : 'Add a question'}</h3><p>Save an item for future quizzes.</p></div></div>
        <label>Question<textarea name="prompt" rows={3} required defaultValue={editing?.prompt || questionFormDefaults?.prompt} placeholder="Write a clear question…" /></label>
        <label>Subject<select name="subjectId" required defaultValue={editing?.subjectId?._id || questionFormDefaults?.subjectId || ''}><option value="" disabled>Select a subject</option>{subjects.map(subject => <option key={subject._id} value={subject._id}>{subject.name}</option>)}</select></label>
        <label>Topic<input name="topic" defaultValue={editing?.topic || questionFormDefaults?.topic} placeholder="e.g. Cell structure" /></label>
        <label>Difficulty<select name="difficulty" defaultValue={editing?.difficulty || questionFormDefaults?.difficulty || 'medium'}><option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option></select></label>
        <label>Type<select value={questionType} onChange={event => { const next = event.target.value as typeof questionType; setQuestionType(next); setOptions(next === 'true-false' ? ['True', 'False'] : ['', '', '', '']); setCorrectOption(0) }}><option value="multiple-choice">Multiple choice</option><option value="true-false">True / False</option></select></label>
        <div className="bank-options"><span>Answer options <small>Select the correct answer</small></span>{options.map((option, index) => <label className={correctOption === index ? 'option-edit correct' : 'option-edit'} key={index}><input type="radio" name="bank-correct-option" checked={correctOption === index} onChange={() => setCorrectOption(index)} aria-label={`Mark option ${index + 1} correct`} /><span>{String.fromCharCode(65 + index)}</span><input value={option} onChange={event => setOptions(current => current.map((value, i) => i === index ? event.target.value : value))} placeholder={`Option ${index + 1}`} required /></label>)}</div>
        <div className="bank-form-actions"><button className="button button-primary" disabled={busy || !subjects.length}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Save question'}</button>{editing && <button type="button" className="button button-ghost" onClick={() => { setEditing(null); setQuestionType('multiple-choice'); setOptions(['', '', '', '']); setCorrectOption(0) }}>Cancel</button>}</div>
      </form>
      <div className="bank-list-panel"><div className="table-heading"><div><h3>Saved questions</h3><p>{visible.length} of {questions.length} questions</p></div></div>
        <div className="bank-filters"><select value={subjectFilter} onChange={event => setSubjectFilter(event.target.value)}><option value="all">All subjects</option>{subjects.map(subject => <option key={subject._id} value={subject._id}>{subject.name}</option>)}</select><select value={difficultyFilter} onChange={event => setDifficultyFilter(event.target.value)}><option value="all">All difficulty</option><option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option></select></div>
        {loading ? <div className="empty-inline">Loading question bank…</div> : visible.length ? <div className="bank-question-list">{visible.map(question => <article className="bank-question" key={question._id}><div className="bank-question-head"><div className="bank-tags"><span className="subject-pill">{question.subjectId?.code}</span><span className={`difficulty-tag ${question.difficulty}`}>{capitalize(question.difficulty)}</span><span className="type-tag">{question.questionType === 'true-false' ? 'True / False' : 'Multiple choice'}</span></div><div className="bank-actions"><button className="table-link" onClick={() => { setEditing(question); setQuestionType(question.questionType); setOptions([...question.options]); setCorrectOption(question.correctOption) }}>Edit</button><button className="icon-button" title="Delete question" onClick={() => void removeQuestion(question)}>×</button></div></div><h4>{question.prompt}</h4><div className="bank-answer-options">{question.options.map((option, index) => <span className={index === question.correctOption ? 'bank-answer correct' : 'bank-answer'} key={index}>{String.fromCharCode(65 + index)}. {option}{index === question.correctOption && ' ✓'}</span>)}</div>{question.topic && <small className="bank-topic">{question.topic}</small>}</article>)}</div> : <EmptyState title="No saved questions found" text="Add questions here to reuse them in future quizzes." />}
      </div>
    </div>
  </>
}

function AssignmentsPage({ user, subjects, onNotice, onError }: Parameters<typeof PageContent>[0]) {
  const [assignments, setAssignments] = useState<Assignment[]>([])
  const [selectedAssignmentId, setSelectedAssignmentId] = useState('')
  const [submissions, setSubmissions] = useState<AssignmentSubmission[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [reviewingId, setReviewingId] = useState('')

  const refreshAssignments = useCallback(async () => {
    try {
      setAssignments(await api<Assignment[]>('/assignments'))
    } catch (error) {
      onError(getError(error))
    } finally {
      setLoading(false)
    }
  }, [onError])

  useEffect(() => { void refreshAssignments() }, [refreshAssignments])

  useEffect(() => {
    if (user.role !== 'teacher' || !selectedAssignmentId) return
    let active = true
    api<{ submissions: AssignmentSubmission[] }>(`/assignments/${selectedAssignmentId}/submissions`)
      .then(({ submissions: nextSubmissions }) => { if (active) setSubmissions(nextSubmissions) })
      .catch(error => { if (active) onError(getError(error)) })
    return () => { active = false }
  }, [onError, selectedAssignmentId, user.role])

  async function createAssignment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setBusy(true)
    try {
      await api('/assignments', {
        method: 'POST',
        body: JSON.stringify({
          title: form.get('title'),
          description: form.get('description'),
          subjectId: form.get('subjectId'),
          dueAt: new Date(String(form.get('dueAt'))).toISOString(),
          maxMarks: Number(form.get('maxMarks')),
        }),
      })
      event.currentTarget.reset()
      await refreshAssignments()
      onNotice('Assignment created and added to the selected subject.')
    } catch (error) {
      onError(getError(error))
    } finally {
      setBusy(false)
    }
  }

  async function submitAssignment(event: FormEvent<HTMLFormElement>, assignment: Assignment) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const file = form.get('file')
    if (!(file instanceof File) || !file.size) {
      onError('Choose a PDF or JPG file first.')
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      onError('The file must be 5 MB or smaller.')
      return
    }
    const mimeType = file.type || (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/jpeg')
    if (!['application/pdf', 'image/jpeg'].includes(mimeType)) {
      onError('Only PDF and JPG files are accepted.')
      return
    }
    setBusy(true)
    try {
      await api(`/assignments/${assignment._id}/submissions`, {
        method: 'POST',
        headers: {
          'Content-Type': mimeType,
          'X-File-Name': encodeURIComponent(file.name),
        },
        body: file,
      })
      event.currentTarget.reset()
      await refreshAssignments()
      onNotice('Assignment submitted successfully.')
    } catch (error) {
      onError(getError(error))
    } finally {
      setBusy(false)
    }
  }

  async function reviewSubmission(event: FormEvent<HTMLFormElement>, assignmentId: string, submissionId: string) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setReviewingId(submissionId)
    try {
      await api(`/assignments/${assignmentId}/submissions/${submissionId}/review`, {
        method: 'PATCH',
        body: JSON.stringify({ marks: Number(form.get('marks')), feedback: form.get('feedback') }),
      })
      const result = await api<{ submissions: AssignmentSubmission[] }>(`/assignments/${assignmentId}/submissions`)
      setSubmissions(result.submissions)
      await refreshAssignments()
      onNotice('Marks and feedback saved. The student can now see the review.')
    } catch (error) {
      onError(getError(error))
    } finally {
      setReviewingId('')
    }
  }

  async function downloadSubmission(assignmentId: string, submission: AssignmentSubmission) {
    try {
      await downloadAuthenticatedFile(
        `/assignments/${assignmentId}/submissions/${submission._id}/file`,
        submission.fileName,
      )
    } catch (error) {
      onError(getError(error))
    }
  }

  if (user.role === 'teacher') {
    return <>
      <PageHeading eyebrow="COURSEWORK" title="Assignments" description="Set work for a subject, review student uploads, and return marks with feedback." />
      <div className="assignment-layout">
        <form className="subject-form assignment-create-form" onSubmit={createAssignment}>
          <div className="form-section-title"><span>＋</span><div><h3>Create an assignment</h3><p>Students assigned to the subject will see it.</p></div></div>
          <label>Title<input name="title" maxLength={160} required placeholder="e.g. Chapter 2 report" /></label>
          <label>Subject<select name="subjectId" required defaultValue=""><option value="" disabled>Select a subject</option>{subjects.map(subject => <option key={subject._id} value={subject._id}>{subject.name}</option>)}</select></label>
          <label>Instructions<textarea name="description" rows={3} maxLength={5000} placeholder="Explain what students should submit…" /></label>
          <label>Due date and time<input name="dueAt" type="datetime-local" required /></label>
          <label>Total marks<input name="maxMarks" type="number" min="0.5" max="1000" step="0.5" defaultValue="10" required /></label>
          <button className="button button-primary" disabled={busy || !subjects.length}>{busy ? 'Creating…' : 'Create assignment'}</button>
          {!subjects.length && <small className="builder-note">Ask the administrator to assign a subject to your teacher account first.</small>}
        </form>
        <section className="assignment-list-panel">
          <div className="table-heading"><div><h3>Your assignments</h3><p>{assignments.length} assignments</p></div></div>
          {loading ? <div className="empty-inline">Loading assignments…</div> : assignments.length ? <div className="assignment-list">{assignments.map(assignment => <article className="assignment-card" key={assignment._id}>
            <div className="assignment-card-head"><div><span className="subject-pill">{assignment.subjectId?.code || 'SUBJECT'}</span><h4>{assignment.title}</h4></div><span className="assignment-marks">{assignment.maxMarks} marks</span></div>
            {assignment.description && <p>{assignment.description}</p>}
            <small>Due {new Date(assignment.dueAt).toLocaleString()}</small>
            <div className="assignment-card-actions"><span>{assignment.submissionCount || 0} submitted · {assignment.reviewedCount || 0} reviewed</span><button className="button button-ghost button-small" onClick={() => { setSubmissions([]); setSelectedAssignmentId(current => current === assignment._id ? '' : assignment._id) }}>{selectedAssignmentId === assignment._id ? 'Close submissions' : 'Review submissions'}</button></div>
            {selectedAssignmentId === assignment._id && <div className="assignment-submissions">
              {submissions.length ? submissions.map(submission => <article className="assignment-submission" key={submission._id}>
                <div className="assignment-submission-head"><div><strong>{submission.studentId?.name || 'Student'}</strong><small>{submission.studentId?.email}</small><small>Submitted {new Date(submission.submittedAt).toLocaleString()}</small></div><button className="table-link" onClick={() => void downloadSubmission(assignment._id, submission)}>Download {submission.fileName}</button></div>
                <form className="assignment-review-form" onSubmit={event => void reviewSubmission(event, assignment._id, submission._id)}>
                  <label>Marks (out of {assignment.maxMarks})<input name="marks" type="number" min="0" max={assignment.maxMarks} step="0.5" defaultValue={submission.marks ?? ''} required /></label>
                  <label>Feedback<textarea name="feedback" rows={2} maxLength={5000} defaultValue={submission.feedback || ''} placeholder="Comments for the student…" /></label>
                  <button className="button button-primary button-small" disabled={reviewingId === submission._id}>{reviewingId === submission._id ? 'Saving…' : 'Save review'}</button>
                  {submission.reviewedAt && <small>Reviewed {new Date(submission.reviewedAt).toLocaleString()}</small>}
                </form>
              </article>) : <div className="empty-inline">No student submissions yet.</div>}
            </div>}
          </article>)}</div> : <EmptyState title="No assignments yet" text="Create an assignment to start collecting student work." />}
        </section>
      </div>
    </>
  }

  return <>
    <PageHeading eyebrow="COURSEWORK" title="Assignments" description="Upload your work before the deadline and check back for your teacher’s review." />
    {loading ? <div className="loading-line"><span className="spinner" /> Loading assignments…</div> : assignments.length ? <div className="student-assignment-list">{assignments.map(assignment => {
      const submission = assignment.submission
      const isPastDue = Boolean(assignment.isPastDue)
      const reviewed = Boolean(submission?.reviewedAt)
      return <article className="assignment-card student-assignment-card" key={assignment._id}>
        <div className="assignment-card-head"><div><span className="subject-pill">{assignment.subjectId?.code || 'SUBJECT'}</span><h3>{assignment.title}</h3></div><span className="assignment-marks">{assignment.maxMarks} marks</span></div>
        <p>{assignment.description || 'Submit your completed assignment as a PDF or JPG file.'}</p>
        <div className="student-assignment-meta"><span>Teacher: {assignment.teacherId?.name || 'Teacher'}</span><span>Due {new Date(assignment.dueAt).toLocaleString()}</span></div>
        {submission && <div className="assignment-submission-status">
          <span>Submitted: {submission.fileName} · {new Date(submission.submittedAt).toLocaleString()}</span>
          <button className="table-link" onClick={() => void downloadSubmission(assignment._id, submission)}>Download your file</button>
          {reviewed && <div className="assignment-feedback"><strong>Teacher review: {submission.marks} / {assignment.maxMarks}</strong><p>{submission.feedback || 'No written feedback was added.'}</p></div>}
          {submission && !reviewed && <small>Your submission is waiting for teacher review.</small>}
        </div>}
        {!reviewed && !isPastDue
          ? <form className="assignment-upload-form" onSubmit={event => void submitAssignment(event, assignment)}>
            <label>Upload PDF or JPG (max 5 MB)<input name="file" type="file" accept=".pdf,.jpg,.jpeg,application/pdf,image/jpeg" required /></label>
            <button className="button button-primary" disabled={busy}>{busy ? 'Submitting…' : submission ? 'Replace submission' : 'Submit assignment'}</button>
          </form>
          : !submission && <span className="result-badge pending">Deadline passed</span>}
      </article>
    })}</div> : <EmptyState title="No assignments available" text="Assignments for your subjects will appear here." />}
  </>
}

function QuizBattlePage({ user, quizzes, onNotice, onError }: Parameters<typeof PageContent>[0]) {
  const [battles, setBattles] = useState<QuizBattle[]>([])
  const [selectedBattle, setSelectedBattle] = useState<QuizBattle | null>(null)
  const [eligibleStudents, setEligibleStudents] = useState<{ _id: string; name: string }[]>([])
  const [quizId, setQuizId] = useState('')
  const [format, setFormat] = useState<'individual' | 'team'>('individual')
  const [teams, setTeams] = useState([{ name: 'Player 1', memberIds: [] as string[] }, { name: 'Player 2', memberIds: [] as string[] }])
  const [loading, setLoading] = useState(true)
  const [creating, setCreating] = useState(false)
  const [submittingAnswer, setSubmittingAnswer] = useState('')
  const [now, setNow] = useState(0)
  const selectedBattleId = selectedBattle?._id
  const selectedBattleStatus = selectedBattle?.status

  const refreshBattles = useCallback(async () => {
    try {
      const nextBattles = await api<QuizBattle[]>('/battles')
      setBattles(nextBattles)
      setSelectedBattle(current => current ? nextBattles.find(battle => battle._id === current._id) || current : null)
    } catch (error) {
      onError(getError(error))
    } finally {
      setLoading(false)
    }
  }, [onError])

  useEffect(() => {
    const initialRefresh = window.setTimeout(() => void refreshBattles(), 0)
    const interval = window.setInterval(() => void refreshBattles(), 10_000)
    return () => {
      window.clearTimeout(initialRefresh)
      window.clearInterval(interval)
    }
  }, [refreshBattles])

  useEffect(() => {
    if (!quizId) return
    let active = true
    api<{ _id: string; name: string }[]>(`/battles/eligible-students?quizId=${encodeURIComponent(quizId)}`)
      .then(students => { if (active) setEligibleStudents(students) })
      .catch(error => { if (active) onError(getError(error)) })
    return () => { active = false }
  }, [onError, quizId])

  useEffect(() => {
    if (!selectedBattleId) return
    let active = true
    const refreshSelected = async () => {
      try {
        const battle = await api<QuizBattle>(`/battles/${selectedBattleId}`)
        if (active) {
          setSelectedBattle(battle)
          setNow(Date.now())
          setBattles(current => current.map(item => item._id === battle._id ? battle : item))
        }
      } catch (error) {
        if (active) onError(getError(error))
      }
    }
    void refreshSelected()
    const interval = window.setInterval(() => void refreshSelected(), 2_000)
    return () => {
      active = false
      window.clearInterval(interval)
    }
  }, [onError, selectedBattleId])

  useEffect(() => {
    if (selectedBattleStatus !== 'active') return
    const interval = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(interval)
  }, [selectedBattleStatus])

  function updateTeam(index: number, update: Partial<(typeof teams)[number]>) {
    setTeams(current => current.map((team, teamIndex) => teamIndex === index ? { ...team, ...update } : team))
  }

  async function createBattle(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setCreating(true)
    try {
      const battle = await api<QuizBattle>('/battles', {
        method: 'POST',
        body: JSON.stringify({ quizId, format, teams }),
      })
      setSelectedBattle(battle)
      setNow(Date.now())
      setBattles(current => [battle, ...current.filter(item => item._id !== battle._id)])
      onNotice('Quiz battle created. Share the selected players and ask everyone to get ready.')
    } catch (error) {
      onError(getError(error))
    } finally {
      setCreating(false)
    }
  }

  async function markReady() {
    if (!selectedBattle) return
    try {
      const battle = await api<QuizBattle>(`/battles/${selectedBattle._id}/ready`, { method: 'POST' })
      setSelectedBattle(battle)
      setNow(Date.now())
      setBattles(current => current.map(item => item._id === battle._id ? battle : item))
    } catch (error) {
      onError(getError(error))
      await refreshBattles()
    }
  }

  async function submitAnswer(questionId: string, selectedOption: number) {
    if (!selectedBattle) return
    setSubmittingAnswer(questionId)
    try {
      const battle = await api<QuizBattle>(`/battles/${selectedBattle._id}/answers`, {
        method: 'POST',
        body: JSON.stringify({ questionId, selectedOption }),
      })
      setSelectedBattle(battle)
      setBattles(current => current.map(item => item._id === battle._id ? battle : item))
    } catch (error) {
      onError(getError(error))
      try {
        setSelectedBattle(await api<QuizBattle>(`/battles/${selectedBattle._id}`))
      } catch (refreshError) {
        onError(getError(refreshError))
      }
    } finally {
      setSubmittingAnswer('')
    }
  }

  const publishedQuizzes = quizzes.filter(quiz => quiz.status === 'published')
  const remainingSeconds = selectedBattle?.expiresAt
    ? Math.max(0, Math.ceil((new Date(selectedBattle.expiresAt).getTime() - now) / 1000))
    : 0

  return <>
    <PageHeading eyebrow="LIVE CHALLENGE" title="Quiz battle" description={user.role === 'admin' ? 'Create battles from published quizzes and monitor battles across the institution.' : 'Choose a quiz, build two sides, and race to answer each round correctly.'} />
    <div className="battle-layout">
      <form className="subject-form battle-create-form" onSubmit={event => void createBattle(event)}>
        <div className="form-section-title"><span>⚔</span><div><h3>Create a battle</h3><p>Both sides compete on the same quiz questions.</p></div></div>
        <label>Published quiz<select value={quizId} onChange={event => { setQuizId(event.target.value); setEligibleStudents([]) }} required><option value="" disabled>Select a quiz</option>{publishedQuizzes.map(quiz => <option key={quiz._id} value={quiz._id}>{quiz.title}</option>)}</select></label>
        <label>Battle type<select value={format} onChange={event => {
          const nextFormat = event.target.value as typeof format
          setFormat(nextFormat)
          setTeams([{ name: nextFormat === 'team' ? 'Team 1' : 'Player 1', memberIds: [] }, { name: nextFormat === 'team' ? 'Team 2' : 'Player 2', memberIds: [] }])
        }}><option value="individual">Two students</option><option value="team">Two teams (2–5 students each)</option></select></label>
        {teams.map((team, index) => <fieldset className="battle-side-form" key={`${format}-${index}`}>
          <legend>{format === 'team' ? `Side ${index + 1}` : `Player ${index + 1}`}</legend>
          {format === 'team' && <label>Team name<input value={team.name} maxLength={40} onChange={event => updateTeam(index, { name: event.target.value })} required /></label>}
          <label>{format === 'team' ? 'Team members' : 'Choose a student'}
            <select
              multiple={format === 'team'}
              size={format === 'team' ? Math.min(5, Math.max(2, eligibleStudents.length)) : undefined}
              value={team.memberIds}
              onChange={event => updateTeam(index, {
                memberIds: format === 'team'
                  ? Array.from(event.currentTarget.selectedOptions, option => option.value)
                  : event.currentTarget.value ? [event.currentTarget.value] : [],
              })}
              required
            >
              {eligibleStudents.map(student => <option key={student._id} value={student._id}>{student.name}{student._id === user._id ? ' (you)' : ''}</option>)}
            </select>
          </label>
        </fieldset>)}
        <small className="builder-note">{format === 'team' ? 'Select 2–5 students per side. A side gets one answer per question.' : 'Each student may be on only one side.'}</small>
        <button className="button button-primary" disabled={creating || !publishedQuizzes.length || !eligibleStudents.length}>{creating ? 'Creating…' : 'Create quiz battle'}</button>
        {!publishedQuizzes.length && <small className="builder-note">{user.role === 'teacher' ? 'Publish a quiz first to create a battle.' : 'No published quizzes are available to your account.'}</small>}
      </form>
      <section className="battle-list-panel">
        <div className="table-heading"><div><h3>{user.role === 'admin' ? 'All battles' : 'Your battles'}</h3><p>{user.role === 'admin' ? 'All battles in the institution.' : `Battles you joined${user.role === 'teacher' ? ' or that use your quizzes' : ''} appear here.`}</p></div><button className="table-link" onClick={() => void refreshBattles()}>Refresh</button></div>
        {loading ? <div className="empty-inline">Loading battles…</div> : battles.length ? <div className="battle-list">
          {battles.map(battle => <button type="button" className={`battle-list-item${selectedBattle?._id === battle._id ? ' selected' : ''}`} key={battle._id} onClick={() => { setSelectedBattle(battle); setNow(Date.now()) }}>
            <span className="battle-list-icon">⚔</span><span><strong>{battle.quizTitle}</strong><small>{battle.teams.map(team => team.name).join(' vs ')}</small></span><span className={`result-badge ${battle.status === 'completed' ? 'passed' : 'pending'}`}>{capitalize(battle.status)}</span>
          </button>)}
        </div> : <EmptyState title="No battles yet" text="Create a battle and select the two students or teams who will compete." />}
      </section>
    </div>
    {selectedBattle && <section className="battle-arena">
      <div className="battle-arena-heading"><div><span className="eyebrow">BATTLE ARENA</span><h2>{selectedBattle.quizTitle}</h2><p>{selectedBattle.format === 'team' ? 'Team battle' : 'One-on-one'} · {selectedBattle.durationMinutes} minute limit</p></div>
        {selectedBattle.status === 'active' && <div className="battle-timer"><small>TIME LEFT</small><strong>{Math.floor(remainingSeconds / 60)}:{String(remainingSeconds % 60).padStart(2, '0')}</strong></div>}
      </div>
      <div className="battle-scoreboard">{selectedBattle.teams.map((team, index) => <div className={`battle-score-side${selectedBattle.winningSideIndex === index ? ' winner' : ''}`} key={`${team.name}-${index}`}><span>{index === 0 ? 'SIDE A' : 'SIDE B'}</span><strong>{team.name}</strong><small>{team.members.map(member => member.name).join(', ')}</small><b>{team.score}</b></div>)}</div>
      {selectedBattle.status === 'waiting' && <div className="battle-waiting">
        <div><h3>Waiting for everyone to be ready</h3><p>{selectedBattle.readyCount} of {selectedBattle.participantCount} players ready. The timer starts when all players confirm.</p></div>
        {selectedBattle.isParticipant && <button className="button button-primary" disabled={selectedBattle.isReady} onClick={() => void markReady()}>{selectedBattle.isReady ? 'You’re ready ✓' : 'I’m ready'}</button>}
      </div>}
      {selectedBattle.status === 'active' && <div className="battle-questions">
        {selectedBattle.questions.map((question, index) => {
          const winner = selectedBattle.winners.find(item => item.questionId === question.questionId)
          const answeredSides = selectedBattle.answeredSideIndexes[question.questionId] || []
          const roundComplete = Boolean(winner) || answeredSides.length === 2
          const mySideAnswered = selectedBattle.mySideIndex !== null && answeredSides.includes(selectedBattle.mySideIndex)
          const isParticipant = selectedBattle.isParticipant && selectedBattle.mySideIndex !== null
          const locked = roundComplete || mySideAnswered || !isParticipant
          return <article className="battle-question-card" key={question.questionId}>
            <div className="battle-question-head"><span>ROUND {index + 1}</span>{winner ? <strong>{selectedBattle.teams[winner.sideIndex].name} scored first</strong> : roundComplete ? <strong>Both sides missed</strong> : <small>{answeredSides.length} / 2 sides answered</small>}</div>
            <h3>{question.prompt}</h3>
            <div className="battle-answer-options">{question.options.map((option, optionIndex) => <button key={`${question.questionId}-${optionIndex}`} disabled={locked || submittingAnswer === question.questionId} onClick={() => void submitAnswer(question.questionId, optionIndex)}>{String.fromCharCode(65 + optionIndex)}. {option}</button>)}</div>
            {mySideAnswered && !winner && <small className="battle-feedback">Your side has answered. Waiting for the other side…</small>}
            {roundComplete && <small className="battle-feedback">{winner ? 'Round complete · +1 point' : 'Round complete · no points awarded'}</small>}
          </article>
        })}
      </div>}
      {selectedBattle.status === 'completed' && <div className={`battle-result ${selectedBattle.isDraw ? 'draw' : ''}`}>
        <span>{selectedBattle.isDraw ? '🤝' : '🏆'}</span><div><strong>{selectedBattle.isDraw ? 'It’s a draw!' : `${selectedBattle.teams[selectedBattle.winningSideIndex!].name} wins!`}</strong><small>{selectedBattle.teams[0].score} – {selectedBattle.teams[1].score} · Battle complete</small></div>
      </div>}
    </section>}
  </>
}

function WeeklyLeaderboardPage({ user, onError }: Parameters<typeof PageContent>[0]) {
  const [leaderboard, setLeaderboard] = useState<WeeklyLeaderboard | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    api<WeeklyLeaderboard>('/leaderboard/weekly')
      .then(setLeaderboard)
      .catch(error => onError(getError(error)))
      .finally(() => setLoading(false))
  }, [onError])

  const ownStanding = leaderboard?.students.find(student => student.studentId === user._id)
  const dateFormatter = new Intl.DateTimeFormat('en', {
    timeZone: 'Asia/Karachi',
    month: 'short',
    day: 'numeric',
  })
  const weekEndDate = leaderboard ? new Date(new Date(leaderboard.weekEnd).getTime() - 1) : null

  return <>
    <PageHeading eyebrow="WEEKLY PROGRESS" title="Student leaderboard" description="See how you stand among your classmates based on this week’s quiz performance." />
    {ownStanding && <div className="leaderboard-summary">
      <div><span>Your rank</span><strong>{ownStanding.rank ? `#${ownStanding.rank}` : '—'}</strong></div>
      <div><span>Weekly average</span><strong>{ownStanding.averagePercentage === null ? '—' : `${ownStanding.averagePercentage}%`}</strong></div>
      <div><span>Quizzes completed</span><strong>{ownStanding.completedQuizCount}</strong></div>
    </div>}
    <section className="table-card leaderboard-card">
      <div className="table-heading"><div><h3>This week’s rankings</h3><p>{leaderboard && weekEndDate ? `${dateFormatter.format(new Date(leaderboard.weekStart))} – ${dateFormatter.format(weekEndDate)} · Resets every Monday at 12:00 AM Karachi time` : 'Ranked by each student’s best percentage per quiz, averaged for the week.'}</p></div></div>
      {loading ? <div className="empty-inline">Loading weekly rankings…</div> : leaderboard?.students.length ? <div className="table-scroll"><table><thead><tr><th>Rank</th><th>Student</th><th>Weekly average</th><th>Quizzes completed</th></tr></thead><tbody>{leaderboard.students.map(student => <tr className={student.studentId === user._id ? 'leaderboard-own-row' : ''} key={student.studentId}><td>{student.rank ? <strong>#{student.rank}</strong> : '—'}</td><td><strong>{student.name}{student.studentId === user._id ? ' (you)' : ''}</strong></td><td>{student.averagePercentage === null ? '—' : `${student.averagePercentage}%`}</td><td>{student.completedQuizCount}</td></tr>)}</tbody></table></div> : <EmptyState title="No students to rank yet" text="Student accounts will appear here once they are active." />}
    </section>
    <p className="leaderboard-privacy-note">Only weekly averages and quiz counts are shown. Individual quiz marks are private.</p>
  </>
}

function TeacherResults(props: Parameters<typeof PageContent>[0]) {
  return <>
    <PageHeading eyebrow="PERFORMANCE" title="Class results" description="Track submissions and open an assessment to review scores." />
    <div className="table-card"><div className="table-heading"><div><h3>Quiz performance</h3><p>{props.quizzes.length} assessments</p></div></div>
      {props.quizzes.length ? <div className="table-scroll"><table><thead><tr><th>Quiz</th><th>Subject</th><th>Questions</th><th>Duration</th><th>Status</th><th></th></tr></thead><tbody>{props.quizzes.map(quiz => <tr key={quiz._id}><td><strong>{quiz.title}</strong></td><td>{quiz.subjectId?.name}</td><td>{quiz.questions.length}</td><td>{quiz.durationMinutes} min</td><td><span className={`result-badge ${quiz.status === 'published' ? 'passed' : 'pending'}`}>{capitalize(quiz.status)}</span></td><td><button className="table-link" onClick={() => props.onSelectView('quizzes')}>Open quizzes →</button></td></tr>)}</tbody></table></div> : <EmptyState title="No quizzes to report on" text="Create and publish an assessment to see class performance." />}
    </div>
  </>
}

function StudentResults({ attempts }: Parameters<typeof PageContent>[0]) {
  const completed = attempts.filter(attempt => attempt.submittedAt)
  return <>
    <PageHeading eyebrow="YOUR PROGRESS" title="My results" description="Every attempt is a chance to learn a little more." />
    <div className="result-summary"><div><span>Completed quizzes</span><strong>{completed.length}</strong></div><div><span>Average score</span><strong>{completed.length ? `${Math.round(completed.reduce((sum, item) => { const total = item.quizId?.questions.reduce((quizSum, question) => quizSum + question.marks, 0) || 0; return sum + (total ? (item.obtainedMarks || 0) / total * 100 : 0) }, 0) / completed.length)}%` : '—'}</strong></div><div><span>In progress</span><strong>{attempts.length - completed.length}</strong></div></div>
    <div className="table-card"><div className="table-heading"><div><h3>Attempt history</h3><p>Your submitted quizzes and scores.</p></div></div>
      {attempts.length ? <div className="table-scroll"><table><thead><tr><th>Quiz</th><th>Subject</th><th>Date</th><th>Time taken</th><th>Score</th><th>Status</th></tr></thead><tbody>{attempts.map(attempt => {
        const quiz = attempt.quizId
        const total = quiz?.questions.reduce((sum, question) => sum + question.marks, 0) || 0
        return <tr key={attempt._id}><td><strong>{quiz?.title || 'Quiz'}</strong></td><td>{quiz?.subjectId?.name || '—'}</td><td>{attempt.submittedAt ? new Date(attempt.submittedAt).toLocaleDateString() : 'In progress'}</td><td>{formatAttemptDuration(attempt)}</td><td>{attempt.submittedAt ? `${attempt.obtainedMarks} / ${total} (${total ? Math.round((attempt.obtainedMarks || 0) / total * 100) : 0}%)` : '—'}</td><td><span className={`result-badge ${attempt.submittedAt ? 'passed' : 'pending'}`}>{attempt.submittedAt ? 'Submitted' : 'In progress'}</span></td></tr>
      })}</tbody></table></div> : <EmptyState title="Your story starts with your first quiz" text="Completed quizzes and results will show up here." />}
    </div>
  </>
}

function PeoplePage({ users, subjects, onRefresh, onNotice, onError }: Parameters<typeof PageContent>[0]) {
  const [showForm, setShowForm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [invites, setInvites] = useState<TeacherInvite[]>([])
  const [invitesLoading, setInvitesLoading] = useState(true)
  const [inviteBusy, setInviteBusy] = useState(false)
  const [newInviteCode, setNewInviteCode] = useState('')
  const [reviewingRequestId, setReviewingRequestId] = useState('')

  const refreshInvites = useCallback(async () => {
    try {
      setInvites(await api<TeacherInvite[]>('/teacher-invites'))
    } catch (error) {
      onError(getError(error))
    } finally {
      setInvitesLoading(false)
    }
  }, [onError])

  useEffect(() => { void refreshInvites() }, [refreshInvites])

  async function createTeacherInvite() {
    setInviteBusy(true)
    try {
      const invite = await api<{ code: string }>('/teacher-invites', { method: 'POST' })
      setNewInviteCode(invite.code)
      await refreshInvites()
      onNotice('Shared teacher invite created. Copy it now; it will not be shown again.')
    } catch (error) {
      onError(getError(error))
    } finally {
      setInviteBusy(false)
    }
  }

  async function copyTeacherInvite() {
    try {
      await navigator.clipboard.writeText(newInviteCode)
      onNotice('Teacher invite code copied to clipboard.')
    } catch {
      onError('Could not access the clipboard. Select and copy the invite code manually.')
    }
  }

  async function revokeTeacherInvite(invite: TeacherInvite) {
    if (!window.confirm('Revoke the shared teacher invite? Every teacher will need a new code to register.')) return
    try {
      await api(`/teacher-invites/${invite._id}`, { method: 'DELETE' })
      setNewInviteCode('')
      await refreshInvites()
      onNotice('Teacher invite revoked.')
    } catch (error) {
      onError(getError(error))
    }
  }

  async function createUser(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setBusy(true)
    try {
      await api('/users', { method: 'POST', body: JSON.stringify({
        name: form.get('name'), email: form.get('email'), password: form.get('password'),
        role: form.get('role'), subjectIds: form.getAll('subjectIds'),
        department: form.get('department'), semester: form.get('semester'),
      }) })
      await onRefresh()
      setShowForm(false)
      onNotice('Account created successfully.')
    } catch (error) {
      onError(getError(error))
    } finally {
      setBusy(false)
    }
  }
  async function toggleUser(target: User) {
    try {
      await api(`/users/${target._id}`, { method: 'PATCH', body: JSON.stringify({ active: !target.active }) })
      await onRefresh()
      onNotice(`${target.name}’s account is now ${target.active ? 'inactive' : 'active'}.`)
    } catch (error) {
      onError(getError(error))
    }
  }
  async function reviewSubjectRequest(person: User, decision: 'approved' | 'rejected') {
    setReviewingRequestId(person._id)
    try {
      await api(`/users/${person._id}/subject-request`, { method: 'PATCH', body: JSON.stringify({ decision }) })
      await onRefresh()
      onNotice(decision === 'approved' ? `${person.name}’s subject request was approved.` : `${person.name}’s subject request was rejected.`)
    } catch (error) {
      onError(getError(error))
    } finally {
      setReviewingRequestId('')
    }
  }
  return <>
    <PageHeading eyebrow="DIRECTORY" title="People" description="Manage account access across your institution." action={<button className="button button-primary" onClick={() => setShowForm(value => !value)}>{showForm ? '× Cancel' : '＋ Add person'}</button>} />
    {showForm && <form className="inline-form user-create-form" onSubmit={createUser}><div className="inline-form-title"><h3>Create an account</h3><p>Set up a teacher, student or administrator.</p></div>
      <label>Full name<input name="name" required placeholder="Full name" /></label><label>Email<input name="email" required type="email" placeholder="name@school.edu" /></label><label>Temporary password<input name="password" required type="password" minLength={8} placeholder="At least 8 characters" /></label><label>Role<select name="role" defaultValue="student"><option value="student">Student</option><option value="teacher">Teacher</option><option value="admin">Admin</option></select></label>
      <label>Department<input name="department" placeholder="e.g. Computer Science" /></label><label>Semester<input name="semester" placeholder="e.g. Semester 1" /></label>
      <label className="field-span">Subjects for this student <select name="subjectIds" multiple size={Math.min(subjects.length || 2, 4)}>{subjects.map(subject => <option key={subject._id} value={subject._id}>{subject.name}</option>)}</select><small>Optional. Hold Ctrl to select multiple.</small></label>
      <button className="button button-primary" disabled={busy}>{busy ? 'Creating…' : 'Create account'}</button>
    </form>}
    <section className="teacher-invite-panel">
      <div className="teacher-invite-heading">
        <div><span className="eyebrow">STAFF ACCESS</span><h2>Teacher invitations</h2><p>Create one shared code that multiple teachers can use to register. It does not expire and can be revoked or replaced by an admin. Keep it private: anyone with the code can sign up as a teacher.</p></div>
      </div>
      <div className="teacher-invite-create">
        <button className="button button-primary" onClick={() => void createTeacherInvite()} disabled={inviteBusy || invitesLoading || invites.some(invite => invite.isActive)}>{inviteBusy ? 'Creating…' : '＋ Create shared invite'}</button>
        {invites.some(invite => invite.isActive) && <small>An active shared code already exists. Revoke it below before replacing it.</small>}
      </div>
      {newInviteCode && <div className="teacher-invite-reveal" role="status">
        <div><strong>Share this reusable code privately with trusted teachers</strong><p>It does not expire and can be reused by multiple teachers. After signup, each teacher signs in with their own password.</p></div>
        <code>{newInviteCode}</code>
        <div className="teacher-invite-actions"><button className="button button-ghost button-small" onClick={() => void copyTeacherInvite()}>Copy code</button><button className="table-link" onClick={() => setNewInviteCode('')}>Hide</button></div>
      </div>}
      <div className="teacher-invite-list">
        {invites.length ? invites.map(invite => {
          const status = invite.isActive ? 'Active' : 'Revoked'
          return <div className="teacher-invite-row" key={invite._id}>
            <div><strong>{status}</strong><span>{status === 'Active' ? 'Shared teacher code · ' : 'Previous shared code · '}Created {new Date(invite.createdAt).toLocaleDateString()}</span></div>
            {status === 'Active' && <button className="table-link" onClick={() => void revokeTeacherInvite(invite)}>Revoke</button>}
          </div>
        }) : <p className="teacher-invite-empty">No teacher invites created yet.</p>}
      </div>
    </section>
    <div className="table-card"><div className="table-heading"><div><h3>All accounts</h3><p>{users.length} people in your workspace</p></div><div className="role-legend"><span><i className="legend-dot admin-dot" /> Admin</span><span><i className="legend-dot teacher-dot" /> Teacher</span><span><i className="legend-dot student-dot" /> Student</span></div></div>
      <div className="table-scroll"><table><thead><tr><th>Person</th><th>Role</th><th>Department / semester</th><th>Subjects</th><th>Status</th><th></th></tr></thead><tbody>{users.map(person => <tr key={person._id}><td><div className="table-user"><div className="user-avatar tiny">{initials(person.name)}</div><div><strong>{person.name}</strong><small>{person.email}</small></div></div></td><td><span className={`role-pill ${person.role}`}>{capitalize(person.role)}</span></td><td>{[person.department, person.semester].filter(Boolean).join(' · ') || '—'}</td><td>{person.role === 'student' ? <StudentSubjectEditor key={`${person._id}-${person.subjectIds?.map(subject => subject._id).join(',') || ''}`} person={person} subjects={subjects} onUpdated={onRefresh} onNotice={onNotice} onError={onError} onReview={decision => void reviewSubjectRequest(person, decision)} reviewBusy={reviewingRequestId === person._id} /> : '—'}</td><td><span className={`account-status ${person.active ? 'active' : 'inactive'}`}><i />{person.active ? 'Active' : 'Inactive'}</span></td><td><button className="table-link" onClick={() => void toggleUser(person)}>{person.active ? 'Deactivate' : 'Activate'}</button></td></tr>)}</tbody></table></div>
    </div>
  </>
}

function StudentSubjectEditor({ person, subjects, onUpdated, onNotice, onError, onReview, reviewBusy }: {
  person: User
  subjects: Subject[]
  onUpdated: () => Promise<void>
  onNotice: (message: string) => void
  onError: (message: string) => void
  onReview: (decision: 'approved' | 'rejected') => void
  reviewBusy: boolean
}) {
  const [selectedIds, setSelectedIds] = useState((person.subjectIds || []).map(subject => subject._id))
  const [busy, setBusy] = useState(false)
  async function save() {
    setBusy(true)
    try {
      await api(`/users/${person._id}`, { method: 'PATCH', body: JSON.stringify({ subjectIds: selectedIds }) })
      await onUpdated()
      onNotice(`Subjects updated for ${person.name}.`)
    } catch (error) {
      onError(getError(error))
    } finally {
      setBusy(false)
    }
  }
  return <div className="subject-assignment"><select multiple size={2} value={selectedIds} onChange={event => setSelectedIds(Array.from(event.target.selectedOptions, option => option.value))} aria-label={`Subjects assigned to ${person.name}`}>{subjects.map(subject => <option key={subject._id} value={subject._id}>{subject.code}</option>)}</select><button className="table-link" disabled={busy} onClick={() => void save()}>{busy ? 'Saving…' : 'Save'}</button>
    {person.subjectRequestStatus === 'pending' && <div className="admin-subject-request"><strong>Requested: {(person.requestedSubjectIds || []).map(subject => subject.code).join(', ') || 'No subjects'}</strong><button className="table-link" disabled={reviewBusy} onClick={() => onReview('approved')}>{reviewBusy ? 'Reviewing…' : 'Approve'}</button><button className="table-link reject-request" disabled={reviewBusy} onClick={() => onReview('rejected')}>Reject</button></div>}
  </div>
}

function SubjectsPage({ subjects, onRefresh, onNotice, onError }: Parameters<typeof PageContent>[0]) {
  const [busy, setBusy] = useState(false)
  async function addSubject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setBusy(true)
    try {
      await api('/subjects', { method: 'POST', body: JSON.stringify({ name: form.get('name'), code: form.get('code'), semester: form.get('semester'), department: form.get('department') }) })
      event.currentTarget.reset()
      await onRefresh()
      onNotice('Subject added to your catalog.')
    } catch (error) {
      onError(getError(error))
    } finally {
      setBusy(false)
    }
  }
  async function removeSubject(subject: Subject) {
    if (!window.confirm(`Remove ${subject.name} from the catalog? Existing quizzes will retain their subject record.`)) return
    try {
      await api(`/subjects/${subject._id}`, { method: 'DELETE' })
      await onRefresh()
      onNotice('Subject removed.')
    } catch (error) {
      onError(getError(error))
    }
  }
  return <>
    <PageHeading eyebrow="ACADEMIC CATALOG" title="Subjects" description="Keep your courses and class structure organized." />
    <div className="subject-layout"><form className="subject-form" onSubmit={addSubject}><div className="form-section-title"><span>＋</span><div><h3>Add a subject</h3><p>Build your institution’s course catalog.</p></div></div><label>Subject name<input name="name" required placeholder="e.g. Computer Science" /></label><label>Subject code<input name="code" required placeholder="e.g. CS101" /></label><label>Department <input name="department" placeholder="e.g. Computing" /></label><label>Semester <input name="semester" placeholder="e.g. Semester 1" /></label><button className="button button-primary" disabled={busy}>{busy ? 'Adding…' : 'Add subject'}</button></form>
      <div className="subject-list-panel"><div className="table-heading"><div><h3>Course catalog</h3><p>{subjects.length} subjects</p></div></div>{subjects.length ? <div className="subject-list">{subjects.map(subject => <div className="subject-row" key={subject._id}><div className="subject-icon">{subject.code.slice(0, 2)}</div><div><strong>{subject.name}</strong><span>{subject.code}{subject.department ? ` · ${subject.department}` : ''}{subject.semester ? ` · ${subject.semester}` : ''}</span></div><button className="icon-button remove-subject" title={`Remove ${subject.name}`} onClick={() => void removeSubject(subject)}>×</button></div>)}</div> : <EmptyState title="No subjects yet" text="Add the first subject to start building your catalog." />}</div>
    </div>
  </>
}

function QuizRunner({ session, onExit, onSubmit }: { session: QuizSession; onExit: () => void; onSubmit: () => Promise<Attempt | undefined> }) {
  const { attempt, quiz } = session
  const [responses, setResponses] = useState<Record<string, number>>(() => Object.fromEntries(attempt.responses.map(response => [response.questionId, response.selectedOption])))
  const [current, setCurrent] = useState(0)
  const [remaining, setRemaining] = useState(Math.max(0, new Date(attempt.expiresAt).getTime() - Date.now()))
  const [saving, setSaving] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [saveError, setSaveError] = useState('')
  const submitted = useRef(false)
  const saveQueue = useRef<Promise<void>>(Promise.resolve())
  const currentQuestion = quiz.questions[current]
  const questionId = currentQuestion?._id || ''
  const answered = useMemo(() => Object.keys(responses).length, [responses])

  useEffect(() => {
    const timer = window.setInterval(() => setRemaining(Math.max(0, new Date(attempt.expiresAt).getTime() - Date.now())), 1000)
    return () => window.clearInterval(timer)
  }, [attempt.expiresAt])

  const saveResponses = useCallback(async (values: Record<string, number>) => {
    const request = saveQueue.current.then(async () => {
      setSaving(true)
      setSaveError('')
      try {
        await api(`/attempts/${attempt._id}/responses`, {
          method: 'PUT',
          body: JSON.stringify({ responses: Object.entries(values).map(([id, selectedOption]) => ({ questionId: id, selectedOption })) }),
        })
      } catch (error) {
        setSaveError(getError(error))
      } finally {
        setSaving(false)
      }
    })
    saveQueue.current = request
    await request
  }, [attempt._id])

  useEffect(() => {
    if (!Object.keys(responses).length) return
    const timeout = window.setTimeout(() => void saveResponses(responses), 450)
    return () => window.clearTimeout(timeout)
  }, [responses, saveResponses])

  useEffect(() => {
    if (remaining > 0 || submitted.current) return
    submitted.current = true
    setSubmitting(true)
    void saveResponses(responses).then(onSubmit).catch(() => { submitted.current = false }).finally(() => setSubmitting(false))
  }, [remaining, onSubmit, responses, saveResponses])

  function selectAnswer(option: number) {
    setResponses(value => ({ ...value, [questionId]: option }))
  }

  async function submit() {
    if (submitted.current || submitting) return
    submitted.current = true
    setSubmitting(true)
    try {
      await saveResponses(responses)
      await onSubmit()
    } catch {
      submitted.current = false
    } finally {
      setSubmitting(false)
    }
  }

  const minutes = Math.floor(remaining / 60_000)
  const seconds = Math.floor((remaining % 60_000) / 1000)
  if (submitting) return <div className="submit-screen"><div className="submit-check">✓</div><h1>Submitting your quiz…</h1><p>Your answers are being saved and scored.</p></div>

  return <main className="quiz-runner">
    <header className="runner-topbar"><a className="brand" href="#" onClick={event => event.preventDefault()}><span className="brand-mark">Q</span> quizly</a><div className="runner-title"><span>{quiz.subjectId?.name}</span><strong>{quiz.title}</strong></div><div className={remaining < 60_000 ? 'timer urgent' : 'timer'}><span>◷</span><div><small>TIME REMAINING</small><strong>{String(minutes).padStart(2, '0')}:{String(seconds).padStart(2, '0')}</strong></div></div></header>
    <div className="runner-layout">
      <aside className="question-sidebar"><div className="question-nav-title"><div><strong>Questions</strong><span>{answered} of {quiz.questions.length} answered</span></div><span className="progress-count">{answered}/{quiz.questions.length}</span></div><div className="question-nav-grid">{quiz.questions.map((question, index) => <button key={question._id || index} onClick={() => setCurrent(index)} className={`${index === current ? 'current ' : ''}${responses[question._id || ''] !== undefined ? 'answered' : ''}`}>{String(index + 1).padStart(2, '0')}</button>)}</div><div className="runner-legend"><span><i className="legend-current" />Current</span><span><i className="legend-answered" />Answered</span><span><i className="legend-unanswered" />Unanswered</span></div><div className="save-indicator"><span className={saveError ? 'save-dot failed' : 'save-dot'} />{saveError || (saving ? 'Saving your answers…' : 'Your progress is saved automatically')}</div></aside>
      <section className="question-stage"><div className="question-stage-top"><span className="eyebrow">{quiz.subjectId?.code || 'QUIZ'} · QUESTION {String(current + 1).padStart(2, '0')} OF {quiz.questions.length}</span><span className="marks-tag">{currentQuestion?.marks} {currentQuestion?.marks === 1 ? 'mark' : 'marks'}</span></div><div className="question-content"><h1>{currentQuestion?.prompt}</h1><p>Choose one answer from the options below.</p><div className="answer-options">{currentQuestion?.options.map((option, index) => <button key={index} className={responses[questionId] === index ? 'answer-option selected' : 'answer-option'} onClick={() => selectAnswer(index)}><span className="answer-letter">{String.fromCharCode(65 + index)}</span><span>{option}</span><span className="answer-radio">{responses[questionId] === index && <i />}</span></button>)}</div></div><div className="question-controls"><button className="button button-ghost" disabled={current === 0} onClick={() => setCurrent(value => value - 1)}>← Previous</button><span>{saving ? 'Saving…' : 'Answers save automatically'}</span>{current < quiz.questions.length - 1 ? <button className="button button-primary" onClick={() => setCurrent(value => value + 1)}>Next question <span>→</span></button> : <button className="button button-primary" onClick={() => void submit()}>Submit quiz <span>→</span></button>}</div></section>
    </div>
    <div className="runner-bottom"><button className="exit-quiz" onClick={() => window.confirm('Leave this quiz? Your saved progress will be available when you return.') && onExit()}>← Leave quiz</button><button className="finish-link" onClick={() => void submit()}>Finish quiz and submit →</button></div>
  </main>
}

function QuizResultCelebration({ result, onClose }: { result: QuizSession; onClose: () => void }) {
  const closeButton = useRef<HTMLButtonElement>(null)
  const totalMarks = result.quiz.questions.reduce((sum, question) => sum + question.marks, 0)
  const score = result.attempt.obtainedMarks ?? 0
  const isPerfect = totalMarks > 0 && score >= totalMarks
  const percentage = totalMarks ? Math.max(0, Math.min(isPerfect ? 100 : 99, Math.round(score / totalMarks * 100))) : 0
  const tier = isPerfect ? 'perfect' : percentage >= 80 ? 'excellent' : percentage >= 60 ? 'progress' : 'encouragement'
  const message = isPerfect
    ? 'You earned every mark. Outstanding!'
    : percentage >= 80
      ? 'You’re building strong momentum.'
      : percentage >= 60
        ? 'Review a few answers and keep moving forward.'
        : 'Every attempt helps you learn. Review your answers and keep practicing.'

  useEffect(() => {
    closeButton.current?.focus()
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [onClose])

  return <div className={`result-celebration-backdrop tier-${tier}`}>
    <section className="result-celebration" role="dialog" aria-modal="true" aria-labelledby="quiz-result-title">
      {tier === 'perfect' && <div className="result-confetti" aria-hidden="true">{Array.from({ length: 16 }, (_, index) => <span key={index} />)}</div>}
      <button ref={closeButton} className="result-celebration-close" onClick={onClose} aria-label="Close quiz result">×</button>
      <span className="eyebrow">QUIZ COMPLETE</span>
      <div className={`result-score-circle ${tier}`} style={{ background: `conic-gradient(var(--lux-gold) ${percentage}%, #e8dccb20 0)` }}>
        <div><strong>{percentage}%</strong><span>score</span></div>
      </div>
      <h2 id="quiz-result-title">{isPerfect ? 'Perfect score!' : percentage >= 80 ? 'Excellent work!' : percentage >= 60 ? 'Good progress!' : 'Keep practicing!'}</h2>
      <p className="result-celebration-message">{message}</p>
      <p className="result-celebration-quiz">{result.quiz.title}</p>
      <div className="result-celebration-stats">
        <div><span>Score</span><strong>{score} / {totalMarks} marks</strong></div>
        <div><span>Time taken</span><strong>{formatAttemptDuration(result.attempt)}</strong></div>
      </div>
      <button className="button button-primary result-celebration-action" onClick={onClose}>View my results <span>→</span></button>
    </section>
  </div>
}

function PageHeading({ eyebrow, title, description, action }: { eyebrow: string; title: string; description: string; action?: ReactNode }) {
  return <div className="page-heading"><div><span className="eyebrow">{eyebrow}</span><h1>{title}</h1><p>{description}</p></div>{action}</div>
}

function EmptyState({ title, text, action, onAction }: { title: string; text: string; action?: string; onAction?: () => void }) {
  return <div className="empty-state"><div className="empty-icon">✳</div><h3>{title}</h3><p>{text}</p>{action && onAction && <button className="button button-primary button-small" onClick={onAction}>{action} <span>→</span></button>}</div>
}

function downloadCsv(title: string, attempts: Attempt[]) {
  const rows = [['Student', 'Email', 'Submitted at', 'Time taken', 'Score']]
  attempts.forEach(attempt => rows.push([
    attempt.studentId?.name || '',
    attempt.studentId?.email || '',
    attempt.submittedAt ? new Date(attempt.submittedAt).toISOString() : 'In progress',
    formatAttemptDuration(attempt),
    attempt.obtainedMarks === null ? '' : String(attempt.obtainedMarks),
  ]))
  const csv = rows.map(row => row.map(value => `"${value.replaceAll('"', '""')}"`).join(',')).join('\r\n')
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-results.csv`
  link.click()
  URL.revokeObjectURL(url)
}

function formatAttemptDuration(attempt: Pick<Attempt, 'startedAt' | 'submittedAt'>) {
  if (!attempt.submittedAt) return 'In progress'
  const startedAt = Date.parse(attempt.startedAt)
  const submittedAt = Date.parse(attempt.submittedAt)
  if (!Number.isFinite(startedAt) || !Number.isFinite(submittedAt)) return '—'
  const elapsedSeconds = Math.max(0, Math.floor((submittedAt - startedAt) / 1000))
  const minutes = Math.floor(elapsedSeconds / 60)
  const seconds = String(elapsedSeconds % 60).padStart(2, '0')
  return `${minutes} min ${seconds} sec`
}

function initials(name: string) {
  return name.split(/\s+/).map(part => part[0]).join('').slice(0, 2).toUpperCase()
}

function capitalize(value: Role | string) {
  return value.charAt(0).toUpperCase() + value.slice(1)
}

function toLocalInput(value?: string | null) {
  if (!value) return ''
  const date = new Date(value)
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
}

export default App
