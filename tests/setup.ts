import { vi } from "vitest";

// after() needs a Next.js request scope; tests call the dispatcher explicitly instead.
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: () => {} }));
vi.spyOn(console, "info").mockImplementation(() => {});
vi.spyOn(console, "warn").mockImplementation(() => {});
