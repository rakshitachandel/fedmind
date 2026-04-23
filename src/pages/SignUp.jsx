import { motion } from 'framer-motion';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { Brain, UserPlus } from 'lucide-react';
import { useAuthStore } from '../stores/useAuth';

export default function SignUpPage() {
  const navigate = useNavigate();
  const signUp = useAuthStore((s) => s.signUp);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confPass, setConfPass] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!name || !email || !password || !confPass) {
      setError('Please fill all fields.');
      return;
    }
    if (password !== confPass) {
      setError('Passwords do not match.');
      return;
    }
    try {
      setLoading(true);
      await signUp({ name, email, password });
      navigate('/survey');
    } catch (err) {
      setError(err.message || 'Signup failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative flex min-h-screen w-full items-center justify-center overflow-hidden bg-linear-to-br from-teal-500 via-cyan-500 to-indigo-600 px-4 py-10">
      {}
      <div className="pointer-events-none absolute -top-32 -left-32 h-80 w-80 rounded-full bg-white/10 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-32 -right-32 h-96 w-96 rounded-full bg-indigo-400/20 blur-3xl" />

      <motion.div
        initial={{ opacity: 0, y: 32 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 18, duration: 0.6 }}
        className="relative w-full max-w-md"
      >
        {}
        <div className="mb-8 flex flex-col items-center gap-3 text-white">
          <div className="flex items-center gap-3">
            <Brain className="h-9 w-9 animate-pulse text-white" />
            <span className="text-3xl font-black leading-none">FedMind</span>
          </div>
          <p className="text-sm text-white/70">Private wellbeing assistant</p>
        </div>

        {}
        <div className="rounded-[28px] border border-white/20 bg-white/15 p-8 shadow-2xl backdrop-blur-xl">
          <h2 className="text-2xl font-bold text-white">Create account</h2>
          <p className="mt-1 text-sm text-white/70">Start with a private account for reports and chat.</p>

          <form onSubmit={handleSubmit} className="mt-6 flex flex-col gap-4">
            <input
              className="w-full rounded-2xl border border-white/20 bg-white/10 px-4 py-3 text-white outline-none placeholder:text-white/50 focus:border-white/50 focus:bg-white/20 transition"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Full name"
              autoComplete="name"
            />
            <input
              type="email"
              className="w-full rounded-2xl border border-white/20 bg-white/10 px-4 py-3 text-white outline-none placeholder:text-white/50 focus:border-white/50 focus:bg-white/20 transition"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email"
              autoComplete="email"
            />
            <input
              type="password"
              className="w-full rounded-2xl border border-white/20 bg-white/10 px-4 py-3 text-white outline-none placeholder:text-white/50 focus:border-white/50 focus:bg-white/20 transition"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password"
              autoComplete="new-password"
            />
            <input
              type="password"
              className="w-full rounded-2xl border border-white/20 bg-white/10 px-4 py-3 text-white outline-none placeholder:text-white/50 focus:border-white/50 focus:bg-white/20 transition"
              value={confPass}
              onChange={(e) => setConfPass(e.target.value)}
              placeholder="Confirm password"
              autoComplete="new-password"
            />
            {error && (
              <p className="rounded-2xl border border-red-200/30 bg-red-500/20 px-4 py-2 text-sm text-red-100">
                {error}
              </p>
            )}
            <button
              disabled={loading}
              className="mt-1 inline-flex items-center justify-center gap-2 rounded-2xl bg-white px-4 py-3 font-semibold text-indigo-700 shadow-lg transition hover:scale-[1.02] disabled:opacity-60"
            >
              <UserPlus className="h-4 w-4" />
              {loading ? 'Creating account…' : 'Create account'}
            </button>
          </form>

          <p className="mt-6 text-center text-sm text-white/60">
            Already have an account?{' '}
            <button
              onClick={() => navigate('/signIn')}
              className="font-semibold text-white underline-offset-2 hover:underline"
            >
              Sign in
            </button>
          </p>
        </div>
      </motion.div>
    </div>
  );
}
