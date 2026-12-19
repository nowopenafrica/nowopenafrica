/**
 * NowOpen Africa's own WhatsApp templates: one per job, in the house voice
 * (plain, warm, no emoji, no hype, one action), written to Meta's rules.
 *
 * Pure, so vitest checks every body against Meta's format rules before
 * anything is submitted, and the browser shows each template's purpose next
 * to it in the picker.
 *
 * Templates are immutable once approved: a wording change means a new `_vN`
 * name, never an edit.
 */

export interface NowOpenTemplate {
  name: string;
  category: "UTILITY" | "MARKETING";
  /** One line shown in the picker: when to use it. */
  purpose: string;
  /** Who it may go to. Shown before sending. */
  audience: string;
  body: string;
  /** What each {{n}} holds, in order. */
  params: string[];
  /** Meta requires one worked example per placeholder. */
  example: string[];
}

export const NOWOPEN_TEMPLATES: NowOpenTemplate[] = [
  {
    name: "nowopen_conversation_followup_v1",
    category: "UTILITY",
    purpose: "Pick up a conversation after the 24-hour reply window has closed",
    audience: "People who have already written to NowOpen Africa",
    body:
      "Hi {{1}}, this is NowOpen Africa following up on your message to us.\n\n"
      + "Reply to this message and we will pick it up from here.",
    params: ["Their first name"],
    example: ["Ada"],
  },
  {
    name: "nowopen_listing_check_v1",
    category: "UTILITY",
    purpose: "Ask a listed business to confirm or correct its NowOpen page",
    audience: "Businesses that already have a page on NowOpen Africa",
    body:
      "Hi {{1}}, this is NowOpen Africa. {{2}} has a page on NowOpen Africa: {{3}}\n\n"
      + "Are the phone number, address and opening hours right? Reply YES, or tell us what to change.\n\n"
      + "Reply STOP and we will not message you again.",
    params: ["Owner's first name", "Business name", "Link to the business page"],
    example: ["Ada", "Ada Fabrics", "https://www.nowopenafrica.com/adafabrics"],
  },
  {
    name: "nowopen_pay_receipt_v1",
    category: "UTILITY",
    purpose: "NowOpen Pay: tell a business a customer says they have paid (PAY_WA_TEMPLATE)",
    audience: "Only owners and staff who turned on WhatsApp payment alerts for themselves",
    body:
      "This is NowOpen Africa. A customer says they have paid for an order on NowOpen Pay.\n\n"
      + "Order: {{1}}\nAmount: {{2}}\nBusiness: {{3}}\n\n"
      + "Check the money is in your account before you confirm. A receipt is not proof of payment. Open the order: {{4}}\n\n"
      + "You get these alerts because you turned them on in your NowOpen payment settings. Reply STOP to turn them off.",
    params: ["Order number", "Amount", "Business name", "Link to the order"],
    example: ["NOP-7K2QX-M4PZR", "₦45,000.00", "Ada Stores", "https://www.nowopenafrica.com/dashboard?tab=orders&order=NOP-7K2QX-M4PZR"],
  },
  {
    name: "nowopen_invite_v1",
    category: "MARKETING",
    purpose: "Invite a business to add itself to NowOpen Africa",
    audience: "Only contacts who opted in to marketing from NowOpen Africa",
    body:
      "Hi {{1}}, this is NowOpen Africa. We help customers find businesses like {{2}}: "
      + "one page with your number, location, opening hours and photos.\n\n"
      + "Adding your business is free: https://www.nowopenafrica.com/add-business\n\n"
      + "Reply STOP if you do not want messages from us.",
    params: ["Owner's first name", "Business name"],
    example: ["Ada", "Ada Fabrics"],
  },
];

/** Templates that predate the catalogue, described so the picker can say what they are for. */
export const KNOWN_PURPOSE: Record<string, string> = {
  nowopen_listing_live_v2: "Only to tell an owner their new listing has just gone live",
};

export function templatePurpose(name: string): string | null {
  return NOWOPEN_TEMPLATES.find((t) => t.name === name)?.purpose ?? KNOWN_PURPOSE[name] ?? null;
}

/**
 * Meta's body rules, checked before submission: placeholders numbered 1..n
 * with no gaps, not at the very start or end, never two side by side, one
 * example per placeholder, at most 1,024 characters.
 */
export function templateProblems(t: NowOpenTemplate): string[] {
  const problems: string[] = [];
  const nums = [...t.body.matchAll(/\{\{\s*(\d+)\s*\}\}/g)].map((m) => Number(m[1]));
  const max = nums.length ? Math.max(...nums) : 0;
  for (let i = 1; i <= max; i++) if (!nums.includes(i)) problems.push(`{{${i}}} is missing`);
  if (/^\s*\{\{/.test(t.body)) problems.push("starts with a placeholder");
  if (/\}\}\s*$/.test(t.body)) problems.push("ends with a placeholder");
  if (/\}\}\s*\{\{/.test(t.body)) problems.push("two placeholders side by side");
  if (t.example.length !== max) problems.push(`${t.example.length} examples for ${max} placeholders`);
  if (t.params.length !== max) problems.push(`${t.params.length} labels for ${max} placeholders`);
  if (t.body.length > 1024) problems.push("over 1,024 characters");
  if (!/^[a-z0-9_]+_v\d+$/.test(t.name)) problems.push("name must be lowercase with a _vN version");
  return problems;
}
