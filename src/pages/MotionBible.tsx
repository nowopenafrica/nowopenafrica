import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Clapperboard, Search, Sparkles, ChevronDown, ChevronRight, Info, Send } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { catalogue, type DeliverableRec } from '../data/motion/catalogue.ts';
import { FORM_FIELDS, REQUEST_FORMS, SPEC_PRESETS, type FormField } from '../data/motion/dimensions.ts';
import { classifyMotionRequest, normalise, type Classification } from '../lib/motionClassifier.ts';
import { TEMPLATES, templatesFor } from '../motion/templates/index.ts';

const MODE_LABEL: Record<DeliverableRec['mode'], string> = {
  // Shown when no template in the bank fits yet; see modeLabel().
  template: 'Template-ready format (made to your brief for now)',
  commissioned: 'Professional production',
  pre_rendered: 'Pre-rendered (3D / specialist)',
  asset: 'Production asset',
  package: 'Package of deliverables',
};

const EXAMPLES = [
  "I need an animated story for my restaurant's opening this weekend",
  'A 30-second TV commercial for our bank',
  'An animated advert for a digital billboard in Lagos',
  'Moving graphics for the screens at our conference',
];

export default function MotionBible() {
  const cat = catalogue();
  const { user } = useAuth();
  const [request, setRequest] = useState('');
  const [result, setResult] = useState<Classification | null>(null);
  const [params] = useSearchParams();
  const [chosen, setChosen] = useState<DeliverableRec | null>(() => cat.deliverables.find((d) => d.id === params.get('d')) ?? null);
  const [answers, setAnswers] = useState<Record<string, string | string[]>>({});
  const [showOptional, setShowOptional] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [browse, setBrowse] = useState('');
  const [open, setOpen] = useState<string | null>(null);

  const classify = (text: string) => {
    setRequest(text);
    const r = classifyMotionRequest(text);
    setResult(r);
    setChosen(r.status === 'classified' ? r.top!.deliverable : null);
    setAnswers({});
  };

  const pick = (d: DeliverableRec) => {
    setChosen(d);
    setAnswers({});
    document.getElementById('motion-brief')?.scrollIntoView({ behavior: 'smooth' });
  };

  const form = chosen ? REQUEST_FORMS.find((f) => f.id === chosen.form) : null;
  const chosenTemplates = chosen ? templatesFor(chosen.id) : [];
  const packageParts = chosen
    ? cat.packageLinks.filter((l) => l.packageId === chosen.id).map((l) => cat.deliverables.find((d) => d.id === l.componentId)!.name)
    : [];

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chosen || !form) return;
    if (!user) { toast.error('Please log in to send your brief.'); return; }
    const missing = form.required.filter((id) => {
      const v = answers[id];
      return !v || (Array.isArray(v) ? v.length === 0 : !v.trim());
    });
    if (missing.length) {
      toast.error(`Please fill in: ${missing.map((id) => FORM_FIELDS.find((f) => f.id === id)!.label).join(', ')}`);
      return;
    }
    setSubmitting(true);
    const { error } = await supabase.from('motion_requests').insert({
      user_id: user.id,
      request_text: request || null,
      deliverable_id: chosen.id,
      classification: result ? {
        status: result.status, confidence: result.confidence, top: result.top?.deliverable.id ?? null,
        alternatives: result.alternatives.map((a) => a.deliverable.id), detected: result.detected,
      } : null,
      answers,
    });
    setSubmitting(false);
    if (error) { toast.error('Could not send your brief. Please try again.'); console.error(error); return; }
    toast.success('Brief sent. We will be in touch.');
    setAnswers({});
  };

  // Browse: filter by name, synonyms and category words.
  const q = normalise(browse).trim();
  const matches = (d: DeliverableRec) => !q || normalise([...d.path, ...d.synonyms, ...d.contextSynonyms].join(' ')).includes(q);

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="flex items-center gap-3 mb-2">
          <div className="w-10 h-10 bg-purple-100 rounded-full flex items-center justify-center">
            <Clapperboard size={20} className="text-purple-600" />
          </div>
          <h1 className="text-3xl font-bold text-gray-900">Motion &amp; animation</h1>
        </div>
        <p className="text-gray-600 mb-3 max-w-2xl">
          Tell us what you need in your own words. We'll work out the right format, where it will run and what we need from you.
        </p>
        <Link to="/motion/templates" className="inline-flex items-center gap-2 mb-8 text-sm font-medium text-purple-700 hover:underline">
          <Sparkles size={14} /> Or start from one of {TEMPLATES.length} ready-to-edit templates →
        </Link>

        {/* Ask */}
        <div className="bg-white rounded-xl shadow p-6 mb-8">
          <label htmlFor="motion-ask" className="block text-sm font-medium text-gray-700 mb-2">What do you need made?</label>
          <div className="flex flex-col sm:flex-row gap-3">
            <input
              id="motion-ask"
              value={request}
              onChange={(e) => setRequest(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && request.trim()) classify(request); }}
              placeholder="e.g. an animated Instagram Story for my new product"
              className="flex-1 px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-transparent"
            />
            <button
              onClick={() => request.trim() && classify(request)}
              className="inline-flex items-center justify-center gap-2 px-5 py-3 bg-purple-600 text-white rounded-lg hover:bg-purple-700 transition font-medium"
            >
              <Sparkles size={16} /> Find the right format
            </button>
          </div>
          <div className="flex flex-wrap gap-2 mt-3">
            {EXAMPLES.map((ex) => (
              <button key={ex} onClick={() => classify(ex)} className="text-xs px-3 py-1 bg-gray-100 text-gray-700 rounded-full hover:bg-gray-200">{ex}</button>
            ))}
          </div>

          {result && (
            <div className="mt-6 border-t pt-6">
              {result.status === 'no_match' && (
                <p className="text-gray-700">We couldn't match that to a format yet. Try different words, or browse all formats below.</p>
              )}
              {result.status === 'static_request' && (
                <div className="text-gray-700">
                  <p className="mb-2">That sounds like printed or static artwork rather than animation. For static design, see <Link to="/media" className="text-purple-700 underline">Create services</Link>.</p>
                  {result.alternatives.length > 0 && <p className="text-sm">Or did you want it animated? {result.alternatives.map((a) => (
                    <button key={a.deliverable.id} onClick={() => pick(a.deliverable)} className="ml-2 underline text-purple-700">{a.deliverable.name}</button>
                  ))}</p>}
                </div>
              )}
              {result.status === 'needs_clarification' && result.clarification && result.top && (
                <div>
                  <p className="font-medium text-gray-900 mb-3">{result.clarification.question}</p>
                  <div className="flex flex-wrap gap-2">
                    <button onClick={() => pick(result.top!.deliverable)} className="px-4 py-2 bg-purple-600 text-white rounded-lg text-sm">Animated: {result.top.deliverable.name}</button>
                    <Link to="/media" className="px-4 py-2 bg-white border border-gray-300 rounded-lg text-sm text-gray-700">Static: {result.top.deliverable.relatedStatic[0]}</Link>
                  </div>
                </div>
              )}
              {result.status === 'classified' && result.top && (
                <div>
                  <p className="text-xs uppercase tracking-wide text-gray-500 mb-1">Best match · {Math.round(result.confidence * 100)}% confident</p>
                  <p className="text-sm text-gray-600 mb-1">{result.top.deliverable.path.slice(0, -1).join(' → ')}</p>
                  <p className="text-xl font-semibold text-gray-900">{result.top.deliverable.name}</p>
                  {result.alternatives.length > 0 && (
                    <div className="mt-3 text-sm text-gray-700">
                      Not quite? {result.alternatives.map((a) => (
                        <button key={a.deliverable.id} onClick={() => pick(a.deliverable)} className={`ml-2 underline ${chosen?.id === a.deliverable.id ? 'text-gray-900 font-medium' : 'text-purple-700'}`}>{a.deliverable.name}</button>
                      ))}
                    </div>
                  )}
                  {(result.detected.durationSec || result.detected.platform || result.detected.location || result.detected.timing) && (
                    <p className="mt-3 text-sm text-gray-600">
                      We noted: {[result.detected.durationSec && `${result.detected.durationSec} seconds`, result.detected.platform, result.detected.location, result.detected.timing].filter(Boolean).join(' · ')}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Brief */}
        {chosen && form && (
          <form id="motion-brief" onSubmit={submit} className="bg-white rounded-xl shadow p-6 mb-8">
            <p className="text-sm text-gray-500">{chosen.path.slice(0, -1).join(' → ')}</p>
            <h2 className="text-2xl font-bold text-gray-900 mb-1">{chosen.name}</h2>
            <p className="text-sm text-gray-600 mb-4">
              {chosenTemplates.length ? 'Editable template available' : MODE_LABEL[chosen.mode]}{chosen.durationSec ? ` · exactly ${chosen.durationSec} seconds` : ''}{chosen.note ? ` · ${chosen.note}` : ''}
            </p>
            {chosen.specs.length > 0 && (
              <div className="mb-6 rounded-lg bg-gray-50 p-4 text-sm text-gray-700">
                <p className="font-medium mb-2 flex items-center gap-2"><Info size={14} /> Usual specifications</p>
                <ul className="space-y-1">
                  {chosen.specs.map((id) => SPEC_PRESETS.find((s) => s.id === id)!).map((s) => (
                    <li key={s.id}>
                      <span className="font-medium">{s.name}</span>: {s.width ? `${s.width}×${s.height ?? 'auto'} px` : 'size set by the screen owner'}, {s.aspect}
                      {s.durationSec ? `, ${s.durationSec[0]}–${s.durationSec[1]} s` : ''}{s.audio === 'not_allowed' ? ', no sound' : ''}
                      {s.source !== 'industry_standard' && <span className="text-gray-500"> (we confirm this with the {s.source === 'media_owner_defined' ? 'screen owner or broadcaster' : 'platform'})</span>}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {chosenTemplates.length > 0 && (
              <div className="mb-6 rounded-lg border border-purple-200 bg-purple-50 p-4">
                <p className="text-sm font-medium text-gray-900 mb-2">Make it yourself now</p>
                <div className="flex flex-wrap gap-2">
                  {chosenTemplates.map((t) => (
                    <Link key={t.id} to={`/motion/templates/${t.id}`} className="px-3 py-1.5 bg-white border border-purple-300 rounded-lg text-sm text-purple-800 hover:bg-purple-100">
                      {t.name} · {t.duration}s
                    </Link>
                  ))}
                </div>
                <p className="text-xs text-gray-600 mt-2">Edit the words, colours and photo in your browser and download the video. Or fill in the brief below and our team will make it.</p>
              </div>
            )}
            {packageParts.length > 0 && <p className="text-sm text-gray-700 mb-6">Includes: {packageParts.join(', ')}.</p>}

            <div className="grid gap-4">
              {form.required.map((id) => <Field key={id} field={fieldOf(id, packageParts)} required value={answers[id]} onChange={(v) => setAnswers({ ...answers, [id]: v })} />)}
            </div>
            <button type="button" onClick={() => setShowOptional(!showOptional)} className="mt-5 inline-flex items-center gap-1 text-sm text-purple-700">
              {showOptional ? <ChevronDown size={14} /> : <ChevronRight size={14} />} More details (optional)
            </button>
            {showOptional && (
              <div className="grid gap-4 mt-4">
                {form.optional.map((id) => <Field key={id} field={fieldOf(id, packageParts)} value={answers[id]} onChange={(v) => setAnswers({ ...answers, [id]: v })} />)}
              </div>
            )}
            <p className="text-xs text-gray-500 mt-5">Don't know a technical detail? Leave it blank and we'll work it out with you.</p>
            <button type="submit" disabled={submitting} className="mt-4 inline-flex items-center gap-2 px-5 py-3 bg-purple-600 text-white rounded-lg hover:bg-purple-700 transition font-medium disabled:opacity-60">
              <Send size={16} /> {submitting ? 'Sending…' : user ? 'Send brief' : 'Log in to send brief'}
            </button>
          </form>
        )}

        {/* Browse */}
        <div className="bg-white rounded-xl shadow p-6">
          <div className="flex items-center justify-between flex-wrap gap-3 mb-4">
            <h2 className="text-xl font-bold text-gray-900">All formats</h2>
            <div className="relative w-full sm:w-72">
              <Search className="absolute left-3 top-2.5 text-gray-400" size={16} />
              <input value={browse} onChange={(e) => setBrowse(e.target.value)} placeholder="Search formats" aria-label="Search formats"
                className="w-full pl-9 pr-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-purple-500 focus:border-transparent" />
            </div>
          </div>
          <div className="divide-y">
            {cat.families.filter((f) => f.customerFacing).map((f) => {
              const ds = cat.deliverables.filter((d) => d.familyId === f.id && matches(d));
              if (!ds.length) return null;
              const isOpen = open === f.id || Boolean(q);
              return (
                <div key={f.id} className="py-3">
                  <button onClick={() => setOpen(open === f.id ? null : f.id)} className="w-full flex items-center justify-between text-left" aria-expanded={isOpen}>
                    <span className="font-medium text-gray-900">{f.name}</span>
                    <span className="text-sm text-gray-500 flex items-center gap-2">{ds.length} {isOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}</span>
                  </button>
                  {isOpen && cat.categories.filter((c) => c.familyId === f.id).map((c) => {
                    const cds = ds.filter((d) => d.categoryId === c.id);
                    if (!cds.length) return null;
                    return (
                      <div key={c.id} className="mt-3 ml-2">
                        <p className="text-sm font-medium text-gray-700 mb-1">{c.name}</p>
                        <div className="flex flex-wrap gap-2">
                          {cds.map((d) => (
                            <button key={d.id} onClick={() => { setResult(null); pick(d); }} className="text-xs px-3 py-1 bg-gray-100 text-gray-800 rounded-full hover:bg-purple-100">{d.name}</button>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

function fieldOf(id: string, packageParts: string[]): FormField {
  const f = FORM_FIELDS.find((x) => x.id === id)!;
  return id === 'deliverables_list' ? { ...f, options: packageParts } : f;
}

function Field({ field, value, onChange, required }: { field: FormField; value: string | string[] | undefined; onChange: (v: string | string[]) => void; required?: boolean }) {
  const id = `mf-${field.id}`;
  const cls = 'w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-purple-500 focus:border-transparent';
  const label = <label htmlFor={id} className="block text-sm font-medium text-gray-700 mb-1">{field.label}{required && <span className="text-red-600"> *</span>}</label>;
  const help = field.type === 'file'
    ? <p className="text-xs text-gray-500 mt-1">{field.help ? `${field.help} ` : ''}Paste a link to the file (Google Drive, Dropbox…).</p>
    : field.help && <p className="text-xs text-gray-500 mt-1">{field.help}</p>;
  const str = typeof value === 'string' ? value : '';

  if (field.type === 'multiselect') {
    const list = Array.isArray(value) ? value : [];
    return (
      <fieldset>
        <legend className="block text-sm font-medium text-gray-700 mb-1">{field.label}{required && <span className="text-red-600"> *</span>}</legend>
        <div className="flex flex-wrap gap-2">
          {(field.options ?? []).map((o) => (
            <label key={o} className="text-sm inline-flex items-center gap-1 px-3 py-1 border rounded-full cursor-pointer">
              <input type="checkbox" checked={list.includes(o)} onChange={(e) => onChange(e.target.checked ? [...list, o] : list.filter((x) => x !== o))} /> {o}
            </label>
          ))}
        </div>
        {help}
      </fieldset>
    );
  }
  return (
    <div>
      {label}
      {field.type === 'textarea' ? <textarea id={id} rows={3} className={cls} value={str} onChange={(e) => onChange(e.target.value)} />
        : field.type === 'select' ? (
          <select id={id} className={cls} value={str} onChange={(e) => onChange(e.target.value)}>
            <option value="">Choose…</option>
            {(field.options ?? []).map((o) => <option key={o}>{o}</option>)}
          </select>
        ) : field.type === 'boolean' ? (
          <select id={id} className={cls} value={str} onChange={(e) => onChange(e.target.value)}>
            <option value="">Not sure</option><option>Yes</option><option>No</option>
          </select>
        ) : (
          <input id={id} className={cls} value={str} onChange={(e) => onChange(e.target.value)}
            type={field.type === 'number' ? 'number' : field.type === 'date' ? 'date' : field.type === 'url' || field.type === 'file' ? 'url' : 'text'}
            placeholder={field.type === 'colours' ? 'e.g. #6B21A8, gold, white' : undefined} />
        )}
      {help}
    </div>
  );
}
