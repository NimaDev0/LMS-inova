/** Resource sampler: system CPU/RAM from Node + server process metrics from PowerShell. */
import { spawn } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { createWriteStream } from "node:fs";
import { HERE } from "./util.mjs";

function cpuSnapshot() {
  const cpus = os.cpus();
  let idle = 0;
  let total = 0;
  for (const cpu of cpus) {
    for (const key of Object.keys(cpu.times)) total += cpu.times[key];
    idle += cpu.times.idle;
  }
  return { idle, total };
}

/**
 * @returns {{stop: () => Promise<object>}}
 */
export function startMonitor({ serverPid, outDir, intervalMs = 2000, dbPath, drive = "D", maxMinutes = 120 }) {
  const csvPath = path.join(outDir, "resources.csv");
  const stream = createWriteStream(csvPath, { flags: "w" });
  stream.write(
    "ts,phase,sysCpuPct,freeMemMb,totalMemMb,serverCpuPct1Core,serverCpuPctMachine,serverWsMb,serverPrivMb,threads,handles,nodeTotalWsMb,diskFreeGb,dbMb,walMb,shmMb\n"
  );

  const samples = [];
  let phase = "init";
  let lastCpu = cpuSnapshot();
  let lastT = Date.now();

  const psScript = path.join(HERE, "powershell", "sampler.ps1");
  const child = spawn(
    "powershell.exe",
    [
      "-NoProfile",
      "-NonInteractive",
      "-ExecutionPolicy",
      "Bypass",
      "-File",
      psScript,
      "-ServerPid",
      String(serverPid ?? 0),
      "-IntervalMs",
      String(intervalMs),
      "-DbPath",
      dbPath ?? "",
      "-Drive",
      drive,
      "-MaxMinutes",
      String(maxMinutes),
    ],
    { stdio: ["ignore", "pipe", "pipe"], windowsHide: true }
  );

  let buffer = "";
  child.stdout.on("data", (chunk) => {
    buffer += chunk.toString("utf8");
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      const parts = line.trim().split(",");
      if (parts.length < 11) continue;
      const [
        ts,
        cpuSeconds,
        ws,
        priv,
        threads,
        handles,
        nodeWs,
        diskFree,
        dbBytes,
        walBytes,
        shmBytes,
      ] = parts;
      if (cpuSeconds === "GONE") {
        samples.push({ ts: Number(ts), phase, serverGone: true, sysCpuPct: null });
        stream.write(`${ts},${phase},,,,,,,,,GONE,,,,\n`);
        continue;
      }
      const now = Date.now();
      const snap = cpuSnapshot();
      const dTotal = snap.total - lastCpu.total;
      const dIdle = snap.idle - lastCpu.idle;
      const sysCpuPct = dTotal > 0 ? ((dTotal - dIdle) / dTotal) * 100 : 0;
      const dt = Math.max(1, now - lastT) / 1000;
      lastCpu = snap;
      lastT = now;

      const prev = samples.length ? samples[samples.length - 1] : null;
      const cpuSec = Number(cpuSeconds);
      const dCpu = prev && prev.serverCpuSeconds !== undefined ? cpuSec - prev.serverCpuSeconds : 0;
      const serverCpuPct1 = prev && dCpu >= 0 ? (dCpu / dt) * 100 : 0;
      const sample = {
        ts: Number(ts),
        phase,
        sysCpuPct,
        freeMemMb: os.freemem() / 1048576,
        totalMemMb: os.totalmem() / 1048576,
        serverCpuSeconds: cpuSec,
        serverCpuPct1Core: serverCpuPct1,
        serverCpuPctMachine: serverCpuPct1 / os.cpus().length,
        serverWsMb: Number(ws) / 1048576,
        serverPrivMb: Number(priv) / 1048576,
        threads: Number(threads),
        handles: Number(handles),
        nodeTotalWsMb: Number(nodeWs) / 1048576,
        diskFreeGb: Number(diskFree) / 1073741824,
        dbMb: Number(dbBytes) / 1048576,
        walMb: Number(walBytes) / 1048576,
        shmMb: Number(shmBytes) / 1048576,
      };
      samples.push(sample);
      stream.write(
        [
          sample.ts,
          phase,
          sample.sysCpuPct.toFixed(2),
          sample.freeMemMb.toFixed(1),
          sample.totalMemMb.toFixed(0),
          sample.serverCpuPct1Core.toFixed(2),
          sample.serverCpuPctMachine.toFixed(2),
          sample.serverWsMb.toFixed(1),
          sample.serverPrivMb.toFixed(1),
          sample.threads,
          sample.handles,
          sample.nodeTotalWsMb.toFixed(1),
          sample.diskFreeGb.toFixed(2),
          sample.dbMb.toFixed(2),
          sample.walMb.toFixed(2),
          sample.shmMb.toFixed(2),
        ].join(",") + "\n"
      );
    }
  });
  child.stderr.on("data", () => {});

  return {
    setPhase(next) {
      phase = next;
    },
    samples,
    get serverGone() {
      return samples.some((s) => s.serverGone);
    },
    /**
     * Aggregate resource usage restricted to a phase/window.
     */
    aggregate(fromTs = 0, toTs = Number.MAX_SAFE_INTEGER) {
      const rows = samples.filter(
        (s) => !s.serverGone && s.ts >= fromTs && s.ts <= toTs && s.sysCpuPct !== null
      );
      if (!rows.length) return { samples: 0 };
      const nums = (key) => rows.map((r) => r[key]).filter((v) => Number.isFinite(v));
      const avg = (key) => {
        const v = nums(key);
        return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
      };
      const max = (key) => {
        const v = nums(key);
        return v.length ? Math.max(...v) : null;
      };
      const min = (key) => {
        const v = nums(key);
        return v.length ? Math.min(...v) : null;
      };
      return {
        samples: rows.length,
        sysCpuAvg: avg("sysCpuPct"),
        sysCpuPeak: max("sysCpuPct"),
        serverCpuAvg1Core: avg("serverCpuPct1Core"),
        serverCpuPeak1Core: max("serverCpuPct1Core"),
        serverRamAvgMb: avg("serverWsMb"),
        serverRamPeakMb: max("serverWsMb"),
        serverRamEndMb: rows[rows.length - 1]?.serverWsMb ?? null,
        serverRamStartMb: rows[0]?.serverWsMb ?? null,
        freeMemMinMb: min("freeMemMb"),
        freeMemAvgMb: avg("freeMemMb"),
        threadsPeak: max("threads"),
        handlesPeak: max("handles"),
        nodeTotalRamPeakMb: max("nodeTotalWsMb"),
        diskFreeMinGb: min("diskFreeGb"),
        dbStartMb: rows[0]?.dbMb ?? null,
        dbEndMb: rows[rows.length - 1]?.dbMb ?? null,
        walPeakMb: max("walMb"),
        shmPeakMb: max("shmMb"),
      };
    },
    async stop() {
      child.kill();
      await new Promise((resolve) => {
        stream.end(resolve);
        setTimeout(resolve, 1500);
      });
      return csvPath;
    },
  };
}
