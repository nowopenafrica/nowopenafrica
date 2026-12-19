import React, { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Loader2, Upload, ImageIcon, CheckCircle, XCircle, X, Plus, Check, LocateFixed, ChevronDown } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';
import { detectLocation } from '../../lib/geolocation';
import OpeningHoursEditor from './OpeningHoursEditor';
import { BUSINESS_CATEGORY_GROUPS, BUSINESS_CATEGORIES } from '../../data/categories';
import { getCategoryFeatures, getModuleByKey, MODULE_LIBRARY } from '../../data/categoryFeatures';
import { moduleLimitForPlan, getBusinessTier } from '../../data/pricingPlans';
import { compressImage } from '../../lib/imageCompression';
import { mediaKindOf } from '../../lib/galleryMedia';
import VideoEmbedFrame from '../VideoEmbedFrame';
import { track } from '../../lib/telemetry';
import { sendWelcomePack } from '../../lib/onboarding';
import CoverPositionEditor from './CoverPositionEditor';
import SmartImg from '../SmartImg';

interface BusinessFormProps {
  editingId: string | null;
  onSuccess: () => void;
  onCancel: () => void;
  /**
   * Admin path: save the row as an UNCLAIMED listing NowOpen maintains,
   * with no owner, so the first person to claim it takes it over. RLS lets
   * staff insert businesses (admin FOR ALL policy); only this flag decides
   * whether the row is created owned or unowned.
   */
  asUnclaimed?: boolean;
}

const USERNAME_REGEX = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])?$/;
// Usernames live at the site root (nowopenafrica.com/<username>), so every
// top-level route must be reserved to avoid collisions.
const RESERVED_USERNAMES = [
  'add-business', 'join',
  'admin', 'adverts', 'advert', 'api', 'app', 'business', 'businesses',
  'contact', 'dashboard', 'digital-forms', 'edit', 'help', 'home', 'login',
  'media', 'new', 'pricing', 'profile', 'register', 'settings', 'signup',
  'support', 'terms', 'privacy', 'waitlist', 'www', 'pay', 'order',
];

export const slugify = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);

type UsernameStatus = 'idle' | 'checking' | 'available' | 'taken' | 'invalid';

