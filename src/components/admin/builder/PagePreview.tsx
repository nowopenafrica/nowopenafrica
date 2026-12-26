import { useState } from 'react';

import MediaThumb from './MediaThumb';
import SmartImg from '../../SmartImg';
import BusinessStory from '../../business/BusinessStory';
import { Pill } from '../../promote/admin/PlacementDraftForm';
import { picturesOf } from '../../../../supabase/functions/_shared/businessBuilder';
import { projectPage, type BuilderItem, type OfferRow, type PageContent } from '../../../lib/businessBuilder';

const str = (v: unknown) => (typeof v === 'string' ? v : '');

/** The page as visitors see it now, or with everything still pending approved. */
export default function PagePreview({ business, page, items, pictures }: {
  business: Record<string, unknown>;
  page: PageContent;
  items: BuilderItem[];
  pictures: Record<string, string>;
}) {
  const [draft, setDraft] = useState(true);
  const p = projectPage(business, draft ? items : []);
  const pic = (i: BuilderItem | null) => (i ? pictures[str(i.value.image_source)] : undefined);
  const offers = (live: OfferRow[], pending: BuilderItem[]) => [
    ...live.map((o) => ({ ...o, isNew: false })),
    ...pending.map((i) => ({ id: i.id, name: str(i.value.name), description: str(i.value.description), price: str(i.value.price), image_url: pic(i) ?? null, isNew: true })),
  ];
  const b = p.business;
  const blocks = [
    { title: 'Services', list: offers(page.services, p.services) },
    { title: 'Products', list: offers(page.products, p.products) },
    {
      title: 'Portfolio',
      list: [
        ...page.projects.map((x) => ({ id: x.id, name: x.title, description: x.summary, price: null, image_url: x.cover_video_url || x.cover_url, isNew: false, count: 1 + (x.images?.length ?? 0) })),
        ...p.projects.map((i) => ({ id: i.id, name: str(i.value.title), description: str(i.value.summary), price: null, image_url: pic(i) ?? null, isNew: true, count: picturesOf(i.value).length })),
      ],
    },
  ];
  // A synced Instagram post is stored as its link, not as a picture.
  const pictureRows = page.gallery.filter((g) => !/^https?:\/\/(www\.)?instagram\.com\//i.test(g.image_url));
  const gallery = [
    ...pictureRows.map((g) => ({ id: g.id, url: g.image_url, caption: g.caption ?? '' })),
    ...p.gallery.map((i) => ({ id: i.id, url: pic(i) ?? '', caption: str(i.value.caption) })),
  ];
  const embeds = page.gallery.length - pictureRows.length;
  const contact = [['Phone', b.phone], ['WhatsApp', b.whatsapp], ['Email', b.email], ['Website', b.website], ['Address', b.address], ['Hours', b.opening_hours]]
    .filter(([, v]) => str(v).trim()) as [string, string][];

  return (
    <section aria-label="Page preview" className="overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-900">
      <div className="flex flex-wrap items-center gap-2 border-b border-gray-200 px-4 py-2 dark:border-gray-700">
        <h2 className="mr-auto font-coolvetica text-lg text-gray-900 dark:text-white">Page preview</h2>
        <div role="group" aria-label="What to show" className="flex rounded-lg bg-gray-100 p-1 dark:bg-gray-800">
          {([[false, 'Live now'], [true, 'With this draft']] as const).map(([v, l]) => (
            <button key={l} aria-pressed={draft === v} onClick={() => setDraft(v)}
              className={`min-h-[40px] rounded-md px-3 text-sm font-semibold ${draft === v ? 'bg-white text-gray-900 shadow-sm dark:bg-gray-700 dark:text-white' : 'text-gray-600 dark:text-gray-300'}`}>{l}</button>
          ))}
        </div>
      </div>
      <MediaThumb src={pic(p.cover) ?? (str(b.cover_video_url) || str(b.image_url))} alt="" className="h-44 w-full object-cover sm:h-56" />
      <div className="space-y-6 p-5">
        <div className="flex items-start gap-4">
          <SmartImg src={pic(p.logo) ?? str(b.logo_url)} alt="" className="h-16 w-16 shrink-0 rounded-xl border border-gray-200 bg-white object-contain dark:border-gray-700" />
          <div className="min-w-0">
            <p className="font-coolvetica text-2xl leading-tight text-gray-900 dark:text-white">{str(b.name)}</p>
            <p className="text-sm text-gray-600 dark:text-gray-300">{[b.category, b.location].map(str).filter(Boolean).join(', ')}</p>
            {str(b.tagline) && <p className="mt-1 text-gray-800 dark:text-gray-200">{str(b.tagline)}</p>}
          </div>
        </div>
        {str(b.description) && <p className="max-w-prose whitespace-pre-line text-gray-800 dark:text-gray-200">{str(b.description)}</p>}
        {blocks.filter((x) => x.list.length).map((x) => (
          <div key={x.title}>
            <h3 className="mb-3 font-bold text-gray-900 dark:text-white">{x.title}</h3>
            <ul className="grid gap-3 sm:grid-cols-2">
              {x.list.map((o) => (
                <li key={o.id} className="flex gap-3 rounded-lg border border-gray-200 p-3 dark:border-gray-700">
                  {o.image_url && <MediaThumb src={o.image_url} alt="" className="h-14 w-14 shrink-0 rounded object-cover" />}
                  <div className="min-w-0 text-sm text-gray-800 dark:text-gray-200">
                    <p className="font-semibold">{o.name} {o.isNew && <Pill tone="gray">Not live</Pill>}</p>
                    {o.price && <p>{o.price}</p>}
                    {'count' in o && Number(o.count) > 1 && <p>{Number(o.count)} pictures</p>}
                    {o.description && <p className="text-gray-600 dark:text-gray-300">{o.description}</p>}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ))}
        {(gallery.length > 0 || embeds > 0) && (
          <div>
            <h3 className="mb-3 font-bold text-gray-900 dark:text-white">Gallery</h3>
            <div className="grid grid-cols-3 gap-2">{gallery.map((g) => <MediaThumb key={g.id} src={g.url} alt={g.caption} className="aspect-square w-full rounded object-cover" />)}</div>
            {embeds > 0 && <p className="text-sm text-gray-600 dark:text-gray-300">{embeds} Instagram {embeds === 1 ? 'post' : 'posts'} on the live page, not shown here.</p>}
          </div>
        )}
        <BusinessStory business={b as unknown as React.ComponentProps<typeof BusinessStory>['business']} />
        {contact.length > 0 && (
          <dl className="grid gap-x-4 gap-y-2 text-sm text-gray-800 sm:grid-cols-[auto_1fr] dark:text-gray-200">
            {contact.map(([k, v]) => <div key={k} className="contents"><dt className="font-semibold">{k}</dt><dd className="break-words">{v}</dd></div>)}
          </dl>
        )}
      </div>
    </section>
  );
}
