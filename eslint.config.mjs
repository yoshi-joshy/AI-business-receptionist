import next from "eslint-config-next/core-web-vitals";
import ts from "eslint-config-next/typescript";

const config = [
  ...next,
  ...ts,
  { ignores: [".next/**", "next-env.d.ts", "src/types/database.ts", "supabase/.temp/**"] },
  {
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
    },
  },
  {
    // The service-role client must never be importable from UI code.
    files: ["src/components/**/*"],
    rules: {
      "no-restricted-imports": ["error", { paths: ["@/lib/supabase/admin", "@/lib/env"].map((name) => ({ name, message: "Server only." })) }],
    },
  },
];
export default config;
