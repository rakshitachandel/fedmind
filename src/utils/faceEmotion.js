import { FaceLandmarker, FilesetResolver } from "@mediapipe/tasks-vision";
import * as tf from "@tensorflow/tfjs";
import { EMOTIONS, normalizeEmotionPayload } from "./mentalHealth";

let loadPromise = null;
let faceLandmarker = null;


let emotionCnnModel = null;
let cnnModelVersion = Number(
  localStorage.getItem("fedmind_cnn_version") || "0",
);

const EMOTION_LABELS = [
  "angry",
  "disgust",
  "fear",
  "happy",
  "sad",
  "surprise",
  "neutral",
];

const WASM_BASE_URLS = [
  "/wasm",
  "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304/wasm",
];

const MODEL_ASSET_URLS = [
  "/models/face_landmarker.task",
  "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task",
];

function clamp01(value) {
  const n = Number(value);
  if (Number.isNaN(n)) return 0;
  return Math.max(0, Math.min(1, n));
}

function mean(values) {
  if (!values.length) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function getCategoryMap(categories = []) {
  const map = new Map();
  for (const item of categories) {
    const key = String(
      item?.categoryName ?? item?.displayName ?? "",
    ).toLowerCase();
    if (!key) continue;
    map.set(key, clamp01(item?.score ?? 0));
  }
  return map;
}

function pick(map, names) {
  return mean(
    names.map((name) => {
      const value = map.get(String(name).toLowerCase());
      return Number.isFinite(value) ? value : 0;
    }),
  );
}

function deriveEmotionScores(blendshapeCategories = []) {
  const map = getCategoryMap(blendshapeCategories);

  
  const smile = pick(map, ["mouthSmileLeft", "mouthSmileRight"]);
  const frown = pick(map, ["mouthFrownLeft", "mouthFrownRight"]);
  const browUp = pick(map, ["browInnerUp"]);
  const browDown = pick(map, ["browDownLeft", "browDownRight"]);
  const eyeWide = pick(map, ["eyeWideLeft", "eyeWideRight"]);
  const jawOpen = pick(map, ["jawOpen"]);
  const noseSneer = pick(map, ["noseSneerLeft", "noseSneerRight"]);
  const lipPress = pick(map, ["mouthPressLeft", "mouthPressRight"]);
  const cheekSquint = pick(map, ["cheekSquintLeft", "cheekSquintRight"]);
  const mouthStretch = pick(map, ["mouthStretchLeft", "mouthStretchRight"]);
  const mouthUpperUp = pick(map, ["mouthUpperUpLeft", "mouthUpperUpRight"]);

  
  const scale = (val, maxVal) => clamp01(val / maxVal);

  const sSmile = scale(smile, 0.8);
  const sFrown = scale(frown, 0.2);
  const sBrowUp = scale(browUp, 0.3);
  const sBrowDown = scale(browDown, 0.3);
  const sEyeWide = scale(eyeWide, 0.4);
  const sJawOpen = scale(jawOpen, 0.6);
  const sNoseSneer = scale(noseSneer, 0.25);
  const sLipPress = scale(lipPress, 0.2);
  const sCheekSquint = scale(cheekSquint, 0.6);
  const sMouthStretch = scale(mouthStretch, 0.5);
  const sMouthUpperUp = scale(mouthUpperUp, 0.3);

  
  const happyRaw = Math.max(0, sSmile * 1.5 + sCheekSquint * 0.5 - sFrown);
  const sadRaw = Math.max(
    0,
    sFrown * 1.5 + sBrowUp * 1.0 + sLipPress * 0.5 - sSmile * 1.5,
  );
  const angryRaw = Math.max(
    0,
    sBrowDown * 1.8 + sLipPress * 1.2 + sNoseSneer * 0.8 - sSmile * 1.5,
  );
  const fearRaw = Math.max(
    0,
    sEyeWide * 1.5 + sBrowUp * 1.2 + sMouthStretch * 0.8 - sSmile * 1.5,
  );
  const surpriseRaw = Math.max(
    0,
    sJawOpen * 1.5 + sEyeWide * 1.2 - sFrown * 0.5,
  );
  const disgustRaw = Math.max(
    0,
    sNoseSneer * 2.0 + sMouthUpperUp * 1.0 + sFrown * 0.5 - sSmile,
  );

  const strongestSignal = Math.max(
    happyRaw,
    sadRaw,
    angryRaw,
    fearRaw,
    surpriseRaw,
    disgustRaw,
  );

  
  const neutralRaw = Math.max(0.05, 1.0 - strongestSignal);

  return normalizeEmotionPayload({
    angry: angryRaw * 100,
    disgust: disgustRaw * 100,
    fear: fearRaw * 100,
    happy: happyRaw * 100,
    sad: sadRaw * 100,
    surprise: surpriseRaw * 100,
    neutral: neutralRaw * 100,
  });
}

function getDominantEmotionFromScores(scores = {}) {
  let emotion = "neutral";
  let best = -1;

  for (const key of EMOTIONS) {
    const value = Number(scores[key] ?? 0);
    if (value > best) {
      best = value;
      emotion = key;
    }
  }

  return emotion;
}




function buildEmotionCNN() {
  const model = tf.sequential();

  
  model.add(
    tf.layers.conv2d({
      inputShape: [48, 48, 1],
      filters: 32,
      kernelSize: 3,
      padding: "same",
      activation: "relu",
    }),
  );
  model.add(tf.layers.batchNormalization());
  model.add(tf.layers.maxPooling2d({ poolSize: 2 }));
  model.add(tf.layers.dropout({ rate: 0.25 }));

  
  model.add(
    tf.layers.conv2d({
      filters: 64,
      kernelSize: 3,
      padding: "same",
      activation: "relu",
    }),
  );
  model.add(tf.layers.batchNormalization());
  model.add(tf.layers.maxPooling2d({ poolSize: 2 }));
  model.add(tf.layers.dropout({ rate: 0.25 }));

  
  model.add(
    tf.layers.conv2d({
      filters: 128,
      kernelSize: 3,
      padding: "same",
      activation: "relu",
    }),
  );
  model.add(tf.layers.batchNormalization());
  model.add(tf.layers.maxPooling2d({ poolSize: 2 }));
  model.add(tf.layers.dropout({ rate: 0.25 }));

  
  model.add(tf.layers.flatten());
  model.add(tf.layers.dense({ units: 128, activation: "relu" }));
  model.add(tf.layers.dropout({ rate: 0.5 }));
  model.add(tf.layers.dense({ units: 7, activation: "softmax" }));

  model.compile({
    optimizer: tf.train.adam(0.001),
    loss: "categoricalCrossentropy",
    metrics: ["accuracy"],
  });

  return model;
}

const CNN_MODEL_KEY = "indexeddb://fedmind-emotion-cnn-v3";


async function loadEmotionCNN() {
  if (emotionCnnModel) return emotionCnnModel;

  try {
    emotionCnnModel = await tf.loadLayersModel(CNN_MODEL_KEY);
    console.log("[FedMind] Loaded CNN emotion model from IndexedDB");
  } catch {
    try {
      console.log("[FedMind] Downloading pre-trained V1 Base Model from server...");
      emotionCnnModel = await tf.loadLayersModel("http://localhost:8000/storage/models/model_v1/model.json");
      await emotionCnnModel.save(CNN_MODEL_KEY);
      console.log("[FedMind] Successfully saved pre-trained model to IndexedDB");
    } catch (err) {
      console.error("[FedMind] Server model V1 not reachable, falling back to empty compile.", err);
      emotionCnnModel = buildEmotionCNN();
      await emotionCnnModel.save(CNN_MODEL_KEY);
    }
  }

  return emotionCnnModel;
}


function getEmotionCNN() {
  return emotionCnnModel;
}


function getCnnModelVersion() {
  return cnnModelVersion;
}


function setCnnModelVersion(version) {
  cnnModelVersion = version;
}


function cropFaceFromVideo(videoEl, landmarks) {
  if (!landmarks || !landmarks.length) return null;

  const face = landmarks[0];
  if (!face || !face.length) return null;

  
  let minX = 1,
    minY = 1,
    maxX = 0,
    maxY = 0;
  for (const pt of face) {
    if (pt.x < minX) minX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y > maxY) maxY = pt.y;
  }

  const w = videoEl.videoWidth;
  const h = videoEl.videoHeight;

  
  const pad = 0.25;
  const x1 = Math.max(0, Math.floor((minX - pad * 0.5) * w));
  const y1 = Math.max(0, Math.floor((minY - pad) * h));
  const x2 = Math.min(w, Math.ceil((maxX + pad * 0.5) * w));
  const y2 = Math.min(h, Math.ceil((maxY + pad * 0.2) * h));

  const cropW = x2 - x1;
  const cropH = y2 - y1;
  if (cropW < 10 || cropH < 10) return null;

  
  const canvas = document.createElement("canvas");
  canvas.width = 48;
  canvas.height = 48;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(videoEl, x1, y1, cropW, cropH, 0, 0, 48, 48);

  
  const imageData = ctx.getImageData(0, 0, 48, 48);
  const grayscale = new Float32Array(48 * 48);
  for (let i = 0; i < 48 * 48; i++) {
    const r = imageData.data[i * 4];
    const g = imageData.data[i * 4 + 1];
    const b = imageData.data[i * 4 + 2];
    grayscale[i] = (0.299 * r + 0.587 * g + 0.114 * b) / 255.0;
  }

  return tf.tensor4d(grayscale, [1, 48, 48, 1]);
}


