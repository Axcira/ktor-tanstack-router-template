import { fireEvent, screen, waitFor } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { describe, expect, it } from "vitest";
import { getGetSelfV1MockHandler } from "@/api/generated/default/default.msw";
import { renderApp } from "@/test/app";
import { allowCanI } from "@/test/handlers";
import { server } from "@/test/msw";
import { makeSession } from "@/test/session";

describe("ユーザー一覧", () => {
  it("検索語はサーバーに q として送り、取得済みのページだけで絞り込まない", async () => {
    const requested: URL[] = [];
    server.use(
      getGetSelfV1MockHandler(makeSession([{ type: "ManageUsers" }])),
      allowCanI(),
      http.get("*/api/v1/roles", () =>
        HttpResponse.json([
          { id: 1, name: "admin", description: "", permissions: [] },
        ]),
      ),
      http.get("*/api/v1/users", ({ request }) => {
        const url = new URL(request.url);
        requested.push(url);
        // サーバー側で絞り込んだ結果として、2 ページ目にいるはずのユーザーを返す
        return HttpResponse.json(
          url.searchParams.get("q")
            ? [{ id: 42, email: "far-away@example.com", roleId: 1 }]
            : [{ id: 1, email: "first@example.com", roleId: 1 }],
        );
      }),
    );

    await renderApp("/permissions/users");
    await screen.findByText("first@example.com");

    fireEvent.change(screen.getByLabelText("ユーザーを検索"), {
      target: { value: " far-away " },
    });

    await screen.findByText("far-away@example.com");
    await waitFor(() => {
      expect(requested.at(-1)?.searchParams.get("q")).toBe("far-away");
      expect(requested.at(-1)?.searchParams.get("offset")).toBe("0");
    });
  });
});
