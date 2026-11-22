import { describe, it, expect } from "vitest";

import {
  bodyParamCount, checkParams, cleanTag, eligibleFor, mergeConsent, normalizePhone, paramWarnings, planImport,
  slotContext, slotExample,
  renderBody, renderParams, templateUsable, type TemplateInfo,
} from "./whatsappBulk.ts";

describe("normalizePhone", () => {
  it("accepts international formats", () => {
    expect(normalizePhone("+234 704 676 4907")).toEqual({ ok: true, waId: "2347046764907" });
    expect(normalizePhone("00234-704-676-4907")).toEqual({ ok: true, waId: "2347046764907" });
    expect(normalizePhone("(254) 712 345678")).toEqual({ ok: true, waId: "254712345678" });
    expect(normalizePhone(2347046764907)).toEqual({ ok: true, waId: "2347046764907" });
  });
  it("refuses a local 0 number unless a country code was chosen for this import", () => {
    expect(normalizePhone("0704 676 4907").ok).toBe(false);
    expect(normalizePhone("0704 676 4907", "+234")).toEqual({ ok: true, waId: "2347046764907" });
    expect(normalizePhone("0712345678", "254")).toEqual({ ok: true, waId: "254712345678" });
  });
  it("drops the local 0 kept after a country code (the Brightstar bug)", () => {
    expect(normalizePhone("+234 0803 000 0028")).toEqual({ ok: true, waId: "2348030000028" });
    expect(normalizePhone("+234 (0) 803 000 0028")).toEqual({ ok: true, waId: "2348030000028" });
    expect(normalizePhone("23408030000028")).toEqual({ ok: true, waId: "2348030000028" });
    expect(normalizePhone("+254 0712 345678")).toEqual({ ok: true, waId: "254712345678" });
    // Côte d'Ivoire numbers legitimately start with 0 after +225.
    expect(normalizePhone("+225 07 07 12 34 56")).toEqual({ ok: true, waId: "2250707123456" });
  });
  it("refuses a Nigerian or Kenyan mobile with the wrong number of digits", () => {
    expect(normalizePhone("+234 803 000 002")).toMatchObject({ ok: false, reason: expect.stringMatching(/10 digits/) });
    expect(normalizePhone("+254 712 3456")).toMatchObject({ ok: false });
  });
  it("refuses junk, wrong lengths and spreadsheet scientific notation", () => {
    expect(normalizePhone("").ok).toBe(false);
    expect(normalizePhone("call me").ok).toBe(false);
    expect(normalizePhone("+12345").ok).toBe(false);
    expect(normalizePhone("2.34805E+12")).toMatchObject({ ok: false, reason: expect.stringMatching(/scientific/) });
  });
});

describe("planImport", () => {
  it("reads a headed CSV, dedupes, tags, and reports bad rows with row numbers", () => {
    const plan = planImport([
      ["Name", "Phone", "Tags"],
      ["Ada", "+2348000000001", "vip; lagos"],
      ["Bayo", "08000000002", ""],
      ["Ada again", "+234 800 000 0001", ""],
      ["Bad", "hello", ""],
    ], { extraTags: ["Import Nov"] });
    expect(plan.phoneColumn).toBe("Phone");
    expect(plan.contacts).toEqual([{ waId: "2348000000001", name: "Ada", tags: ["vip", "lagos", "import-nov"] }]);
    expect(plan.duplicates).toBe(1);
    expect(plan.rejected.map((r) => r.row)).toEqual([3, 5]);
  });
  it("uses the chosen country code for local numbers", () => {
    const plan = planImport([["phone"], ["08000000002"]], { defaultCountryCode: "234" });
    expect(plan.contacts[0].waId).toBe("2348000000002");
  });
  it("reads pasted lines without a header", () => {
    const plan = planImport([["+2348000000001", "Ada"], ["+254712345678"]]);
    expect(plan.contacts.map((c) => c.waId)).toEqual(["2348000000001", "254712345678"]);
    expect(plan.contacts[0].name).toBe("Ada");
  });
  it("cleans tags", () => {
    expect(cleanTag(" #Lagos Food! ")).toBe("lagos-food");
  });
});

