import { useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ImagePlus, Loader2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';

import CoverPositionEditor from '../dashboard/CoverPositionEditor';
import { useAuth } from '../../contexts/AuthContext';
import { compressImage } from '../../lib/imageCompression';
import { supabase } from '../../lib/supabase';
import { pageColour } from '../../lib/businessPage/theme';
import {
  COLOUR_CHOICES, isDeepened, moveSection, type SectionId,
} from '../../lib/businessPage/websiteStyle';
import { isStockPlaceholder } from '../../lib/stockImage';
import { btn, muted } from './parts';

/** Only the fields this panel may write. */
export type StyleDraft = Partial<{
  brand_color: string | null;
  website_sections: SectionId[] | null;
  image_url: string;
  image_source: 'owner';
  image_source_url: null;
  image_attribution: null;
  image_licence: null;
  cover_focal_x: number | null;
  cover_focal_y: number | null;
}>;

const MAX_PHOTO = 5 * 1024 * 1024;

export default function WebsiteCustomiser({ business, draft, onChange, order, shown, onMoved, onClose, onSaved }: {
  /** The business with the draft already applied. */
  business: any;
  draft: StyleDraft;
  onChange: (change: StyleDraft) => void;
  order: SectionId[];
  shown: { id: SectionId; label: string }[];
  onMoved: (id: SectionId) => void;
  onClose: () => void;
  onSaved: (saved: StyleDraft) => void;
}) {
  const { user } = useAuth();
  const file = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState<'photo' | 'save' | null>(null);
  const dirty = Object.keys(draft).length > 0;
  const chosen: string | null = business.brand_color ?? null;
  const cover: string | null = business.cover_video_url || business.image_url || null;
  const canPosition = Boolean(cover) && !isStockPlaceholder(cover);
  const shownIds = shown.map((s) => s.id);

  const upload = async (picked: File | undefined) => {
    if (!picked) return;
    if (!user) { toast.error('Sign in as the owner to add a photo.'); return; }
    if (!picked.type.startsWith('image/')) { toast.error('Please choose a photo (JPG, PNG or WebP).'); return; }
    if (picked.size > MAX_PHOTO) { toast.error('That photo is too large. The maximum is 5 MB.'); return; }
    setBusy('photo');
    try {
      const photo = await compressImage(picked);
      const path = `${user.id}/image_url-${Date.now()}.${photo.name.split('.').pop()?.toLowerCase() || 'jpg'}`;
      const { error } = await supabase.storage.from('business-images').upload(path, photo, { cacheControl: '3600', upsert: false });
      if (error) throw error;
      onChange({
        image_url: supabase.storage.from('business-images').getPublicUrl(path).data.publicUrl,
        // The old picture's credit and position belong to the old picture.
        image_source: 'owner', image_source_url: null, image_attribution: null, image_licence: null,
        cover_focal_x: null, cover_focal_y: null,
      });
    } catch (err) {
      console.error('Cover upload failed:', err);
      toast.error("We couldn't upload that photo. Check your connection and try again.");
    } finally {
      setBusy(null);
      if (file.current) file.current.value = '';
    }
  };

  const save = async () => {
    if (!user) { toast.error('Sign in as the owner to save.'); return; }
    setBusy('save');
    // An update the database refuses returns no error, only no row.
    const { data, error } = await supabase.from('businesses').update(draft).eq('id', business.id).select('id').maybeSingle();
    setBusy(null);
    if (error || !data) {
      if (error) console.error('Website style save failed:', error);
      toast.error("We couldn't save your changes. Nothing was changed. Please try again.");
      return;
    }
    toast.success('Your website is updated');
    onSaved(draft);
  };

  const close = () => {
    if (!dirty || window.confirm('Leave without saving your changes?')) onClose();
  };

  const heading = 'text-lg font-bold';
  const step = 'inline-flex h-11 w-11 items-center justify-center rounded-control border border-gray-300 dark:border-gray-600 hover:bg-gray-50 dark:hover:bg-gray-800 disabled:opacity-30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bp)]';

  return (
    <aside
      aria-label="Customise your website"
      className="fixed z-50 inset-x-0 bottom-0 max-h-[58vh] lg:inset-y-0 lg:left-auto lg:right-0 lg:max-h-none lg:w-[380px] flex flex-col border-t lg:border-t-0 lg:border-l border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-overlay"
    >
      <div className="flex-1 overflow-y-auto px-5 py-5 space-y-9">
        <div>
          <h2 className="text-2xl font-bold">Customise your website</h2>
          <p className={`mt-1 text-[15px] ${muted}`}>The page changes as you choose. Visitors see it once you save.</p>
        </div>

        <section aria-labelledby="style-colour">
          <h3 id="style-colour" className={heading}>Colour</h3>
          <div className="mt-3 grid grid-cols-5 gap-2.5">
            {COLOUR_CHOICES.map((c) => (
              <button
                key={c.hex} type="button" title={c.name} aria-label={c.name} aria-pressed={chosen === c.hex}
                onClick={() => onChange({ brand_color: c.hex })}
                style={{ backgroundColor: c.hex }}
                className="h-12 rounded-control border border-black/10 dark:border-white/20 aria-pressed:ring-2 aria-pressed:ring-offset-2 aria-pressed:ring-gray-900 dark:aria-pressed:ring-white dark:ring-offset-gray-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
              />
            ))}
          </div>
          <label className="mt-3 flex min-h-[48px] cursor-pointer items-center gap-3 text-base">
            <input
              type="color" value={chosen ?? pageColour(business)}
              onChange={(e) => onChange({ brand_color: e.target.value.toLowerCase() })}
              className="h-11 w-14 cursor-pointer rounded-control border border-gray-300 dark:border-gray-600 bg-transparent p-1"
            />
            Choose your own colour
          </label>
          {chosen && isDeepened(chosen) && (
            <p className={`text-sm ${muted}`}>This colour is shown a little darker, so white words on it can be read.</p>
          )}
          {chosen && (
            <button type="button" onClick={() => onChange({ brand_color: null })} className="min-h-[44px] text-[15px] underline underline-offset-4">
              Use the standard colour
            </button>
          )}
        </section>

        <section aria-labelledby="style-cover">
          <h3 id="style-cover" className={heading}>Cover</h3>
          <p className={`mt-1 mb-3 text-[15px] ${muted}`}>Your profile page uses the same cover.</p>
          {business.cover_video_url ? (
            <p className={`mb-3 text-[15px] ${muted}`}>
              A video is your cover. To change or remove it, <Link to="/dashboard" className="underline underline-offset-4">edit your business</Link>.
            </p>
          ) : (
            <>
              <input ref={file} id="style-cover-file" type="file" accept="image/*" className="sr-only" onChange={(e) => void upload(e.target.files?.[0])} />
              <label htmlFor="style-cover-file" className={`${btn.base} ${btn.outline} w-full cursor-pointer ${busy ? 'pointer-events-none opacity-60' : ''}`}>
                {busy === 'photo' ? <Loader2 size={18} className="animate-spin" aria-hidden="true" /> : <ImagePlus size={18} aria-hidden="true" />}
                {busy === 'photo' ? 'Uploading' : canPosition ? 'Change photo' : 'Add a photo'}
              </label>
            </>
          )}
          {canPosition && (
            <div className="mt-4">
              <CoverPositionEditor
                src={cover!} kind={business.cover_video_url ? 'video' : 'image'}
                value={{ x: business.cover_focal_x, y: business.cover_focal_y }}
                onChange={(p) => onChange({ cover_focal_x: p.x, cover_focal_y: p.y })}
              />
            </div>
          )}
        </section>

        <section aria-labelledby="style-order">
          <h3 id="style-order" className={heading}>Order of sections</h3>
          {shown.length < 2 ? (
            <p className={`mt-1 text-[15px] ${muted}`}>Add services, photos or your story first. You can then choose what comes first.</p>
          ) : (
            <>
              <ol className="mt-2">
                {shown.map((s, i) => (
                  <li key={s.id} className="flex items-center gap-2 border-t border-gray-200 dark:border-gray-700 py-2">
                    <span className="flex-1 text-base">{s.label}</span>
                    {([-1, 1] as const).map((by) => (
                      <button
                        key={by} type="button" className={step}
                        disabled={by === -1 ? i === 0 : i === shown.length - 1}
                        aria-label={`Move ${s.label} ${by === -1 ? 'up' : 'down'}`}
                        onClick={() => { onChange({ website_sections: moveSection(order, shownIds, s.id, by) }); onMoved(s.id); }}
                      >
                        {by === -1 ? <ArrowUp size={18} aria-hidden="true" /> : <ArrowDown size={18} aria-hidden="true" />}
                      </button>
                    ))}
                  </li>
                ))}
              </ol>
              {business.website_sections && (
                <button type="button" onClick={() => onChange({ website_sections: null })} className="min-h-[44px] text-[15px] underline underline-offset-4">
                  Use the standard order
                </button>
              )}
            </>
          )}
        </section>
      </div>

      <div className="flex gap-2.5 border-t border-gray-200 dark:border-gray-700 px-5 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        <button type="button" onClick={() => void save()} disabled={!dirty || busy !== null} className={`${btn.base} ${btn.brand} flex-1 disabled:opacity-50`}>
          {busy === 'save' ? 'Saving' : 'Save'}
        </button>
        <button type="button" onClick={close} disabled={busy === 'save'} className={`${btn.base} ${btn.outline}`}>{dirty ? 'Cancel' : 'Close'}</button>
      </div>
    </aside>
  );
}
