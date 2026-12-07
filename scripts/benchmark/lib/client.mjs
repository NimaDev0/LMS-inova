/** Raw node:http client with keep-alive, TTFB and full-body timing. No app code involved. */
import http from "node:http";
import https from "node:https";

export function createClient({ baseUrl, maxSockets = 1024, defaultTimeoutMs = 30000 }) {
  const target = new URL(baseUrl);
  const isHttps = target.protocol === "https:";
  const AgentCtor = isHttps ? https.Agent : http.Agent;
  const agent = new AgentCtor({
    keepAlive: true,
    maxSockets,
    maxFreeSockets: Math.min(512, maxSockets),
    keepAliveMsecs: 15000,
    timeout: 60000,
  });

  function request(spec) {
    const {
      path,
      method = "GET",
      cookie,
      body,
      headers = {},
      timeoutMs = defaultTimeoutMs,
      hostHeader,
    } = spec;

    return new Promise((resolve) => {
      const start = process.hrtime.bigint();
      let firstByte = null;
      let settled = false;
      const finish = (result) => {
        if (settled) return;
        settled = true;
        resolve(result);
      };

      const req = (isHttps ? https : http).request(
        {
          protocol: target.protocol,
          hostname: target.hostname,
          port: target.port,
          path,
          method,
          agent,
          headers: {
            accept: "*/*",
            "accept-encoding": "gzip, deflate",
            "accept-language": "fa-IR,fa;q=0.9,en;q=0.8",
            "user-agent": "inova-benchmark/1.0 (update-11)",
            ...(hostHeader ? { host: hostHeader } : {}),
            ...(cookie ? { cookie } : {}),
            ...(body ? { "content-length": Buffer.byteLength(body) } : {}),
            ...headers,
          },
        },
        (res) => {
          firstByte = process.hrtime.bigint();
          let bytes = 0;
          res.on("data", (chunk) => {
            bytes += chunk.length;
          });
          res.on("end", () => {
            const end = process.hrtime.bigint();
            finish({
              status: res.statusCode ?? 0,
              bytes,
              ttfbMs: Number(firstByte - start) / 1e6,
              totalMs: Number(end - start) / 1e6,
              location: res.headers.location ?? null,
              error: null,
            });
          });
          res.on("aborted", () => {
            const end = process.hrtime.bigint();
            finish({
              status: 0,
              bytes,
              ttfbMs: firstByte ? Number(firstByte - start) / 1e6 : null,
              totalMs: Number(end - start) / 1e6,
              error: "aborted",
            });
          });
          res.on("error", () => {
            const end = process.hrtime.bigint();
            finish({
              status: 0,
              bytes,
              ttfbMs: firstByte ? Number(firstByte - start) / 1e6 : null,
              totalMs: Number(end - start) / 1e6,
              error: "response_error",
            });
          });
        }
      );

      req.setTimeout(timeoutMs, () => {
        req.destroy(new Error("__timeout__"));
      });

      req.on("error", (err) => {
        const end = process.hrtime.bigint();
        const code = err?.message === "__timeout__" ? "timeout" : err?.code || "network_error";
        finish({
          status: 0,
          bytes: 0,
          ttfbMs: firstByte ? Number(firstByte - start) / 1e6 : null,
          totalMs: Number(end - start) / 1e6,
          error: code === "ECONNRESET" ? "reset" : code,
        });
      });

      if (body) req.write(body);
      req.end();
    });
  }

  return {
    request,
    destroy() {
      agent.destroy();
    },
  };
}
