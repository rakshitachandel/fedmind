from __future__ import annotations

from typing import Any
import numpy as np


def normalize_weights(weights: list[dict[str, Any]]) -> list[dict[str, Any]]:
    normalized = []
    for item in weights:
        values = np.asarray(item["values"], dtype=np.float32)
        shape = tuple(item["shape"])
        normalized.append({"shape": list(shape), "values": values.reshape(-1).astype(float).tolist()})
    return normalized


def average_weight_sets(base: list[dict[str, Any]], incoming: list[dict[str, Any]], base_count: int, incoming_count: int) -> list[dict[str, Any]]:
    if not base:
        return normalize_weights(incoming)
    if len(base) != len(incoming):
        raise ValueError("Weight list length mismatch")

    total = max(base_count + incoming_count, 1)
    merged: list[dict[str, Any]] = []
    for b, i in zip(base, incoming):
        b_arr = np.asarray(b["values"], dtype=np.float32).reshape(b["shape"])
        i_arr = np.asarray(i["values"], dtype=np.float32).reshape(i["shape"])
        if b_arr.shape != i_arr.shape:
            raise ValueError("Weight shape mismatch")
        avg = (b_arr * base_count + i_arr * incoming_count) / total
        merged.append({"shape": list(avg.shape), "values": avg.reshape(-1).astype(float).tolist()})
    return merged



def fedavg(weight_sets: list[list[dict[str, Any]]], sample_counts: list[int]) -> list[dict[str, Any]]:
    if not weight_sets:
        return []
    if len(weight_sets) == 1:
        return normalize_weights(weight_sets[0])

    total_samples = sum(sample_counts) or 1
    num_layers = len(weight_sets[0])

    aggregated: list[dict[str, Any]] = []
    for layer_idx in range(num_layers):
        shape = tuple(weight_sets[0][layer_idx]["shape"])
        acc = np.zeros(shape, dtype=np.float64)
        for client_idx, ws in enumerate(weight_sets):
            layer = ws[layer_idx]
            arr = np.asarray(layer["values"], dtype=np.float64).reshape(shape)
            weight = sample_counts[client_idx] / total_samples
            acc += arr * weight
        aggregated.append({
            "shape": list(shape),
            "values": acc.reshape(-1).astype(float).tolist(),
        })
    return aggregated


def aggregate_gradients(gradient_sets: list[list[dict[str, Any]]], sample_counts: list[int]) -> list[dict[str, Any]]:
    if not gradient_sets:
        return []
    if len(gradient_sets) == 1:
        return normalize_weights(gradient_sets[0])

    total_samples = sum(sample_counts) or 1
    num_layers = len(gradient_sets[0])

    aggregated: list[dict[str, Any]] = []
    for layer_idx in range(num_layers):
        shape = tuple(gradient_sets[0][layer_idx]["shape"])
        acc = np.zeros(shape, dtype=np.float64)
        for client_idx, gs in enumerate(gradient_sets):
            layer = gs[layer_idx]
            arr = np.asarray(layer["values"], dtype=np.float64).reshape(shape)
            weight = sample_counts[client_idx] / total_samples
            acc += arr * weight
        aggregated.append({
            "shape": list(shape),
            "values": acc.reshape(-1).astype(float).tolist(),
        })
    return aggregated


def apply_differential_privacy(
    weights: list[dict[str, Any]],
    epsilon: float = 1.0,
    clip_norm: float = 1.0,
    seed: int | None = None,
) -> list[dict[str, Any]]:
    rng = np.random.default_rng(seed)
    base_sigma = clip_norm / max(epsilon, 1e-6)
    sigma = min(base_sigma, 0.005)

    noisy: list[dict[str, Any]] = []
    for layer in weights:
        shape = tuple(layer["shape"])
        arr = np.asarray(layer["values"], dtype=np.float64).reshape(shape)

        noise = rng.normal(0.0, sigma, size=shape)
        arr = arr + noise

        noisy.append({
            "shape": list(shape),
            "values": arr.reshape(-1).astype(float).tolist(),
        })
    return noisy


def apply_gradients_to_weights(
    base_weights: list[dict[str, Any]],
    gradients: list[dict[str, Any]],
    learning_rate: float = 0.01,
) -> list[dict[str, Any]]:
    if len(base_weights) != len(gradients):
        raise ValueError("Weights and gradients length mismatch")

    updated: list[dict[str, Any]] = []
    for w, g in zip(base_weights, gradients):
        shape = tuple(w["shape"])
        w_arr = np.asarray(w["values"], dtype=np.float64).reshape(shape)
        g_arr = np.asarray(g["values"], dtype=np.float64).reshape(shape)
        new_arr = w_arr - learning_rate * g_arr
        updated.append({
            "shape": list(shape),
            "values": new_arr.reshape(-1).astype(float).tolist(),
        })
    return updated
