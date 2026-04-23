const EMOTIONS = ['angry', 'disgust', 'fear', 'happy', 'sad', 'surprise', 'neutral'];
const SUPPORT_LABELS = ['low', 'medium', 'high'];

function clampPercent(value) {
  const num = Number(value);
  if (Number.isNaN(num)) return 0;
  return Math.max(0, Math.min(100, num));
}

function getPhqSeverity(score) {
  const value = Number(score ?? 0);
  if (value <= 4) return { level: 'Minimal', key: 'low' };
  if (value <= 9) return { level: 'Mild', key: 'low' };
  if (value <= 14) return { level: 'Moderate', key: 'medium' };
  if (value <= 19) return { level: 'Moderately Severe', key: 'high' };
  return { level: 'Severe', key: 'high' };
}

function deriveSupportLabel(phqScore, dominantEmotion) {
  const { key } = getPhqSeverity(phqScore);
  const emo = String(dominantEmotion || '').toLowerCase();
  if (key === 'high') return 'high';
  if (key === 'medium') return 'medium';
  if (['sad', 'angry', 'fear'].includes(emo)) return 'medium';
  return 'low';
}

function normalizeEmotionPayload(payload = {}) {
  const normalized = {};
  let total = 0;
  for (const emotion of EMOTIONS) {
    const value = clampPercent(payload[emotion] ?? 0);
    normalized[emotion] = value;
    total += value;
  }
  if (total <= 0) {
    const base = 100 / EMOTIONS.length;
    for (const emotion of EMOTIONS) normalized[emotion] = Number(base.toFixed(2));
    return normalized;
  }
  const scale = 100 / total;
  for (const emotion of EMOTIONS) {
    normalized[emotion] = Number((normalized[emotion] * scale).toFixed(2));
  }
  return normalized;
}

function getDominantEmotion(scores = {}) {
  let emotion = 'neutral';
  let value = -1;
  for (const [key, score] of Object.entries(scores)) {
    const num = Number(score ?? 0);
    if (num > value) {
      emotion = key;
      value = num;
    }
  }
  return { emotion, value: Number((value < 0 ? 0 : value).toFixed(2)) };
}

function formatPercent(value) {
  return `${Number(value ?? 0).toFixed(2)}%`;
}

function supportLabelText(label) {
  const normalized = String(label || 'low').toLowerCase();
  if (!SUPPORT_LABELS.includes(normalized)) return 'low';
  return normalized;
}

export {
  EMOTIONS,
  SUPPORT_LABELS,
  deriveSupportLabel,
  formatPercent,
  getDominantEmotion,
  getPhqSeverity,
  normalizeEmotionPayload,
  supportLabelText,
};
