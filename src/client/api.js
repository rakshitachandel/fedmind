import { API_BASE_URL } from '../config/api';

function getToken() {
  return localStorage.getItem('fedmind_token') || '';
}

function authHeaders(extra = {}) {
  const headers = { ...extra };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

async function request(path, { method = 'GET', body, headers = {} } = {}) {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method,
    headers: authHeaders(headers),
    body,
    keepalive: true, 
  });
  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!response.ok) {
    const message = data?.detail || data?.message || text || `Request failed: ${response.status}`;
    throw new Error(message);
  }
  return data;
}

async function postJson(path, payload) {
  return request(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

function saveAuth(token, user) {
  localStorage.setItem('fedmind_token', token);
  localStorage.setItem('fedmind_user', JSON.stringify(user));
}

function clearAuth() {
  localStorage.removeItem('fedmind_token');
  localStorage.removeItem('fedmind_user');
}

async function registerUser(payload) {
  const data = await postJson('/api/auth/register', payload);
  saveAuth(data.access_token, data.user);
  return data;
}

async function loginUser(payload) {
  const data = await postJson('/api/auth/login', payload);
  saveAuth(data.access_token, data.user);
  return data;
}

async function fetchMe() {
  return request('/api/auth/me');
}

async function submitPhqReport(payload) {
  return postJson('/api/phq9/report', payload);
}

async function submitEmotionReport(payload) {
  return postJson('/api/emotion/report', payload);
}

async function getLatestReport() {
  return request('/api/reports/latest');
}

async function getPhqHistory(limit = 20) {
  return request(`/api/reports/phq-history?limit=${limit}`);
}

async function getEmotionHistory(limit = 20) {
  return request(`/api/reports/emotion-history?limit=${limit}`);
}

async function getDashboardSummary() {
  return request('/api/dashboard/summary');
}

async function getChats() {
  return request('/api/chats');
}

async function createChat(payload = { title: 'New Chat' }) {
  return postJson('/api/chats', payload);
}

async function getChatMessages(chatId) {
  return request(`/api/chats/${chatId}/messages`);
}

async function sendChatMessage(payload) {
  return postJson('/api/chat/send', payload);
}

async function getFlGlobal(modelName = 'support_model') {
  return request(`/api/fl/global?model_name=${encodeURIComponent(modelName)}`);
}

async function syncFlWeights(payload) {
  return postJson('/api/fl/update', payload);
}

async function getFlStatus() {
  return request('/api/fl/status');
}





async function getModelVersion(modelName = 'emotion_cnn') {
  return request(`/api/model/version?model_name=${encodeURIComponent(modelName)}`);
}


async function getModelWeights(modelName, version) {
  return request(`/api/model/download/${encodeURIComponent(modelName)}/${version}/weights.json`);
}


async function submitWeightUpdate(payload) {
  return postJson('/api/fl/weight-update', payload);
}


async function getBatchConfig() {
  return request('/api/config');
}


async function updateBatchConfig(payload) {
  return postJson('/api/config', payload);
}


async function getDashboardFlStatus(modelName = 'emotion_cnn') {
  return request(`/api/dashboard/fl-status?model_name=${encodeURIComponent(modelName)}`);
}


async function triggerBatch(modelName = 'emotion_cnn') {
  return postJson(`/api/fl/trigger-batch?model_name=${encodeURIComponent(modelName)}`, {});
}


async function getTrainingHistory(modelName = 'emotion_cnn', limit = 50) {
  return request(`/api/training/history?model_name=${encodeURIComponent(modelName)}&limit=${limit}`);
}


async function sendChatStream(payload, onChunk, onMeta, onDone) {
  const response = await fetch(`${API_BASE_URL}/api/chat-stream`, {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const text = await response.text();
    let detail = text;
    try {
      detail = JSON.parse(text)?.detail || text;
    } catch {  }
    throw new Error(detail);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';

    for (const line of lines) {
      if (!line.startsWith('data: ')) continue;
      try {
        const data = JSON.parse(line.slice(6));
        if (data.type === 'chunk' && onChunk) onChunk(data.content);
        if (data.type === 'meta' && onMeta) onMeta(data);
        if (data.type === 'done' && onDone) onDone(data);
      } catch {  }
    }
  }
}


async function streamSuggestions(payload, onChunk, onDone) {
  const response = await fetch(`${API_BASE_URL}/api/suggestions/stream`, {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const text = await response.text();
    let detail = text;
    try { detail = JSON.parse(text)?.detail || text; } catch {  }
    throw new Error(detail);
  }

  const reader  = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';
    for (const line of lines) {
      if (!line.startsWith('data: ')) continue;
      try {
        const data = JSON.parse(line.slice(6));
        if (data.type === 'chunk' && onChunk) onChunk(data.content);
        if (data.type === 'done'  && onDone)  onDone();
      } catch {  }
    }
  }
}


function createDashboardWebSocket(onMessage, onError) {
  const wsUrl = API_BASE_URL.replace(/^http/, 'ws') + '/ws/status';
  const ws = new WebSocket(wsUrl);

  ws.onmessage = (event) => {
    try {
      const data = JSON.parse(event.data);
      if (onMessage) onMessage(data);
    } catch {  }
  };

  ws.onerror = (event) => {
    if (onError) onError(event);
  };

  return ws;
}


export {
  clearAuth,
  createChat,
  createDashboardWebSocket,
  fetchMe,
  getBatchConfig,
  getChats,
  getChatMessages,
  getDashboardFlStatus,
  getDashboardSummary,
  getEmotionHistory,
  getFlGlobal,
  getFlStatus,
  getLatestReport,
  getModelVersion,
  getModelWeights,
  getPhqHistory,
  getTrainingHistory,
  loginUser,
  registerUser,
  sendChatMessage,
  sendChatStream,
  streamSuggestions,
  submitEmotionReport,
  submitPhqReport,
  submitWeightUpdate,
  syncFlWeights,
  triggerBatch,
  updateBatchConfig,
};
