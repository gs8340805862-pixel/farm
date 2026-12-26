import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Activity, ArrowDownRight, ArrowRight, ArrowUpRight, Check, ChevronDown, CloudSun,
  History, Leaf, LoaderCircle, LogOut, Menu, MessageCircle, ScanLine,
  Send, ShieldCheck, Sprout, Sun, Upload, UserRound, X,
} from 'lucide-react'
import {
  createUserWithEmailAndPassword, onAuthStateChanged, sendPasswordResetEmail,
  signInWithEmailAndPassword, signOut, updateProfile, type User,
} from 'firebase/auth'
import {
  addDoc, collection, doc, onSnapshot, orderBy, query, serverTimestamp, setDoc,
  type Timestamp,
} from 'firebase/firestore'
import { httpsCallable } from 'firebase/functions'
import { auth, db, firebaseReady, functions } from './firebase'
import i18n, { languages, type Language } from './i18n'
import './App.css'

type Page = 'overview' | 'diagnose' | 'assistant' | 'history' | 'profile'
const currentYear = new Date().getFullYear()
type Consultation = {
  id: string
  category: 'diagnosis' | 'weather' | 'chat'
  question: string
  answer: string
  crop?: string
  createdAt?: Timestamp
}
type AssistantRequest = {
  type: 'diagnosis' | 'weather' | 'chat'
  language: Language
  question: string
  crop?: string
  location?: string
  image?: { mimeType: string; data: string }
  history?: ChatTurn[]
}
type AssistantResult = { answer: string }
type Profile = { displayName?: string; farmName?: string }
type ChatTurn = { role: 'user' | 'assistant'; content: string }

const languageLabels: Record<Language, string> = { en: 'English', te: 'Telugu', hi: 'Hindi', ta: 'Tamil' }

function LanguagePicker() {
  const { t } = useTranslation()
  const value = (i18n.language.slice(0, 2) in languageLabels ? i18n.language.slice(0, 2) : 'en') as Language
  return (
    <label className="language-picker">
      <span className="sr-only">{t('language')}</span>
      <GlobeIcon />
      <select value={value} onChange={(event) => void i18n.changeLanguage(event.target.value)}>
        {languages.map(({ code, native }) => <option key={code} value={code}>{native}</option>)}
      </select>
      <ChevronDown size={14} aria-hidden="true" />
    </label>
  )
}

function GlobeIcon() {
  return <span className="globe-icon" aria-hidden="true">◎</span>
}

function FirebaseSetup() {
  const { t } = useTranslation()
  return (
    <main className="setup-page">
      <div className="setup-card">
        <Brand />
        <div className="setup-icon"><ShieldCheck size={28} /></div>
        <h1>{t('firebaseSetup')}</h1>
        <p>{t('firebaseSetupText')}</p>
        <code>VITE_FIREBASE_API_KEY · VITE_FIREBASE_AUTH_DOMAIN<br />VITE_FIREBASE_PROJECT_ID · VITE_FIREBASE_APP_ID</code>
        <LanguagePicker />
      </div>
    </main>
  )
}

function Brand({ small = false }: { small?: boolean }) {
  const { t } = useTranslation()
  return (
    <div className={`brand ${small ? 'brand-small' : ''}`}>
      <span className="brand-mark"><Sprout size={small ? 19 : 22} strokeWidth={2.3} /></span>
      <span><strong>{t('brand')}</strong>{!small && <small>{t('tagline')}</small>}</span>
    </div>
  )
}

function getAuthErrorKey(code: string): string {
  const errors: Record<string, string> = {
    'auth/email-already-in-use': 'emailInUse',
    'auth/weak-password': 'weakPassword',
    'auth/invalid-email': 'invalidEmail',
    'auth/user-not-found': 'userNotFound',
    'auth/invalid-credential': 'wrongPassword',
    'auth/wrong-password': 'wrongPassword',
    'auth/network-request-failed': 'networkError',
  }
  return errors[code] || 'errorCredentials'
}