async function predictEmotionCNN(faceTensor) {
  if (!emotionCnnModel || !faceTensor) return null;

  const prediction = emotionCnnModel.predict(faceTensor);
  const probs = await prediction.data();
  prediction.dispose();

  const scores = {};
  for (let i = 0; i < EMOTION_LABELS.length; i++) {
    scores[EMOTION_LABELS[i]] = probs[i] * 100;
  }

  return normalizeEmotionPayload(scores);
}



async function createLandmarker() {
  let lastError = null;

  for (const wasmBaseUrl of WASM_BASE_URLS) {
    try {
      const vision = await FilesetResolver.forVisionTasks(wasmBaseUrl);

      for (const modelAssetPath of MODEL_ASSET_URLS) {
        try {
          const landmarker = await FaceLandmarker.createFromOptions(vision, {
            baseOptions: {
              modelAssetPath,
            },
            runningMode: "VIDEO",
            numFaces: 1,
            outputFaceBlendshapes: true,
            outputFacialTransformationMatrixes: false,
          });

          return landmarker;
        } catch (error) {
          lastError = error;
        }
      }
    } catch (error) {
      lastError = error;
    }
  }

  throw lastError || new Error("Unable to load face landmarker model.");
}

async function loadFaceModels() {
  if (!loadPromise) {
    loadPromise = (async () => {
      faceLandmarker = await createLandmarker();
      
      await loadEmotionCNN();
      return faceLandmarker;
    })();
  }
  return loadPromise;
}


