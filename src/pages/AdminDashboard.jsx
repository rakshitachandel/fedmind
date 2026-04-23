import { useEffect, useState, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router';
import { Brain, Settings, Wifi, WifiOff, TrendingUp, Gauge, Activity, Users } from 'lucide-react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import FloatingIcon from '../components/FloatingIcon';
import { getDashboardFlStatus, createDashboardWebSocket, updateBatchConfig, triggerBatch } from '../client/api';
import { useAuthStore } from '../stores/useAuth';

export default function AdminDashboard() {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);

  const [flDashboard, setFlDashboard] = useState(null);
  const [wsConnected, setWsConnected] = useState(false);
  const wsRef = useRef(null);

  const [editingConfig, setEditingConfig] = useState(false);
  const [configBatchSize, setConfigBatchSize] = useState(5);
  const [configInterval, setConfigInterval] = useState(60);

  useEffect(() => {
    const load = async () => {
      try {
        const flDash = await getDashboardFlStatus();
        setFlDashboard(flDash);
        if (flDash?.batch_config) {
          setConfigBatchSize(flDash.batch_config.batch_size || 5);
          setConfigInterval(flDash.batch_config.interval_seconds || 60);
        }
      } catch {  }
    };
    load();
  }, []);

  useEffect(() => {
    let ws = null;
    try {
      ws = createDashboardWebSocket(
        (data) => {
          setFlDashboard(data);
          setWsConnected(true);
        },
        () => {
          setWsConnected(false);
        },
      );
      ws.onopen = () => setWsConnected(true);
      ws.onclose = () => setWsConnected(false);
      wsRef.current = ws;
    } catch {
      setWsConnected(false);
    }

    return () => {
      if (ws) {
        try { ws.close(); } catch {  }
      }
    };
  }, []);

  const handleSaveConfig = useCallback(async () => {
    try {
      await updateBatchConfig({ batch_size: configBatchSize, interval_seconds: configInterval });
      setEditingConfig(false);
    } catch (err) {
      alert(err.message || 'Failed to update config');
    }
  }, [configBatchSize, configInterval]);

  const handleTriggerBatch = useCallback(async () => {
    try {
      const res = await triggerBatch();
      if (!res.triggered) {
        alert(res.message || 'Not enough updates in queue');
      }
    } catch (err) {
      alert(err.message || 'Failed to trigger batch');
    }
  }, []);

  const trainingStatus = flDashboard?.training_status || 'idle';
  const queueSize = flDashboard?.queue_size || 0;
  const lastBatchSize = flDashboard?.last_batch_size || 0;
  const modelInfo = flDashboard?.model || {};
  const trainingHistory = flDashboard?.training_history || [];

  return (
    <div className="relative mx-auto w-full max-w-7xl px-4 pb-8 text-white">
      <FloatingIcon />
      <div className="mb-6 rounded-[28px] border border-white/15 bg-white/10 p-6 shadow-2xl backdrop-blur-xl">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-4xl font-black">Admin Dashboard</h1>
            <p className="mt-2 text-white/75">Federated Learning backend status, training parameters, and metrics.</p>
          </div>
          <div className="flex items-center gap-3">
            <div className={`flex items-center gap-2 rounded-2xl border px-4 py-3 text-sm ${wsConnected ? 'border-emerald-400/30 bg-emerald-500/20 text-emerald-200' : 'border-white/15 bg-white/10 text-white/80'}`}>
              {wsConnected ? <Wifi className="h-4 w-4" /> : <WifiOff className="h-4 w-4" />}
              {wsConnected ? 'Live' : 'Polling'}
            </div>
          </div>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4 mb-6">
        <div className="rounded-[28px] border border-white/15 bg-white/10 p-5 text-left shadow-xl backdrop-blur-xl">
          <div className="flex items-center justify-between text-white/70">
            <span className="text-sm font-semibold uppercase tracking-[0.25em]">Queue</span>
            <Users className="h-5 w-5" />
          </div>
          <div className="mt-5 text-3xl font-black capitalize">{queueSize}</div>
          <div className="mt-2 text-sm text-white/75">{trainingStatus === 'running' ? '🟢 Training' : '⏸ Idle'}</div>
        </div>
         <div className="rounded-[28px] border border-white/15 bg-white/10 p-5 text-left shadow-xl backdrop-blur-xl">
          <div className="flex items-center justify-between text-white/70">
            <span className="text-sm font-semibold uppercase tracking-[0.25em]">Global Version</span>
            <Brain className="h-5 w-5" />
          </div>
          <div className="mt-5 text-3xl font-black capitalize">{modelInfo?.version ? `v${modelInfo.version}` : 'N/A'}</div>
          <div className="mt-2 text-sm text-white/75">Current CNN Sync</div>
        </div>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <div className="rounded-[28px] border border-white/15 bg-white/10 p-6 shadow-2xl backdrop-blur-xl">
          <div className="flex items-center gap-2 text-white/80">
            <Gauge className="h-5 w-5" />
            <h2 className="text-2xl font-bold">Model Metrics</h2>
          </div>
          {modelInfo?.version ? (
            <div className="mt-5 grid gap-3 md:grid-cols-2">
              <div className="rounded-2xl bg-white/5 p-4">
                <div className="text-sm text-white/70">Version</div>
                <div className="mt-1 text-2xl font-bold">v{modelInfo.version}</div>
              </div>
              <div className="rounded-2xl bg-white/5 p-4">
                <div className="text-sm text-white/70">Accuracy</div>
                <div className="mt-1 text-2xl font-bold">{(modelInfo.accuracy * 100).toFixed(1)}%</div>
              </div>
              <div className="rounded-2xl bg-white/5 p-4">
                <div className="text-sm text-white/70">Loss</div>
                <div className="mt-1 text-2xl font-bold">{modelInfo.loss?.toFixed(4)}</div>
              </div>
              <div className="rounded-2xl bg-white/5 p-4">
                <div className="text-sm text-white/70">Precision</div>
                <div className="mt-1 text-2xl font-bold">{(modelInfo.precision * 100).toFixed(1)}%</div>
              </div>
              <div className="rounded-2xl bg-white/5 p-4">
                <div className="text-sm text-white/70">Recall</div>
                <div className="mt-1 text-2xl font-bold">{(modelInfo.recall * 100).toFixed(1)}%</div>
              </div>
              <div className="rounded-2xl bg-white/5 p-4">
                <div className="text-sm text-white/70">F1 Score</div>
                <div className="mt-1 text-2xl font-bold">{(modelInfo.f1 * 100).toFixed(1)}%</div>
              </div>
              <div className="rounded-2xl bg-white/5 p-4 md:col-span-2">
                <div className="text-sm text-white/70">Confidence</div>
                <div className="mt-1 text-2xl font-bold">{(modelInfo.confidence * 100).toFixed(1)}%</div>
              </div>
            </div>
          ) : (
            <div className="mt-5 rounded-2xl bg-white/5 p-4 text-white/70 text-center py-12">
              <Brain className="mx-auto h-12 w-12 opacity-20 mb-4" />
              <p className="font-semibold">No global model version yet</p>
              <p className="text-xs mt-2 mb-4">Complete more emotion analyses to reach the {configBatchSize} update threshold.</p>
              <div className="mx-auto max-w-50 h-2 bg-white/10 rounded-full overflow-hidden">
                 <div 
                   className="h-full bg-indigo-500 transition-all duration-500" 
                   style={{ width: `${Math.min(100, (queueSize / configBatchSize) * 100)}%` }}
                 />
              </div>
              <p className="text-[10px] mt-2 uppercase tracking-widest">{queueSize} / {configBatchSize} UPDATES COLLECTED</p>
            </div>
          )}
        </div>

        <div className="rounded-[28px] border border-white/15 bg-white/10 p-6 shadow-2xl backdrop-blur-xl">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-white/80">
              <Settings className="h-5 w-5" />
              <h2 className="text-2xl font-bold">Training Config</h2>
            </div>
            <div className={`rounded-full px-3 py-1 text-xs font-semibold ${trainingStatus === 'running' ? 'bg-emerald-500/20 text-emerald-200' : 'bg-white/10 text-white/70'}`}>
              {trainingStatus === 'running' ? '● Training' : '○ Idle'}
            </div>
          </div>

          <div className="mt-5 space-y-4">
            <div className="grid gap-4 md:grid-cols-2">
              <div className="rounded-2xl bg-white/5 p-4">
                <div className="text-sm text-white/70">Queue Size</div>
                <div className="mt-1 text-2xl font-bold">{queueSize}</div>
              </div>
              <div className="rounded-2xl bg-white/5 p-4">
                <div className="text-sm text-white/70">Last Batch Size</div>
                <div className="mt-1 text-2xl font-bold">{lastBatchSize}</div>
              </div>
            </div>

            {editingConfig ? (
              <div className="rounded-2xl border border-white/15 bg-white/5 p-4">
                <div className="space-y-3">
                  <div>
                    <label className="mb-1 block text-sm text-white/70">Batch Size</label>
                    <input
                      type="number"
                      min={1}
                      value={configBatchSize}
                      onChange={(e) => setConfigBatchSize(Number(e.target.value))}
                      className="w-full rounded-xl bg-white/10 px-3 py-2 text-white outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-sm text-white/70">Interval (seconds)</label>
                    <input
                      type="number"
                      min={5}
                      value={configInterval}
                      onChange={(e) => setConfigInterval(Number(e.target.value))}
                      className="w-full rounded-xl bg-white/10 px-3 py-2 text-white outline-none"
                    />
                  </div>
                  <div className="flex gap-2">
                    <button onClick={handleSaveConfig} className="rounded-xl bg-white px-4 py-2 font-semibold text-indigo-700">Save</button>
                    <button onClick={() => setEditingConfig(false)} className="rounded-xl border border-white/15 bg-white/10 px-4 py-2 font-semibold text-white">Cancel</button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex gap-3">
                <button
                  onClick={() => setEditingConfig(true)}
                  disabled={trainingStatus === 'running'}
                  className="rounded-2xl border border-white/15 bg-white/10 px-4 py-3 font-semibold text-white transition hover:bg-white/15 disabled:opacity-50"
                >
                  Edit Config
                </button>
                <button
                  onClick={handleTriggerBatch}
                  disabled={trainingStatus === 'running'}
                  className="rounded-2xl bg-white px-4 py-3 font-semibold text-indigo-700 shadow-lg transition hover:scale-[1.02] disabled:opacity-50"
                >
                  Trigger Batch
                </button>
              </div>
            )}

            <div className="text-xs text-white/60">
              Batch: {configBatchSize} updates • Interval: {configInterval}s • {trainingStatus === 'running' ? 'Config locked during training' : 'Editable'}
            </div>
          </div>
        </div>
      </div>

      {trainingHistory.length > 0 && (
        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          <div className="rounded-[28px] border border-white/15 bg-white/10 p-6 shadow-2xl backdrop-blur-xl">
            <div className="flex items-center gap-2 text-white/80">
              <TrendingUp className="h-5 w-5" />
              <h2 className="text-2xl font-bold">Accuracy Over Time</h2>
            </div>
            <div className="mt-4 h-70">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={trainingHistory}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.1)" />
                  <XAxis dataKey="round" stroke="rgba(255,255,255,0.5)" fontSize={12} />
                  <YAxis stroke="rgba(255,255,255,0.5)" fontSize={12} domain={[0, 1]} />
                  <Tooltip
                    contentStyle={{ background: 'rgba(15,23,42,0.95)', border: '1px solid rgba(255,255,255,0.15)', borderRadius: '12px', color: '#fff' }}
                  />
                  <Legend />
                  <Line type="monotone" dataKey="accuracy" stroke="#34d399" strokeWidth={2} dot={{ r: 3 }} name="Accuracy" />
                  <Line type="monotone" dataKey="precision" stroke="#60a5fa" strokeWidth={2} dot={{ r: 3 }} name="Precision" />
                  <Line type="monotone" dataKey="recall" stroke="#f472b6" strokeWidth={2} dot={{ r: 3 }} name="Recall" />
                  <Line type="monotone" dataKey="f1" stroke="#fbbf24" strokeWidth={2} dot={{ r: 3 }} name="F1" />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-[28px] border border-white/15 bg-white/10 p-6 shadow-2xl backdrop-blur-xl">
            <div className="flex items-center gap-2 text-white/80">
              <Activity className="h-5 w-5" />
              <h2 className="text-2xl font-bold">Loss Over Time</h2>
            </div>
            <div className="mt-4 h-70">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={trainingHistory}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.1)" />
                  <XAxis dataKey="round" stroke="rgba(255,255,255,0.5)" fontSize={12} />
                  <YAxis stroke="rgba(255,255,255,0.5)" fontSize={12} />
                  <Tooltip
                    contentStyle={{ background: 'rgba(15,23,42,0.95)', border: '1px solid rgba(255,255,255,0.15)', borderRadius: '12px', color: '#fff' }}
                  />
                  <Line type="monotone" dataKey="loss" stroke="#f87171" strokeWidth={2} dot={{ r: 3 }} name="Loss" />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