function getAssistantErrorKey(error: unknown): 'locationNotFound' | 'errorRateLimit' | 'errorConfig' | 'errorCredentials' | 'errorAi' {
  if (error && typeof error === 'object' && 'code' in error) {
    const code = String(error.code)
    if (code === 'functions/not-found') return 'locationNotFound'
    if (code === 'functions/resource-exhausted') return 'errorRateLimit'
    if (code === 'functions/failed-precondition') return 'errorConfig'
    if (code === 'functions/unauthenticated') return 'errorCredentials'
  }
  return 'errorAi'
}

function AuthScreen({ onUser }: { onUser: (user: User) => void }) {
  const { t } = useTranslation()
  const formRef = useRef<HTMLFormElement>(null)
  const [registering, setRegistering] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setNotice('')
    const form = new FormData(event.currentTarget)
    const name = String(form.get('name') || '').trim()
    const email = String(form.get('email') || '').trim()
    const password = String(form.get('password') || '')
    if (!email) return setError(t('errorEmail'))
    if (password.length < 6) return setError(t('errorPassword'))
    if (registering && !name) return setError(t('errorName'))
    setBusy(true)
    try {
      if (!auth || !db) throw new Error('Firebase is unavailable')
      if (registering) {
        const result = await createUserWithEmailAndPassword(auth, email, password)
        await updateProfile(result.user, { displayName: name })
        await setDoc(doc(db, 'users', result.user.uid), {
          displayName: name,
          preferredLanguage: i18n.language,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
        onUser(result.user)
      } else {
        const result = await signInWithEmailAndPassword(auth, email, password)
        onUser(result.user)
      }
    } catch (caught) {
      const code = caught instanceof Error && 'code' in caught ? String(caught.code) : ''
      setError(code ? t(getAuthErrorKey(code)) : t('errorGeneric'))
    } finally {
      setBusy(false)
    }
  }

  async function resetPassword() {
    const form = formRef.current
    const email = form ? String(new FormData(form).get('email') || '').trim() : ''
    if (!email) return setError(t('errorEmail'))
    setError('')
    setNotice('')
    try {
      if (!auth) throw new Error('Firebase is unavailable')
      await sendPasswordResetEmail(auth, email)
      setNotice(t('passwordReset'))
    } catch {
      setError(t('errorGeneric'))
    }
  }

  return (
    <main className="auth-page">
      <div className="auth-top"><Brand /><LanguagePicker /></div>
      <section className="auth-layout">
        <div className="auth-visual">
          <div className="visual-orbit orbit-one" /><div className="visual-orbit orbit-two" />
          <div className="visual-copy">
            <span className="eyebrow"><Leaf size={14} /> {t('quickNote')}</span>
            <h1>{t('welcome')}</h1>
            <p>{t('subtitle')}</p>
          </div>
          <div className="field-illustration" aria-hidden="true">
            <div className="sun-disc"><Sun size={35} /></div>
            <div className="hill hill-back" /><div className="hill hill-front" />
            <div className="plant plant-one"><Sprout size={80} /></div>
            <div className="plant plant-two"><Sprout size={57} /></div>
            <div className="plant plant-three"><Sprout size={65} /></div>
            <div className="floating-note"><span><Activity size={15} /></span><div><b>{t('fieldCare')}</b><small>{t('guidanceGrowth')}</small></div><ArrowUpRight size={17} /></div>
          </div>
            <div className="visual-footer"><span><ShieldCheck size={15} /> {t('privateFarm')}</span><span>{t('growingSeason')}</span></div>
        </div>
        <div className="auth-panel">
          <div className="auth-heading">
            <span className="auth-kicker">{registering ? t('createAccount') : t('brand')}</span>
            <h2>{registering ? t('createAccount') : t('welcomeBack')}</h2>
            <p>{registering ? t('registerText') : t('signInText')}</p>
          </div>
          <form ref={formRef} className="auth-form" onSubmit={(event) => void submit(event)}>
            {registering && <label>{t('fullName')}<input name="name" autoComplete="name" placeholder={t('nameLabel')} /></label>}
            <label>{t('email')}<input name="email" type="email" autoComplete="email" placeholder="you@example.com" /></label>
            <label>{t('password')}<input name="password" type="password" autoComplete={registering ? 'new-password' : 'current-password'} placeholder="••••••••" /></label>
            {!registering && <button className="text-link forgot-link" type="button" onClick={() => void resetPassword()}>{t('forgotPassword')}</button>}
            {error && <div className="inline-alert error-alert" role="alert"><X size={16} />{error}</div>}
            {notice && <div className="inline-alert success-alert" role="status"><Check size={16} />{notice}</div>}
            <button className="button button-primary auth-submit" type="submit" disabled={busy}>
              {busy ? <LoaderCircle className="spin" size={18} /> : null}{registering ? t('createAccount') : t('signIn')}<ArrowRight size={17} />
            </button>
          </form>
          <p className="auth-switch">
            {registering ? t('haveAccount') : t('noAccount')}{' '}
            <button className="text-link" onClick={() => { setRegistering(!registering); setError(''); setNotice('') }}>
              {registering ? t('signIn') : t('createAccount')}
            </button>
          </p>
          <div className="auth-security"><ShieldCheck size={16} /> {t('secureData')}</div>
        </div>
      </section>
    </main>
  )
}

function App() {
  const { t } = useTranslation()
  const [user, setUser] = useState<User | null>(null)
  const [authLoaded, setAuthLoaded] = useState(!firebaseReady)
  const [page, setPage] = useState<Page>('overview')
  const [profile, setProfile] = useState<Profile>({})
  const [consultations, setConsultations] = useState<Consultation[]>([])
  const [historyError, setHistoryError] = useState(false)
  const [mobileNav, setMobileNav] = useState(false)
  const [toast, setToast] = useState('')
  const [toastError, setToastError] = useState(false)
  const [weatherMode, setWeatherMode] = useState(false)

  useEffect(() => {
    if (!auth) return
    return onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser)
      setProfile({})
      setConsultations([])
      setHistoryError(false)
      setAuthLoaded(true)
    })
  }, [])

  useEffect(() => {
    if (!user || !db) return
    const profileUnsubscribe = onSnapshot(doc(db, 'users', user.uid), (snapshot) => {
      setProfile((snapshot.data() as Profile | undefined) || {})
    }, () => setHistoryError(true))
    const historyQuery = query(collection(db, 'users', user.uid, 'consultations'), orderBy('createdAt', 'desc'))
    const historyUnsubscribe = onSnapshot(historyQuery, (snapshot) => {
      setHistoryError(false)
      setConsultations(snapshot.docs.map((entry) => ({ id: entry.id, ...entry.data() } as Consultation)))
    }, () => setHistoryError(true))
    return () => { profileUnsubscribe(); historyUnsubscribe() }
  }, [user])

  useEffect(() => {
    if (!toast) return
    const timeout = window.setTimeout(() => setToast(''), 4200)
    return () => window.clearTimeout(timeout)
  }, [toast])

  function notify(message: string, isError = false) {
    setToast(message)
    setToastError(isError)
  }

  function openPage(nextPage: Page) {
    setPage(nextPage)
    setMobileNav(false)
  }

  async function logout() {
    try {
      if (!auth) throw new Error('Firebase is unavailable')
      await signOut(auth)
      setPage('overview')
    } catch {
      notify(t('errorGeneric'), true)
    }
  }

  if (!firebaseReady) return <FirebaseSetup />
  if (!authLoaded) return <main className="loading-page"><LoaderCircle className="spin" size={25} />{t('loading')}</main>
  if (!user) return <AuthScreen onUser={setUser} />

  const navItems: { id: Page; label: string; icon: typeof Activity }[] = [
    { id: 'overview', label: t('overview'), icon: Activity },
    { id: 'diagnose', label: t('diagnose'), icon: ScanLine },
    { id: 'assistant', label: t('assistant'), icon: MessageCircle },
    { id: 'history', label: t('history'), icon: History },
    { id: 'profile', label: t('profile'), icon: UserRound },
  ]
  const pageTitles: Record<Page, string> = {
    overview: t('overview'), diagnose: t('diagnose'), assistant: t('assistant'), history: t('history'), profile: t('profile'),
  }
  const firstName = profile.displayName?.split(' ')[0] || user.displayName?.split(' ')[0]

  return (
    <div className="app-shell">
      {mobileNav && <button className="nav-backdrop" aria-label={t('mobileMenu')} onClick={() => setMobileNav(false)} />}
      <aside className={`sidebar ${mobileNav ? 'sidebar-open' : ''}`}>
        <Brand />
        <div className="workspace-label"><span className="workspace-avatar"><Sprout size={17} /></span><span><b>{profile.farmName || t('brand')}</b><small>{t('farmerWorkspace')}</small></span><ChevronDown size={15} /></div>
        <span className="nav-caption">{t('workspace')}</span>
        <nav className="sidebar-nav" aria-label={t('mainNavigation')}>
          {navItems.map(({ id, label, icon: Icon }) => (
            <button key={id} className={`nav-item ${page === id ? 'nav-active' : ''}`} onClick={() => openPage(id)}>
              <Icon size={18} strokeWidth={1.8} /><span>{label}</span>{id === 'diagnose' && <span className="nav-new"><span className="sr-only">AI</span><span aria-hidden="true">AI</span></span>}
            </button>
          ))}
        </nav>
        <div className="sidebar-grow" />
        <div className="sidebar-help">
          <span className="help-icon"><Sprout size={18} /></span>
          <b>{t('quickNote')}</b>
          <p>{t('disclaimer')}</p>
          <button onClick={() => openPage('assistant')}>{t('assistant')} <ArrowRight size={14} /></button>
        </div>
        <div className="sidebar-user">
          <span className="user-avatar">{(firstName || user.email || 'F').slice(0, 1).toUpperCase()}</span>
          <span className="user-meta"><b>{firstName || t('profile')}</b><small>{user.email}</small></span>
          <button className="icon-button logout-button" title={t('signOut')} onClick={() => void logout()}><LogOut size={17} /></button>
        </div>
      </aside>

      <div className="main-shell">
        <header className="topbar">
          <div className="topbar-left">
            <button className="icon-button mobile-menu-button" aria-label={t('mobileMenu')} onClick={() => setMobileNav(!mobileNav)}><Menu size={21} /></button>
            <span className="breadcrumb-muted">{t('brand')}</span><span className="breadcrumb-divider">/</span><span className="breadcrumb-current">{pageTitles[page]}</span>
          </div>
          <div className="topbar-actions"><span className="season-label"><span className="status-dot" />{t('today')}</span><LanguagePicker /><button className="avatar-button" onClick={() => openPage('profile')} aria-label={t('profile')}>{(firstName || 'F').slice(0, 1).toUpperCase()}</button></div>
        </header>

        <main className="page-content">
          {page === 'overview' && <Overview
            name={firstName}
            consultations={consultations}
            onDiagnose={() => openPage('diagnose')}
            onAssistant={() => { setWeatherMode(false); openPage('assistant') }}
            onWeather={() => { setWeatherMode(true); openPage('assistant') }}
            onHistory={() => openPage('history')}
          />}
          {page === 'diagnose' && <Diagnosis onNotify={notify} />}
          {page === 'assistant' && <Assistant weatherMode={weatherMode} onNotify={notify} />}
          {page === 'history' && <HistoryPage items={consultations} error={historyError} />}
          {page === 'profile' && <ProfilePage user={user} profile={profile} onNotify={notify} />}
          <footer className="page-footer"><span>© {currentYear} AgriResolve</span><span>{t('disclaimer')}</span></footer>
        </main>
      </div>
      {toast && <div className={`toast ${toastError ? 'toast-error' : ''}`} role={toastError ? 'alert' : 'status'}>{toastError ? <X size={17} /> : <Check size={17} />}{toast}</div>}
    </div>
  )
}