export default function BusinessForm({ editingId, onSuccess, onCancel, asUnclaimed }: BusinessFormProps) {
  const { user } = useAuth();
  const [loading, setLoading] = useState(false);
  const [uploadingField, setUploadingField] = useState<'image_url' | 'logo_url' | 'cover_video_url' | null>(null);
  /*
   * "I want a video cover", before one has been pasted. Intent only — a
   * stored video URL always wins, so this can never disagree with the row.
   */
  const [wantsVideo, setWantsVideo] = useState(false);
  const [usernameEdited, setUsernameEdited] = useState(false);
  const [usernameStatus, setUsernameStatus] = useState<UsernameStatus>('idle');
  /** The business's owner, once known. Null for an unclaimed listing. */
  const [ownerId, setOwnerId] = useState<string | null>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);
  const logoInputRef = useRef<HTMLInputElement>(null);
  const [formData, setFormData] = useState({
    name: '',
    username: '',
    description: '',
    category: '',
    // Up to 3 extra categories this business also serves.
    secondary_categories: [] as string[],
    location: '',
    phone: '',
    website: '',
    email: '',
    image_url: '',
    logo_url: '',
    cover_video_url: '',
    /*
     * Where the cover sits in its frame. NULL means nobody has positioned it
     * and the renderer centres — which is what every existing cover does, so
     * an untouched business looks exactly as before.
     */
    cover_focal_x: null as number | null,
    cover_focal_y: null as number | null,
    status: 'open' as 'open' | 'closed',
    // Free text, but written by OpeningHoursEditor so it always parses back.
    opening_hours: '',
    // Owner-selected booking modules. null = all of the category's modules.
    enabled_modules: null as string[] | null,
  });

  // How many booking modules this owner's plan allows. Defaults to unlimited
  // until we can read the plan, so it never blocks anyone before the
  // subscription migration is applied.
  const [moduleCap, setModuleCap] = useState(999);
  const [planName, setPlanName] = useState('your');
  const [showAddModules, setShowAddModules] = useState(false);
  // 10.11: the ~240-chip secondary-category wall starts folded away.
  const [showSecondary, setShowSecondary] = useState(false);
  const [detectingLoc, setDetectingLoc] = useState(false);
  // False when this database has no opening_hours column, so the editor can
  // say why hours never stick instead of silently discarding them.
  const [hoursStorageReady, setHoursStorageReady] = useState(true);

  const useMyLocation = async () => {
    setDetectingLoc(true);
    try {
      const loc = await detectLocation();
      setFormData((prev) => ({ ...prev, location: loc.label }));
      toast.success('Location detected');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not detect your location.');
    } finally {
      setDetectingLoc(false);
    }
  };

  useEffect(() => {
    if (editingId) fetchBusiness();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingId]);

  /*
   * The module cap belongs to the BUSINESS's owner, not to whoever has the
   * form open.
   *
   * That distinction only appeared once admins could edit an unclaimed
   * listing: the lookup was keyed on the signed-in user, so an admin on a paid
   * plan editing an unclaimed profile would have been offered every module the
   * ADMIN pays for — switching on features the business is not entitled to and
   * that its future owner would find already enabled.
   *
   * Unclaimed means no owner and therefore no plan, so it takes the free
   * tier. For an owner editing their own business, `ownerId` is their own id
   * and nothing changes.
   */
  useEffect(() => {
    if (!user) return;

    const planHolder = editingId ? ownerId : user.id;

    if (editingId && !planHolder) {
      setModuleCap(moduleLimitForPlan('starter'));
      setPlanName(getBusinessTier('starter')?.name || 'Free Launch');
      return;
    }
    if (!planHolder) return;

    supabase.from('users').select('plan, plan_status').eq('id', planHolder).maybeSingle()
      .then(({ data }) => {
        if (!data) return;
        const d = data as any;
        const effective = d.plan_status === 'trialing' ? 'business-pro' : (d.plan || 'starter');
        setModuleCap(moduleLimitForPlan(effective));
        setPlanName(getBusinessTier(effective)?.name || 'Free Launch');
      });
  }, [user, ownerId, editingId]);

  const fetchBusiness = async () => {
    const { data } = await supabase
      .from('businesses')
      .select('*')
      .eq('id', editingId)
      .maybeSingle();

    if (data) {
      // `select('*')` returns exactly the columns that exist, so a row carrying
      // neither key proves the opening-hours migration hasn't been applied here
      // — and that anything the editor saves will be dropped.
      setHoursStorageReady('opening_hours' in data || 'hours' in data);
      setOwnerId((data.user_id as string) ?? null);
      setFormData({
        name: data.name || '',
        username: data.username || '',
        description: data.description || '',
        category: data.category || '',
        secondary_categories: data.secondary_categories ?? [],
        location: data.location || '',
        phone: data.phone || '',
        website: data.website || '',
        email: data.email || '',
        image_url: data.image_url || '',
        logo_url: data.logo_url || '',
        cover_video_url: data.cover_video_url || '',
        cover_focal_x: typeof data.cover_focal_x === 'number' ? data.cover_focal_x : null,
        cover_focal_y: typeof data.cover_focal_y === 'number' ? data.cover_focal_y : null,
        status: data.status || 'open',
        // `hours` is the older column name some rows still carry.
        opening_hours: data.opening_hours || data.hours || '',
        enabled_modules: data.enabled_modules ?? null,
      });
      if (data.username) setUsernameEdited(true);
    }
  };

  const handleNameChange = (name: string) => {
    setFormData(prev => ({
      ...prev,
      name,
      // Keep suggesting a username from the name until the user edits it
      username: usernameEdited ? prev.username : slugify(name),
    }));
    if (!usernameEdited) setUsernameStatus('idle');
  };

  const handleUsernameChange = (raw: string) => {
    const username = raw.toLowerCase().replace(/[^a-z0-9-]/g, '');
    setUsernameEdited(true);
    setFormData(prev => ({ ...prev, username }));
    setUsernameStatus('idle');
  };

  // Returns true when the username is valid and free
  const checkUsername = async (): Promise<boolean> => {
    const username = formData.username.trim();
    if (!username) {
      setUsernameStatus('invalid');
      return false;
    }
    if (!USERNAME_REGEX.test(username) || RESERVED_USERNAMES.includes(username)) {
      setUsernameStatus('invalid');
      return false;
    }
    setUsernameStatus('checking');
    let query = supabase.from('businesses').select('id').ilike('username', username);
    if (editingId) query = query.neq('id', editingId);
    const { data, error } = await query.limit(1);
    if (error) {
      // Column may not exist yet (migration not applied) — don't block saving
      console.warn('Username check failed:', error.message);
      setUsernameStatus('idle');
      return true;
    }
    const free = !data || data.length === 0;
    setUsernameStatus(free ? 'available' : 'taken');
    return free;
  };

  const handleImageUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    field: 'image_url' | 'logo_url'
  ) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;

    if (!file.type.startsWith('image/')) {
      toast.error('Please choose an image file (JPG, PNG or WebP).');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error('That image is too large. The maximum is 5 MB.');
      return;
    }

    setUploadingField(field);
    try {
      const upload = await compressImage(file);
      const ext = upload.name.split('.').pop()?.toLowerCase() || 'jpg';
      const path = `${user.id}/${field}-${Date.now()}.${ext}`;

      const { error: uploadError } = await supabase.storage
        .from('business-images')
        .upload(path, upload, { cacheControl: '3600', upsert: false });

      if (uploadError) throw uploadError;

      const { data } = supabase.storage.from('business-images').getPublicUrl(path);
      setFormData(prev => ({ ...prev, [field]: data.publicUrl }));
    } catch (err: any) {
      console.error('Image upload failed:', err);
      // Owners see a plain message; the technical detail stays in the console
      // for us (premium refinement 10.3: this used to tell owners to run a SQL
      // migration in the Supabase editor).
      toast.error("We couldn't upload that image. Check your connection and try again.");
    } finally {
      setUploadingField(null);
      // allow re-selecting the same file
      if (field === 'image_url' && coverInputRef.current) coverInputRef.current.value = '';
      if (field === 'logo_url' && logoInputRef.current) logoInputRef.current.value = '';
    }
  };

  /*
   * The one field that is genuinely a media slot rather than a photo slot: the
   * header banner accepts a video. Images still flow through handleImageUpload
   * into `image_url` (that column stays the cover everywhere else); only a
   * video lands in `cover_video_url`.
   *
   * Size: the banner autoplays, so there is no point holding it to the 5 MB
   * ceiling that exists to keep thumbnails light. 50 MB matches the
   * OpenReel gallery cap, so a reel that plays in the gallery can also be the
   * cover.
   */
  const handleCoverVideoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;

    if (file.type.startsWith('image/')) {
      handleImageUpload(e, 'image_url');
      return;
    }
    if (!file.type.startsWith('video/')) {
      toast.error('Please choose an image or a video file.');
      return;
    }
    if (file.size > 50 * 1024 * 1024) {
      toast.error('That video is too large. The maximum is 50 MB.');
      return;
    }

    setUploadingField('cover_video_url');
    try {
      const ext = file.name.split('.').pop()?.toLowerCase() || 'mp4';
      const path = `${user.id}/cover-video-${Date.now()}.${ext}`;

      const { error: uploadError } = await supabase.storage
        .from('business-images')
        .upload(path, file, { cacheControl: '3600', upsert: false, contentType: file.type });

      if (uploadError) throw uploadError;

      const { data } = supabase.storage.from('business-images').getPublicUrl(path);
      setFormData(prev => ({ ...prev, cover_video_url: data.publicUrl }));
    } catch (err: any) {
      console.error('Cover video upload failed:', err);
      toast.error("We couldn't upload that video. Check your connection and try again.");
    } finally {
      setUploadingField(null);
      // allow re-selecting the same file
      if (coverInputRef.current) coverInputRef.current.value = '';
    }
  };

  // Modules available for the chosen category, and the ones currently switched
  // on (null selection means "all", so every box shows checked by default).
  const categoryModules = getCategoryFeatures(formData.category);
  const categoryKeys = categoryModules.map((m) => m.key);
  const selectedKeys = formData.enabled_modules ?? categoryKeys;
  // Resolve any selected key to a real module (category first, then add-on
  // library) so the count includes modules the owner added beyond the category.
  const resolveModule = (key: string) =>
    categoryModules.find((m) => m.key === key) || getModuleByKey(key);
  const selectedCount = selectedKeys.filter((k) => resolveModule(k)).length;
  const capLabel = moduleCap >= 999 ? 'unlimited' : String(moduleCap);
  const atCap = selectedCount >= moduleCap;

  // Extra booking modules the owner can add on top of the category defaults.
  const addonModules = MODULE_LIBRARY.filter((m) => !categoryKeys.includes(m.key));

  /*
   * Bring a null selection inside the plan cap.
   *
   * A null `enabled_modules` means "the category defaults", and the public
   * profile reads it the same way — it has no access to the owner's plan, since
   * `plan` lives on `users` and not on `businesses`. That was harmless while
   * almost every category defaulted to a single module. It is not any more:
   * most categories now default to two or three, so a Starter listing left at
   * null would quietly publish more modules than the plan sells.
   *
   * Writing the capped list explicitly makes the form show the owner exactly
   * what will appear, with the upgrade prompt already beside it.
   */
  useEffect(() => {
    if (formData.enabled_modules !== null) return;
    if (categoryKeys.length === 0 || categoryKeys.length <= moduleCap) return;
    setFormData((prev) => (prev.enabled_modules === null
      ? { ...prev, enabled_modules: categoryKeys.slice(0, moduleCap) }
      : prev));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moduleCap, categoryKeys.join('|')]);

  const isModuleOn = (key: string) =>
    formData.enabled_modules === null || formData.enabled_modules.includes(key);
  // Add-on modules only count as "on" when explicitly listed — a null selection
  // means "category defaults only", never the add-ons.
  const isAddonOn = (key: string) => (formData.enabled_modules ?? []).includes(key);
  const toggleModule = (key: string) => {
    const current = formData.enabled_modules ?? categoryKeys;
    const turningOn = !current.includes(key);
    if (turningOn && selectedCount >= moduleCap) {
      toast.error(`Your ${planName} plan includes up to ${capLabel} booking module${moduleCap === 1 ? '' : 's'}. Upgrade to add more.`);
      return;
    }
    const next = turningOn ? [...current, key] : current.filter((k) => k !== key);
    setFormData({ ...formData, enabled_modules: next });
  };

  const toggleSecondaryCategory = (cat: string) => {
    const current = formData.secondary_categories;
    if (current.includes(cat)) {
      setFormData({ ...formData, secondary_categories: current.filter((c) => c !== cat) });
    } else {
      if (current.length >= 3) {
        toast.error('You can add up to 3 secondary categories.');
        return;
      }
      setFormData({ ...formData, secondary_categories: [...current, cat] });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;

    setLoading(true);
    try {
      if (!(await checkUsername())) {
        setLoading(false);
        return;
      }

      const payload = { ...formData, username: formData.username.trim().toLowerCase() };

      // A create, not an edit. Captured before `save` runs so the retry path
      // below cannot report a second creation for the same business.
      const isCreate = !editingId;

      const save = (body: Record<string, unknown>) => {
        if (editingId) return supabase.from('businesses').update(body).eq('id', editingId);
        if (asUnclaimed) {
          // A listing NowOpen maintains: no owner yet. Provenance says the
          // record was curated by staff rather than created in the product,
          // and it is listable from the moment it exists.
          return supabase.from('businesses').insert([{
            ...body,
            user_id: null,
            claim_status: 'unclaimed',
            data_status: 'admin_curated',
          }]);
        }
        return supabase.from('businesses').insert([{ ...body, user_id: user.id }]);
      };

      let { error } = await save(payload);
      // Gracefully degrade if a new column's migration hasn't been applied
      // yet — retry without it so the rest of the profile still saves.
      if (error && /enabled_modules|secondary_categories|opening_hours|cover_video_url|cover_focal_/.test(error.message)) {
        const missing = ['enabled_modules', 'secondary_categories', 'opening_hours', 'cover_video_url', 'cover_focal_x', 'cover_focal_y']
          .filter((c) => error!.message.includes(c));
        const {
          enabled_modules, secondary_categories, opening_hours, cover_video_url,
          cover_focal_x, cover_focal_y, ...rest
        } = payload;
        void enabled_modules;
        void secondary_categories;
        void opening_hours;
        void cover_video_url;
        void cover_focal_x;
        void cover_focal_y;
        ({ error } = await save(rest));
        if (!error) {
          // The save worked; a few newer settings did not. Say which, in the
          // owner's words, and keep the column names for the console.
          console.warn('Saved without columns missing from this database:', missing);
          const plain: Record<string, string> = {
            enabled_modules: 'page sections', secondary_categories: 'extra categories',
            opening_hours: 'opening hours', cover_video_url: 'cover video',
            cover_focal_x: 'cover position', cover_focal_y: 'cover position',
          };
          const labels = [...new Set(missing.map((c) => plain[c] ?? c))];
          toast(`Saved, except your ${labels.join(' and ')}. Please set ${labels.length === 1 ? 'it' : 'them'} again a little later.`, { duration: 8000 });
        }
      }

      if (error) throw error;
      /*
       * Only on a create. `business_created` was a declared EventName with no
       * call site, so the step between "account exists" and "business exists"
       * — the one the whole owner funnel turns on — produced no data at all.
       *
       * Fired after the error check, so a failed save cannot report a
       * business that was never written.
       */
      if (isCreate) track('business_created', { category: formData.category || null });
      // Best-effort: immediately trigger the welcome pack (email + profile
      // education WhatsApp) for owner-created businesses. The DB trigger
      // already enqueued the intent, so this just accelerates delivery.
      if (isCreate && !asUnclaimed) {
        void (async () => {
          try {
            const { data: sess } = await supabase.auth.getSession();
            const token = sess?.session?.access_token;
            sendWelcomePack({ userId: user.id, accessToken: token, businessName: formData.name, username: formData.username });
          } catch { /* best-effort, non-blocking */ }
        })();
      }
      onSuccess();
    } catch (error: any) {
      console.error('Error saving business:', error);
      const taken = error?.code === '23505' && /username/i.test(`${error?.message ?? ''} ${error?.details ?? ''}`);
      toast.error(taken
        ? 'That profile URL is already taken. Please choose another.'
        : "We couldn't save your changes. Please check your connection and try again.");
    } finally {
      setLoading(false);
    }
  };

  const coverKind: 'photo' | 'video' = formData.cover_video_url || wantsVideo ? 'video' : 'photo';

  return (
    <form onSubmit={handleSubmit} className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 p-6 space-y-4">
      <h3 className="font-bold text-lg text-gray-900 dark:text-white mb-4">
        {editingId ? 'Edit Business' : 'Add New Business'}
      </h3>

      {/* Premium refinement 10.11, 2026-12-07: one heading for 2,120px of
          form. Four plain sections now; no field moved or renamed. */}
      <h4 className="text-sm font-semibold text-gray-900 dark:text-white">About the business</h4>

      <div>
        <label htmlFor="bf-name" className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Business Name</label>
        <input id="bf-name"
          type="text"
          value={formData.name}
          onChange={(e) => handleNameChange(e.target.value)}
          className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
          required
        />
      </div>

      {/* Username / profile URL */}
      <div>
        <label htmlFor="bf-username" className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Profile URL</label>
        <div className="flex items-stretch">
          <span className="inline-flex items-center px-3 border border-r-0 border-gray-300 dark:border-gray-600 rounded-l-lg bg-gray-50 dark:bg-gray-900 text-gray-500 dark:text-gray-400 text-xs whitespace-nowrap">
            nowopenafrica.com/
          </span>
          <input id="bf-username"
            type="text"
            value={formData.username}
            onChange={(e) => handleUsernameChange(e.target.value)}
            onBlur={checkUsername}
            placeholder="your-business-name"
            className="flex-1 min-w-0 px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-r-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
            required
          />
        </div>
        <p className="mt-1 text-xs flex items-center gap-1">
          {usernameStatus === 'checking' && (
            <span className="text-gray-500 dark:text-gray-400 flex items-center gap-1"><Loader2 size={12} className="animate-spin" /> Checking availability…</span>
          )}
          {usernameStatus === 'available' && (
            <span className="text-green-600 dark:text-green-400 flex items-center gap-1"><CheckCircle size={12} /> Available</span>
          )}
          {usernameStatus === 'taken' && (
            <span className="text-red-600 dark:text-red-400 flex items-center gap-1"><XCircle size={12} /> Already taken — try another</span>
          )}
          {usernameStatus === 'invalid' && (
            <span className="text-red-600 dark:text-red-400 flex items-center gap-1"><XCircle size={12} /> 3–40 characters: lowercase letters, numbers and hyphens</span>
          )}
          {usernameStatus === 'idle' && (
            <span className="text-gray-500 dark:text-gray-400">Lowercase letters, numbers and hyphens only</span>
          )}
        </p>
      </div>

      <div>
        <label htmlFor="bf-description" className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Description</label>
        <textarea id="bf-description"
          value={formData.description}
          onChange={(e) => setFormData({ ...formData, description: e.target.value })}
          className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
          rows={3}
          required
        />
      </div>

      <h4 className="pt-5 mt-2 border-t border-gray-200 dark:border-gray-700 text-sm font-semibold text-gray-900 dark:text-white">Category, location and booking tools</h4>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label htmlFor="bf-category" className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Category</label>
          <select id="bf-category"
            value={formData.category}
            onChange={(e) => {
              const cat = e.target.value;
              const mods = getCategoryFeatures(cat);
              // Respect the plan cap: if the category offers more modules than
              // the plan allows, pre-select just the first `moduleCap`.
              const capped = mods.length > moduleCap ? mods.slice(0, moduleCap).map((m) => m.key) : null;
              // A new primary can't also be one of the secondary categories.
              setFormData({ ...formData, category: cat, enabled_modules: capped, secondary_categories: [] });
            }}
            className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm bg-white dark:bg-gray-800"
            required
          >
            <option value="" disabled>Select a category</option>
            {/* Keep a previously-saved custom value selectable */}
            {formData.category && !BUSINESS_CATEGORIES.includes(formData.category) && (
              <option value={formData.category}>{formData.category}</option>
            )}
            {BUSINESS_CATEGORY_GROUPS.map(group => (
              <optgroup key={group.group} label={group.group}>
                {group.items.map(item => (
                  <option key={item} value={item}>{item}</option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <label htmlFor="bf-location" className="block text-xs font-medium text-gray-700 dark:text-gray-300">Location / Address</label>
            <button
              type="button"
              onClick={useMyLocation}
              disabled={detectingLoc}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline disabled:opacity-50"
            >
              {detectingLoc ? <Loader2 size={12} className="animate-spin" /> : <LocateFixed size={12} />} Use my location
            </button>
          </div>
          <input id="bf-location"
            type="text"
            value={formData.location}
            onChange={(e) => setFormData({ ...formData, location: e.target.value })}
            placeholder="e.g. 12 Admiralty Way, Lekki, Lagos"
            className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
          />
          <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">Shown on a map on your profile — a full address gives a precise pin.</p>
        </div>
      </div>

      {/* Secondary categories — up to 3 extra services this business offers,
          so it also shows up under those filters in the directory/search */}
      {formData.category && (
        <div className="rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900/40 p-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="block text-xs font-semibold text-gray-800 dark:text-gray-200 mb-1">
                Secondary categories
              </p>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                Up to 3 extra categories you also serve — e.g. a tailor who also sells fabric.
              </p>
            </div>
            <span className={`text-[11px] font-medium ${formData.secondary_categories.length >= 3 ? 'text-amber-600 dark:text-amber-400' : 'text-gray-600 dark:text-gray-400'}`}>
              {formData.secondary_categories.length} / 3
            </span>
          </div>
          {formData.secondary_categories.length > 0 && (
            <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="Chosen secondary categories">
              {formData.secondary_categories.map((c) => (
                <li key={c}>
                  <button
                    type="button"
                    onClick={() => toggleSecondaryCategory(c)}
                    aria-label={`Remove ${c}`}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs border bg-blue-600 border-blue-600 text-white hover:bg-blue-700"
                  >
                    {c} <X size={11} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <button
            type="button"
            onClick={() => setShowSecondary((v) => !v)}
            aria-expanded={showSecondary}
            aria-controls="bf-secondary-list"
            className="mt-2 inline-flex items-center gap-1.5 min-h-[44px] text-sm font-medium text-blue-600 dark:text-blue-400 hover:underline"
          >
            {showSecondary
              ? 'Hide the category list'
              : formData.secondary_categories.length > 0 ? 'Change secondary categories' : 'Choose secondary categories'}
            <ChevronDown size={15} aria-hidden="true" className={showSecondary ? 'rotate-180' : ''} />
          </button>
          {showSecondary && (
          <div id="bf-secondary-list" className="mt-1 space-y-2 max-h-64 overflow-y-auto pr-1">
            {BUSINESS_CATEGORY_GROUPS.map((group) => {
              const options = group.items.filter((item) => item !== formData.category);
              if (options.length === 0) return null;
              return (
                <div key={group.group}>
                  <p className="text-[11px] font-medium text-gray-500 dark:text-gray-400 mb-1">{group.group}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {options.map((item) => {
                      const on = formData.secondary_categories.includes(item);
                      return (
                        <button
                          key={item}
                          type="button"
                          onClick={() => toggleSecondaryCategory(item)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs border transition-colors ${
                            on
                              ? 'bg-blue-600 border-blue-600 text-white'
                              : 'bg-white dark:bg-gray-800 border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:border-blue-500'
                          }`}
                        >
                          {on && <Check size={11} />}
                          {item}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
          )}
        </div>
      )}

      {/* Booking modules — which tools appear on the profile (category
          defaults + any the owner adds from the module library) */}
      {formData.category && (
        <div className="rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900/40 p-4">
          <label className="block text-xs font-semibold text-gray-800 dark:text-gray-200 mb-1">
            Booking tools on your profile
          </label>
          <p className="text-xs text-gray-500 dark:text-gray-400 mb-1">
            Choose which booking / order tools appear on your business page.
          </p>
          <p className="text-[11px] font-medium text-gray-600 dark:text-gray-400 mb-3">
            Your {planName} plan includes up to <span className="text-gray-900 dark:text-white">{capLabel}</span> booking module{moduleCap === 1 ? '' : 's'} · {selectedCount} selected
            {atCap && moduleCap < 999 && (
              <> · <Link to="/pricing" className="text-blue-600 dark:text-blue-400 hover:underline">Upgrade for more</Link></>
            )}
          </p>

          <div className="space-y-2">
            {categoryModules.map((m) => {
              const on = isModuleOn(m.key);
              const locked = !on && atCap;
              return (
                <label
                  key={m.key}
                  className={`flex items-start gap-3 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 px-3 py-2.5 transition ${locked ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer hover:border-blue-400 dark:hover:border-blue-600'}`}
                >
                  <input
                    type="checkbox"
                    checked={on}
                    disabled={locked}
                    onChange={() => toggleModule(m.key)}
                    className="mt-0.5 h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500 disabled:opacity-50"
                  />
                  <span>
                    <span className="block text-sm font-medium text-gray-900 dark:text-white">{m.tabLabel}</span>
                    <span className="block text-xs text-gray-500 dark:text-gray-400">
                      Customer action: “{m.ctaLabel}”
                    </span>
                  </span>
                </label>
              );
            })}

            {/* Modules the owner has added beyond the category defaults */}
            {addonModules.filter((m) => isAddonOn(m.key)).map((m) => (
              <div
                key={m.key}
                className="flex items-start gap-3 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50/60 dark:bg-blue-900/10 px-3 py-2.5"
              >
                <Check size={16} className="mt-0.5 text-blue-600 dark:text-blue-400 flex-shrink-0" />
                <span className="flex-1">
                  <span className="block text-sm font-medium text-gray-900 dark:text-white">
                    {m.name} <span className="ml-1 text-[10px] font-semibold text-blue-600 dark:text-blue-400 uppercase tracking-wide">Added</span>
                  </span>
                  <span className="block text-xs text-gray-500 dark:text-gray-400">Customer action: “{m.ctaLabel}”</span>
                </span>
                <button type="button" onClick={() => toggleModule(m.key)} title="Remove module" className="text-gray-400 hover:text-red-500 transition">
                  <X size={15} />
                </button>
              </div>
            ))}
          </div>

          {categoryModules.length === 0 && !addonModules.some((m) => isAddonOn(m.key)) && (
            <p className="text-xs text-gray-500 dark:text-gray-400">
              This category has no built-in booking tools — add one below to take bookings or orders.
            </p>
          )}

          {/* Add more booking modules */}
          <div className="mt-3 border-t border-gray-200 dark:border-gray-700 pt-3">
            <button
              type="button"
              onClick={() => setShowAddModules((s) => !s)}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-blue-600 dark:text-blue-400 hover:underline"
            >
              <Plus size={15} /> Add booking module
            </button>

            {showAddModules && (
              <div className="mt-2 space-y-2">
                {addonModules.filter((m) => !isAddonOn(m.key)).length === 0 ? (
                  <p className="text-xs text-gray-500 dark:text-gray-400">All available modules are already on your profile.</p>
                ) : (
                  addonModules.filter((m) => !isAddonOn(m.key)).map((m) => (
                    <div
                      key={m.key}
                      className="flex items-start gap-3 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 px-3 py-2.5"
                    >
                      <span className="flex-1">
                        <span className="block text-sm font-medium text-gray-900 dark:text-white">{m.name}</span>
                        <span className="block text-xs text-gray-500 dark:text-gray-400">{m.desc}</span>
                      </span>
                      <button
                        type="button"
                        disabled={atCap}
                        onClick={() => toggleModule(m.key)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed self-center flex-shrink-0"
                      >
                        <Plus size={13} /> Add
                      </button>
                    </div>
                  ))
                )}
                {atCap && moduleCap < 999 && (
                  <p className="text-[11px] text-amber-600 dark:text-amber-400">
                    You've reached your {planName} plan's module limit. <Link to="/pricing" className="underline">Upgrade</Link> to add more.
                  </p>
                )}
              </div>
            )}
          </div>

          {formData.enabled_modules !== null && formData.enabled_modules.length === 0 && (
            <p className="mt-2 text-xs text-amber-600 dark:text-amber-400">
              No booking tools selected — your profile will show none.
            </p>
          )}
        </div>
      )}

      <h4 className="pt-5 mt-2 border-t border-gray-200 dark:border-gray-700 text-sm font-semibold text-gray-900 dark:text-white">Contact, status and hours</h4>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label htmlFor="bf-phone" className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Phone</label>
          <input id="bf-phone"
            type="tel"
            value={formData.phone}
            onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
            className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
          />
        </div>

        <div>
          <label htmlFor="bf-website" className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Website</label>
          <input id="bf-website"
            type="url"
            value={formData.website}
            onChange={(e) => setFormData({ ...formData, website: e.target.value })}
            className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label htmlFor="bf-email" className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Email</label>
          <input id="bf-email"
            type="email"
            value={formData.email}
            onChange={(e) => setFormData({ ...formData, email: e.target.value })}
            className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
          />
        </div>

        <div>
          <label htmlFor="bf-status" className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Status</label>
          <select id="bf-status"
            value={formData.status}
            onChange={(e) => setFormData({ ...formData, status: e.target.value as 'open' | 'closed' })}
            className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
          >
            <option value="open">Open</option>
            <option value="closed">Closed</option>
          </select>
        </div>
      </div>

      {/* Opening hours — drives the public "Open now" badge and the directory's
          open-now filter, both of which read businesses.opening_hours. */}
      <OpeningHoursEditor
        value={formData.opening_hours}
        storageReady={hoursStorageReady}
        onChange={(opening_hours) => setFormData((prev) => ({ ...prev, opening_hours }))}
      />

      <h4 className="pt-5 mt-2 border-t border-gray-200 dark:border-gray-700 text-sm font-semibold text-gray-900 dark:text-white">Photos</h4>

      {/* Profile photo (logo) */}
      <div>
        <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Profile Photo</label>
        <div className="flex items-center gap-4">
          <div className="w-20 h-20 rounded-full border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900 overflow-hidden flex items-center justify-center flex-shrink-0">
            {formData.logo_url ? (
              <SmartImg src={formData.logo_url} alt="Business logo" className="w-full h-full object-cover" />
            ) : (
              <ImageIcon size={24} className="text-gray-400" />
            )}
          </div>
          <div className="space-y-2">
            <input
              ref={logoInputRef}
              type="file"
              accept="image/*"
              onChange={(e) => handleImageUpload(e, 'logo_url')}
              className="hidden"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => logoInputRef.current?.click()}
                disabled={uploadingField === 'logo_url'}
                className="inline-flex items-center gap-2 px-4 py-2 border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 font-medium rounded-lg hover:bg-gray-50 dark:hover:bg-gray-700 transition text-sm disabled:opacity-50"
              >
                {uploadingField === 'logo_url' ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
                {uploadingField === 'logo_url' ? 'Uploading…' : 'Upload Photo'}
              </button>
              {formData.logo_url && (
                <button
                  type="button"
                  onClick={() => setFormData({ ...formData, logo_url: '' })}
                  className="inline-flex items-center gap-1 px-3 py-2 text-red-600 dark:text-red-400 hover:bg-red-50 rounded-lg transition text-sm"
                >
                  <X size={14} />
                  Remove
                </button>
              )}
            </div>
            <p className="text-xs text-gray-500 dark:text-gray-400">Square logo shown on your listing card, JPG/PNG/WebP up to 5 MB</p>
          </div>
        </div>
        {/* Fallback: paste an image URL directly */}
        <input
          type="url"
          value={formData.logo_url}
          onChange={(e) => setFormData({ ...formData, logo_url: e.target.value })}
          placeholder="…or paste an image URL"
          className="mt-2 w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
        />
      </div>

      {/* Cover / banner media — an image OR a video, uploaded or pasted */}
      <div>
        <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Cover Banner</label>

        {/*
          * One cover, not two.
          *
          * The field comment has said "an image OR a video" since this was
          * written, but nothing enforced it: two independent URL boxes let an
          * owner fill both and left "which one is my cover?" unanswerable.
          *
          * The selected tab is DATA where it can be (a video URL means the
          * cover is a video) and INTENT only where it cannot — somebody who
          * has clicked Video but not yet pasted one has nothing in the row to
          * remember that by. `wantsVideo` is that intent and nothing else; it
          * never contradicts the data, because a stored video always wins.
          */}
        <div className="grid grid-cols-2 gap-1 p-1 mb-2 rounded-lg bg-gray-100 dark:bg-gray-900">
          {(['photo', 'video'] as const).map((kind) => (
            <button
              key={kind}
              type="button"
              onClick={() => {
                if (kind === 'photo') {
                  /*
                   * Choosing the other one is what dropping this means. The
                   * photo is NOT dropped going the other way: it stays as the
                   * still the directory cards show and the poster the player
                   * uses while the video loads.
                   */
                  setWantsVideo(false);
                  setFormData((prev) => ({ ...prev, cover_video_url: '' }));
                } else {
                  setWantsVideo(true);
                }
              }}
              className={`px-2 py-1.5 rounded-md text-xs font-medium transition min-h-[36px] ${
                coverKind === kind
                  ? 'bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-sm'
                  : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200'
              }`}
            >
              {kind === 'photo' ? 'Photo' : 'Video'}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-4">
          <div className="w-32 h-20 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900 overflow-hidden flex items-center justify-center flex-shrink-0">
            {formData.image_url ? (
              <SmartImg src={formData.image_url} alt="Business cover" className="w-full h-full object-cover" />
            ) : (
              <ImageIcon size={24} className="text-gray-400" />
            )}
          </div>
          <div className="space-y-2">
            <input
              ref={coverInputRef}
              type="file"
              accept="image/*,video/*"
              onChange={handleCoverVideoUpload}
              className="hidden"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => coverInputRef.current?.click()}
                disabled={uploadingField !== null}
                className="inline-flex items-center gap-2 px-4 py-2 border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 font-medium rounded-lg hover:bg-gray-50 dark:hover:bg-gray-700 transition text-sm disabled:opacity-50"
              >
                {uploadingField !== null ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
                {uploadingField !== null ? 'Uploading…' : 'Upload Banner'}
              </button>
              {formData.image_url && (
                <button
                  type="button"
                  onClick={() => setFormData({ ...formData, image_url: '' })}
                  className="inline-flex items-center gap-1 px-3 py-2 text-red-600 dark:text-red-400 hover:bg-red-50 rounded-lg transition text-sm"
                >
                  <X size={14} />
                  Remove image
                </button>
              )}
              {formData.cover_video_url && (
                <button
                  type="button"
                  onClick={() => setFormData({ ...formData, cover_video_url: '' })}
                  className="inline-flex items-center gap-1 px-3 py-2 text-red-600 dark:text-red-400 hover:bg-red-50 rounded-lg transition text-sm"
                >
                  <X size={14} />
                  Remove video
                </button>
              )}
            </div>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              Wide banner at the top of your profile. Upload an image (JPG/PNG/WebP up to 5&nbsp;MB) or a video (up to 50&nbsp;MB), or paste a link below.
            </p>
          </div>
        </div>
        {/* Live preview when a video is set */}
        {formData.cover_video_url && (
          <div className="mt-2 max-w-xs overflow-hidden rounded-lg border border-gray-200 dark:border-gray-700">
            {mediaKindOf(formData.cover_video_url) === 'video' ? (
              <video
                src={formData.cover_video_url}
                muted
                controls
                playsInline
                preload="metadata"
                className="w-full max-h-40 object-contain bg-black"
              />
            ) : (
              <VideoEmbedFrame url={formData.cover_video_url} showAttribution={false} />
            )}
          </div>
        )}
        {/* Fallback: paste an image URL directly */}
        <input
          type="url"
          value={formData.image_url}
          onChange={(e) => setFormData({ ...formData, image_url: e.target.value })}
          placeholder={coverKind === 'video'
            ? '…or paste a still image URL — shown on cards and while the video loads'
            : '…or paste an image URL (JPG, PNG, WebP)'}
          className="mt-2 w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
        />
        {/* Fallback: paste a video URL directly (file or platform link) */}
        {coverKind === 'video' && (
        <input
          type="url"
          value={formData.cover_video_url}
          onChange={(e) => setFormData({ ...formData, cover_video_url: e.target.value })}
          placeholder="…or paste a video URL — .mp4, YouTube, TikTok, Instagram, Vimeo…"
          className="mt-2 w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
        />
        )}

        {/*
          * Position the cover.
          *
          * Shown only once there is something to position. The frame is short
          * and wide and reshapes between phone, tablet, desktop and the
          * directory card, so the middle of an uploaded photo is often a
          * doorway or half a face. This stores two integers; the file is
          * never cropped or re-encoded.
          */}
        {(formData.image_url || formData.cover_video_url) && (
          <div className="mt-3">
            <CoverPositionEditor
              src={formData.cover_video_url || formData.image_url}
              kind={formData.cover_video_url ? 'video' : 'image'}
              value={{ x: formData.cover_focal_x, y: formData.cover_focal_y }}
              onChange={(p) => setFormData((prev) => ({ ...prev, cover_focal_x: p.x, cover_focal_y: p.y }))}
            />
          </div>
        )}
      </div>

      {/* Save stays in reach (10.11): it sat at y=2,483 on a 2,120px form.
          The bar floats 84px up because both bottom corners already hold
          fixed controls (the New pill left, chat right); buttons sit left,
          clear of the opt-in voice button on the right. */}
      <div className="sticky z-20 bottom-[calc(84px+env(safe-area-inset-bottom))] flex flex-wrap gap-3 rounded-xl border border-gray-200 dark:border-gray-700 bg-white/95 dark:bg-gray-800/95 backdrop-blur px-3 py-3 shadow-lg">
        <button
          type="submit"
          disabled={loading || uploadingField !== null}
          className="px-6 min-h-[44px] bg-blue-600 text-white font-medium rounded-lg hover:bg-blue-700 disabled:opacity-50 transition text-sm"
        >
          {loading ? (
            <div className="flex items-center gap-2">
              <Loader2 size={16} className="animate-spin" />
              Saving...
            </div>
          ) : (
            'Save Business'
          )}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="px-6 min-h-[44px] border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 font-medium rounded-lg hover:bg-gray-50 dark:hover:bg-gray-700 transition text-sm"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
