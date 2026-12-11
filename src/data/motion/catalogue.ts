// Expands the authored taxonomy (taxonomy.ts) into flat, ID-keyed records.
// The UI, the classifier, the SQL seed and the Bible document all read these,
// so every consumer agrees on IDs, inheritance and counts.

import { FAMILIES, PACKAGE_COMPONENTS, type D, type DeliveryMode, type FamilySrc } from './taxonomy.ts';
import { slugify } from './dimensions.ts';

export interface FamilyRec {
  id: string; code: string; name: string; description: string;
  customerFacing: boolean; industries: string[]; sort: number;
}
export interface CategoryRec {
  id: string; familyId: string; name: string; description: string;
  synonyms: string[]; relatedStatic: string[]; attributes: Record<string, string>;
  added: boolean; sort: number;
}
export interface SubcategoryRec {
  id: string; familyId: string; categoryId: string; name: string; description: string;
  synonyms: string[]; relatedStatic: string[]; added: boolean; sort: number;
}
export interface DeliverableRec {
  id: string;
  familyId: string; categoryId: string; subcategoryId: string | null;
  name: string;
  /** Human-readable path: Family → Category → (Subcategory) → Deliverable */
  path: string[];
  synonyms: string[];           // the deliverable's own
  contextSynonyms: string[];    // inherited from its category / subcategory
  relatedStatic: string[];
  specs: string[];
  form: string;
  apps: string[];
  industries: string[];
  mode: DeliveryMode;
  durationSec: number | null;   // exact length where the deliverable is sold by length
  note: string | null;
  added: boolean;
  customerFacing: boolean;
  sort: number;
}
export interface PackageLink { packageId: string; componentId: string; sort: number }

export interface Catalogue {
  families: FamilyRec[];
  categories: CategoryRec[];
  subcategories: SubcategoryRec[];
  deliverables: DeliverableRec[];
  packageLinks: PackageLink[];
  /** Problems found while expanding (unknown package parts etc.). */
  problems: string[];
}

const stripPlus = (s: string) => ({ added: s.startsWith('+'), name: s.replace(/^\+/, '') });

function durationOf(name: string): number | null {
  const m = name.match(/^(\d+)-Second\b/);
  return m ? Number(m[1]) : null;
}

export function buildCatalogue(src: FamilySrc[] = FAMILIES): Catalogue {
  const cat: Catalogue = { families: [], categories: [], subcategories: [], deliverables: [], packageLinks: [], problems: [] };

  src.forEach((f, fi) => {
    const familyId = f.short;
    cat.families.push({ id: familyId, code: f.code, name: f.name, description: f.description, customerFacing: f.customerFacing, industries: f.industries, sort: fi });

    f.categories.forEach((c, ci) => {
      const cn = stripPlus(c.name);
      const categoryId = `${familyId}.${slugify(cn.name)}`;
      cat.categories.push({
        id: categoryId, familyId, name: cn.name, description: c.description, synonyms: c.synonyms ?? [],
        relatedStatic: c.relatedStatic ?? [], attributes: c.attributes ?? {}, added: cn.added, sort: ci,
      });

      const addDeliverables = (list: D[], parentId: string, subcategoryId: string | null, ctx: {
        specs?: string[]; form?: string; apps?: string[]; mode?: DeliveryMode; synonyms: string[]; relatedStatic: string[]; parentAdded: boolean; pathPrefix: string[];
      }) => {
        list.forEach((d, di) => {
          const o = typeof d === 'string' ? { name: d } : d;
          const dn = stripPlus(o.name);
          cat.deliverables.push({
            id: `${parentId}.${slugify(dn.name)}`,
            familyId, categoryId, subcategoryId,
            name: dn.name,
            path: [...ctx.pathPrefix, dn.name],
            synonyms: o.synonyms ?? [],
            contextSynonyms: ctx.synonyms,
            relatedStatic: ctx.relatedStatic,
            specs: o.specs ?? ctx.specs ?? [],
            form: o.form ?? ctx.form ?? 'asset',
            apps: ctx.apps ?? [],
            industries: f.industries,
            mode: o.mode ?? ctx.mode ?? 'template',
            durationSec: durationOf(dn.name),
            note: o.note ?? null,
            added: dn.added || ctx.parentAdded,
            customerFacing: f.customerFacing,
            sort: di,
          });
        });
      };

      const base = { specs: c.specs, form: c.form, apps: c.apps, mode: c.mode };
      if (c.deliverables) {
        addDeliverables(c.deliverables, categoryId, null, {
          ...base, synonyms: c.synonyms ?? [], relatedStatic: c.relatedStatic ?? [], parentAdded: cn.added, pathPrefix: [f.name, cn.name],
        });
      }
      (c.subcategories ?? []).forEach((s, si) => {
        const sn = stripPlus(s.name);
        const subcategoryId = `${categoryId}.${slugify(sn.name)}`;
        cat.subcategories.push({
          id: subcategoryId, familyId, categoryId, name: sn.name, description: s.description ?? '',
          synonyms: s.synonyms ?? [], relatedStatic: s.relatedStatic ?? c.relatedStatic ?? [], added: sn.added, sort: si,
        });
        addDeliverables(s.deliverables, subcategoryId, subcategoryId, {
          specs: s.specs ?? c.specs, form: s.form ?? c.form, apps: s.apps ?? c.apps, mode: s.mode ?? c.mode,
          synonyms: [...(c.synonyms ?? []), ...(s.synonyms ?? [])],
          relatedStatic: s.relatedStatic ?? c.relatedStatic ?? [],
          parentAdded: cn.added || sn.added,
          pathPrefix: [f.name, cn.name, sn.name],
        });
      });
    });
  });

  // Package → component links, resolved by name.
  const byName = new Map<string, DeliverableRec[]>();
  for (const d of cat.deliverables) byName.set(d.name, [...(byName.get(d.name) ?? []), d]);
  for (const [pkg, parts] of Object.entries(PACKAGE_COMPONENTS)) {
    const p = byName.get(pkg);
    if (!p || p.length !== 1) { cat.problems.push(`Package "${pkg}" ${p ? 'is ambiguous' : 'is not a deliverable'}`); continue; }
    parts.forEach((name, i) => {
      const c = byName.get(name);
      if (!c) { cat.problems.push(`Package "${pkg}": component "${name}" is not a deliverable`); return; }
      if (c.length > 1) { cat.problems.push(`Package "${pkg}": component "${name}" is ambiguous`); return; }
      cat.packageLinks.push({ packageId: p[0].id, componentId: c[0].id, sort: i });
    });
  }
  return cat;
}

let cached: Catalogue | null = null;
/** The catalogue built once per process / page load. */
export function catalogue(): Catalogue {
  return (cached ??= buildCatalogue());
}