describe("consent", () => {
  it("marketing needs an opt-in; opt-outs get nothing; utility is allowed", () => {
    expect(eligibleFor("MARKETING", "opted_in").ok).toBe(true);
    expect(eligibleFor("MARKETING", "unknown")).toEqual({ ok: false, reason: "no_marketing_consent" });
    expect(eligibleFor("UTILITY", "unknown").ok).toBe(true);
    expect(eligibleFor("UTILITY", "opted_out")).toEqual({ ok: false, reason: "opted_out" });
    expect(eligibleFor("AUTHENTICATION", "opted_in").ok).toBe(false);
  });
  it("an import can never undo an opt-out", () => {
    expect(mergeConsent("opted_out", "opted_in")).toBe("opted_out");
    expect(mergeConsent("unknown", "opted_in")).toBe("opted_in");
    expect(mergeConsent("opted_in", "unknown")).toBe("opted_in");
    expect(mergeConsent(null, "unknown")).toBe("unknown");
  });
});

const listing: TemplateInfo = {
  name: "nowopen_listing_live_v2", language: "en", status: "APPROVED", category: "UTILITY",
  components: [{ type: "BODY", text: "Hi {{1}}, your listing for {{2}} is live: {{3}}" }],
};

describe("templates", () => {
  it("counts body parameters", () => {
    expect(bodyParamCount(listing)).toBe(3);
  });
  it("refuses samples, unapproved, and parameters this sender cannot fill", () => {
    expect(templateUsable(listing).ok).toBe(true);
    expect(templateUsable({ ...listing, name: "hello_world" }).ok).toBe(false);
    expect(templateUsable({ ...listing, status: "PENDING" }).ok).toBe(false);
    expect(templateUsable({ ...listing, components: [{ type: "HEADER", format: "IMAGE" }] }).ok).toBe(false);
    expect(templateUsable({ ...listing, components: [{ type: "BUTTONS", buttons: [{ type: "URL", url: "https://x/{{1}}" }] }] }).ok).toBe(false);
  });
  it("checks and renders parameters per contact", () => {
    const spec = checkParams(listing, [
      { kind: "field", field: "name", fallback: "there" },
      { kind: "text", value: "Meat Club" },
      { kind: "text", value: "https://www.nowopenafrica.com/meatclub" },
    ]);
    expect(spec.ok).toBe(true);
    if (!spec.ok) return;
    expect(renderParams(spec.spec, { name: null, phone: "234" })[0]).toBe("there");
    const values = renderParams(spec.spec, { name: "Ada", phone: "234" });
    expect(renderBody(listing, values)).toBe("Hi Ada, your listing for Meat Club is live: https://www.nowopenafrica.com/meatclub");
  });
  it("rejects a wrong count or an empty value", () => {
    expect(checkParams(listing, []).ok).toBe(false);
    expect(checkParams(listing, [{ kind: "text", value: " " }, { kind: "text", value: "a" }, { kind: "text", value: "b" }]).ok).toBe(false);
    expect(checkParams(listing, [{ kind: "field", field: "name", fallback: "" }, { kind: "text", value: "a" }, { kind: "text", value: "b" }]).ok).toBe(false);
  });
});

describe("what each template slot is for (the Adeyemi message)", () => {
  const live: TemplateInfo = {
    name: "nowopen_listing_live_v2", language: "en", status: "APPROVED", category: "UTILITY",
    components: [{
      type: "BODY",
      text: "Hi {{1}}, your NowOpen Africa listing for {{2}} is now live.\n\nView or update it here: {{3}}\n\nReply to this message if anything on the listing is wrong.",
      example: { body_text: [["Ada", "Mama Put Kitchen", "https://www.nowopenafrica.com/mamaput"]] },
    }],
  };

  it("shows the words around each slot and Meta's example", () => {
    expect(slotContext(live, 2)).toEqual({ before: "your NowOpen Africa listing for", after: "is now live." });
    expect(slotContext(live, 3).before).toBe("View or update it here:");
    expect(slotExample(live, 3)).toBe("https://www.nowopenafrica.com/mamaput");
  });

  it("warns about a phone number in the link slot", () => {
    const w = paramWarnings(live, [
      { kind: "text", value: "Adeyemi" },
      { kind: "text", value: "Adeyemi" },
      { kind: "text", value: "+2349074849923" },
    ]);
    expect(w).toEqual([{ slot: 3, message: expect.stringMatching(/should be a web link/) }]);
  });

  it("warns when the contact's number is chosen for a non-number slot", () => {
    const w = paramWarnings(live, [
      { kind: "field", field: "phone", fallback: "x" },
      { kind: "text", value: "Shop" },
      { kind: "text", value: "https://www.nowopenafrica.com/shop" },
    ]);
    expect(w.map((x) => x.slot)).toEqual([1]);
  });

  it("is quiet when the values fit", () => {
    expect(paramWarnings(live, [
      { kind: "field", field: "name", fallback: "there" },
      { kind: "text", value: "Mama Put Kitchen" },
      { kind: "text", value: "https://www.nowopenafrica.com/mamaput" },
    ])).toEqual([]);
  });
});
