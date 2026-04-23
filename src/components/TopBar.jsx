import { Outlet, useLocation, useNavigate } from 'react-router';
import { motion } from 'framer-motion';
import { Brain, Home, MessageCircle, ScanFace, LogOut, FileText } from 'lucide-react';
import { useAuthStore } from '../stores/useAuth';

const navItems = [
  { label: 'Dashboard', to: '/dashboard', icon: Home },
  { label: 'Survey',    to: '/survey',    icon: FileText },
  { label: 'Emotion',   to: '/emotion-detection', icon: ScanFace },
  { label: 'Chats',     to: '/chats',     icon: MessageCircle },
];

export default function TopBar() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, signOut } = useAuthStore((s) => s);

  return (
    <>
      {}
      <div className="fixed inset-0 -z-10 bg-linear-to-br from-teal-500 via-cyan-500 to-indigo-600" />

      {}
      <div className="sticky top-0 z-50 h-14 w-full backdrop-blur-md"
           style={{ background: 'rgba(15,30,80,0.25)', borderBottom: '1px solid rgba(255,255,255,0.15)' }}>
        <div className="mx-auto flex h-full w-full max-w-7xl items-center justify-between gap-4 px-4">

          {}
          <motion.button
            initial={{ x: -80, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            transition={{ type: 'spring', stiffness: 22, duration: 0.5 }}
            onClick={() => navigate('/dashboard')}
            className="flex items-center gap-3 text-white"
          >
            <Brain className="h-8 w-8 animate-pulse text-white" />
            <div className="text-left">
              <div className="text-xl font-black leading-none">FedMind</div>
              <div className="text-[11px] text-white/65">Private wellbeing assistant</div>
            </div>
          </motion.button>

          {}
          <div className="hidden flex-1 items-center justify-center gap-2 md:flex">
            {navItems.map(({ label, to, icon: Icon }) => {
              const active = location.pathname.startsWith(to);
              return (
                <button
                  key={label}
                  onClick={() => navigate(to)}
                  className={`inline-flex items-center gap-2 rounded-2xl border px-4 py-2 text-sm font-semibold transition ${
                    active
                      ? 'border-white bg-white text-indigo-700 shadow-lg'
                      : 'border-white/20 bg-white/10 text-white hover:bg-white/20'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {label}
                </button>
              );
            })}
          </div>

          {}
          <div className="flex items-center gap-3">
            {user && (
              <div className="hidden rounded-2xl border border-white/15 bg-white/10 px-4 py-2 text-sm font-medium text-white lg:block">
                {user.name || user.email}
              </div>
            )}
            <button
              onClick={async () => { await signOut(); navigate('/signIn'); }}
              className="inline-flex items-center gap-2 rounded-2xl bg-white px-4 py-2 text-sm font-bold text-indigo-700 shadow-lg transition hover:scale-[1.02]"
            >
              <LogOut className="h-4 w-4" />
              Sign out
            </button>
          </div>
        </div>
      </div>

      {/* page content – height locked to remaining viewport; child pages can safely use 100vh in calcs */}
      <div
        className="relative z-10 overflow-y-auto px-4 pt-6"
        style={{ height: 'calc(100vh - 56px)', paddingBottom: '2rem' }}
      >
        <Outlet />
      </div>
    </>
  );
}
