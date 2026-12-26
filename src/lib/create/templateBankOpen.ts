/**
 * Open a Template Bank design in the Studio (`/media/studio?bank=<id>`).
 *
 * Only a design the catalogue lists can be opened, so the id in a link can
 * never name any other file. A card's back comes in as its second page.
 * The documents are the converter's own output (scripts/template-bank),
 * and each is still read through readDocument, like any saved design.
 */
import { readDocument, type DesignDocument } from '../studio/designDocument';
import { bankDocument, type BankDesign } from './templateBank';
import { BANK_DESIGNS } from './templateBankData';

export const bankDesignById = (id: string): BankDesign | undefined => BANK_DESIGNS.find((d) => d.id === id);

export async function openBankDesign(
  id: string,
  fetchJson: (url: string) => Promise<unknown> = async (url) => {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  },
): Promise<{ ok: true; doc: DesignDocument; design: BankDesign } | { ok: false; reason: string }> {
  const design = bankDesignById(id);
  if (!design) return { ok: false, reason: 'That design is not in the Template Bank.' };
  const ids = [design.id, ...(design.sides ?? [])];
  const docs: DesignDocument[] = [];
  for (const one of ids) {
    let raw: unknown;
    try {
      raw = await fetchJson(bankDocument(one));
    } catch {
      return { ok: false, reason: 'Could not load that design. Check your connection and try again.' };
    }
    const read = readDocument(raw);
    if (!read.ok) return { ok: false, reason: read.reason };
    docs.push(read.doc);
  }
  const names = design.pageNames?.length === ids.length ? design.pageNames
    : ids.length === 2 ? ['Front', 'Back'] : ids.map((_, i) => `Page ${i + 1}`);
  /* Object ids are prefixed by page so the two sides of a card never share one. */
  const pages = docs.map((d, i) => ({
    ...d.pages[0],
    id: `p${i + 1}`,
    name: names[i],
    objects: d.pages[0].objects.map((o) => ({
      ...o, id: `p${i + 1}-${o.id}`,
      ...(o.parentId ? { parentId: `p${i + 1}-${o.parentId}` } : {}),
      ...(o.type === 'group' ? { childIds: o.childIds.map((c) => `p${i + 1}-${c}`) } : {}),
    })),
  }));
  const title = design.brand ? `${design.name} (${design.brand})` : design.name;
  return { ok: true, design, doc: { ...docs[0], title, pages } };
}
