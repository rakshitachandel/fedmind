import { AnimatePresence, motion } from 'framer-motion';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { FileText, ChevronRight, CheckCircle2 } from 'lucide-react';
import { useServayStore } from '../stores/useServayStore';
import { submitPhqReport } from '../client/api';
import { deriveSupportLabel, getPhqSeverity } from '../utils/mentalHealth';


function getClientId() {
  const key = 'fedmind_client_id';
  let id = localStorage.getItem(key);
  if (!id) { id = `client_${crypto.randomUUID()}`; localStorage.setItem(key, id); }
  return id;
}


export default function SurveyPage() {
  const { questions, options, answers, setAnswer, currentIndex, nextQuestion, reset } =
    useServayStore((s) => s);
  const navigate  = useNavigate();
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr]               = useState('');

  const totalQ     = questions.length;
  const answered   = answers.filter((a) => a !== -1).length;

  const progress   = ((currentIndex) / totalQ) * 100;
  const isLast     = currentIndex === totalQ - 1;
  const selected   = answers[currentIndex];

  const handleOptionSelect = (idx) => setAnswer(currentIndex, idx);

  const handleNext = async () => {
    if (selected === -1) { setErr('Please pick an answer before continuing.'); return; }
    setErr('');

    if (!isLast) { nextQuestion(); return; }

    
    setSubmitting(true);
    const score        = answers.reduce((acc, a) => acc + (a === -1 ? 0 : a), 0);
    const severity     = getPhqSeverity(score);
    const lastEmotion  = JSON.parse(localStorage.getItem('fedmind_last_emotion') || 'null');
    const supportLabel = deriveSupportLabel(score, lastEmotion?.dominantEmotion);

    const report = { score, severity: severity.level, supportLabel, answers, createdAt: new Date().toISOString() };
    localStorage.setItem('fedmind_phq9_score', String(score));
    localStorage.setItem('fedmind_phq9_level', severity.level);
    localStorage.setItem('fedmind_phq9_report', JSON.stringify(report));

    try {
      await submitPhqReport({ client_id: getClientId(), score, level: severity.level, answers, support_label: supportLabel });
    } catch (e) {
      console.warn('PHQ sync failed:', e.message);
    }

    reset();
    setSubmitting(false);
    navigate('/emotion-detection');
  };

  
  const card = { background: 'rgba(255,255,255,0.18)', border: '1px solid rgba(255,255,255,0.28)' };
  const dimCard = { background: 'rgba(255,255,255,0.10)', border: '1px solid rgba(255,255,255,0.18)' };

  return (
    <div className="mx-auto w-full max-w-2xl pb-16 text-white">

      {}
      <motion.div
        initial={{ opacity: 0, y: -14 }}
        animate={{ opacity: 1, y: 0 }}
        className="mb-6 rounded-2xl p-6"
        style={card}
      >
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/20">
            <FileText className="h-5 w-5 text-white" />
          </div>
          <div>
            <h1 className="text-2xl font-black text-white">PHQ-9 Survey</h1>
            <p className="text-sm font-medium text-white/70">
              Answer honestly — over the <span className="font-bold text-white">last 2 weeks</span>.
            </p>
          </div>
          <span className="ml-auto rounded-xl px-3 py-1.5 text-sm font-bold text-white"
                style={dimCard}>
            {currentIndex + 1} / {totalQ}
          </span>
        </div>

        {}
        <div className="mt-5">
          <div className="h-2 overflow-hidden rounded-full" style={{ background: 'rgba(255,255,255,0.15)' }}>
            <motion.div
              className="h-full rounded-full bg-white"
              initial={false}
              animate={{ width: `${progress}%` }}
              transition={{ duration: 0.4, ease: 'easeOut' }}
            />
          </div>
          <div className="mt-2 text-xs font-medium text-white/60">
            {answered} of {totalQ} answered
          </div>
        </div>
      </motion.div>

      {}
      <AnimatePresence mode="wait">
        <motion.div
          key={currentIndex}
          initial={{ opacity: 0, x: 40 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -40 }}
          transition={{ duration: 0.3, ease: 'easeInOut' }}
          className="rounded-2xl p-7"
          style={card}
        >
          {}
          <div className="mb-6">
            <span className="mb-3 inline-block rounded-xl px-3 py-1 text-xs font-extrabold uppercase tracking-widest text-white"
                  style={dimCard}>
              Question {currentIndex + 1}
            </span>
            <h2 className="text-xl font-bold leading-snug text-white">
              {questions[currentIndex]}
            </h2>
          </div>

          {}
          <div className="space-y-3">
            {options.map((option, idx) => {
              const isSelected = idx === selected;
              return (
                <motion.button
                  key={option}
                  whileHover={{ scale: 1.015 }}
                  whileTap={{ scale: 0.985 }}
                  onClick={() => handleOptionSelect(idx)}
                  className={`group flex w-full items-center gap-4 rounded-2xl px-5 py-4 text-left transition ${
                    isSelected
                      ? 'bg-white text-indigo-700 shadow-lg'
                      : 'text-white hover:bg-white/20'
                  }`}
                  style={isSelected ? {} : dimCard}
                >
                  {}
                  <div className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 transition ${
                    isSelected
                      ? 'border-indigo-500 bg-indigo-500'
                      : 'border-white/40 group-hover:border-white'
                  }`}>
                    {isSelected && <div className="h-2.5 w-2.5 rounded-full bg-white" />}
                  </div>

                  <span className={`flex-1 text-base font-semibold ${isSelected ? 'text-indigo-700' : 'text-white'}`}>
                    {option}
                  </span>
                </motion.button>
              );
            })}
          </div>

          {}
          {err && (
            <p className="mt-4 rounded-xl px-4 py-2.5 text-sm font-semibold text-white"
               style={{ background: 'rgba(239,68,68,0.25)', border: '1px solid rgba(239,68,68,0.4)' }}>
              {err}
            </p>
          )}

          {}
          <div className="mt-7 flex items-center justify-between">
            {}
            <div className="flex gap-1.5">
              {questions.map((_, i) => (
                <div
                  key={i}
                  className={`h-2 rounded-full transition-all ${
                    i === currentIndex  ? 'w-6 bg-white'
                    : answers[i] !== -1 ? 'w-2 bg-white/70'
                    :                     'w-2 bg-white/25'
                  }`}
                />
              ))}
            </div>

            <motion.button
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.97 }}
              onClick={handleNext}
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-2xl bg-white px-6 py-3 font-bold text-indigo-700 shadow-lg transition disabled:opacity-60"
            >
              {submitting ? (
                'Submitting…'
              ) : isLast ? (
                <>
                  <CheckCircle2 className="h-4 w-4" />
                  Finish & continue
                </>
              ) : (
                <>
                  Next
                  <ChevronRight className="h-4 w-4" />
                </>
              )}
            </motion.button>
          </div>
        </motion.div>
      </AnimatePresence>

      {}
      <motion.p
        initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.4 }}
        className="mt-5 rounded-2xl px-5 py-3.5 text-sm font-medium text-white/65"
        style={{ background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.15)' }}
      >
        📋 The PHQ-9 is a validated 9-question depression screening tool. Scores range from 0–27.
        Your answers stay private and are only used to generate your personal wellbeing report.
      </motion.p>
    </div>
  );
}
