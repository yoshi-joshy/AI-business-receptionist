type Fields = Record<string, unknown>;

const SENSITIVE = /secret|token|key|password|authorization|cookie|email|phone|address|customer|content|description/i;

function clean(fields: Fields): Fields {
  return Object.fromEntries(
    Object.entries(fields).map(([k, v]) => {
      if (v instanceof Error) return [k, { name: v.name, message: v.message }];
      return [k, SENSITIVE.test(k) ? "[redacted]" : v];
    }),
  );
}

function write(level: "info" | "warn" | "error", event: string, fields: Fields = {}) {
  console[level](JSON.stringify({ ...clean(fields), level, event, time: new Date().toISOString() }));
}

/** Structured JSON logs. Personal data and credentials are redacted by field name. */
export const log = {
  info: (event: string, fields?: Fields) => write("info", event, fields),
  warn: (event: string, fields?: Fields) => write("warn", event, fields),
  error: (event: string, fields?: Fields) => write("error", event, fields),
};