function Overview({ name, consultations, onDiagnose, onAssistant, onWeather, onHistory }: {
  name?: string; consultations: Consultation[]; onDiagnose: () => void; onAssistant: () => void; onWeather: () => void; onHistory: () => void
}) {
  const { t } = useTranslation()
  const cards = [
    { icon: ScanLine, title: t('diseaseTitle'), text: t('diseaseText'), action: t('diagnose'), onClick: onDiagnose, style: 'card-green' },
    { icon: MessageCircle, title: t('askTitle'), text: t('askText'), action: t('assistant'), onClick: onAssistant, style: 'card-yellow' },
    { icon: CloudSun, title: t('weatherTitle'), text: t('weatherText'), action: t('start'), onClick: onWeather, style: 'card-blue' },
  ]
  return (
    <div className="overview-page">
      <div className="welcome-row"><div><span className="eyebrow"><span className="status-dot" />{t('today')}</span><h1>{name ? `${t('welcome').split(',')[0]}, ${name}` : t('welcome')}</h1><p>{t('subtitle')}</p></div><div className="welcome-mark"><Sprout size={25} /><span>{t('healthy')}</span></div></div>
      <section className="hero-banner">
        <div className="hero-text"><span className="hero-tag"><Leaf size={14} /> {t('fieldNotes')} · 01</span><h2>{t('today')}</h2><p>{t('healthy')}</p><button className="hero-button" onClick={onDiagnose}>{t('diagnose')} <ArrowRight size={15} /></button></div>
        <div className="hero-graphic" aria-hidden="true"><div className="graphic-sun" /><div className="graphic-field field-a" /><div className="graphic-field field-b" /><div className="graphic-stem stem-a"><Sprout size={65} /></div><div className="graphic-stem stem-b"><Sprout size={50} /></div><div className="graphic-stem stem-c"><Sprout size={58} /></div><div className="graphic-cloud"><Sun size={16} /> {t('quickNote')}</div></div>
      </section>
      <section className="section-block">
        <div className="section-heading"><div><span className="eyebrow">{t('quickTitle')}</span><h2>{t('quickSubtitle')}</h2></div><span className="section-count">01 — 03</span></div>
        <div className="action-grid">
          {cards.map(({ icon: Icon, title, text, action, onClick, style }, index) => <button key={title} className={`action-card ${style}`} onClick={onClick}>
            <span className="action-top"><span className="action-icon"><Icon size={20} /></span><span className="action-index">0{index + 1}</span></span>
            <span className="action-title">{title}</span><span className="action-text">{text}</span>
            <span className="action-link">{action}<ArrowUpRight size={16} /></span>
          </button>)}
        </div>
      </section>
      <section className="section-block recent-block">
        <div className="section-heading"><div><span className="eyebrow">{t('recent')}</span><h2>{t('historySub')}</h2></div><button className="quiet-link" onClick={onHistory}>{t('seeAll')} <ArrowRight size={15} /></button></div>
        {consultations.length ? <ConsultationList items={consultations.slice(0, 3)} /> : <div className="empty-state compact-empty"><span className="empty-illustration"><Sprout size={23} /></span><div><b>{t('emptyHistory')}</b><p>{t('noResults')}</p></div><button className="quiet-link" onClick={onDiagnose}>{t('start')} <ArrowRight size={15} /></button></div>}
      </section>
    </div>
  )
}

