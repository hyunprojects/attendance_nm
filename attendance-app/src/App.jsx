import { useState, useEffect, useRef, useCallback } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { supabase } from './supabaseClient'
import Login from './pages/Login'
import AdminDashboard from './pages/AdminDashboard'
import './christmas.css'

const HAT = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="130" viewBox="0 0 200 130">' +
  '<path d="M30 105C45 35 100 0 150 25q30 18 32 65l-22-2q-5-30-20-30l30 47z" fill="#d62828"/>' +
  '<rect x="18" y="98" width="164" height="28" rx="14" fill="#fff"/>' +
  '<circle cx="173" cy="92" r="17" fill="#fff"/></svg>')

// The account that stays signed in on the depot laptop
const KIOSK_EMAIL = 'kiosk@nemintsco.com'
// Security guard account: sees the admin dashboard in read-only mode
const GUARD_EMAIL = 'guard@nemintsco.com'
const IDLE_RESET_MS = 30000
const MESSAGE_MS = 6000

function Shell({ children }) {
  return (
    <div className="nm-shell">
      <style>{css}</style>
      <main className="nm-card">{children}</main>
    </div>
  )
}

function Brand() {
  return (
    <div className="nm-brand">
      <div className="nm-logo" aria-hidden="true">
        <svg viewBox="0 0 40 40" width="28" height="28" fill="none">
          <circle cx="20" cy="20" r="10" stroke="#eaf6ff" strokeWidth="3.5" />
          <circle cx="20" cy="20" r="16" stroke="#eaf6ff" strokeOpacity=".35" strokeWidth="2" />
        </svg>
      </div>
      <span className="nm-wordmark">NEMINTSCO</span>
    </div>
  )
}

function Clock() {
  const [now, setNow] = useState(new Date())
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(id)
  }, [])
  return (
    <>
      <h1 className="nm-title">{now.toLocaleTimeString()}</h1>
      <p className="nm-subtitle">
        {now.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}
      </p>
    </>
  )
}

// Live webcam only: no file upload, so old photos cannot be used
function CameraCapture({ type, onConfirm, onCancel }) {
  const videoRef = useRef(null)
  const [error, setError] = useState('')
  const [ready, setReady] = useState(false)
  const hatRef = useRef(null)

  useEffect(() => {
    let stream = null
    let cancelled = false
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Camera is not supported on this browser.')
      return
    }
    navigator.mediaDevices
      .getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 960 } }, audio: false })
      .then((s) => {
        if (cancelled) { s.getTracks().forEach((t) => t.stop()); return }
        stream = s
        if (videoRef.current) {
          videoRef.current.srcObject = s
          videoRef.current.play().catch(() => {})
        }
      })
      .catch(() => setError('Camera is blocked or in use. Please tell the admin.'))
    return () => {
      cancelled = true
      stream?.getTracks().forEach((t) => t.stop())
    }
  }, [])

  // Close the camera if the driver walks away
  useEffect(() => {
    const id = setTimeout(onCancel, IDLE_RESET_MS)
    return () => clearTimeout(id)
  }, [onCancel])

  const takePhoto = () => {
    const v = videoRef.current
    if (!v || !v.videoWidth) return
    // Crop to 4:3 so the saved photo matches the preview
    const sw = Math.min(v.videoWidth, (v.videoHeight * 4) / 3)
    const sh = (sw * 3) / 4
    const canvas = document.createElement('canvas')
    canvas.width = 960
    canvas.height = 720
    const ctx = canvas.getContext('2d')
    ctx.drawImage(v, (v.videoWidth - sw) / 2, (v.videoHeight - sh) / 2, sw, sh, 0, 0, 960, 720)
    const hat = hatRef.current
    if (hat?.complete) ctx.drawImage(hat, 268.8, 14.4, 422.4, 274.56)
    ctx.strokeStyle = '#d62828'
    ctx.lineWidth = 20
    ctx.strokeRect(10, 10, 940, 700)
    canvas.toBlob((blob) => { if (blob) onConfirm(blob) }, 'image/jpeg', 0.8)
  }

  return (
    <div className="nm-cam-backdrop" role="dialog" aria-modal="true" aria-label="Take a photo">
      <div className="nm-cam">
        <h2 className="nm-cam-title">🎄 Fit your head under the hat to TIME {type.toUpperCase()}</h2>
        <div className="nm-cam-frame" style={{ aspectRatio: '4 / 3', position: 'relative', border: '6px solid #d62828' }}>
          {error ? (
            <p className="nm-cam-error">{error}</p>
          ) : (
            <video ref={videoRef} playsInline muted className="mirror" onLoadedMetadata={() => setReady(true)} />
          )}
          {!error && (
            <img ref={hatRef} src={HAT} alt="" style={{ position: 'absolute', left: '28%', top: '2%', width: '44%', pointerEvents: 'none' }} />
          )}
        </div>
        <div className="nm-cam-actions">
          <button type="button" className="nm-btn ghost" onClick={onCancel}>Cancel</button>
          <button type="button" className="nm-btn in" onClick={takePhoto} disabled={!ready}>
            📸 Capture and TIME {type.toUpperCase()}
          </button>
        </div>
      </div>
    </div>
  )
}

