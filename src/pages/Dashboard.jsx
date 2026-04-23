import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { motion } from 'framer-motion';
import {
  Brain, FileText, MessageCircle, ScanFace, Shield,
  TrendingUp, Clock, ChevronRight, Zap, BarChart2,
} from 'lucide-react';
import FloatingIcon from '../components/FloatingIcon';
import { getDashboardSummary, getPhqHistory, getEmotionHistory } from '../client/api';
import { formatPercent, getDominantEmotion, getPhqSeverity } from '../utils/mentalHealth';
import { useAuthStore } from '../stores/useAuth';



const EMOTION_COLORS = {
  happy:    '#34d399',
  neutral:  '#94a3b8',
  sad:      '#60a5fa',
  angry:    '#f87171',
  fear:     '#c084fc',
  disgust:  '#fb923c',
  surprise: '#fbbf24',
};

const SEVERITY_BG = {
  Minimal:             'bg-emerald-400/25 text-emerald-200',
  Mild:                'bg-yellow-400/25 text-yellow-200',
  Moderate:            'bg-orange-400/25 text-orange-200',
  'Moderately Severe': 'bg-red-400/25 text-red-200',
  Severe:              'bg-red-600/30 text-red-100',
};

function fmtShort(d) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
function fmtFull(d) {
  if (!d) return '—';
  return new Date(d).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}


function StatCard({ title, value, sub, icon: Icon, onClick, glowColor }) {
  return (
    <motion.button
      whileHover={{ scale: 1.025, y: -2 }}
      whileTap={{ scale: 0.975 }}
      onClick={onClick}
      className="group relative flex w-full flex-col overflow-hidden rounded-2xl p-5 text-left text-white shadow-xl"
      style={{ background: 'rgba(255,255,255,0.18)', border: '1px solid rgba(255,255,255,0.28)' }}
    >
      {}
      <div className="absolute inset-x-0 top-0 h-1 rounded-t-2xl"
           style={{ background: glowColor }} />

      <div className="flex items-center justify-between">
        <span className="text-[11px] font-extrabold uppercase tracking-widest text-white/70">{title}</span>
        <Icon className="h-5 w-5 text-white/70" />
      </div>

      <div className="mt-5 text-3xl font-black leading-tight capitalize text-white">
        {value || '—'}
      </div>

      <div className="mt-2 flex-1 text-sm font-medium text-white/80">{sub}</div>

      <ChevronRight className="mt-4 h-4 w-4 self-end text-white/40 transition group-hover:translate-x-1 group-hover:text-white" />
    </motion.button>
  );
}