function saveConsultation(user: User, category: Consultation['category'], question: string, answer: string, crop?: string) {
  if (!db) throw new Error('Database is not configured')
  return addDoc(collection(db, 'users', user.uid, 'consultations'), {
    category, question, answer, crop: crop || null, language: i18n.language, createdAt: serverTimestamp(),
  })
}

async function requestAssistant(payload: AssistantRequest): Promise<string> {
  if (!functions) throw new Error('AI service is not configured')
  const callable = httpsCallable<AssistantRequest, AssistantResult>(functions, 'agriAssistant')
  const result = await callable(payload)
  return result.data.answer
}

function fileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('Could not read image'))
    reader.onload = () => {
      const result = String(reader.result)
      resolve(result.substring(result.indexOf(',') + 1))
    }
    reader.readAsDataURL(file)
  })
}

function Diagnosis({ onNotify }: { onNotify: (message: string, isError?: boolean) => void }) {
  const { t } = useTranslation()
  const [selectedImage, setSelectedImage] = useState<{ file: File; preview: string } | null>(null)
  const image = selectedImage?.file || null
  const preview = selectedImage?.preview || ''
  const [answer, setAnswer] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const fileInput = useRef<HTMLInputElement>(null)

  useEffect(() => {
    return () => {
      if (selectedImage) URL.revokeObjectURL(selectedImage.preview)
    }
  }, [selectedImage])

  function chooseImage(file?: File) {
    setError('')
    if (!file) return
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) {
      setError(t('errorPhoto'))
      if (fileInput.current) fileInput.current.value = ''
      return
    }
    setSelectedImage({ file, preview: URL.createObjectURL(file) })
    setAnswer('')
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    if (!image) return setError(t('errorPhoto'))
    const form = new FormData(event.currentTarget)
    const crop = String(form.get('crop') || '').trim()
    const question = String(form.get('symptoms') || '').trim()
    setBusy(true)
    try {
      if (!auth?.currentUser) throw new Error('Not signed in')
      const answerText = await requestAssistant({
        type: 'diagnosis',
        language: i18n.language.slice(0, 2) as Language,
        question,
        crop,
        image: { mimeType: image.type, data: await fileAsBase64(image) },
      })
      setAnswer(answerText)
      try {
        await saveConsultation(auth.currentUser, 'diagnosis', question || t('cropTypeDisease'), answerText, crop)
      } catch {
        onNotify(t('errorSave'), true)
      }
    } catch (caught) {
      setError(t(getAssistantErrorKey(caught)))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="subpage">
      <PageHeading eyebrow={t('diagnose')} title={t('diagnosisHeading')} subtitle={t('diagnosisSub')} />
      <form className="work-card diagnosis-layout" onSubmit={(event) => void submit(event)}>
        <div className="diagnosis-inputs">
          <label className="field-label">{t('choosePhoto')}<span className="required-mark">*</span></label>
          <button type="button" className={`upload-zone ${preview ? 'has-preview' : ''}`} onClick={() => fileInput.current?.click()}>
            {preview ? <img className="crop-preview" src={preview} alt={t('choosePhoto')} /> : <><span className="upload-icon"><Upload size={20} /></span><b>{t('choosePhoto')}</b><small>{t('photoHint')}</small></>}
          </button>
          <input ref={fileInput} className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => chooseImage(event.currentTarget.files?.[0])} />
          {image && <button className="text-link remove-photo" type="button" onClick={() => { setSelectedImage(null); setAnswer(''); if (fileInput.current) fileInput.current.value = '' }}><X size={14} />{t('removePhoto')}</button>}
          <label>{t('cropLabel')}<input name="crop" placeholder={t('cropPlaceholder')} /></label>
          <label>{t('symptomsLabel')}<textarea name="symptoms" rows={4} placeholder={t('symptomsPlaceholder')} /></label>
          {error && <div className="inline-alert error-alert" role="alert"><X size={16} />{error}</div>}
          <button className="button button-primary" type="submit" disabled={busy || !image}>{busy && <LoaderCircle className="spin" size={17} />}{busy ? t('analyzing') : t('analyze')}<ArrowRight size={16} /></button>
        </div>
        <div className="result-column">
          {answer ? <div className="result-card"><div className="result-title"><span className="result-icon"><Leaf size={18} /></span><div><span className="eyebrow">{t('answerTitle')}</span><h3>{t('diagnose')}</h3></div><span className="result-check"><Check size={16} /></span></div><div className="markdown-answer">{answer}</div><p className="disclaimer-box"><ShieldCheck size={16} />{t('assessmentDisclaimer')}</p></div>
            : <div className="result-placeholder"><div className="scan-art"><span /><span /><span /><ScanLine size={35} /></div><h3>{t('answerTitle')}</h3><p>{t('assessmentDisclaimer')}</p></div>}
        </div>
      </form>
    </div>
  )
}

