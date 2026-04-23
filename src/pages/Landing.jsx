import { motion } from 'framer-motion';
import { Link } from 'react-router';
import FloatingIcon from '../components/FloatingIcon';

export default function LandingPage() {
  return (
    <div className="relative flex min-h-screen w-full items-center justify-center overflow-hidden bg-linear-to-br from-teal-500 via-cyan-500 to-indigo-600 px-6 text-white">
      <FloatingIcon />
      <motion.div
        initial={{ opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        className="max-w-4xl rounded-4xl border border-white/15 bg-white/10 p-8 text-center shadow-2xl backdrop-blur-xl md:p-12"
      >
        <div className="mx-auto mb-5 inline-flex rounded-2xl border border-white/15 bg-white/10 px-4 py-2 text-sm font-semibold uppercase tracking-[0.3em] text-white/80">
          Privacy-first wellbeing support
        </div>
        <h1 className="text-5xl font-black tracking-tight md:text-6xl">FedMind</h1>
        <p className="mt-4 text-lg text-white/80 md:text-xl">
          PHQ-9 surveys, local face emotion detection, Ollama-powered conversations, and federated learning — all in one private app.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-4">
          <Link to="/signIn" className="rounded-2xl bg-white px-6 py-3 font-semibold text-indigo-700 shadow-lg transition hover:scale-[1.02]">
            Get Started
          </Link>
          <Link to="/signUp" className="rounded-2xl bg-white/15 px-6 py-3 font-semibold text-white transition hover:bg-white/20">
            Create account
          </Link>
        </div>
      </motion.div>
    </div>
  );
}