function Kiosk() {
  const [drivers, setDrivers] = useState([])
  const [query, setQuery] = useState('')
  const [driver, setDriver] = useState(null)
  const [status, setStatus] = useState(null) // { text, type }
  const [busy, setBusy] = useState(false)
  const [pendingType, setPendingType] = useState(null)

  const loadDrivers = useCallback(async () => {
    const { data, error } = await supabase
      .from('drivers')
      .select('full_name, plate_number')
      .eq('active', true)
      .order('full_name')
    if (error) setStatus({ text: '❌ Cannot load driver list. Check the internet.', type: 'error' })
    else setDrivers(data ?? [])
  }, [])

  // The laptop stays open all day, so refresh the roster regularly
  useEffect(() => {
    loadDrivers()
    const id = setInterval(loadDrivers, 5 * 60000)
    return () => clearInterval(id)
  }, [loadDrivers])

  // Reset the screen for the next driver
  useEffect(() => {
    if (busy || pendingType || (!driver && !query)) return
    const id = setTimeout(() => { setDriver(null); setQuery('') }, IDLE_RESET_MS)
    return () => clearTimeout(id)
  }, [driver, query, busy, pendingType])

  useEffect(() => {
    if (busy || !status) return
    const id = setTimeout(() => setStatus(null), MESSAGE_MS)
    return () => clearTimeout(id)
  }, [status, busy])

  const cancelCamera = useCallback(() => setPendingType(null), [])

  const q = query.trim().toLowerCase()
  const matches = q
    ? drivers.filter((d) =>
        d.full_name.toLowerCase().includes(q) || d.plate_number?.toLowerCase().includes(q))
    : []

  const submit = async (type, photo) => {
    setPendingType(null)
    setBusy(true)
    setStatus({ text: '💾 Recording…', type: 'info' })
    try {
      const path = `${new Date().toISOString().slice(0, 10)}/${crypto.randomUUID()}.jpg`
      const bucket = supabase.storage.from('attendance-photos')
      const { error: upErr } = await bucket.upload(path, photo, { contentType: 'image/jpeg' })
      if (upErr) throw upErr

      // No GPS: the depot laptop is the location
      const { error } = await supabase.from('attendance').insert([{
        driver_name: driver.full_name,
        plate_number: driver.plate_number || '',
        action_type: type,
        photo_url: bucket.getPublicUrl(path).data.publicUrl,
      }])
      if (error) {
        await bucket.remove([path])
        throw error
      }

      setStatus({
        text: `✅ ${driver.full_name}\nTIME ${type.toUpperCase()} at ${new Date().toLocaleTimeString()}`,
        type: 'ok',
      })
    } catch (e) {
      const msg = (e.message || '').toLowerCase()
      const text = msg.includes('already clocked in')
        ? '❌ Already clocked in. Please TIME OUT first.'
        : msg.includes('no open clock-in')
          ? '❌ No active TIME IN found. Please TIME IN first.'
          : `❌ Not recorded: ${e.message}`
      setStatus({ text, type: 'error' })
    } finally {
      setDriver(null)
      setQuery('')
      setBusy(false)
    }
  }

  return (
    <Shell>
      <Brand />
      <Clock />

      <div className="nm-form">
        <div className="nm-field">
          {driver ? (
            <>
              <div className="nm-field-body">
                <strong>{driver.full_name}</strong><br />
                <small>{driver.plate_number || 'No plate assigned'}</small>
              </div>
              <button type="button" className="nm-btn ghost" onClick={() => setDriver(null)} disabled={busy}>Change</button>
            </>
          ) : (
            <div className="nm-field-body">
              <label htmlFor="nm-search">Search your name or plate</label>
              <input
                id="nm-search" type="text" autoComplete="off" autoFocus disabled={busy}
                placeholder="e.g. Juan or ABC 1234"
                value={query}
                onChange={(e) => { setQuery(e.target.value); setStatus(null) }}
              />
            </div>
          )}
        </div>

        {!driver && q && (
          <div style={{ maxHeight: 200, overflowY: 'auto', display: 'grid', gap: 6 }}>
            {matches.length === 0 && <p className="nm-note">No drivers found</p>}
            {matches.map((d) => (
              <button
                type="button" key={`${d.full_name}-${d.plate_number}`} className="nm-btn ghost"
                style={{ justifyContent: 'space-between', minHeight: 44 }}
                onClick={() => { setDriver(d); setQuery('') }}
              >
                <span>{d.full_name}</span><small>{d.plate_number}</small>
              </button>
            ))}
          </div>
        )}

        <div className="nm-actions">
          {['in', 'out'].map((t) => (
            <button key={t} type="button" className={`nm-btn ${t}`} disabled={busy || !driver} onClick={() => setPendingType(t)}>
              TIME {t.toUpperCase()}
            </button>
          ))}
        </div>
      </div>

      <div aria-live="polite">
        {status && <p className={`nm-status ${status.type}`}>{status.text}</p>}
      </div>

      {pendingType && (
        <CameraCapture type={pendingType} onCancel={cancelCamera} onConfirm={(blob) => submit(pendingType, blob)} />
      )}

      <p className="nm-footer">NEMINTSCO · Depot time clock</p>
    </Shell>
  )
}

