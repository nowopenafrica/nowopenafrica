import { describe, it, expect } from "vitest";
import { bestChatNumber, gatherFindings, waIdFromLink } from "./contactFinder.ts";

describe("waIdFromLink", () => {
  it("reads wa.me and api.whatsapp.com links", () => {
    expect(waIdFromLink("https://wa.me/2348037023785")).toBe("2348037023785");
    expect(waIdFromLink("api.whatsapp.com/send?phone=+254712345678&text=hi")).toBe("254712345678");
    expect(waIdFromLink("https://example.com")).toBeNull();
  });
});

describe("gatherFindings", () => {
  it("normalises, drops junk and placeholders, and keeps the best source", () => {
    const f = gatherFindings([
      { kind: "phone", value: "+234 803 702 3785", source: "instagram" },
      { kind: "phone", value: "+2348037023785", source: "listing" },
      { kind: "phone", value: "UNKNOWN", source: "listing" },
      { kind: "phone", value: "12", source: "website" },
      { kind: "email", value: "mailto:Hello@Shop.ng", source: "website", sourceUrl: "https://shop.ng/contact" },
      { kind: "email", value: "logo@2x.png", source: "website" },
    ]);
    expect(f).toEqual([
      { kind: "phone", value: "+2348037023785", waId: "2348037023785", source: "listing", sourceUrl: null },
      { kind: "email", value: "hello@shop.ng", waId: null, source: "website", sourceUrl: "https://shop.ng/contact" },
    ]);
  });

  it("keeps a local 0 number but never guesses its country", () => {
    const [f] = gatherFindings([{ kind: "phone", value: "0803 702 3785", source: "listing" }]);
    expect(f.waId).toBeNull();
    expect(f.value).toBe("0803 702 3785");
  });

  it("treats a wa.me link as WhatsApp and folds the same plain phone into it", () => {
    const f = gatherFindings([
      { kind: "phone", value: "+2348037023785", source: "listing" },
      { kind: "phone", value: "https://wa.me/2348037023785", source: "website" },
    ]);
    expect(f).toHaveLength(1);
    expect(f[0]).toMatchObject({ kind: "whatsapp", waId: "2348037023785", source: "website" });
  });

  it("never calls a plain phone WhatsApp", () => {
    const f = gatherFindings([{ kind: "phone", value: "+254712345678", source: "website" }]);
    expect(f[0].kind).toBe("phone");
  });
});

describe("bestChatNumber", () => {
  it("prefers a confirmed WhatsApp, then an international phone, never a local one", () => {
    expect(bestChatNumber([{ kind: "phone", waId: "254712345678" }, { kind: "whatsapp", waId: "2348037023785" }]))
      .toEqual({ waId: "2348037023785", confirmedWhatsApp: true });
    expect(bestChatNumber([{ kind: "phone", waId: "254712345678" }])).toEqual({ waId: "254712345678", confirmedWhatsApp: false });
    expect(bestChatNumber([{ kind: "phone", waId: null }])).toBeNull();
  });
});
