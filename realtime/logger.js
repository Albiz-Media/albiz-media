// Minimal structured logger for the realtime server (OBS-1, partial close).
// No external APM/alerting vendor wired up — just leveled, timestamped,
// one-JSON-object-per-line output, so this process's stdout stops being
// totally unobservable. Wiring an actual observability vendor (Sentry,
// Datadog, etc.) is still an open decision for the project owner — this
// only closes the "there is nothing at all" gap for this one process.

function log(level, message, meta) {
  const entry = {
    ts: new Date().toISOString(),
    level,
    message,
    ...(meta || {}),
  };
  const line = JSON.stringify(entry);
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

module.exports = {
  info: (message, meta) => log("info", message, meta),
  warn: (message, meta) => log("warn", message, meta),
  error: (message, meta) => {
    const safeMeta =
      meta && meta.error instanceof Error
        ? { ...meta, error: { message: meta.error.message, stack: meta.error.stack } }
        : meta;
    log("error", message, safeMeta);
  },
};
