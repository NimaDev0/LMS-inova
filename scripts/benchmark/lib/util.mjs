/**
 * UPDATE 11 — Benchmark harness utilities
 * Independent of application logic. Never imported by the app.
 */
import { createWriteStream, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const HERE = path.dirname(path.dirname(fileURLToPath(import.meta.url))); // scripts/benchmark
export const APP_DIR = path.resolve(HERE, "../.."); // inova-ai-center
export const WORKSPACE_DIR = path.resolve(APP_DIR, "..");
export const RESULTS_ROOT = path.join(WORKSPACE_DIR, "benchmark-results", "update-11");

export function parseArgs(argv = process.argv.slice(2)) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith("--")) continue;
    const key = token.slice(2);
    const next = argv[i + 1];
    if (next === undefined || next.startsWith("--")) {
      out[key] = true;
    } else {
      out[key] = next;
      i += 1;
    }
  }
  return out;
}

export function num(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export function ensureDir(dir) {
  mkdirSync(dir, { recursive: true });
  return dir;
}

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** mulberry32 — deterministic, reproducible scenarios across runs */
export function rng(seed) {
  let a = seed >>> 0;
  return function next() {
    a += 0x6d2b79f5;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function pick(list, random) {
  if (!list || list.length === 0) return null;
  return list[Math.floor(random() * list.length) % list.length];
}

export function round(value, digits = 2) {
  if (value === null || value === undefined || !Number.isFinite(value)) return null;
  const f = 10 ** digits;
  return Math.round(value * f) / f;
}

/** Minimal streaming CSV writer (keeps memory flat for long 15-minute stages). */
export function openCsv(filePath, columns) {
  const stream = createWriteStream(filePath, { flags: "w" });
  stream.write(`${columns.join(",")}\n`);
  let closed = false;
  return {
    write(row) {
      const line = columns
        .map((c) => {
          const v = row[c];
          if (v === null || v === undefined) return "";
          if (typeof v === "number") return Number.isFinite(v) ? String(Math.round(v * 100) / 100) : "";
          const s = String(v);
          return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
        })
        .join(",");
      if (!stream.write(`${line}\n`)) {
        // Backpressure: pause ingestion briefly rather than buffering gigabytes.
        stream.emit("drain-needed");
      }
    },
    async close() {
      if (closed) return;
      closed = true;
      await new Promise((resolve) => stream.end(resolve));
    },
  };
}

export function nowIso() {
  return new Date().toISOString();
}

export function safeLabel(label) {
  return String(label).replace(/[^a-zA-Z0-9._-]+/g, "-");
}
