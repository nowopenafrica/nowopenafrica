import { describe, it, expect } from "vitest";
import { NOWOPEN_TEMPLATES, templateProblems, templatePurpose } from "./nowopenTemplates.ts";

describe("NowOpen WhatsApp templates", () => {
  for (const t of NOWOPEN_TEMPLATES) {
    describe(t.name, () => {
      it("meets Meta's body rules", () => {
        expect(templateProblems(t)).toEqual([]);
      });
      it("follows the house voice: no emoji, no hype, no exclamation marks", () => {
        expect(t.body).not.toMatch(/\p{Extended_Pictographic}/u);
        expect(t.body).not.toMatch(/!/);
        expect(t.body).not.toMatch(/\b(unlock|empower|seamless|elevate|supercharge|game-changer|revolutionary)\b/i);
      });
      it("says who it is from", () => {
        expect(t.body).toContain("NowOpen Africa");
      });
    });
  }

  it("lets anyone receiving a first-contact message stop it", () => {
    for (const t of NOWOPEN_TEMPLATES.filter((x) => x.name !== "nowopen_conversation_followup_v1")) {
      expect(t.body).toMatch(/Reply STOP/);
    }
  });

  it("marks the invitation as MARKETING, so it only reaches opted-in contacts", () => {
    expect(NOWOPEN_TEMPLATES.find((t) => t.name === "nowopen_invite_v1")?.category).toBe("MARKETING");
  });

  it("catches a body that breaks the rules", () => {
    const bad = { ...NOWOPEN_TEMPLATES[0], body: "{{1}} {{2}}", example: ["a"], params: ["a"] };
    expect(templateProblems(bad)).toEqual(expect.arrayContaining([
      "starts with a placeholder", "ends with a placeholder", "two placeholders side by side",
    ]));
  });

  it("describes older templates too", () => {
    expect(templatePurpose("nowopen_listing_live_v2")).toMatch(/just gone live/);
    expect(templatePurpose("unknown_v1")).toBeNull();
  });
});
