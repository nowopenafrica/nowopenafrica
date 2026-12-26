import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Play, X } from 'lucide-react';
import { Link } from 'react-router-dom';

import EmbedThumb from '../EmbedThumb';
import GalleryThumb from '../GalleryThumb';
import SmartImg from '../SmartImg';
import VideoEmbedFrame from '../VideoEmbedFrame';
import { parseVideoEmbed } from '../../lib/videoEmbeds';
import type { BusinessProject } from '../../lib/businessProjects';
import type { WebsiteMedia } from './useBusinessWebsite';
import { muted } from './parts';

const MAX = 9;

/**
 * Pictures we can always show come first. An Instagram post is drawn by
 * Instagram, which refuses some of them, and the page cannot tell which.
 */
export function pickShowcase(items: WebsiteMedia[]): WebsiteMedia[] {
  const instagram = (m: WebsiteMedia) => parseVideoEmbed(m.url)?.platform === 'instagram';
  const sure = items.filter((m) => !instagram(m));
  return (sure.length >= 3 ? sure : [...sure, ...items.filter(instagram)]).slice(0, MAX);
}

export function Showcase({ items, name }: { items: WebsiteMedia[]; name: string }) {
  const [open, setOpen] = useState<number | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const isOpen = open !== null;

  useEffect(() => {
    if (!isOpen) return undefined;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(null);
      if (e.key === 'ArrowRight') setOpen((i) => (i === null ? i : (i + 1) % items.length));
      if (e.key === 'ArrowLeft') setOpen((i) => (i === null ? i : (i - 1 + items.length) % items.length));
    };
    window.addEventListener('keydown', onKey);
    const back = opener.current;
    return () => { window.removeEventListener('keydown', onKey); back?.focus(); };
  }, [isOpen, items.length]);

  const current = open === null ? null : items[open];
  const lead = items.length >= 3;
  const arrow = 'absolute top-1/2 -translate-y-1/2 inline-flex h-12 w-12 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80 z-10';

  return (
    <>
      <ul className="grid grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-3.5">
        {items.map((m, i) => (
          <li key={m.url} className={lead && i === 0 ? 'col-span-2 lg:row-span-2' : ''}>
            <button
              type="button"
              onClick={(e) => { opener.current = e.currentTarget; setOpen(i); }}
              aria-label={m.caption ? `Open: ${m.caption}` : `Open ${name} ${m.type === 'photo' ? 'photo' : 'video'} ${i + 1}`}
              className={`group relative block h-full w-full overflow-hidden rounded-card bg-gray-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[var(--bp)] ${lead && i === 0 ? 'aspect-[16/10]' : 'aspect-square lg:aspect-[4/3]'}`}
            >
              <span className={`absolute inset-0 ${m.type === 'embed' ? 'scale-[1.12]' : ''}`}>
                {m.type === 'embed'
                  ? <EmbedThumb url={m.url} alt="" />
                  : m.type === 'video'
                    ? <GalleryThumb url={m.url} alt="" className="h-full w-full object-cover" />
                    : <SmartImg src={m.url} alt="" className="h-full w-full object-cover" />}
              </span>
              {m.type === 'video' && (
                <span className="absolute inset-0 flex items-center justify-center" aria-hidden="true">
                  <span className="flex h-12 w-12 items-center justify-center rounded-full bg-white/90 text-gray-900"><Play size={20} className="ml-0.5" /></span>
                </span>
              )}
              {m.caption && (
                <span aria-hidden="true" className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent px-3 pb-2.5 pt-10 text-left text-sm font-bold text-white line-clamp-2">
                  {m.caption}
                </span>
              )}
            </button>
          </li>
        ))}
      </ul>

      {current && (
        <div role="dialog" aria-modal="true" aria-label={current.caption || `${name} gallery`} className="fixed inset-0 z-[60] flex items-center justify-center bg-black/95 p-4" onClick={() => setOpen(null)}>
          <button ref={closeRef} type="button" onClick={() => setOpen(null)} aria-label="Close" className="absolute right-3 top-3 z-10 inline-flex h-12 w-12 items-center justify-center rounded-full bg-black/60 text-white"><X size={26} /></button>
          {items.length > 1 && (
            <>
              <button type="button" aria-label="Previous" className={`${arrow} left-2`} onClick={(e) => { e.stopPropagation(); setOpen((open! - 1 + items.length) % items.length); }}><ChevronLeft size={28} /></button>
              <button type="button" aria-label="Next" className={`${arrow} right-2`} onClick={(e) => { e.stopPropagation(); setOpen((open! + 1) % items.length); }}><ChevronRight size={28} /></button>
            </>
          )}
          <div className="max-h-full w-full max-w-4xl overflow-auto flex justify-center" onClick={(e) => e.stopPropagation()}>
            {current.type === 'embed'
              ? <VideoEmbedFrame url={current.url} title={current.caption || `${name} video`} className="w-full" />
              : current.type === 'video'
                ? <video key={current.url} src={current.url} controls autoPlay playsInline className="max-h-[86vh] max-w-full" />
                : <SmartImg src={current.url} alt={current.caption || `${name} photo`} className="max-h-[86vh] max-w-full object-contain" />}
          </div>
        </div>
      )}
    </>
  );
}

export function ProjectCards({ projects }: { projects: BusinessProject[] }) {
  return (
    <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3 mb-10">
      {projects.slice(0, 6).map((p) => (
        <li key={p.id}>
          <Link to={`/work/${p.slug || p.id}`} className="group block rounded-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[var(--bp)]">
            <SmartImg src={p.cover_url} alt="" className="aspect-[4/3] w-full rounded-card object-cover" />
            <h3 className="mt-3 text-xl font-bold text-gray-900 dark:text-white group-hover:underline underline-offset-4">{p.title}</h3>
            {(p.client || p.location) && <p className={`text-[15px] ${muted}`}>{[p.client, p.location].filter(Boolean).join(', ')}</p>}
          </Link>
        </li>
      ))}
    </ul>
  );
}
