// Pure rules over ai_models rows (migration 20261130120000). No I/O here, so
// the routing decisions are unit-tested without a database.

export type Lifecycle = "discovered" | "under_review" | "testing" | "approved" | "active" | "deprecated";

export interface ModelRow {
  id: string;
  provider_id: string;
  endpoint: string;
  label: string;
  modality: "image" | "video" | "audio";
  params: { sizes?: "fixed" | "free"; min_side?: number; max_side?: number } | null;
  classification: string;
  access_tier: "free" | "standard" | "premium";
  price_unit: "per_megapixel" | "per_image" | "per_second" | "neurons" | null;
  price_usd: number | string | null;
  daily_limit_per_user: number;
  lifecycle: Lifecycle;
  version: string | null;
  sort: number;
}

export const MODEL_COLUMNS =
  "id, provider_id, endpoint, label, modality, params, classification, access_tier, price_unit, price_usd, daily_limit_per_user, lifecycle, version, sort";

/** The model used when the caller names none: the first active one, free tier first. */
export function pickDefaultModel(rows: ModelRow[], modality: ModelRow["modality"] = "image"): ModelRow | null {
  const tierRank = { free: 0, standard: 1, premium: 2 } as const;
  const active = rows
    .filter((r) => r.lifecycle === "active" && r.modality === modality)
    .sort((a, b) => tierRank[a.access_tier] - tierRank[b.access_tier] || a.sort - b.sort || a.id.localeCompare(b.id));
  return active[0] ?? null;
}

export type ModelDecision =
  | { ok: true; row: ModelRow }
  | { ok: false; reason: "no_provider" | "model_unavailable"; detail: string };

/**
 * Whether a request may run on a model.
 *
 * Only ACTIVE models serve people. An admin test may run a model that is not
 * active yet (that is how it becomes active), but never a deprecated one.
 * Nothing is substituted silently: a named model that cannot run is refused,
 * not swapped for the default.
 */
export function decideModel(
  rows: ModelRow[],
  requested: string | undefined,
  opts: { test?: boolean; admin?: boolean; modality?: ModelRow["modality"] } = {},
): ModelDecision {
  const modality = opts.modality ?? "image";
  if (!requested) {
    const row = pickDefaultModel(rows, modality);
    return row
      ? { ok: true, row }
      : { ok: false, reason: "no_provider", detail: `No ${modality} model is active yet.` };
  }
  const row = rows.find((r) => r.id === requested);
  if (!row) return { ok: false, reason: "model_unavailable", detail: "That model is not in the catalogue." };
  if (row.modality !== modality) return { ok: false, reason: "model_unavailable", detail: `That is not a ${modality} model.` };
  if (row.lifecycle === "active") return { ok: true, row };
  if (opts.test && opts.admin && row.lifecycle !== "deprecated") return { ok: true, row };
  return { ok: false, reason: "model_unavailable", detail: `${row.label} is not available (${row.lifecycle}).` };
}

/** Clamp requested pixels to what the model accepts, on multiples of 8. */
export function clampSize(row: ModelRow | null, width: number, height: number): { width: number; height: number } {
  const min = row?.params?.min_side ?? 256;
  const max = row?.params?.max_side ?? 1024;
  const fit = (n: number) => Math.max(min, Math.min(max, Math.round((Number(n) || 768) / 8) * 8));
  return { width: fit(width), height: fit(height) };
}

/**
 * Provider cost estimate in USD, from the registry price. Null when the price
 * is unknown or not expressed in dollars (Cloudflare neurons): an unknown cost
 * is recorded as unknown, never as zero.
 */
export function estimateCostUsd(row: ModelRow | null, width: number, height: number, count = 1): number | null {
  if (!row || row.price_usd === null || row.price_usd === undefined) return null;
  const price = Number(row.price_usd);
  if (!Number.isFinite(price)) return null;
  if (row.price_unit === "per_megapixel") {
    // fal bills per megapixel, rounding partial megapixels up.
    return Number((Math.ceil((width * height) / 1_000_000) * price * count).toFixed(5));
  }
  if (row.price_unit === "per_image") return Number((price * count).toFixed(5));
  return null;
}
