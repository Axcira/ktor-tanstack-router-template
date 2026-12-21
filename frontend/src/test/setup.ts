import { Blob as NodeBlob } from "node:buffer";
import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, vi } from "vitest";
import { resetAccountIndexRecovery } from "@/lib/authuser";
import { server } from "./msw";

vi.mock("@tanstack/react-devtools", () => ({
  TanStackDevtools: () => null,
}));

vi.mock("@tanstack/react-router-devtools", () => ({
  TanStackRouterDevtoolsPanel: () => null,
}));

Object.defineProperty(window, "matchMedia", {
  writable: true,
  configurable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  }),
});

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

globalThis.ResizeObserver = ResizeObserverStub;

/** Vitest 5 + jsdom 31.3+: native createObjectURL throws on jsdom Blob/File (vitest#12288). */
const blobToObjectUrl = new WeakMap<Blob, string>();
const objectUrlToBlob = new Map<string, Blob>();
let objectUrlCounter = 0;

function stubCreateObjectURL(blob: Blob): string {
  const existing = blobToObjectUrl.get(blob);
  if (existing) return existing;
  const url = `blob:vitest-stub-${++objectUrlCounter}`;
  blobToObjectUrl.set(blob, url);
  objectUrlToBlob.set(url, blob);
  return url;
}

function stubRevokeObjectURL(url: string): void {
  const blob = objectUrlToBlob.get(url);
  if (!blob) return;
  blobToObjectUrl.delete(blob);
  objectUrlToBlob.delete(url);
}

const nativeCreateObjectURL = URL.createObjectURL.bind(URL);
const nativeRevokeObjectURL = URL.revokeObjectURL.bind(URL);

URL.createObjectURL = (blob: Blob) => {
  try {
    return nativeCreateObjectURL(blob);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (message.includes("Vitest cannot read the bytes of a jsdom Blob")) {
      return stubCreateObjectURL(blob);
    }
    throw error;
  }
};

URL.revokeObjectURL = (url: string) => {
  if (objectUrlToBlob.has(url)) {
    stubRevokeObjectURL(url);
    return;
  }
  nativeRevokeObjectURL(url);
};

async function toNodeBlob(blob: Blob): Promise<Blob> {
  if (blob instanceof NodeBlob) return blob as Blob;
  const bytes = await blob.arrayBuffer();
  return new NodeBlob([bytes], { type: blob.type }) as Blob;
}

async function normalizeFetchBody(
  body: BodyInit | null | undefined,
): Promise<BodyInit | null | undefined> {
  if (body == null || typeof body === "string") return body;
  if (body instanceof FormData) {
    const normalized = new FormData();
    for (const [key, value] of body.entries()) {
      if (typeof value === "string") {
        normalized.append(key, value);
      } else {
        normalized.append(key, await toNodeBlob(value));
      }
    }
    return normalized;
  }
  if (body instanceof Blob) return toNodeBlob(body);
  return body;
}

function installFetchBodyNormalizer() {
  const nativeFetch = globalThis.fetch.bind(globalThis);
  globalThis.fetch = async (input, init) => {
    if (init?.body != null) {
      const body = await normalizeFetchBody(init.body);
      return nativeFetch(input, { ...init, body });
    }
    return nativeFetch(input, init);
  };
}

beforeAll(() => {
  server.listen({ onUnhandledFrame: "bypass" });
  installFetchBodyNormalizer();
});

afterEach(() => {
  cleanup();
  server.resetHandlers();
  resetAccountIndexRecovery();
});

afterAll(() => {
  server.close();
});
