import * as tf from "@tensorflow/tfjs";
import { deriveSupportLabel, getDominantEmotion } from "./mentalHealth";
import {
  syncFlWeights,
  getFlGlobal,
  submitWeightUpdate,
  getModelVersion,
  getModelWeights,
} from "../client/api";
import {
  getEmotionCNN,
  loadEmotionCNN,
  setCnnModelVersion,
  CNN_MODEL_KEY,
  EMOTION_LABELS,
} from "./faceEmotion";

const MODEL_KEY = "indexeddb://fedmind-support-model";
const SAMPLE_KEY = "fedmind_support_samples";
const CNN_SAMPLE_KEY = "fedmind_cnn_samples";
const MODEL_NAME = "support_model";
const CNN_MODEL_NAME = "emotion_cnn";
const LABELS = ["low", "medium", "high"];

function getClientId() {
  const key = "fedmind_device_id";
  let id = localStorage.getItem(key);
  if (!id) {
    id = `device_${crypto.randomUUID()}`;
    localStorage.setItem(key, id);
  }
  return id;
}

function buildSupportModel() {
  const model = tf.sequential();
  model.add(
    tf.layers.dense({ inputShape: [8], units: 16, activation: "relu" }),
  );
  model.add(tf.layers.dense({ units: 12, activation: "relu" }));
  model.add(tf.layers.dense({ units: 3, activation: "softmax" }));
  model.compile({
    optimizer: tf.train.adam(0.01),
    loss: "categoricalCrossentropy",
    metrics: ["accuracy"],
  });
  return model;
}

async function loadSupportModel() {
  try {
    return await tf.loadLayersModel(MODEL_KEY);
  } catch {
    const model = buildSupportModel();
    await model.save(MODEL_KEY);
    return model;
  }
}

function emotionScoresToFeatures(scores = {}, phqScore = 0) {
  const ordered = [
    "angry",
    "disgust",
    "fear",
    "happy",
    "sad",
    "surprise",
    "neutral",
  ];
  const vector = ordered.map((emotion) => Number(scores[emotion] ?? 0) / 100);
  vector.push(Number(phqScore ?? 0) / 27);
  return vector;
}

function labelToOneHot(label) {
  const index = LABELS.indexOf(String(label || "low"));
  const vector = [0, 0, 0];
  vector[index >= 0 ? index : 0] = 1;
  return vector;
}

function getStoredSamples() {
  try {
    return JSON.parse(localStorage.getItem(SAMPLE_KEY) || "[]");
  } catch {
    return [];
  }
}

function setStoredSamples(samples) {
  localStorage.setItem(SAMPLE_KEY, JSON.stringify(samples));
}

function addLocalSample(sample) {
  const current = getStoredSamples();
  current.push({ ...sample, ts: Date.now() });
  setStoredSamples(current.slice(-200));
  return current.length;
}

function getSampleCount() {
  return getStoredSamples().length;
}

async function trainLocalModel(model) {
  const samples = getStoredSamples();
  if (samples.length < 12) {
    return { trained: false, sampleCount: samples.length };
  }

  const xs = tf.tensor2d(samples.map((sample) => sample.features));
  const ys = tf.tensor2d(samples.map((sample) => labelToOneHot(sample.label)));

  await model.fit(xs, ys, {
    epochs: 6,
    batchSize: 8,
    shuffle: true,
    validationSplit: 0.1,
  });

  xs.dispose();
  ys.dispose();
  await model.save(MODEL_KEY);
  return { trained: true, sampleCount: samples.length };
}

function serializeWeights(model) {
  return model.getWeights().map((tensor) => ({
    shape: tensor.shape,
    values: Array.from(tensor.dataSync()),
  }));
}

function deserializeWeights(weightSpecs) {
  return weightSpecs.map((spec) => tf.tensor(spec.values, spec.shape));
}

async function syncGlobalWeights(model, token) {
  const response = await getFlGlobal(MODEL_NAME);
  if (response?.weights?.length) {
    model.setWeights(deserializeWeights(response.weights));
    await model.save(MODEL_KEY);
  }
  return response;
}

async function trainAndSyncIfNeeded(
  model,
  authToken,
  { phqScore, scores, dominantEmotion, confirmedEmotion },
) {
  const label = deriveSupportLabel(
    phqScore,
    confirmedEmotion || dominantEmotion,
  );
  addLocalSample({
    features: emotionScoresToFeatures(scores, phqScore),
    label,
  });

  const { trained, sampleCount } = await trainLocalModel(model);
  if (!trained) {
    return { trained: false, sampleCount };
  }

  const update = await syncFlWeights({
    client_id: getClientId(),
    model_name: MODEL_NAME,
    weights: serializeWeights(model),
    sample_count: sampleCount,
  });

  if (update?.weights?.length) {
    model.setWeights(deserializeWeights(update.weights));
    await model.save(MODEL_KEY);
  }

  return { trained: true, sampleCount, update };
}




function getCnnSamples() {
  try {
    return JSON.parse(localStorage.getItem(CNN_SAMPLE_KEY) || "[]");
  } catch {
    return [];
  }
}

