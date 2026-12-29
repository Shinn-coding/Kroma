import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ getSupabaseAdmin: vi.fn() }));

vi.mock("@/lib/supabase/server", () => ({
  getSupabaseAdmin: mocks.getSupabaseAdmin,
}));

import { submitDuoShotsTransaction } from "@/lib/repositories/duo";

beforeEach(() => {
  mocks.getSupabaseAdmin.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("klasifikasi hasil RPC submit_duo_shots", () => {
  it("menganggap claimed true sebagai sukses", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: [{ claimed: true, room_id: "room-1" }],
      error: null,
      status: 200,
    });
    mocks.getSupabaseAdmin.mockReturnValue({ rpc });

    await expect(submitDuoShotsTransaction("ABCD1234", "sub-1", ["path-1"])).resolves.toEqual({
      outcome: "claimed",
      roomId: "room-1",
    });
    expect(rpc).toHaveBeenCalledWith("submit_duo_shots", {
      p_code: "ABCD1234",
      p_submission_id: "sub-1",
      p_paths: ["path-1"],
    });
  });

  it("menganggap claimed false sebagai unclaimed", async () => {
    mocks.getSupabaseAdmin.mockReturnValue({
      rpc: vi.fn().mockResolvedValue({
        data: [{ claimed: false, room_id: null }],
        error: null,
        status: 200,
      }),
    });
    await expect(submitDuoShotsTransaction("ABCD1234", "sub-1", ["path-1"])).resolves.toEqual({
      outcome: "unclaimed",
    });
  });

  it("menganggap error 4xx dengan kode sebagai rollback yang aman dibersihkan", async () => {
    mocks.getSupabaseAdmin.mockReturnValue({
      rpc: vi.fn().mockResolvedValue({
        data: null,
        error: { message: "constraint", code: "23505" },
        status: 400,
      }),
    });
    await expect(submitDuoShotsTransaction("ABCD1234", "sub-1", ["path-1"])).resolves.toEqual({
      outcome: "rolled_back",
    });
  });

  it("menganggap jaringan error, 5xx, atau respons tidak valid sebagai ambiguous", async () => {
    const cases = [
      { rpc: vi.fn().mockRejectedValue(new Error("timeout")) },
      {
        rpc: vi.fn().mockResolvedValue({
          data: null,
          error: { message: "gateway", code: "57014" },
          status: 503,
        }),
      },
      { rpc: vi.fn().mockResolvedValue({ data: [], error: null, status: 200 }) },
    ];

    for (const client of cases) {
      mocks.getSupabaseAdmin.mockReturnValue(client);
      await expect(submitDuoShotsTransaction("ABCD1234", "sub-1", ["path-1"])).resolves.toEqual({
        outcome: "ambiguous",
      });
    }
  });
});