async function detectFaceEmotion(videoEl) {
  const zeroScores = {
    angry: 0,
    disgust: 0,
    fear: 0,
    happy: 0,
    sad: 0,
    surprise: 0,
    neutral: 0,
  };

  if (!videoEl) {
    return {
      faceFound: false,
      scores: zeroScores,
      dominantEmotion: "neutral",
      source: "none",
    };
  }

  if (!faceLandmarker) {
    await loadFaceModels();
  }

  if (!faceLandmarker) {
    return {
      faceFound: false,
      scores: zeroScores,
      dominantEmotion: "neutral",
      source: "none",
    };
  }

  const result = faceLandmarker.detectForVideo(videoEl, performance.now());
  const hasFace = Boolean(result?.faceLandmarks?.length);

  if (!hasFace) {
    return {
      faceFound: false,
      scores: zeroScores,
      dominantEmotion: "neutral",
      source: "none",
    };
  }

  
  let scores = null;
  let source = "blendshape";

  if (emotionCnnModel && getCnnModelVersion() > 0) {
    let faceTensor = null;
    try {
      faceTensor = cropFaceFromVideo(videoEl, result.faceLandmarks);
      if (faceTensor) {
        scores = await predictEmotionCNN(faceTensor);
        source = "cnn";
      }
    } catch (err) {
      console.warn(
        "[FedMind] CNN prediction failed, falling back to blendshapes:",
        err.message,
      );
    } finally {
      if (faceTensor) faceTensor.dispose();
    }
  }

  
  const categories = result?.faceBlendshapes?.[0]?.categories ?? [];
  const blendScores = deriveEmotionScores(categories);

  if (scores) {
    
    
    
    
    const cnnWeight = 0.20;
    const blendWeight = 0.80;
    
    const ensembled = {};
    for (const key of EMOTION_LABELS) {
      ensembled[key] = (scores[key] * cnnWeight) + (blendScores[key] * blendWeight);
    }
    
    scores = normalizeEmotionPayload(ensembled);
    source = "ensemble";
  } else {
    
    scores = blendScores;
    source = "blendshape";
  }

  const dominantEmotion = getDominantEmotionFromScores(scores);

  return {
    faceFound: true,
    scores,
    dominantEmotion,
    source,
    landmarks: result.faceLandmarks,
  };
}

function deserializeWeights(weightSpecs) {
  return weightSpecs.map((spec) => tf.tensor(spec.values, spec.shape));
}

export {
  buildEmotionCNN,
  cropFaceFromVideo,
  deserializeWeights,
  detectFaceEmotion,
  getEmotionCNN,
  getCnnModelVersion,
  loadEmotionCNN,
  loadFaceModels,
  predictEmotionCNN,
  setCnnModelVersion,
  CNN_MODEL_KEY,
  EMOTION_LABELS,
};
