import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { RefreshCcw, Video, VideoOff, Zap, Timer, Brain } from 'lucide-react';
import { submitEmotionReport } from '../client/api';
import { detectFaceEmotion, loadFaceModels, cropFaceFromVideo } from '../utils/faceEmotion';
import { deriveSupportLabel, formatPercent, normalizeEmotionPayload } from '../utils/mentalHealth';
import { getClientId, loadSupportModel, syncGlobalWeights, trainCnnAndSubmit, checkAndUpdateCnnModel } from '../utils/localFl';

const defaultScores = normalizeEmotionPayload({ neutral: 100 });
const EMOTION_ORDER = ['happy', 'neutral', 'sad', 'angry', 'fear', 'surprise', 'disgust'];

function getPhqScore() { return Number(localStorage.getItem('fedmind_phq9_score') || 0); }
function capitalize(t) { return t ? t.charAt(0).toUpperCase() + t.slice(1) : t; }

export default function EmotionDetectionPage() {
  const videoRef = useRef(null);
  const loopRef = useRef(null);
  const streamRef = useRef(null);
  const busyRef = useRef(false);
  const modelRef = useRef(null);
  const collectRef = useRef([]);
  const lastCropRef = useRef(null);

  const navigate = useNavigate();
  const clientId = useMemo(() => getClientId(), []);

  const [status, setStatus] = useState('starting');
  const [error, setError] = useState('');
  const [faceFound, setFaceFound] = useState(false);
  const [scores, setScores] = useState(defaultScores);
  const [dominantEmotion, setDominantEmotion] = useState('neutral');
  const [lastUpdated, setLastUpdated] = useState(null);
  const [history, setHistory] = useState([]);
  const [syncState, setSyncState] = useState('idle');
  const [modelReady, setModelReady] = useState(false);
  const [phqScore] = useState(getPhqScore());
  const [detectionSource, setDetectionSource] = useState('none');
  const [isFinalizing, setIsFinalizing] = useState(false);


  const startCamera = async () => {
    if (!navigator.mediaDevices?.getUserMedia)
      throw new Error('Camera API not supported.');
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false });
    streamRef.current = stream;
    if (videoRef.current) { videoRef.current.srcObject = stream; await videoRef.current.play(); }
  };

  const stopCamera = () => {
    if (loopRef.current) { clearInterval(loopRef.current); loopRef.current = null; }
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  };


  const saveEmotionReport = async (p) => {
    try {
      await submitEmotionReport({
        client_id: clientId, dominant_emotion: p.dominantEmotion,
        scores: p.scores, support_label: deriveSupportLabel(phqScore, p.dominantEmotion),
        face_found: p.faceFound, confirmed_emotion: p.confirmedEmotion || '',
      });
    } catch (e) { console.warn('Emotion sync failed:', e.message); }
  };


  const runPrediction = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    try {
      const video = videoRef.current;
      if (!video || video.readyState < 2) return;
      const result = await detectFaceEmotion(video);
      setFaceFound(result.faceFound);
      setScores(result.scores);
      setDominantEmotion(result.dominantEmotion);
      setDetectionSource(result.source || 'none');
      setStatus(result.faceFound ? 'analyzing' : 'no-face');
      setLastUpdated(new Date().toLocaleTimeString());
      if (result.faceFound && result.landmarks) {
        try {
          const t = cropFaceFromVideo(video, result.landmarks);
          if (t) { lastCropRef.current = Array.from(t.dataSync()); t.dispose(); }
        } catch { }
      }
      localStorage.setItem('fedmind_last_emotion', JSON.stringify({
        scores: result.scores, dominantEmotion: result.dominantEmotion,
        faceFound: result.faceFound,
        supportLabel: deriveSupportLabel(phqScore, result.dominantEmotion),
        lastUpdated: new Date().toISOString(),
      }));
      if (result.faceFound) {
        setHistory((p) =>
          [{ ts: Date.now(), emotion: result.dominantEmotion, source: result.source }, ...p].slice(0, 10)
        );
        collectRef.current.push({ scores: result.scores, dominantEmotion: result.dominantEmotion, faceFound: true });
      }
    } catch (e) { setError(e.message || 'Detection failed.'); setStatus('error'); }
    finally { busyRef.current = false; }
  };


  const handleFinalize = async () => {
    if (isFinalizing) return;
    setIsFinalizing(true);
    const collected = collectRef.current;
    if (!collected.length) { navigate('/result'); return; }
    const avgScores = {};
    for (const e of EMOTION_ORDER) {
      const vals = collected.map((c) => c.scores[e] || 0);
      avgScores[e] = vals.reduce((a, b) => a + b, 0) / vals.length;
    }
    const norm = normalizeEmotionPayload(avgScores);
    let best = 'neutral', bestV = -1;
    for (const [k, v] of Object.entries(norm)) if (v > bestV) { bestV = v; best = k; }
    localStorage.setItem('fedmind_analysis_summary', JSON.stringify({
      scores: norm, dominantEmotion: best,
      supportLabel: deriveSupportLabel(phqScore, best),
      sampleCount: collected.length, timestamp: new Date().toISOString(),
    }));
    setTimeout(() => {
      saveEmotionReport({ faceFound: true, dominantEmotion: best, scores: norm, confirmedEmotion: best }).catch(() => { });
      if (lastCropRef.current)
        trainCnnAndSubmit(best, lastCropRef.current).catch((e) => console.warn('CNN failed:', e.message));
    }, 50);
    stopCamera();
    navigate('/result');
  };


  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        setStatus('starting');
        await loadFaceModels();
        modelRef.current = await loadSupportModel();
        try { await syncGlobalWeights(modelRef.current, localStorage.getItem('fedmind_token') || ''); } catch { }
        try { await checkAndUpdateCnnModel(); } catch { }
        await startCamera();
        if (!mounted) return;
        setModelReady(true);
        setStatus('live');
        loopRef.current = setInterval(runPrediction, 600);
      } catch (e) { setError(e.message || 'Unable to start camera.'); setStatus('error'); }
    })();
    return () => { mounted = false; stopCamera(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);


  const card = { background: 'rgba(255,255,255,0.18)', border: '1px solid rgba(255,255,255,0.28)' };
  const dim = { background: 'rgba(255,255,255,0.10)', border: '1px solid rgba(255,255,255,0.18)' };

  const statusCls = {
    starting: 'bg-yellow-400/25 text-yellow-100',
    live: 'bg-emerald-400/25 text-emerald-100',
    analyzing: 'bg-cyan-400/25 text-cyan-100',
    'no-face': 'bg-white/15 text-white/60',
    error: 'bg-red-400/25 text-red-100',
  }[status] || 'bg-white/15 text-white/60';

  const supportLabel = deriveSupportLabel(phqScore, dominantEmotion);
  const supportCls =
    supportLabel === 'high' ? 'bg-red-400/25 text-red-100' :
      supportLabel === 'medium' ? 'bg-yellow-400/25 text-yellow-100' :
        'bg-emerald-400/25 text-emerald-100';


  // Outlet height: calc(100vh - 56px), inner padding pt-6(24)+pb-8(32), header card≈58px + mb-3(12px) = 182px total
  const GRID_H = 'calc(100vh - 182px)';


  return (
    <div className="w-full text-white">

      { }
      <div className="mb-3 flex flex-wrap items-center gap-2 rounded-2xl px-5 py-3" style={card}>
        <div className="mr-auto">
          <h1 className="text-xl font-black text-white leading-none">Emotion Detection</h1>
          <p className="text-xs font-medium text-white/60 mt-0.5">🔒 Local inference — no image leaves your browser</p>
        </div>

        { }
        <span className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold text-white" style={dim}>
          <Brain className="h-3 w-3" />
          {detectionSource === 'cnn' ? 'CNN' : 'Blendshape'}
        </span>

        { }
        <span className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold ${modelReady ? 'bg-emerald-400/20 text-emerald-200' : 'bg-yellow-400/20 text-yellow-200'}`}>
          <Zap className="h-3 w-3" />
          {modelReady ? 'Ready' : 'Loading…'}
        </span>

        { }
        <span className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold capitalize ${statusCls}`}>
          {status === 'live' || status === 'analyzing'
            ? <Video className="h-3 w-3" />
            : <VideoOff className="h-3 w-3" />}
          {status.replace('-', ' ')}
        </span>

        { }
        <button
          disabled={isFinalizing}
          onClick={handleFinalize}
          className="inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-sm font-bold text-indigo-700 shadow-lg transition hover:scale-[1.02] disabled:opacity-50"
        >
          <Timer className="h-4 w-4" />
          {isFinalizing ? 'Analyzing…' : 'View report'}
        </button>
      </div>

      { }
      <div className="grid gap-3 lg:grid-cols-[1fr_320px]" style={{ height: GRID_H }}>

        { }
        <div className="flex flex-col gap-3 min-h-0">

          { }
          <div className="relative flex-1 overflow-hidden rounded-2xl bg-black/50" style={card}>
            <video
              ref={videoRef}
              className="absolute inset-0 h-full w-full object-cover"
              autoPlay playsInline muted
            />

            { }
            <div className={`absolute right-3 top-3 flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-bold backdrop-blur-sm z-10 ${faceFound ? 'bg-emerald-500/50 text-emerald-100' : 'bg-black/50 text-white/60'}`}>
              <span className={`h-1.5 w-1.5 rounded-full ${faceFound ? 'animate-pulse bg-emerald-400' : 'bg-white/30'}`} />
              {faceFound ? 'Face detected' : 'No face'}
            </div>

            { }
            {phqScore > 0 && (
              <div className="absolute left-3 top-3 z-10 rounded-xl bg-black/50 px-2.5 py-1.5 text-xs font-bold text-white/80 backdrop-blur-sm">
                PHQ-9: {phqScore}
              </div>
            )}

            { }
            {lastUpdated && (
              <div className="absolute bottom-3 left-3 z-10 rounded-xl bg-black/50 px-2.5 py-1.5 text-xs text-white/70 backdrop-blur-sm">
                Updated {lastUpdated}
              </div>
            )}

            { }
            {syncState !== 'idle' && (
              <div className={`absolute bottom-3 right-3 z-10 rounded-xl px-2.5 py-1.5 text-xs font-bold backdrop-blur-sm ${syncState === 'done' ? 'bg-emerald-500/50 text-emerald-100' : 'bg-amber-500/50 text-amber-100'}`}>
                {syncState === 'uploading' ? '⏳ Uploading…' : '✓ Uploaded'}
              </div>
            )}
          </div>

          { }
          {error && (
            <div className="shrink-0 rounded-xl px-4 py-2.5 text-sm font-semibold text-white"
              style={{ background: 'rgba(239,68,68,0.25)', border: '1px solid rgba(239,68,68,0.4)' }}>
              {error}
            </div>
          )}
        </div>

        { }
        <div className="flex min-h-0 flex-col gap-3 overflow-y-auto">

          { }
          <div className="flex min-h-0 flex-1 flex-col rounded-2xl p-4" style={card}>
            <p className="mb-2 shrink-0 text-xs font-extrabold uppercase tracking-widest text-white/60">
              Live emotion scores
            </p>
            {/* inner list: flex-1, each bar row also flex-1 → all 7 always visible, evenly distributed */}
            <div className="flex min-h-0 flex-1 flex-col">
              {EMOTION_ORDER.map((emotion) => {
                const val = Number(scores[emotion] ?? 0);
                const isDominant = emotion === dominantEmotion && faceFound;
                return (
                  <div key={emotion} className="flex flex-1 flex-col justify-center">
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className={`font-semibold capitalize ${isDominant ? 'text-white font-bold' : 'text-white/80'}`}>
                        {isDominant ? `● ${emotion}` : emotion}
                      </span>
                      <span className="font-bold text-white">{formatPercent(val)}</span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full" style={{ background: 'rgba(255,255,255,0.15)' }}>
                      <div
                        className="h-full rounded-full bg-white transition-all duration-500"
                        style={{ width: `${Math.max(0, Math.min(100, val))}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          { }
          <div className="shrink-0 rounded-2xl p-4" style={card}>
            <p className="mb-2 text-xs font-extrabold uppercase tracking-widest text-white/60">Live summary</p>
            <div className="space-y-1.5 text-xs">
              {[
                { label: 'Dominant', value: capitalize(dominantEmotion), highlight: true },
                { label: 'Support', value: supportLabel, badge: supportCls },
                { label: 'Face', value: faceFound ? 'Yes' : 'No' },
                { label: 'Source', value: detectionSource === 'cnn' ? 'CNN' : 'Blendshape' },
                { label: 'Frames', value: String(collectRef.current?.length ?? 0) },
              ].map(({ label, value, highlight, badge }) => (
                <div key={label} className="flex items-center justify-between rounded-lg px-3 py-1.5" style={dim}>
                  <span className="text-white/60">{label}</span>
                  {badge ? (
                    <span className={`rounded px-2 py-0.5 text-[11px] font-bold capitalize ${badge}`}>{value}</span>
                  ) : (
                    <span className={`capitalize font-semibold ${highlight ? 'text-white' : 'text-white/85'}`}>{value}</span>
                  )}
                </div>
              ))}
            </div>
          </div>

          { }
          <div className="shrink-0 rounded-2xl p-4" style={card}>
            <div className="mb-2 flex items-center gap-1">
              <RefreshCcw className="h-3 w-3 text-white/60" />
              <p className="text-xs font-extrabold uppercase tracking-widest text-white/60">Recent</p>
              <span className="ml-auto text-[10px] text-white/40">{history.length} captured</span>
            </div>
            {history.length === 0 ? (
              <p className="text-xs text-white/50">Waiting for face…</p>
            ) : (
              <div className="space-y-1 max-h-28 overflow-y-auto pr-1">
                {history.map((item) => (
                  <div key={item.ts} className="flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs" style={dim}>
                    <span className="flex-1 font-semibold capitalize text-white">{item.emotion}</span>
                    <span className="text-white/40">{item.source === 'cnn' ? 'CNN' : 'BS'}</span>
                    <span className="text-white/40">{new Date(item.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
