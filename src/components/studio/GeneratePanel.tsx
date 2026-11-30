import { useEffect, useMemo, useState } from 'react';
import { Sparkles, Loader2, KeyRound, ChevronDown, Image as ImageIcon, Video as VideoIcon, AlertCircle, CheckCircle2 } from 'lucide-react';
import {
  fetchStudioModels, CUSTOM_MODEL_ID, generateMedia, generateMessage,
  fetchProviderStatus, providerStatusMessage,
  type StudioModel, type GenerateKind, type ProviderStatus,
} from '../../lib/studioModels';
import PasswordToggle from '../PasswordToggle';

// Generate a background instead of uploading one.
//
// Sits directly under the upload control because it answers the same question —
// "what goes behind this design?" — for someone who has no photo to hand. The
// result is handed back as a data: URL, which is exactly what the upload path
// produces, so the rest of the Studio needs no special case.

export default function GeneratePanel({
  onGenerated,
  defaultPrompt,
  width,
  height,
}: {
  onGenerated: (url: string, kind: GenerateKind) => void;
  defaultPrompt?: string;
  width: number;
  height: number;
}) {
  const [prompt, setPrompt] = useState(defaultPrompt ?? '');
  // The registry's active models; null while loading.
  const [models, setModels] = useState<StudioModel[] | null>(null);
  const [modelId, setModelId] = useState('');
  const [customId, setCustomId] = useState('');
  const [ownKey, setOwnKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [revealKey, setRevealKey] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  // Asked once on mount, so the panel can say up front whether generating will
  // actually reach a model. Without it the only signal was a prompt that came
  // back as designed graphics several seconds later, which reads as the feature
  // being broken rather than unconfigured.
  const [provider, setProvider] = useState<ProviderStatus | null>(null);
  useEffect(() => {
    const ac = new AbortController();
    fetchProviderStatus(ac.signal).then(setProvider).catch(() => { /* reported as unconfigured */ });
    return () => ac.abort();
  }, []);

  useEffect(() => {
    let live = true;
    fetchStudioModels().then((list) => {
      if (!live) return;
      setModels(list);
      // Nothing active: start on Custom, which works with a personal key.
      setModelId((cur) => cur || (list[0]?.id ?? CUSTOM_MODEL_ID));
    });
    return () => { live = false; };
  }, []);

  const selected: StudioModel | null = useMemo(
    () => models?.find((m) => m.id === modelId) ?? null,
    [models, modelId],
  );
  const isCustom = modelId === CUSTOM_MODEL_ID;
  const kind: GenerateKind = isCustom
    ? (customId.includes('video') || customId.includes('t2v') ? 'video' : 'image')
    : (selected?.kind ?? 'image');

  const run = async () => {
    const text = prompt.trim();
    if (!text) { setStatus('Describe what you want first.'); return; }
    const id = isCustom ? customId.trim() : modelId;
    if (isCustom && !id) { setStatus('Paste a model id, e.g. replicate:owner/name.'); return; }

    setBusy(true);
    setStatus(kind === 'video' ? 'Generating — a clip can take a few minutes.' : 'Generating…');
    try {
      const out = await generateMedia({
        prompt: text,
        width,
        height,
        model: id,
        apiKey: ownKey.trim() || undefined,
        kind,
      });
      if (out.ok) {
        onGenerated(out.dataUrl, kind);
        setStatus(`Added — ${out.modelLabel ?? out.model}`);
      } else {
        setStatus(generateMessage(out.reason, selected, Boolean(ownKey.trim()), out.detail));
      }
    } finally {
      setBusy(false);
    }
  };

  // Two groups: a provider's genuine free allowance, and paid models NowOpen
  // covers while generation is in preview. "Free" is used for the first only.
  const free = (models ?? []).filter((m) => m.tier === 'free');
  const paid = (models ?? []).filter((m) => m.tier !== 'free');

  return (
    <div className="rounded-xl border border-purple-200 dark:border-purple-800/60 bg-purple-50/50 dark:bg-purple-900/10 p-3">
      <div className="flex items-center gap-1.5 mb-2">
        <Sparkles size={13} className="text-purple-500" />
        <h4 className="text-xs font-bold text-gray-900 dark:text-white">Or generate one</h4>
      </div>

      {provider && (
        <p
          role="status"
          className={`mb-2 flex items-start gap-1.5 text-[10px] leading-snug ${
            provider.ok
              ? 'text-gray-500 dark:text-gray-400'
              : 'text-amber-700 dark:text-amber-400'
          }`}
        >
          {provider.ok
            ? <CheckCircle2 size={12} className="mt-px flex-shrink-0" aria-hidden="true" />
            : <AlertCircle size={12} className="mt-px flex-shrink-0" aria-hidden="true" />}
          {providerStatusMessage(provider)}
        </p>
      )}

      <label className="sr-only" htmlFor="gen-prompt">Describe the image or video</label>
      <textarea
        id="gen-prompt"
        rows={2}
        value={prompt}
        onChange={(e) => setPrompt(e.target.value)}
        placeholder="Jollof rice steaming on a plate, warm evening light"
        className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-2.5 py-2 text-xs text-gray-900 dark:text-white placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-purple-500"
      />

      <div className="mt-2 flex flex-wrap items-center gap-2">
        <label className="sr-only" htmlFor="gen-model">Model</label>
        <div className="relative flex-1 min-w-[190px]">
          <select
            id="gen-model"
            value={modelId}
            onChange={(e) => { setModelId(e.target.value); setStatus(null); }}
            className="w-full appearance-none rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 pl-2.5 pr-7 min-h-[44px] text-xs font-medium text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-purple-500"
          >
            {models === null && <option value="">Loading models…</option>}
            {free.length > 0 && (
              <optgroup label="Free daily allowance">
                {free.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
              </optgroup>
            )}
            {paid.length > 0 && (
              <optgroup label="Included while in preview">
                {paid.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
              </optgroup>
            )}
            <optgroup label="With your own key">
              <option value={CUSTOM_MODEL_ID}>Custom model id…</option>
            </optgroup>
          </select>
          <ChevronDown size={13} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
        </div>

        <button
          type="button"
          onClick={run}
          disabled={busy}
          className="inline-flex items-center gap-1.5 px-3 min-h-[44px] rounded-lg bg-purple-600 hover:bg-purple-700 disabled:opacity-60 text-white text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500"
        >
          {busy ? <Loader2 size={13} className="animate-spin" /> : kind === 'video' ? <VideoIcon size={13} /> : <ImageIcon size={13} />}
          {busy ? 'Generating' : 'Generate'}
        </button>
      </div>

      {isCustom && (
        <input
          value={customId}
          onChange={(e) => setCustomId(e.target.value)}
          placeholder="fal:owner/model-name  or  replicate:owner/model-name"
          className="mt-2 w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-2.5 min-h-[44px] text-xs text-gray-900 dark:text-white placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-purple-500"
        />
      )}

      <p className="mt-1.5 text-[11px] text-gray-500 dark:text-gray-400">
        {isCustom
          ? 'Any fal.ai, Replicate or Hugging Face model, paid with your own key below.'
          : models !== null && models.length === 0
            ? 'No platform model is switched on yet. You can still use your own key with a custom model.'
            : selected?.note}
      </p>

      <button
        type="button"
        onClick={() => setShowKey((v) => !v)}
        aria-expanded={showKey}
        className="mt-2 inline-flex items-center gap-1.5 text-[11px] font-semibold text-gray-600 dark:text-gray-300 hover:text-purple-600 dark:hover:text-purple-400 min-h-[44px]"
      >
        <KeyRound size={12} />
        {ownKey.trim() ? 'Using your own key' : 'Use your own API key'}
        <ChevronDown size={12} className={`transition-transform ${showKey ? 'rotate-180' : ''}`} />
      </button>

      {showKey && (
        <div className="mt-1">
          <label className="sr-only" htmlFor="gen-key">Your API key</label>
          <div className="relative">
          <input
            id="gen-key"
            type={revealKey ? 'text' : 'password'}
            autoComplete="off"
            value={ownKey}
            onChange={(e) => setOwnKey(e.target.value)}
            placeholder="Your provider key"
            className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 pl-2.5 pr-11 min-h-[44px] text-xs text-gray-900 dark:text-white placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-purple-500"
          />
          {/* A mistyped API key fails with a bare 401, so being able to read
              back what you pasted is the difference between one attempt and
              several. */}
          <PasswordToggle shown={revealKey} onToggle={() => setRevealKey(!revealKey)} field="API key" />
          </div>
          {/* Say exactly what happens to it. A vague "we keep it safe" would be
              worse than saying nothing, and this is a paid credential. */}
          <p className="mt-1 text-[11px] text-gray-500 dark:text-gray-400">
            Held in this tab only — not saved, and gone when you close it. It passes through NowOpen to reach the
            provider and is never stored or logged. Leave empty to use the platform's own model.
          </p>
        </div>
      )}

      {status && (
        <p role="status" className="mt-2 text-[11px] text-gray-700 dark:text-gray-200">{status}</p>
      )}
    </div>
  );
}
