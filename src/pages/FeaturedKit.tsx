import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Copy, Download, Instagram, Loader2, Share2 } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { applySeo } from '../lib/seo';
import { track } from '../lib/telemetry';
import LoadFailure from '../components/LoadFailure';
import {
  NOWOPEN_INSTAGRAM_HANDLE,
  NOWOPEN_INSTAGRAM_URL,
  downloadUrl,
  fetchShareKit,
  hasShareableMedia,
  postCaption,
  profileUrl,
  slugForFile,
  storyCaption,
  type ShareKit,
} from '../lib/shareKit';

interface BusinessLite {
  id: string;
  name: string;
  username: string | null;
}

type Load =
  | { state: 'loading' }
  | { state: 'error' }
  | { state: 'missing' }
  | { state: 'ready'; business: BusinessLite; kit: ShareKit | null };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function copy(text: string, label: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(`${label} copied`);
  } catch {
    toast(`Copy this: ${text}`);
  }
}

/**
 * Public share kit for a featured business: its own Spotlight video and photo,
 * ready to post, with the captions and the tag. The page is reached from the
 * owner message and from "Get your Spotlight video" on the business page.
 */
export default function FeaturedKit() {
  const { id = '' } = useParams<{ id: string }>();
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const [sharing, setSharing] = useState(false);

  const run = useCallback(async () => {
    if (!UUID_RE.test(id)) {
      setLoad({ state: 'missing' });
      return;
    }
    setLoad({ state: 'loading' });
    const [biz, kit] = await Promise.all([
      supabase.from('businesses').select('id, name, username').eq('id', id).maybeSingle(),
      fetchShareKit(id),
    ]);
    if (biz.error || kit.state === 'error') {
      setLoad({ state: 'error' });
      return;
    }
    if (!biz.data) {
      setLoad({ state: 'missing' });
      return;
    }
    setLoad({ state: 'ready', business: biz.data as BusinessLite, kit: kit.kit });
  }, [id]);

  useEffect(() => {
    void run();
  }, [run]);

  const business = load.state === 'ready' ? load.business : null;
  const kit = load.state === 'ready' && hasShareableMedia(load.kit) ? load.kit : null;

  useEffect(() => {
    return applySeo({
      title: business ? `${business.name}: NowOpen Africa Spotlight` : 'Your NowOpen Africa Spotlight',
      description: 'Your Spotlight video and photo, ready to post to Instagram.',
      path: `/featured/${id}`,
      image: kit?.stillUrl ?? undefined,
      robots: 'noindex, follow',
    });
  }, [business, kit, id]);

  useEffect(() => {
    if (business) track('share_kit_viewed', { has_media: Boolean(kit) }, business.id);
  }, [business, kit]);

  if (load.state === 'loading') {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <Loader2 className="animate-spin text-blue-600" aria-label="Loading" />
      </div>
    );
  }

  if (load.state === 'error') {
    return (
      <div className="max-w-2xl mx-auto px-4 py-12">
        <LoadFailure what="your Spotlight" onRetry={() => void run()} />
      </div>
    );
  }

  if (load.state === 'missing') {
    return (
      <div className="max-w-2xl mx-auto px-4 py-16 text-center">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">We couldn't find that business</h1>
        <p className="mt-3 text-gray-600 dark:text-gray-400">The link may be incomplete. Check the message you received, or find the business on NowOpen Africa.</p>
        <Link to="/businesses" className="mt-6 inline-flex items-center justify-center px-5 min-h-[44px] rounded-[10px] bg-blue-600 text-white font-medium hover:bg-blue-700">
          Find a business
        </Link>
      </div>
    );
  }

  const b = load.business;
  const profile = profileUrl(b);
  const fileBase = `${slugForFile(b.name)}-nowopen-spotlight`;

  if (!kit) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-16 text-center">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">{b.name}'s Spotlight isn't ready yet</h1>
        <p className="mt-3 text-gray-600 dark:text-gray-400">
          We haven't finished a Spotlight video for this business. Your profile is live, and you can share it today.
        </p>
        <div className="mt-6 flex flex-col sm:flex-row gap-3 justify-center">
          <button
            onClick={() => void copy(profile, 'Profile link')}
            className="inline-flex items-center justify-center gap-2 px-5 min-h-[44px] rounded-[10px] bg-blue-600 text-white font-medium hover:bg-blue-700"
          >
            <Copy size={16} aria-hidden="true" /> Copy your profile link
          </button>
          <a
            href={NOWOPEN_INSTAGRAM_URL}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => track('follow_cta_clicked', { placement: 'share_kit_empty' }, b.id)}
            className="inline-flex items-center justify-center gap-2 px-5 min-h-[44px] rounded-[10px] border border-gray-300 dark:border-gray-600 text-gray-800 dark:text-gray-200 font-medium hover:bg-gray-50 dark:hover:bg-gray-800"
          >
            <Instagram size={16} aria-hidden="true" /> Follow @{NOWOPEN_INSTAGRAM_HANDLE}
          </a>
        </div>
      </div>
    );
  }

  const canShareFiles = typeof navigator !== 'undefined' && typeof navigator.canShare === 'function';

  async function shareFile() {
    if (!kit) return;
    const url = kit.reelUrl ?? kit.stillUrl;
    if (!url) return;
    setSharing(true);
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      const isVideo = Boolean(kit.reelUrl);
      const file = new File([blob], `${fileBase}.${isVideo ? 'mp4' : 'jpg'}`, { type: isVideo ? 'video/mp4' : 'image/jpeg' });
      const data = { files: [file], text: storyCaption(b.name) };
      if (!navigator.canShare(data)) {
        toast('Your browser cannot share files. Use Save instead.');
        return;
      }
      await navigator.share(data);
      track('share_kit_shared', { asset: isVideo ? 'reel' : 'still' }, b.id);
    } catch (e) {
      if ((e as Error)?.name !== 'AbortError') toast.error('Sharing did not work. Use Save instead.');
    } finally {
      setSharing(false);
    }
  }

  return (
    <div className="max-w-5xl mx-auto px-4 py-8 sm:py-12">
      <p className="text-xs font-semibold uppercase tracking-wide text-blue-700 dark:text-blue-300">NowOpen Africa Spotlight</p>
      <h1 className="mt-1 text-2xl sm:text-3xl font-bold text-gray-900 dark:text-white">{b.name} is featured</h1>
      <p className="mt-2 max-w-2xl text-gray-600 dark:text-gray-400">
        Your Spotlight video is ready. Post it to your Instagram Story or as a Reel and tag @{NOWOPEN_INSTAGRAM_HANDLE}, so your customers see it and we can share it again.
      </p>

      <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,360px)_1fr]">
        <div>
          {kit.reelUrl ? (
            <video
              src={kit.reelUrl}
              poster={kit.stillUrl ?? undefined}
              controls
              playsInline
              preload="metadata"
              className="w-full aspect-[9/16] rounded-[14px] bg-gray-900 object-contain"
            />
          ) : (
            <img src={kit.stillUrl!} alt={`${b.name} Spotlight on NowOpen Africa`} className="w-full aspect-[4/5] rounded-[14px] object-cover" />
          )}
          <div className="mt-4 grid gap-2">
            {canShareFiles && (
              <button
                onClick={() => void shareFile()}
                disabled={sharing}
                className="inline-flex items-center justify-center gap-2 px-5 min-h-[44px] rounded-[10px] bg-blue-600 text-white font-medium hover:bg-blue-700 disabled:opacity-60"
              >
                {sharing ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Share2 size={16} aria-hidden="true" />}
                Share to Instagram
              </button>
            )}
            {kit.reelUrl && (
              <a
                href={downloadUrl(kit.reelUrl, `${fileBase}-story.mp4`)}
                onClick={() => track('share_kit_downloaded', { asset: 'reel' }, b.id)}
                className={`inline-flex items-center justify-center gap-2 px-5 min-h-[44px] rounded-[10px] font-medium ${canShareFiles ? 'border border-gray-300 dark:border-gray-600 text-gray-800 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800' : 'bg-blue-600 text-white hover:bg-blue-700'}`}
              >
                <Download size={16} aria-hidden="true" /> Save the video
              </a>
            )}
            {kit.stillUrl && (
              <a
                href={downloadUrl(kit.stillUrl, `${fileBase}.jpg`)}
                onClick={() => track('share_kit_downloaded', { asset: 'still' }, b.id)}
                className="inline-flex items-center justify-center gap-2 px-5 min-h-[44px] rounded-[10px] border border-gray-300 dark:border-gray-600 text-gray-800 dark:text-gray-200 font-medium hover:bg-gray-50 dark:hover:bg-gray-800"
              >
                <Download size={16} aria-hidden="true" /> Save the photo
              </a>
            )}
          </div>
        </div>

        <div className="space-y-6">
          <section className="rounded-[14px] border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-5">
            <h2 className="text-lg font-semibold text-gray-900 dark:text-white">Post it in four steps</h2>
            <ol className="mt-3 space-y-3 text-sm text-gray-700 dark:text-gray-300 list-decimal pl-5">
              <li>Save the video (or tap Share to Instagram on your phone).</li>
              <li>In Instagram, add it to your Story, or post it as a Reel.</li>
              <li>Tag <span className="font-semibold">@{NOWOPEN_INSTAGRAM_HANDLE}</span> so we see it and can share it again.</li>
              <li>On a Story, add a link sticker with your NowOpen profile link, so customers can reach you.</li>
            </ol>
          </section>

          <CopyBlock title="Story text" text={storyCaption(b.name)} />
          <CopyBlock title="Caption for a Reel or post" text={postCaption(b.name, profile)} />
          <CopyBlock title="Your profile link (for the link sticker)" text={profile} />

          <section className="rounded-[14px] border border-blue-100 dark:border-blue-900/50 bg-blue-50 dark:bg-blue-950/30 p-5">
            <p className="text-sm text-gray-800 dark:text-gray-200">
              Follow @{NOWOPEN_INSTAGRAM_HANDLE} to see when we share your post, and the other businesses we find across Africa.
            </p>
            <a
              href={NOWOPEN_INSTAGRAM_URL}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => track('follow_cta_clicked', { placement: 'share_kit' }, b.id)}
              className="mt-3 inline-flex items-center justify-center gap-2 px-4 min-h-[44px] rounded-[10px] bg-blue-600 text-white text-sm font-medium hover:bg-blue-700"
            >
              <Instagram size={16} aria-hidden="true" /> Follow on Instagram
            </a>
          </section>

          <p className="text-sm text-gray-600 dark:text-gray-400">
            Something wrong in your Spotlight?{' '}
            <Link to={profile.replace(/^https:\/\/www\.nowopenafrica\.com/, '')} className="text-blue-700 dark:text-blue-300 underline underline-offset-2">
              Open your profile
            </Link>{' '}
            and claim it to update your details.
          </p>
        </div>
      </div>
    </div>
  );
}

function CopyBlock({ title, text }: { title: string; text: string }) {
  return (
    <section className="rounded-[14px] border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold text-gray-900 dark:text-white">{title}</h2>
        <button
          onClick={() => void copy(text, title)}
          className="inline-flex items-center gap-1.5 px-3 min-h-[44px] rounded-[10px] text-sm font-medium text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/40"
        >
          <Copy size={14} aria-hidden="true" /> Copy
        </button>
      </div>
      <p className="mt-2 whitespace-pre-line text-sm text-gray-700 dark:text-gray-300">{text}</p>
    </section>
  );
}
