import { HttpResponse, http } from "msw";
import { setupServer } from "msw/node";
import { getDefaultMock } from "@/api/generated/default/default.msw";

export const server = setupServer(
  http.get("*/api/v1/feedback/status", () =>
    HttpResponse.json({ enabled: false }),
  ),
  ...getDefaultMock(),
);