function setCnnSamples(samples) {
  localStorage.setItem(CNN_SAMPLE_KEY, JSON.stringify(samples));
}


function addCnnSample(features, emotionLabel) {
  const samples = getCnnSamples();
  const labelIndex = EMOTION_LABELS.indexOf(emotionLabel);
  if (labelIndex < 0) return samples.length;

  samples.push({
    features,
    label: labelIndex,
    ts: Date.now(),
  });
  setCnnSamples(samples.slice(-500));
  return samples.length;
}

function getCnnSampleCount() {
  return getCnnSamples().length;
}


function serializeLastLayerWeights(model) {
  const allWeights = model.getWeights();
  
  const lastLayerWeights = allWeights.slice(-2);
  return lastLayerWeights.map((tensor) => ({
    shape: tensor.shape,
    values: Array.from(tensor.dataSync()),
  }));
}


async function trainCnnLastLayer(model) {
  const samples = getCnnSamples();
  if (samples.length < 5) {
    return { trained: false, sampleCount: samples.length };
  }

  
  for (let i = 0; i < model.layers.length - 1; i++) {
    model.layers[i].trainable = false;
  }
  model.layers[model.layers.length - 1].trainable = true;

  
  model.compile({
    optimizer: tf.train.adam(0.0005),
    loss: "categoricalCrossentropy",
    metrics: ["accuracy"],
  });

  
  
  const flatFeatures = new Float32Array(samples.length * 48 * 48);
  for (let i = 0; i < samples.length; i++) {
    flatFeatures.set(samples[i].features, i * 48 * 48);
  }

  const xs = tf.tensor4d(
    flatFeatures,
    [samples.length, 48, 48, 1],
  );
  const ys = tf.oneHot(
    tf.tensor1d(
      samples.map((s) => s.label),
      "int32",
    ),
    7,
  );

  await model.fit(xs, ys, {
    epochs: 3,
    batchSize: Math.min(16, samples.length),
    shuffle: true,
  });

  xs.dispose();
  ys.dispose();

  
  for (const layer of model.layers) {
    layer.trainable = true;
  }

  await model.save(CNN_MODEL_KEY);
  return { trained: true, sampleCount: samples.length };
}


async function trainCnnAndSubmit(confirmedEmotion, faceCropData) {
  const cnnModel = getEmotionCNN();
  if (!cnnModel) {
    console.warn("[FedMind] CNN model not ready");
    return { trained: false };
  }

  
  if (faceCropData && confirmedEmotion) {
    addCnnSample(faceCropData, confirmedEmotion);
  }

  
  const { trained, sampleCount } = await trainCnnLastLayer(cnnModel);
  if (!trained) {
    return { trained: false, sampleCount };
  }

  
  try {
    const lastLayerWeights = serializeLastLayerWeights(cnnModel);
    console.log("Saving CNN weights");
    const result = await submitWeightUpdate({
      client_id: getClientId(),
      model_name: CNN_MODEL_NAME,
      weights: lastLayerWeights,
      sample_count: sampleCount,
    });
    return { trained: true, sampleCount, queueSize: result?.queue_size };
  } catch (err) {
    console.warn("[FedMind] Weight update submission failed:", err.message);
    return { trained: true, sampleCount, submitError: err.message };
  }
}


async function checkAndUpdateCnnModel() {
  try {
    const versionInfo = await getModelVersion(CNN_MODEL_NAME);
    if (!versionInfo?.available) return false;

    const currentVersion = Number(
      localStorage.getItem("fedmind_cnn_version") || "0",
    );
    if (versionInfo.version <= currentVersion) return false;

    
    const weightsData = await getModelWeights(
      CNN_MODEL_NAME,
      versionInfo.version,
    );
    if (!weightsData || !Array.isArray(weightsData)) return false;

    const cnnModel = getEmotionCNN();
    if (!cnnModel) return false;

    
    const newTensors = deserializeWeights(weightsData);
    const currentWeights = cnnModel.getWeights();

    
    const updatedWeights = [...currentWeights.slice(0, -2), ...newTensors];
    cnnModel.setWeights(updatedWeights);

    
    await cnnModel.save(CNN_MODEL_KEY);

    localStorage.setItem("fedmind_cnn_version", String(versionInfo.version));
    setCnnModelVersion(versionInfo.version);
    console.log(
      `[FedMind] CNN model upgraded to version ${versionInfo.version} with global weights`,
    );
    return true;
  } catch (err) {
    console.warn("[FedMind] Model version sync failed:", err.message);
    return false;
  }
}

export {
  LABELS,
  addCnnSample,
  addLocalSample,
  buildSupportModel,
  checkAndUpdateCnnModel,
  emotionScoresToFeatures,
  getClientId,
  getCnnSampleCount,
  getCnnSamples,
  getSampleCount,
  getStoredSamples,
  loadSupportModel,
  serializeLastLayerWeights,
  serializeWeights,
  syncGlobalWeights,
  trainAndSyncIfNeeded,
  trainCnnAndSubmit,
  trainCnnLastLayer,
};