function EmotionBars({ scores }) {
  const entries = Object.entries(scores || {});
  if (!entries.length)
    return <p className="text-sm font-medium text-white/70">No emotion data yet.</p>;

  const max = Math.max(...entries.map(([, v]) => Number(v)), 1);

  return (
    <div className="space-y-3">
      {[...entries].sort(([, a], [, b]) => Number(b) - Number(a)).map(([emotion, raw]) => {
        const value = Number(raw);
        const pct = (value / max) * 100;
        const color = EMOTION_COLORS[emotion] || '#fff';
        return (
          <div key={emotion}>
            <div className="mb-1.5 flex items-center justify-between text-sm">
              <span className="font-semibold capitalize text-white">{emotion}</span>
              <span className="font-bold text-white">{formatPercent(value)}</span>
            </div>
            <div className="h-2.5 overflow-hidden rounded-full" style={{ background: 'rgba(255,255,255,0.15)' }}>
              <motion.div
                initial={{ width: 0 }}
                animate={{ width: `${pct}%` }}
                transition={{ duration: 0.6, ease: 'easeOut' }}
                className="h-full rounded-full"
                style={{ background: color }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}


function PhqSparkline({ items }) {
  if (!items.length)
    return <p className="text-sm font-medium text-white/70">No survey history yet.</p>;

  const W = 300, H = 80;
  const max = Math.max(...items.map(i => i.score), 5);

  const points = items.map((item, idx) => {
    const x = items.length === 1 ? W / 2 : (idx / (items.length - 1)) * W;
    const y = H - 8 - (item.score / max) * (H - 16);
    return { x, y, item };
  });
  const polyPts = points.map(p => `${p.x},${p.y}`).join(' ');

  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" style={{ height: 80 }}>
        <defs>
          <linearGradient id="spkGrad" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="white" stopOpacity="0.25" />
            <stop offset="100%" stopColor="white" stopOpacity="0" />
          </linearGradient>
        </defs>
        {}
        <polygon
          points={`0,${H} ${polyPts} ${W},${H}`}
          fill="url(#spkGrad)"
        />
        <polyline
          points={polyPts}
          fill="none"
          stroke="white"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {points.map(({ x, y }, idx) => (
          <circle key={idx} cx={x} cy={y} r="3" fill="white" />
        ))}
      </svg>
      <div className="mt-1 flex justify-between text-xs font-medium text-white/60">
        <span>{fmtShort(items[0]?.created_at)}</span>
        <span>{fmtShort(items[items.length - 1]?.created_at)}</span>
      </div>
    </div>
  );
}


function HistoryRow({ left, center, right, badge, badgeColor }) {
  return (
    <div className="flex items-center gap-3 rounded-xl px-4 py-3"
         style={{ background: 'rgba(255,255,255,0.10)' }}>
      <div className="shrink-0 text-xl font-black text-white">{left}</div>
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-semibold text-white">{center}</div>
        <div className="truncate text-xs text-white/60">{right}</div>
      </div>
      <span className={`shrink-0 rounded-lg px-2.5 py-1 text-xs font-bold ${badgeColor}`}>
        {badge}
      </span>
    </div>
  );
}



const QUICK_ACTIONS = [
  { label: 'PHQ-9 Survey',      icon: FileText,       to: '/survey',            primary: true  },
  { label: 'Emotion Scan',      icon: ScanFace,       to: '/emotion-detection', primary: false },
  { label: 'Chatbot',           icon: MessageCircle,  to: '/chats',             primary: false },
  { label: 'Latest Report',     icon: TrendingUp,     to: '/result',            primary: false },
];

export default function Dashboard() {
  const navigate = useNavigate();
  const user     = useAuthStore((s) => s.user);

  const [summary,        setSummary]        = useState(null);
  const [phqHistory,     setPhqHistory]     = useState([]);
  const [emotionHistory, setEmotionHistory] = useState([]);
  const [loading,        setLoading]        = useState(true);
  const [error,          setError]          = useState('');

  useEffect(() => {
    (async () => {
      try {
        const [dash, phq, emo] = await Promise.all([
          getDashboardSummary(),
          getPhqHistory(15).catch(() => ({ items: [] })),
          getEmotionHistory(10).catch(() => ({ items: [] })),
        ]);
        setSummary(dash);
        setPhqHistory(phq.items || []);
        setEmotionHistory(emo.items || []);
      } catch (err) {
        setError(err.message || 'Failed to load dashboard');
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const phqScore        = Number(summary?.phq?.score ?? localStorage.getItem('fedmind_phq9_score') ?? 0);
  const severity        = summary?.phq?.severity || getPhqSeverity(phqScore).level;
  const emotionScores   = summary?.emotion?.scores
    || JSON.parse(localStorage.getItem('fedmind_last_emotion') || '{}')?.scores
    || {};
  const dominantEmotion = summary?.emotion?.dominant_emotion || getDominantEmotion(emotionScores).emotion;
  const supportLabel    = summary?.emotion?.support_label || summary?.phq?.support_label || 'low';

  const statCards = [
    {
      title: 'PHQ-9',
      value: severity,
      sub: `Score ${phqScore} · ${summary?.phq?.created_at ? fmtFull(summary.phq.created_at) : 'No survey yet'}`,
      icon: FileText,
      glowColor: '#818cf8',
      onClick: () => navigate('/survey'),
    },
    {
      title: 'Emotion',
      value: dominantEmotion,
      sub: `Support level: ${supportLabel}`,
      icon: ScanFace,
      glowColor: EMOTION_COLORS[dominantEmotion] || '#38bdf8',
      onClick: () => navigate('/emotion-detection'),
    },
    {
      title: 'Chats',
      value: String(summary?.chat_count ?? 0),
      sub: `${summary?.message_count ?? 0} messages`,
      icon: MessageCircle,
      glowColor: '#34d399',
      onClick: () => navigate('/chats'),
    },
    {
      title: 'Privacy',
      value: 'Federated',
      sub: 'Local inference · private weights',
      icon: Shield,
      glowColor: '#fbbf24',
      onClick: () => {},
    },
  ];

  const supBadge = (lbl) =>
    lbl === 'high'   ? 'bg-red-400/30 text-red-100'
    : lbl === 'medium' ? 'bg-yellow-400/30 text-yellow-100'
    :                    'bg-emerald-400/30 text-emerald-100';

  return (
    <div className="relative mx-auto w-full max-w-7xl px-4 pb-14 text-white">
      <FloatingIcon />

      {}
      <motion.div
        initial={{ opacity: 0, y: -14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45 }}
        className="mb-5 rounded-2xl p-6"
        style={{ background: 'rgba(255,255,255,0.18)', border: '1px solid rgba(255,255,255,0.28)' }}
      >
        <h1 className="text-4xl font-black text-white">
          {user?.name ? `Hey, ${user.name.split(' ')[0]} 👋` : 'Dashboard'}
        </h1>
        <p className="mt-1 text-base font-medium text-white/75">
          Your wellbeing snapshot — surveys, emotions, and chats in one place.
        </p>
      </motion.div>

      {error && (
        <div className="mb-5 rounded-xl px-4 py-3 text-sm font-semibold text-white"
             style={{ background: 'rgba(239,68,68,0.25)', border: '1px solid rgba(239,68,68,0.4)' }}>
          {error}
        </div>
      )}

      {}
      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.08 }}
        className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4"
      >
        {QUICK_ACTIONS.map(({ label, icon: Icon, to, primary }) => (
          <button
            key={to}
            onClick={() => navigate(to)}
            className={`flex items-center justify-center gap-2 rounded-2xl px-4 py-3 text-sm font-bold transition hover:scale-[1.03] active:scale-95 ${
              primary
                ? 'bg-white text-indigo-700 shadow-lg'
                : 'text-white'
            }`}
            style={!primary ? { background: 'rgba(255,255,255,0.18)', border: '1px solid rgba(255,255,255,0.28)' } : {}}
          >
            <Icon className="h-4 w-4 shrink-0" />
            {label}
          </button>
        ))}
      </motion.div>

      {}
      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {statCards.map((card, i) => (
          <motion.div
            key={card.title}
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.12 + i * 0.07 }}
            className="flex"   
          >
            <StatCard {...card} />
          </motion.div>
        ))}
      </div>

      {}
      <div className="mb-6 grid gap-5 lg:grid-cols-2">

        {}
        <motion.div
          initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.38 }}
          className="rounded-2xl p-6"
          style={{ background: 'rgba(255,255,255,0.18)', border: '1px solid rgba(255,255,255,0.28)' }}
        >
          <div className="mb-5 flex items-center gap-2">
            <BarChart2 className="h-5 w-5 text-white" />
            <h2 className="text-lg font-bold text-white">Latest emotion snapshot</h2>
            {summary?.emotion?.created_at && (
              <span className="ml-auto text-xs font-medium text-white/60">
                {fmtFull(summary.emotion.created_at)}
              </span>
            )}
          </div>
          {loading
            ? <div className="space-y-3">{[1,2,3,4].map(i => <div key={i} className="h-7 animate-pulse rounded-xl" style={{ background:'rgba(255,255,255,0.12)' }} />)}</div>
            : <EmotionBars scores={emotionScores} />
          }
        </motion.div>

        {}
        <motion.div
          initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.44 }}
          className="rounded-2xl p-6"
          style={{ background: 'rgba(255,255,255,0.18)', border: '1px solid rgba(255,255,255,0.28)' }}
        >
          <div className="mb-5 flex items-center gap-2">
            <TrendingUp className="h-5 w-5 text-white" />
            <h2 className="text-lg font-bold text-white">PHQ-9 trend</h2>
            <span className="ml-auto text-xs font-medium text-white/60">
              {phqHistory.length} session{phqHistory.length !== 1 ? 's' : ''}
            </span>
          </div>
          {loading
            ? <div className="h-20 animate-pulse rounded-xl" style={{ background:'rgba(255,255,255,0.12)' }} />
            : <PhqSparkline items={phqHistory} />
          }

          {}
          <div className="mt-5 grid grid-cols-5 gap-1.5 text-center text-[11px]">
            {[
              ['0–4',   'Minimal',    'text-emerald-200'],
              ['5–9',   'Mild',       'text-yellow-200'],
              ['10–14', 'Moderate',   'text-orange-200'],
              ['15–19', 'Mod.Sev',    'text-red-200'],
              ['20–27', 'Severe',     'text-red-100'],
            ].map(([range, label, cls]) => (
              <div key={range} className="rounded-lg py-1.5" style={{ background:'rgba(255,255,255,0.10)' }}>
                <div className={`font-bold ${cls}`}>{label}</div>
                <div className="mt-0.5 text-white/50">{range}</div>
              </div>
            ))}
          </div>
        </motion.div>
      </div>

      {}
      <div className="grid gap-5 lg:grid-cols-2">

        {}
        <motion.div
          initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.5 }}
          className="rounded-2xl p-6"
          style={{ background: 'rgba(255,255,255,0.18)', border: '1px solid rgba(255,255,255,0.28)' }}
        >
          <div className="mb-4 flex items-center gap-2">
            <Clock className="h-5 w-5 text-white" />
            <h2 className="text-lg font-bold text-white">Survey history</h2>
          </div>

          {loading ? (
            <div className="space-y-2">
              {[1,2,3].map(i => <div key={i} className="h-14 animate-pulse rounded-xl" style={{ background:'rgba(255,255,255,0.12)' }} />)}
            </div>
          ) : phqHistory.length === 0 ? (
            <p className="text-sm font-medium text-white/70">No surveys submitted yet.</p>
          ) : (
            <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
              {[...phqHistory].reverse().map((r) => (
                <HistoryRow
                  key={r.id}
                  left={r.score}
                  center={r.severity}
                  right={fmtFull(r.created_at)}
                  badge={r.support_label}
                  badgeColor={supBadge(r.support_label)}
                />
              ))}
            </div>
          )}
        </motion.div>

        {}
        <motion.div
          initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.56 }}
          className="rounded-2xl p-6"
          style={{ background: 'rgba(255,255,255,0.18)', border: '1px solid rgba(255,255,255,0.28)' }}
        >
          <div className="mb-4 flex items-center gap-2">
            <Brain className="h-5 w-5 text-white" />
            <h2 className="text-lg font-bold text-white">Emotion history</h2>
          </div>

          {loading ? (
            <div className="space-y-2">
              {[1,2,3].map(i => <div key={i} className="h-14 animate-pulse rounded-xl" style={{ background:'rgba(255,255,255,0.12)' }} />)}
            </div>
          ) : emotionHistory.length === 0 ? (
            <p className="text-sm font-medium text-white/70">No emotion scans yet.</p>
          ) : (
            <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
              {[...emotionHistory].reverse().map((r) => {
                const color = EMOTION_COLORS[r.dominant_emotion] || '#fff';
                return (
                  <div
                    key={r.id}
                    className="flex items-center gap-3 rounded-xl px-4 py-3"
                    style={{ background: 'rgba(255,255,255,0.10)' }}
                  >
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-lg"
                         style={{ background: `${color}22`, border: `1px solid ${color}55` }}>
                      <div className="h-3 w-3 rounded-full" style={{ background: color }} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-bold capitalize text-white">
                        {r.dominant_emotion || 'unknown'}
                      </div>
                      <div className="truncate text-xs text-white/60">{fmtFull(r.created_at)}</div>
                    </div>
                    <span className={`shrink-0 rounded-lg px-2.5 py-1 text-xs font-bold ${supBadge(r.support_label)}`}>
                      {r.support_label}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </motion.div>
      </div>

      {}
      <motion.p
        initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.65 }}
        className="mt-6 rounded-2xl px-5 py-4 text-sm font-medium text-white/70"
        style={{ background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.15)' }}
      >
        🔒 Emotion inference runs entirely in your browser. Only last-layer weight deltas are synced — your raw data never leaves your device.
      </motion.p>
    </div>
  );
}