function NotSetUp() {
  return (
    <Shell>
      <Brand />
      <p className="nm-subtitle">Time in and time out is only available on the depot laptop.</p>
    </Shell>
  )
}

export default function App() {
  const [session, setSession] = useState(undefined) // undefined = still checking

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  if (session === undefined) return null
  const email = session?.user?.email
  const isKiosk = email === KIOSK_EMAIL
  const isGuard = email === GUARD_EMAIL

  return (
    <BrowserRouter>
      <Routes>
        <Route
          path="/"
          element={
            isKiosk ? <Kiosk />
            : isGuard ? <Navigate to="/admin" replace />
            : <NotSetUp />
          }
        />
        <Route
          path="/admin"
          element={
            isKiosk ? <Navigate to="/" replace />
            : session ? <AdminDashboard />
            : <Login />
          }
        />
        {/* Old QR link */}
        <Route path="/scan" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  )
}

/* ---------- Styles ---------- */
const css = `
.nm-shell {
  --nm-text: #dce8f5; --nm-muted: #7f95ad; --nm-accent: #5ec8ff; --nm-lime: #b6ff4d;
  position: relative; display: flex; align-items: center; justify-content: center;
  width: 100%; min-height: 100vh; min-height: 100dvh; padding: 20px 16px;
  overflow: hidden; color: var(--nm-text); color-scheme: dark; text-align: left;
  background:
    radial-gradient(ellipse 70% 45% at 50% 0%, rgba(46,130,190,.38), transparent 70%),
    linear-gradient(180deg, #0f2740 0%, #0a1829 55%, #08111d 100%);
}
.nm-shell *, .nm-shell *::before, .nm-shell *::after { box-sizing: border-box; }
.nm-shell::before {
  content: ''; position: absolute; inset: 0; pointer-events: none;
  background-image: radial-gradient(rgba(255,255,255,.08) 1px, transparent 1px);
  background-size: 14px 14px;
  -webkit-mask-image: radial-gradient(ellipse at center, #000 25%, transparent 78%);
  mask-image: radial-gradient(ellipse at center, #000 25%, transparent 78%);
}
.nm-card {
  position: relative; z-index: 1; display: flex; flex-direction: column;
  width: min(100%, 440px); padding: clamp(26px, 6vw, 40px) clamp(18px, 5vw, 32px) 28px;
  border-radius: 34px; border: 1px solid rgba(110,190,255,.25);
  background: linear-gradient(160deg, rgba(40,92,138,.38), rgba(16,34,58,.6));
  box-shadow: 0 30px 80px rgba(0,0,0,.45), inset 0 1px 0 rgba(255,255,255,.08);
}
.nm-card::before {
  content: ''; position: absolute; top: -1px; left: 50%; width: 90px; height: 3px;
  transform: translateX(-50%); border-radius: 999px; background: var(--nm-accent);
  box-shadow: 0 0 28px 8px rgba(94,200,255,.55);
}
.nm-brand { display: flex; flex-direction: column; align-items: center; gap: 10px; margin-bottom: 14px; }
.nm-logo {
  display: grid; place-items: center; width: 52px; height: 52px; border-radius: 16px;
  border: 1px solid rgba(120,190,255,.3); background: linear-gradient(160deg, #21486f, #132a44);
}
.nm-wordmark { font-size: 13px; font-weight: 700; letter-spacing: 5px; color: #9fd8ff; }
.nm-title { margin: 0; text-align: center; font-size: 34px; font-weight: 500; color: #c3d3e6; font-variant-numeric: tabular-nums; }
.nm-subtitle { margin: 8px 0 24px; text-align: center; font-size: 15px; color: var(--nm-muted); }
.nm-form { display: flex; flex-direction: column; gap: 12px; }
.nm-field {
  display: flex; align-items: center; gap: 10px; padding: 10px 14px; border-radius: 18px;
  border: 1px solid rgba(120,160,210,.16); background: rgba(20,38,62,.72);
}
.nm-field:focus-within { border-color: rgba(94,200,255,.6); box-shadow: 0 0 0 3px rgba(94,200,255,.15); }
.nm-field-body { flex: 1 1 auto; min-width: 0; }
.nm-field-body > label { display: block; font-size: 13px; color: var(--nm-muted); margin-bottom: 2px; }
.nm-field input {
  display: block; width: 100%; padding: 0; border: 0; outline: 0; background: transparent;
  color: #eaf3ff; font: inherit; font-size: 16px; line-height: 1.4;
}
.nm-actions { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 6px; }
.nm-actions .nm-btn { flex: 1 1 140px; }
.nm-btn {
  display: flex; align-items: center; justify-content: center; gap: 10px; min-height: 54px;
  padding: 0 16px; border: 0; border-radius: 16px; font: inherit; font-size: 15px;
  font-weight: 700; cursor: pointer;
}
.nm-btn:hover:not(:disabled) { filter: brightness(1.08); }
.nm-btn:disabled { opacity: .6; cursor: not-allowed; }
.nm-btn.in { background: linear-gradient(180deg, #d2ff7a, #7fd63a); color: #10230a; }
.nm-btn.out { background: linear-gradient(180deg, #ff9a9a, #ef4a4a); color: #2a0808; }
.nm-btn.ghost { background: rgba(255,255,255,.08); color: #dce8f5; border: 1px solid rgba(255,255,255,.15); }
.nm-status {
  margin: 18px 0 0; padding: 12px 14px; border-radius: 14px; border: 1px solid;
  font-size: 14px; font-weight: 600; text-align: center; white-space: pre-wrap; overflow-wrap: anywhere;
}
.nm-status.ok { color: var(--nm-lime); background: rgba(182,255,77,.08); }
.nm-status.error { color: #ffa3a3; background: rgba(255,93,93,.1); }
.nm-status.info { color: #8fd2ff; background: rgba(94,200,255,.08); }
.nm-note { margin: 0; text-align: center; font-size: 13px; color: var(--nm-muted); }
.nm-footer { margin: 22px 0 0; text-align: center; font-size: 13px; color: var(--nm-muted); }
.nm-cam-backdrop {
  position: fixed; inset: 0; z-index: 50; display: grid; place-items: center;
  padding: 16px; background: rgba(4,10,18,.92);
}
.nm-cam { width: min(100%, 560px, 90vh); display: flex; flex-direction: column; gap: 14px; }
.nm-cam-title { margin: 0; text-align: center; font-size: 18px; color: #c3d3e6; }
.nm-cam-frame {
  width: 100%; border-radius: 22px; overflow: hidden; background: #0a1829;
  border: 1px solid rgba(110,190,255,.3); display: grid; place-items: center;
}
.nm-cam-frame video { width: 100%; height: 100%; object-fit: cover; display: block; }
.nm-cam-frame video.mirror { transform: scaleX(-1); }
.nm-cam-error { padding: 20px; text-align: center; color: #ffa3a3; font-size: 14px; }
.nm-cam-actions { display: flex; gap: 10px; }
.nm-cam-actions .nm-btn { flex: 1; }
.nm-shell :focus-visible { outline: 2px solid var(--nm-accent); outline-offset: 2px; }
.nm-field input:focus-visible { outline: none; }
@media (max-height: 700px) {
  .nm-shell { align-items: flex-start; overflow-y: auto; }
  .nm-card { margin: auto; }
}
`