function Assistant({ weatherMode, onNotify }: { weatherMode: boolean; onNotify: (message: string, isError?: boolean) => void }) {
  const { t } = useTranslation()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [answer, setAnswer] = useState('')
  const [lastQuestion, setLastQuestion] = useState('')
  const [messages, setMessages] = useState<ChatTurn[]>([])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    const form = new FormData(event.currentTarget)
    const question = String(form.get('question') || '').trim()
    const location = String(form.get('location') || '').trim()
    if (!question) return setError(t('errorQuestion'))
    if (weatherMode && !location) return setError(t('errorLocation'))
    setBusy(true)
    setAnswer('')
    setLastQuestion(question)
    try {
      if (!auth?.currentUser) throw new Error('Not signed in')
      const category = weatherMode ? 'weather' : 'chat'
      const answerText = await requestAssistant({
        type: category,
        language: i18n.language.slice(0, 2) as Language,
        question,
        location,
        ...(category === 'chat' && messages.length
          ? { history: messages.slice(-8).map(({ role, content }) => ({ role, content: content.slice(0, 4000) })) }
          : {}),
      })
      setAnswer(answerText)
      if (category === 'chat') {
        setMessages((current) => [
          ...current,
          { role: 'user' as const, content: question },
          { role: 'assistant' as const, content: answerText },
        ].slice(-8))
      }
      try {
        await saveConsultation(auth.currentUser, category, question, answerText)
      } catch {
        onNotify(t('errorSave'), true)
      }
    } catch (caught) {
      setError(t(getAssistantErrorKey(caught)))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="subpage assistant-page">
      <PageHeading eyebrow={weatherMode ? t('weatherTitle') : t('assistant')} title={weatherMode ? t('weatherTitle') : t('assistantHeading')} subtitle={weatherMode ? t('weatherText') : t('assistantSub')} />
      <div className="assistant-grid">
        <form className="work-card assistant-form" onSubmit={(event) => void submit(event)}>
          <div className="assistant-form-top"><span className="assistant-symbol">{weatherMode ? <CloudSun size={23} /> : <MessageCircle size={23} />}</span><span className="online-tag"><span className="status-dot" />{t('quickNote')}</span></div>
          {weatherMode && <label>{t('locationLabel')}<input name="location" placeholder={t('locationPlaceholder')} /></label>}
          {!weatherMode && <label>{t('locationLabel')}<input name="location" placeholder={t('locationPlaceholder')} /></label>}
          <label>{t('questionLabel')}<textarea name="question" rows={6} placeholder={weatherMode ? t('weatherPrompt') : t('questionPlaceholder')} /></label>
          {error && <div className="inline-alert error-alert" role="alert"><X size={16} />{error}</div>}
          <button className="button button-primary" type="submit" disabled={busy}>{busy && <LoaderCircle className="spin" size={17} />}{busy ? t('thinking') : t('send')}<Send size={16} /></button>
          <p className="privacy-note"><ShieldCheck size={14} />{t('disclaimer')}</p>
        </form>
        <div className="assistant-response">
          {busy ? <div className="thinking-card"><span className="thinking-orbit"><Sprout size={24} /></span><b>{t('thinking')}</b><div className="thinking-bars"><i /><i /><i /></div></div>
            : (weatherMode ? Boolean(answer) : messages.length > 0) ? <div className="result-card"><div className="result-title"><span className="result-icon"><Leaf size={18} /></span><div><span className="eyebrow">{weatherMode ? t('cropTypeWeather') : t('cropTypeChat')}</span><h3>{t('answerTitle')}</h3></div><span className="result-check"><Check size={16} /></span></div>{weatherMode ? <><p className="question-echo">{lastQuestion}</p><div className="markdown-answer">{answer}</div></> : <div className="chat-thread">{messages.map((message, index) => <article className={`chat-message ${message.role === 'assistant' ? 'chat-message-assistant' : ''}`} key={`${index}-${message.role}`}><span>{message.role === 'assistant' ? t('assistant') : t('questionLabel')}</span><p>{message.content}</p></article>)}</div>}<p className="disclaimer-box"><ShieldCheck size={16} />{t('disclaimer')}</p></div>
              : <div className="assistant-empty"><span className="assistant-empty-icon"><MessageCircle size={24} /></span><h3>{t('answerTitle')}</h3><p>{t('assistantSub')}</p><span className="empty-bottom"><span className="status-dot" />{t('quickNote')}</span></div>}
        </div>
      </div>
    </div>
  )
}

