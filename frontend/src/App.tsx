import { useEffect, useLayoutEffect, useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import { App as CapApp } from '@capacitor/app';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ToastProvider } from './components/ui/Toast';
import { api } from './api/client';
import AppShell from './components/layout/AppShell';
import Home from './pages/Home';
import Calendar from './pages/Calendar';
import Cycles from './pages/Cycles';
import Echoes from './pages/Echoes';
import Notes from './pages/Notes';
import Journal from './pages/Journal';
import Settings from './pages/Settings';
import Onboarding from './pages/Onboarding';
import Info from './pages/Info';
import Login from './pages/Login';
import Verify from './pages/Verify';
import Welcome from './pages/Welcome';
import Invite from './pages/Invite';
import Evidence from './pages/Evidence';
import Help from './pages/Help';
import ConsentLocked from './components/space/ConsentLocked';

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="min-h-screen bg-warm-50 flex items-center justify-center"><span className="text-warm-400">...</span></div>;
  if (!user) return <Navigate to="/login" replace />;
  return children;
}

/** Sends first-run users through onboarding before the app. */
function OnboardingGate({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  // A paused (locked) partner can't read cycles: AppShell shows the pause
  // screen, there is nothing to decide here.
  const locked = !!user?.locked;
  const [hasCycles, setHasCycles] = useState<boolean | null>(null);
  useEffect(() => {
    if (locked) return;
    api.cycles.list()
      .then((cycles) => setHasCycles(cycles.length > 0))
      .catch(() => setHasCycles(true)); // never trap the user on a transient error
  }, [locked]);
  if (locked) return children;
  if (hasCycles === null) return <div className="min-h-screen bg-warm-50" />;
  // First run: no role chosen yet (« c'est mon cycle » / « partenaire »), or
  // onboarding not finished and no cycle yet. Finishing onboarding flips
  // transparency_status off "not_yet" (kept as the « onboarded » marker), so
  // it never loops back here — even without a period date.
  if (!user?.role || (user.transparency_status === 'not_yet' && !hasCycles)) {
    return <Navigate to="/onboarding" replace />;
  }
  return children;
}

/** Full-screen pages outside AppShell still honour the consent pause. */
function UnlockedRoute({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  if (user?.locked) return <ConsentLocked />;
  return children;
}

/** Pages that only exist for the menstruating person (check-in help). */
function HerRoute({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  if (user?.role !== 'menstruating') return <Navigate to="/" replace />;
  return children;
}

function PublicRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (user) return <Navigate to="/" replace />;
  return children;
}

function DeepLinkHandler() {
  const navigate = useNavigate();
  useEffect(() => {
    const handle = CapApp.addListener('appUrlOpen', ({ url }) => {
      try {
        const parsed = new URL(url);
        if (parsed.pathname === '/verify') {
          navigate(`/verify${parsed.search}`, { replace: true });
        } else if (parsed.pathname.startsWith('/invite/')) {
          navigate(parsed.pathname, { replace: true });
        }
      } catch {
        // ignore malformed URLs
      }
    });
    return () => {
      handle.then((h) => h.remove());
    };
  }, [navigate]);
  return null;
}

/** A new page opens at its top; going back keeps the browser's own position. */
function ScrollToTop() {
  const { pathname } = useLocation();
  const back = useNavigationType() === 'POP';
  useLayoutEffect(() => {
    if (!back) window.scrollTo(0, 0);
  }, [pathname, back]);
  return null;
}

function AppRoutes() {
  return (
    <>
      <DeepLinkHandler />
      <ScrollToTop />
      <Routes>
        <Route path="/login" element={<PublicRoute><Login /></PublicRoute>} />
        <Route path="/verify" element={<Verify />} />
        <Route path="/welcome" element={<Welcome />} />
        <Route path="/invite/:token" element={<Invite />} />
        <Route path="/onboarding" element={<ProtectedRoute><Onboarding /></ProtectedRoute>} />
        <Route path="/journal" element={<ProtectedRoute><UnlockedRoute><Journal /></UnlockedRoute></ProtectedRoute>} />
        <Route element={<ProtectedRoute><OnboardingGate><AppShell /></OnboardingGate></ProtectedRoute>}>
          <Route path="/" element={<Home />} />
          <Route path="/calendar" element={<Calendar />} />
          <Route path="/cycles" element={<Cycles />} />
          <Route path="/echoes" element={<Echoes />} />
          <Route path="/notes/:who" element={<Notes />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/info" element={<Info />} />
          <Route path="/choix" element={<Evidence />} />
          <Route path="/aide" element={<HerRoute><Help /></HerRoute>} />
        </Route>
      </Routes>
    </>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider>
          <AppRoutes />
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
