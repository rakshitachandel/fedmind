import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import {
  Download, HeartPulse, Brain, Activity, Sparkles,
  ShieldCheck, MessageCircle, ChevronRight, Loader2,
} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';
import { getLatestReport, streamSuggestions } from '../client/api';
import {
  formatPercent, getDominantEmotion,
  getPhqSeverity, normalizeEmotionPayload,
} from '../utils/mentalHealth';


const EMOTION_COLORS = {
  happy: '#34d399', neutral: '#94a3b8', sad: '#60a5fa',
  angry: '#f87171', fear: '#c084fc', disgust: '#fb923c', surprise: '#fbbf24',
};

const SEVERITY_CLS = {
  Minimal:             'bg-emerald-400/25 text-emerald-200',
  Mild:                'bg-yellow-400/25 text-yellow-200',
  Moderate:            'bg-orange-400/25 text-orange-200',
  'Moderately Severe': 'bg-red-400/25 text-red-200',
  Severe:              'bg-red-600/30 text-red-100',
};

const SUPPORT_CLS = {
  low:    'bg-emerald-400/25 text-emerald-200',
  medium: 'bg-yellow-400/25 text-yellow-200',
  high:   'bg-red-400/25 text-red-200',
};



export default function ResultPage() {
  const navigate = useNavigate();

  const [loading,     setLoading]     = useState(true);
  const [report,      setReport]      = useState(null);
  const [error,       setError]       = useState('');
  const [suggestion,  setSuggestion]  = useState('');
  const [suggesting,  setSuggesting]  = useState(false);
  const [suggestDone, setSuggestDone] = useState(false);
  const [exporting,   setExporting]   = useState(false);
  const suggestionRef = useRef(null);
  const printRef      = useRef(null);

  
  useEffect(() => {
    (async () => {
      try {
        const latest = await getLatestReport();
        setReport(latest.report || null);
      } catch (err) {
        setError(err.message || 'Failed to load report');
        setReport(JSON.parse(localStorage.getItem('fedmind_phq9_report') || 'null'));
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  
  const localSummary     = JSON.parse(localStorage.getItem('fedmind_analysis_summary') || 'null');
  const phqScore         = Number(report?.phq?.score ?? localStorage.getItem('fedmind_phq9_score') ?? 0);
  const severity         = report?.phq?.severity || getPhqSeverity(phqScore).level;
  const emotionScores    = normalizeEmotionPayload(localSummary?.scores || report?.emotion?.scores || {});
  const dominantEmotion  = localSummary?.dominantEmotion || report?.emotion?.dominant_emotion || getDominantEmotion(emotionScores).emotion;
  const supportLabel     = localSummary?.supportLabel || report?.combined?.support_label || report?.emotion?.support_label || report?.phq?.support_label || 'low';
  const bars             = useMemo(() => Object.entries(emotionScores).sort(([,a],[,b]) => b - a), [emotionScores]);

  
  useEffect(() => {
    if (loading || suggesting || suggestDone) return;
    setSuggesting(true);
    setSuggestion('');

    streamSuggestions(
      { phq_score: phqScore, severity, dominant_emotion: dominantEmotion, support_label: supportLabel },
      (chunk) => {
        setSuggestion((prev) => prev + chunk);
        suggestionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      },
      () => { setSuggesting(false); setSuggestDone(true); },
    ).catch((err) => {
      setSuggestion('⚠️ Could not generate suggestions. ' + (err.message || ''));
      setSuggesting(false);
      setSuggestDone(true);
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading]);

  
  const handleExportPdf = async () => {
    if (exporting || !printRef.current) return;
    setExporting(true);
    try {
      const el = printRef.current;
      // Temporarily show the hidden element
      el.style.display = 'block';
      await new Promise((r) => requestAnimationFrame(r)); // let it paint

      const canvas = await html2canvas(el, {
        scale: 2,
        useCORS: true,
        backgroundColor: '#1e1b4b', // indigo-950 to match theme
        logging: false,
      });

      el.style.display = 'none';

      const imgData = canvas.toDataURL('image/png');
      const pdf     = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const pdfW    = pdf.internal.pageSize.getWidth();
      const pdfH    = pdf.internal.pageSize.getHeight();
      const ratio   = canvas.width / canvas.height;
      const imgH    = pdfW / ratio;

      if (imgH <= pdfH) {
        pdf.addImage(imgData, 'PNG', 0, 0, pdfW, imgH);
      } else {
        // Multi-page: slice canvas into A4-tall segments
        let renderedH = 0;
        const pageH   = (pdfH / pdfW) * canvas.width;   // canvas px per page
        while (renderedH < canvas.height) {
          const sliceH = Math.min(pageH, canvas.height - renderedH);
          const pageCanvas = document.createElement('canvas');
          pageCanvas.width  = canvas.width;
          pageCanvas.height = sliceH;
          pageCanvas.getContext('2d').drawImage(canvas, 0, -renderedH);
          if (renderedH > 0) pdf.addPage();
          pdf.addImage(pageCanvas.toDataURL('image/png'), 'PNG', 0, 0, pdfW, (sliceH / canvas.width) * pdfW);
          renderedH += sliceH;
        }
      }

      pdf.save(`FedMind_Report_${new Date().toISOString().slice(0, 10)}.pdf`);
    } catch (e) {
      console.error('PDF export failed:', e);
    } finally {
      setExporting(false);
    }
  };

  const card = { background: 'rgba(255,255,255,0.18)', border: '1px solid rgba(255,255,255,0.28)' };
  const dim  = { background: 'rgba(255,255,255,0.10)', border: '1px solid rgba(255,255,255,0.18)' };

  
  return (
    <div className="mx-auto w-full max-w-6xl pb-14 text-white">

      {}
      <div className="mb-6 rounded-2xl p-6" style={card}>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-black text-white">Your Wellbeing Report</h1>
            <p className="mt-1 text-sm font-medium text-white/70">
              Combined PHQ-9 survey + emotion scan analysis
            </p>
          </div>
          <div className="flex gap-3">
            <button
              onClick={() => navigate('/chats')}
              className="inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold text-white transition hover:bg-white/20"
              style={dim}
            >
              <MessageCircle className="h-4 w-4" />
              Open chat
            </button>
            <button
              onClick={handleExportPdf}
              disabled={exporting}
              className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-bold text-indigo-700 shadow-lg transition hover:scale-[1.02] disabled:opacity-60"
            >
              {exporting
                ? <Loader2 className="h-4 w-4 animate-spin" />
                : <Download className="h-4 w-4" />}
              {exporting ? 'Exporting…' : 'Export PDF'}
            </button>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center gap-3 rounded-2xl px-6 py-10 text-white/70" style={card}>
          <Loader2 className="h-5 w-5 animate-spin" />
          Loading your latest report…
        </div>
      ) : (
        <div className="space-y-5">

          {}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">

            {}
            <div className="rounded-2xl p-5" style={card}>
              <div className="mb-1 flex items-center gap-2 text-xs font-extrabold uppercase tracking-widest text-white/60">
                <HeartPulse className="h-4 w-4" /> PHQ-9 Score
              </div>
              <div className="mt-3 text-5xl font-black text-white">{phqScore}</div>
              <span className={`mt-3 inline-block rounded-xl px-3 py-1 text-xs font-bold ${SEVERITY_CLS[severity] || 'bg-white/15 text-white'}`}>
                {severity}
              </span>
              <div className="mt-3 h-2 overflow-hidden rounded-full" style={{ background: 'rgba(255,255,255,0.15)' }}>
                <div className="h-full rounded-full bg-white" style={{ width: `${Math.min(100, (phqScore / 27) * 100)}%` }} />
              </div>
              <div className="mt-1 flex justify-between text-[10px] text-white/40">
                <span>0</span><span>27</span>
              </div>
            </div>

            {}
            <div className="rounded-2xl p-5" style={card}>
              <div className="mb-1 flex items-center gap-2 text-xs font-extrabold uppercase tracking-widest text-white/60">
                <Brain className="h-4 w-4" /> Dominant Emotion
              </div>
              <div className="mt-3 flex items-center gap-3">
                <div className="h-4 w-4 rounded-full shrink-0"
                     style={{ background: EMOTION_COLORS[dominantEmotion] || '#fff', boxShadow: `0 0 10px ${EMOTION_COLORS[dominantEmotion] || '#fff'}88` }} />
                <span className="text-3xl font-black capitalize text-white">{dominantEmotion}</span>
              </div>
              <div className="mt-4 flex items-center justify-between rounded-xl px-3 py-2 text-xs" style={dim}>
                <span className="text-white/60">Support needed</span>
                <span className={`rounded-lg px-2 py-0.5 font-bold capitalize ${SUPPORT_CLS[supportLabel] || 'bg-white/15 text-white'}`}>
                  {supportLabel}
                </span>
              </div>
            </div>

            {}
            <div className="rounded-2xl p-5" style={card}>
              <div className="mb-1 flex items-center gap-2 text-xs font-extrabold uppercase tracking-widest text-white/60">
                <ShieldCheck className="h-4 w-4" /> Privacy
              </div>
              <div className="mt-3 text-3xl font-black text-white">Federated</div>
              <p className="mt-2 text-sm text-white/65">
                Emotion runs locally in your browser. Only last-layer weight deltas are ever shared.
              </p>
              {error && <p className="mt-3 text-xs text-red-200">{error}</p>}
            </div>
          </div>

          {}
          <div className="rounded-2xl p-6" style={card}>
            <div className="mb-5 flex items-center gap-2">
              <Activity className="h-5 w-5 text-white" />
              <h2 className="text-lg font-bold text-white">Emotion breakdown</h2>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {bars.map(([emotion, value]) => {
                const color = EMOTION_COLORS[emotion] || '#fff';
                const isDominant = emotion === dominantEmotion;
                return (
                  <div key={emotion}>
                    <div className="mb-1.5 flex items-center justify-between text-sm">
                      <span className={`font-semibold capitalize ${isDominant ? 'text-white' : 'text-white/80'}`}>
                        {isDominant ? `● ${emotion}` : emotion}
                      </span>
                      <span className="font-bold text-white">{formatPercent(value)}</span>
                    </div>
                    <div className="h-2.5 overflow-hidden rounded-full" style={{ background: 'rgba(255,255,255,0.12)' }}>
                      <div
                        className="h-full rounded-full transition-all duration-700"
                        style={{ width: `${value}%`, background: color }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {}
          <div className="rounded-2xl p-6" style={card}>
            <div className="mb-4 flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-white" />
              <h2 className="text-lg font-bold text-white">Personalised suggestions</h2>
              {suggesting && (
                <span className="ml-auto flex items-center gap-1.5 text-xs text-white/60">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  Generating…
                </span>
              )}
              {suggestDone && (
                <span className="ml-auto text-xs text-emerald-300">✓ Generated</span>
              )}
            </div>

            {}
            <div
              className="prose prose-invert prose-sm max-w-none rounded-xl p-4 leading-relaxed"
              style={dim}
            >
              {suggestion ? (
                <>
                  <ReactMarkdown
                    remarkPlugins={[remarkGfm]}
                    components={{
                      p:      ({ children }) => <p className="mb-2 text-white/90 last:mb-0">{children}</p>,
                      ul:     ({ children }) => <ul className="mb-2 space-y-1 pl-4">{children}</ul>,
                      li:     ({ children }) => <li className="text-white/90 list-disc">{children}</li>,
                      strong: ({ children }) => <strong className="font-bold text-white">{children}</strong>,
                    }}
                  >
                    {suggestion}
                  </ReactMarkdown>
                  {suggesting && <span className="inline-block h-4 w-0.5 animate-pulse bg-white/60 ml-0.5" />}
                </>
              ) : (
                <div className="flex items-center gap-2 text-sm text-white/50">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Asking AI for personalised tips…
                </div>
              )}
              <div ref={suggestionRef} />
            </div>

            {}
            {suggestDone && (
              <button
                onClick={() => navigate('/chats')}
                className="mt-4 flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold text-white transition hover:bg-white/20"
                style={dim}
              >
                <MessageCircle className="h-4 w-4" />
                Continue the conversation in chat
                <ChevronRight className="h-4 w-4 ml-auto" />
              </button>
            )}
          </div>

        </div>
      )}
      {}
      <div
        ref={printRef}
        style={{
          display: 'none',
          position: 'fixed', top: -9999, left: -9999,
          width: '794px',   
          background: '#1e1b4b',
          color: '#fff',
          fontFamily: 'system-ui, sans-serif',
          padding: '48px',
          boxSizing: 'border-box',
        }}
      >
        {}
        <div style={{ borderBottom: '2px solid rgba(255,255,255,0.2)', paddingBottom: 24, marginBottom: 32 }}>
          <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: 4, color: 'rgba(255,255,255,0.5)', marginBottom: 8 }}>
            FEDMIND WELLBEING REPORT
          </div>
          <div style={{ fontSize: 28, fontWeight: 900, color: '#fff' }}>Mental Health Assessment</div>
          <div style={{ fontSize: 13, color: 'rgba(255,255,255,0.6)', marginTop: 6 }}>
            {new Date().toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
          </div>
        </div>

        {}
        <div style={{ display: 'flex', gap: 20, marginBottom: 32 }}>
          {[
            { label: 'PHQ-9 Score', value: phqScore, sub: severity },
            { label: 'Dominant Emotion', value: dominantEmotion, sub: `Support: ${supportLabel}` },
            { label: 'Privacy Model', value: 'Federated', sub: 'Local inference only' },
          ].map(({ label, value, sub }) => (
            <div key={label} style={{ flex: 1, background: 'rgba(255,255,255,0.1)', borderRadius: 14, padding: '20px 24px' }}>
              <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: 3, color: 'rgba(255,255,255,0.5)', marginBottom: 10, textTransform: 'uppercase' }}>{label}</div>
              <div style={{ fontSize: 32, fontWeight: 900, color: '#fff', textTransform: 'capitalize' }}>{value}</div>
              <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.6)', marginTop: 6, textTransform: 'capitalize' }}>{sub}</div>
            </div>
          ))}
        </div>

        {}
        <div style={{ background: 'rgba(255,255,255,0.08)', borderRadius: 14, padding: '24px', marginBottom: 32 }}>
          <div style={{ fontSize: 14, fontWeight: 800, color: '#fff', marginBottom: 20 }}>Emotion Breakdown</div>
          {bars.map(([emotion, value]) => {
            const color = EMOTION_COLORS[emotion] || '#fff';
            return (
              <div key={emotion} style={{ marginBottom: 14 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6, fontSize: 13, color: '#fff', textTransform: 'capitalize' }}>
                  <span style={{ fontWeight: 600 }}>{emotion}</span>
                  <span style={{ fontWeight: 700 }}>{formatPercent(value)}</span>
                </div>
                <div style={{ height: 8, background: 'rgba(255,255,255,0.12)', borderRadius: 99, overflow: 'hidden' }}>
                  <div style={{ width: `${value}%`, height: '100%', background: color, borderRadius: 99 }} />
                </div>
              </div>
            );
          })}
        </div>

        {}
        {suggestion && (
          <div style={{ background: 'rgba(255,255,255,0.08)', borderRadius: 14, padding: '24px' }}>
            <div style={{ fontSize: 14, fontWeight: 800, color: '#fff', marginBottom: 16 }}>✦ Personalised Suggestions</div>
            <div style={{ fontSize: 13, color: 'rgba(255,255,255,0.85)', lineHeight: 1.7, whiteSpace: 'pre-wrap' }}>
              {suggestion.replace(/\*\*/g, '').replace(/^\s*[-*]\s/gm, '• ')}
            </div>
          </div>
        )}

        {}
        <div style={{ marginTop: 40, borderTop: '1px solid rgba(255,255,255,0.1)', paddingTop: 20, fontSize: 11, color: 'rgba(255,255,255,0.35)', textAlign: 'center' }}>
          Generated by FedMind · Federated AI Mental Health Platform · Private & Secure
        </div>
      </div>

    </div>
  );
}
