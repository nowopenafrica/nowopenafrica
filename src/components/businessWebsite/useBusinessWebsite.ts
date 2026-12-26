import { useCallback, useEffect, useState } from 'react';

import { supabase } from '../../lib/supabase';
import { publicContent } from '../../lib/contentProvenance';
import { fetchProjects, type BusinessProject } from '../../lib/businessProjects';
import { payCurrencies } from '../../lib/pay/payOrders';
import {
  firstPublishedUrl, mergePublishedGallery, sortMediaNewestFirst, type MediaAssetLite,
} from '../../lib/mediaIntelligence';
import { mediaKindOf, type MediaKind } from '../../lib/galleryMedia';

export interface WebsiteMedia { url: string; caption?: string; created_at?: string; type: MediaKind }

export interface WebsiteData {
  business: any;
  services: any[];
  products: any[];
  reviews: any[];
  gallery: WebsiteMedia[];
  projects: BusinessProject[];
  cover: string | null;
  /** A banner shape, usually designed with a name on it: shown whole above the words. */
  coverWide: boolean;
  logo: string | null;
  payWith: string[];
  isLive: boolean;
  /** Part of the content could not be read. Never the same as "there is none". */
  contentFailed: boolean;
}

export type WebsiteRead =
  | { state: 'loading' }
  | { state: 'failed' }
  | { state: 'missing' }
  | { state: 'ready'; data: WebsiteData };

const photoOnly = (url: string | null) => (url && mediaKindOf(url) === 'photo' ? url : null);

/**
 * The cover's shape decides the first screen's layout, so it is measured while
 * the rest is being read. Asked after drawing, the words jumped down the page.
 * A slow picture gets the standard layout and keeps it.
 */
export function isWide(url: string | null): Promise<boolean> {
  if (!url) return Promise.resolve(false);
  return new Promise((resolve) => {
    const img = new Image();
    const timer = setTimeout(() => resolve(false), 700);
    const done = (wide: boolean) => { clearTimeout(timer); resolve(wide); };
    img.onload = () => done(img.naturalWidth / img.naturalHeight > 1.7);
    img.onerror = () => done(false);
    img.src = url;
  });
}

async function readWebsite(key: { id?: string; username?: string }): Promise<WebsiteRead> {
  const query = supabase.from('businesses').select('*');
  const found = await (key.username ? query.ilike('username', key.username) : query.eq('id', key.id)).maybeSingle();
  if (found.error) return { state: 'failed' };
  if (!found.data) return { state: 'missing' };

  const business: any = found.data;
  const id = String(business.id);
  const rows = (table: string, ascending: boolean) =>
    supabase.from(table).select('*').eq('business_id', id).order('created_at', { ascending });

  const [svc, prod, gal, rev, assets, live, projects, payWith, ownCoverWide] = await Promise.all([
    rows('business_services', true),
    rows('business_products', true),
    rows('business_gallery', false),
    rows('business_reviews', false),
    supabase.from('business_media_assets').select('asset_type, caption, source_uri, status, created_at')
      .eq('business_id', id).eq('status', 'published'),
    supabase.from('business_streams').select('id').eq('business_id', id).eq('status', 'live').limit(1),
    fetchProjects(id),
    payCurrencies(id),
    isWide(business.image_url || null),
  ]);

  const media = (assets.data as MediaAssetLite[] | null) ?? [];
  const mediaCover = business.image_url ? null : photoOnly(firstPublishedUrl(media, 'cover'));
  const own: WebsiteMedia[] = publicContent((gal.data ?? []) as any[])
    // The database refuses scheduled posts too; this keeps the page right either way.
    .filter((g) => !g.scheduled_for || new Date(g.scheduled_for).getTime() <= Date.now())
    .map((g) => ({
      url: g.image_url, caption: g.caption || undefined, created_at: g.created_at, type: mediaKindOf(g.image_url),
    }));

  return {
    state: 'ready',
    data: {
      business,
      services: publicContent((svc.data ?? []) as any[]),
      products: publicContent((prod.data ?? []) as any[]),
      reviews: rev.data ?? [],
      gallery: sortMediaNewestFirst(mergePublishedGallery(own, media, (a) => ({
        url: a.source_uri as string,
        caption: a.caption ?? undefined,
        created_at: a.created_at,
        type: mediaKindOf(a.source_uri),
      }))),
      projects: projects.state === 'ready' ? projects.projects : [],
      cover: business.image_url || mediaCover,
      coverWide: ownCoverWide || await isWide(mediaCover),
      logo: business.logo_url || photoOnly(firstPublishedUrl(media, 'logo')),
      payWith,
      isLive: (live.data ?? []).length > 0,
      contentFailed: Boolean(svc.error || prod.error || gal.error || rev.error),
    },
  };
}

export function useBusinessWebsite(key: { id?: string; username?: string }) {
  const { id, username } = key;
  const [read, setRead] = useState<WebsiteRead>({ state: 'loading' });
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let live = true;
    setRead({ state: 'loading' });
    readWebsite({ id, username }).then(
      (r) => { if (live) setRead(r); },
      () => { if (live) setRead({ state: 'failed' }); },
    );
    return () => { live = false; };
  }, [id, username, reloadKey]);

  return { read, retry: useCallback(() => setReloadKey((k) => k + 1), []) };
}