function PageHeading({ eyebrow, title, subtitle }: { eyebrow: string; title: string; subtitle: string }) {
  return <div className="page-heading"><span className="eyebrow">{eyebrow}</span><h1>{title}</h1><p>{subtitle}</p></div>
}

function ConsultationList({ items }: { items: Consultation[] }) {
  const { t } = useTranslation()
  const names = { diagnosis: t('cropTypeDisease'), weather: t('cropTypeWeather'), chat: t('cropTypeChat') }
  return (
    <div className="consultation-list">
      {items.map((item) => {
        const Icon = item.category === 'diagnosis' ? ScanLine : item.category === 'weather' ? CloudSun : MessageCircle
        const date = item.createdAt?.toDate().toLocaleDateString(i18n.language, { day: 'numeric', month: 'short' }) || t('saved')
        return <article className="consultation-row" key={item.id}><span className="consultation-icon"><Icon size={18} /></span><div className="consultation-copy"><b>{names[item.category]}</b><p>{item.question || item.crop || names[item.category]}</p></div><span className="consultation-date">{date}</span><ArrowDownRight className="consultation-arrow" size={16} /></article>
      })}
    </div>
  )
}

function HistoryPage({ items, error }: { items: Consultation[]; error: boolean }) {
  const { t } = useTranslation()
  return <div className="subpage"><PageHeading eyebrow={t('history')} title={t('historyHeading')} subtitle={t('historySub')} />
    <div className="work-card history-card">
      {error ? <div className="empty-state"><span className="empty-illustration"><X size={22} /></span><b>{t('errorGeneric')}</b></div>
        : items.length ? <ConsultationList items={items} /> : <div className="empty-state"><span className="empty-illustration"><History size={22} /></span><b>{t('noResults')}</b><p>{t('emptyHistory')}</p></div>}
    </div>
  </div>
}

function ProfilePage({ user, profile, onNotify }: { user: User; profile: Profile; onNotify: (message: string, isError?: boolean) => void }) {
  const { t } = useTranslation()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    const form = new FormData(event.currentTarget)
    const displayName = String(form.get('name') || '').trim()
    const farmName = String(form.get('farm') || '').trim()
    if (!displayName) return setError(t('errorName'))
    setBusy(true)
    try {
      if (!db) throw new Error('Database is not configured')
      await updateProfile(user, { displayName })
      await setDoc(doc(db, 'users', user.uid), {
        displayName, farmName, preferredLanguage: i18n.language, updatedAt: serverTimestamp(),
      }, { merge: true })
      onNotify(t('successProfile'))
    } catch {
      setError(t('errorGeneric'))
    } finally {
      setBusy(false)
    }
  }

  return <div className="subpage"><PageHeading eyebrow={t('profile')} title={t('profileHeading')} subtitle={t('profileSub')} />
    <form className="work-card profile-card" onSubmit={(event) => void save(event)}>
      <div className="profile-banner"><span className="profile-avatar-large">{(profile.displayName || user.email || 'F').slice(0, 1).toUpperCase()}</span><div><span className="eyebrow">{t('profile')}</span><h2>{profile.displayName || user.displayName || t('nameLabel')}</h2><p>{user.email}</p></div><span className="verified-pill"><ShieldCheck size={14} />{t('saved')}</span></div>
      <div className="profile-fields"><label>{t('nameLabel')}<input name="name" defaultValue={profile.displayName || user.displayName || ''} autoComplete="name" /></label><label>{t('farmLabel')}<input name="farm" defaultValue={profile.farmName || ''} placeholder={t('locationPlaceholder')} /></label><div className="profile-language-field"><span>{t('language')}</span><LanguagePicker /></div></div>
      {error && <div className="inline-alert error-alert" role="alert"><X size={16} />{error}</div>}
      <div className="profile-actions"><span className="privacy-note"><ShieldCheck size={14} />{t('disclaimer')}</span><button className="button button-primary" type="submit" disabled={busy}>{busy && <LoaderCircle className="spin" size={16} />}{busy ? t('saving') : t('saveProfile')}<Check size={16} /></button></div>
    </form>
  </div>
}

export default App
