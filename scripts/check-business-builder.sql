-- Behaviour checks for the AI Business Builder. One transaction, always rolled
-- back. Run through scripts/check-business-builder.mjs.
BEGIN;
SET LOCAL lock_timeout = '5s';
-- (--dry-run inserts the migration body here)

CREATE TEMP TABLE _ok (n serial, name text) ON COMMIT DROP;
GRANT ALL ON _ok TO authenticated, anon; GRANT ALL ON SEQUENCE _ok_n_seq TO authenticated, anon;

DO $check$
DECLARE
  v_admin uuid; v_other uuid; v_biz uuid; v_s uuid; v_img uuid; v_note uuid; v_i uuid; v_r jsonb; v_n int; v_row public.businesses;
  v_url text; v_p uuid[]; v_c uuid; v_paths text[]; v_dir text;
BEGIN
  SELECT id INTO v_admin FROM public.users WHERE role = 'admin' LIMIT 1;
  SELECT id INTO v_other FROM public.users WHERE role NOT IN ('admin') LIMIT 1;
  INSERT INTO public.businesses (name, category, location, claim_status, tagline, social_links)
  VALUES ('Builder Check Kitchen', 'Restaurant', 'Lagos, Nigeria', 'unclaimed', NULL, '{"facebook":"https://facebook.com/keepme"}')
  RETURNING id INTO v_biz;
  v_url := 'https://wvayqqfqqocwjripugnb.supabase.co/storage/v1/object/public/business-images/builder/' || v_biz || '/a.webp';

  -- 1. Not an admin: refused, and sees nothing.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_other, 'role', 'authenticated')::text, true);
  BEGIN PERFORM public.builder_open(v_biz); RAISE EXCEPTION 'assert: non-admin opened a session';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  INSERT INTO _ok (name) VALUES ('a non-admin is refused');

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  v_s := public.builder_open(v_biz);
  IF public.builder_open(v_biz) <> v_s THEN RAISE EXCEPTION 'assert: second session'; END IF;
  v_img := public.builder_add_source(v_s, jsonb_build_object('kind','image','label','front.jpg','storage_path',v_s||'/a','read_path',v_s||'/a.jpg','sha256','x1','width',1600,'height',900));
  IF public.builder_add_source(v_s, jsonb_build_object('kind','image','label','again.jpg','read_path',v_s||'/b.jpg','sha256','x1')) IS NOT NULL THEN RAISE EXCEPTION 'assert: duplicate file accepted'; END IF;
  BEGIN PERFORM public.builder_add_source(v_s, '{"kind":"image","label":"x","read_path":"other/x.jpg"}'); RAISE EXCEPTION 'assert: foreign path accepted';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE 'assert%' THEN RAISE; END IF; END;
  IF public.builder_add_source(v_s, '{"kind":"instagram","label":"@mamaput","url":"https://www.instagram.com/mamaput/"}') IS NULL THEN RAISE EXCEPTION 'assert: instagram refused'; END IF;
  BEGIN PERFORM public.builder_add_source(v_s, '{"kind":"instagram","label":"x","url":"https://evil.example/mamaput/"}'); RAISE EXCEPTION 'assert: foreign instagram link accepted';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE 'assert%' THEN RAISE; END IF; END;
  v_note := public.builder_add_source(v_s, '{"kind":"note","label":"Note","input_text":"Tagline: Food like home"}');
  INSERT INTO _ok (name) VALUES ('materials: one session per business, duplicates and foreign paths refused');

  -- 2. Drafts are private.
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_other, 'role', 'authenticated')::text, true);
  SELECT count(*) INTO v_n FROM public.builder_sources;
  RESET ROLE;
  IF v_n <> 0 THEN RAISE EXCEPTION 'assert: drafts visible to a non-admin'; END IF;
  IF has_table_privilege('anon', 'public.builder_items', 'SELECT') OR has_table_privilege('authenticated', 'public.builder_items', 'UPDATE')
     OR has_function_privilege('anon', 'public.builder_approve(uuid,text,jsonb)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.builder_use_logo(uuid,jsonb)', 'EXECUTE') OR has_function_privilege('authenticated', 'public.builder_sync_pictures(uuid,uuid[],uuid[])', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.builder_write(uuid,jsonb)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.builder_save_draft(uuid,jsonb,boolean)', 'EXECUTE') THEN RAISE EXCEPTION 'assert: grants too wide'; END IF;
  INSERT INTO _ok (name) VALUES ('drafts and internals are private');
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);

  -- 3. Draft save drops fields outside the list.
  v_n := public.builder_save_draft(v_s, jsonb_build_array(
    jsonb_build_object('item_key','field:tagline','kind','field','field','tagline','value',jsonb_build_object('value','Food like home'),'origin','found','source_ids',jsonb_build_array(v_note),'confidence',90),
    jsonb_build_object('item_key','field:verified','kind','field','field','verified','value','{"value":"true"}'::jsonb,'origin','found'),
    jsonb_build_object('item_key','field:founded_year','kind','field','field','founded_year','value','{"value":"2014"}'::jsonb,'origin','found'),
    jsonb_build_object('item_key','field:opening_hours','kind','field','field','opening_hours','value','{"value":"Mon–Sat: 9AM–8PM"}'::jsonb,'origin','found'),
    jsonb_build_object('item_key','field:why_us','kind','field','field','why_us','value','{"value":["Cooked daily","In Ikeja","Caters events"]}'::jsonb,'origin','written'),
    jsonb_build_object('item_key','field:social_links.instagram','kind','field','field','social_links.instagram','value','{"value":"https://instagram.com/x"}'::jsonb,'origin','found'),
    jsonb_build_object('item_key','service:catering','kind','service','value','{"name":"Event Catering","description":"","price":"","image_source":null}'::jsonb,'origin','found'),
    jsonb_build_object('item_key','product:jollof','kind','product','value',jsonb_build_object('name','Jollof Rice','description','','price','₦2,500','image_source',v_img),'origin','found'),
    jsonb_build_object('item_key','project:wedding','kind','project','value','{"title":"Wedding","summary":"","image_source":null}'::jsonb,'origin','written'),
    jsonb_build_object('item_key','cover','kind','cover','value',jsonb_build_object('caption','front','image_source',v_img),'origin','found','needs_choice',true)
  ), true);
  IF v_n <> 9 THEN RAISE EXCEPTION 'assert: saved % items', v_n; END IF;
  INSERT INTO _ok (name) VALUES ('a draft cannot carry a field outside the list');

  -- 4. Fields of each type publish and undo exactly.
  FOR v_i IN SELECT id FROM public.builder_items WHERE session_id = v_s AND kind = 'field' LOOP
    v_r := public.builder_approve(v_i);
    IF NOT (v_r ->> 'ok')::boolean THEN RAISE EXCEPTION 'assert: approve %', v_r; END IF;
  END LOOP;
  SELECT * INTO v_row FROM public.businesses WHERE id = v_biz;
  IF v_row.tagline <> 'Food like home' OR v_row.founded_year <> 2014 OR v_row.opening_hours <> 'Mon–Sat: 9AM–8PM'
     OR jsonb_array_length(v_row.why_us) <> 3 OR v_row.social_links ->> 'instagram' IS NULL OR v_row.social_links ->> 'facebook' <> 'https://facebook.com/keepme'
     OR v_row.is_24_hours OR v_row.claim_status <> 'unclaimed' OR v_row.user_id IS NOT NULL OR v_row.verified THEN RAISE EXCEPTION 'assert: fields %', to_jsonb(v_row); END IF;
  INSERT INTO _ok (name) VALUES ('text, year, hours, list and social fields publish; listing stays unclaimed');
  FOR v_i IN SELECT id FROM public.builder_items WHERE session_id = v_s AND kind = 'field' LOOP
    v_r := public.builder_undo(v_i);
    IF NOT (v_r ->> 'ok')::boolean THEN RAISE EXCEPTION 'assert: undo %', v_r; END IF;
  END LOOP;
  SELECT * INTO v_row FROM public.businesses WHERE id = v_biz;
  IF v_row.tagline IS NOT NULL OR v_row.founded_year IS NOT NULL OR v_row.opening_hours IS NOT NULL OR v_row.why_us <> '[]'::jsonb
     OR v_row.social_links <> '{"facebook":"https://facebook.com/keepme"}'::jsonb OR v_row.availability_mode <> 'default_24_7' THEN RAISE EXCEPTION 'assert: undo left %', to_jsonb(v_row); END IF;
  INSERT INTO _ok (name) VALUES ('undo restores the page exactly');

  -- 5. The page moved since the draft: refused once, then goes through.
  UPDATE public.businesses SET tagline = 'Edited by a person' WHERE id = v_biz;
  SELECT id INTO v_i FROM public.builder_items WHERE session_id = v_s AND field = 'tagline';
  v_r := public.builder_approve(v_i);
  IF v_r ->> 'reason' IS DISTINCT FROM 'changed' OR v_r ->> 'current' <> 'Edited by a person' THEN RAISE EXCEPTION 'assert: stale %', v_r; END IF;
  v_r := public.builder_approve(v_i);
  IF NOT (v_r ->> 'ok')::boolean THEN RAISE EXCEPTION 'assert: second approve'; END IF;
  UPDATE public.businesses SET tagline = 'Edited again' WHERE id = v_biz;
  IF public.builder_undo(v_i) ->> 'reason' IS DISTINCT FROM 'changed' THEN RAISE EXCEPTION 'assert: undo overwrote a later edit'; END IF;
  INSERT INTO _ok (name) VALUES ('later edits by a person are never overwritten silently');

  -- 6. Pictures: choice first, right folder only.
  SELECT id INTO v_i FROM public.builder_items WHERE session_id = v_s AND kind = 'cover';
  BEGIN PERFORM public.builder_approve(v_i, v_url); RAISE EXCEPTION 'assert: unsure picture published';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE 'assert%' THEN RAISE; END IF; END;
  PERFORM public.builder_update_item(v_i, (SELECT value FROM public.builder_items WHERE id = v_i));
  BEGIN PERFORM public.builder_approve(v_i, 'https://evil.example/a.webp'); RAISE EXCEPTION 'assert: foreign picture published';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE 'assert%' THEN RAISE; END IF; END;
  PERFORM public.builder_approve(v_i, v_url);
  SELECT * INTO v_row FROM public.businesses WHERE id = v_biz;
  IF v_row.image_url <> v_url OR v_row.image_source::text <> 'unknown' THEN RAISE EXCEPTION 'assert: cover % %', v_row.image_url, v_row.image_source; END IF;
  PERFORM public.builder_undo(v_i);
  PERFORM public.builder_set_supplied(v_s, true);
  PERFORM public.builder_approve(v_i, v_url);
  IF (SELECT image_source::text FROM public.businesses WHERE id = v_biz) <> 'business' THEN RAISE EXCEPTION 'assert: supplied flag ignored'; END IF;
  PERFORM public.builder_undo(v_i);
  PERFORM public.builder_update_item(v_i, jsonb_build_object('caption','front','image_source',v_img), 'logo');
  IF NOT EXISTS (SELECT 1 FROM public.builder_items WHERE id = v_i AND kind = 'logo' AND item_key = 'logo') THEN RAISE EXCEPTION 'assert: picture not moved'; END IF;
  INSERT INTO _ok (name) VALUES ('pictures: choice, folder, provenance and moving between places');

  -- 7. Offers are published as unconfirmed, once, and undo removes them.
  FOR v_i IN SELECT id FROM public.builder_items WHERE session_id = v_s AND kind IN ('service','product','project') LOOP
    PERFORM public.builder_approve(v_i, v_url);
  END LOOP;
  IF (SELECT content_status::text || requires_confirmation || published FROM public.business_services WHERE business_id = v_biz) <> 'source_derivedtruetrue' THEN RAISE EXCEPTION 'assert: service status'; END IF;
  IF (SELECT price || (image_url = v_url) FROM public.business_products WHERE business_id = v_biz) <> '₦2,500true' THEN RAISE EXCEPTION 'assert: product'; END IF;
  IF (SELECT count(*) FROM public.business_projects WHERE business_id = v_biz AND published) <> 1 THEN RAISE EXCEPTION 'assert: project'; END IF;
  -- Approved must mean visible: the public policies hide some provenance values.
  PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
  SET LOCAL ROLE anon;
  SELECT (SELECT count(*) FROM public.business_services WHERE business_id = v_biz) + (SELECT count(*) FROM public.business_products WHERE business_id = v_biz)
       + (SELECT count(*) FROM public.business_projects WHERE business_id = v_biz) INTO v_n;
  RESET ROLE;
  IF v_n <> 3 THEN RAISE EXCEPTION 'assert: a visitor sees % of 3 approved offers', v_n; END IF;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  FOR v_i IN SELECT id FROM public.builder_items WHERE session_id = v_s AND kind IN ('service','product','project') LOOP PERFORM public.builder_undo(v_i); END LOOP;
  IF EXISTS (SELECT 1 FROM public.business_services WHERE business_id = v_biz) OR EXISTS (SELECT 1 FROM public.business_projects WHERE business_id = v_biz) THEN RAISE EXCEPTION 'assert: undo left offers'; END IF;
  INSERT INTO _ok (name) VALUES ('services, products and projects publish as unconfirmed and undo cleanly');

  -- 8. Re-reading keeps the admin's decisions.
  SELECT id INTO v_i FROM public.builder_items WHERE session_id = v_s AND item_key = 'service:catering';
  PERFORM public.builder_reject(v_i);
  PERFORM public.builder_save_draft(v_s, '[{"item_key":"service:catering","kind":"service","value":{"name":"Event Catering"},"origin":"found"}]', true);
  IF (SELECT status FROM public.builder_items WHERE id = v_i) IS DISTINCT FROM 'rejected' THEN RAISE EXCEPTION 'assert: rejected item came back'; END IF;
  INSERT INTO _ok (name) VALUES ('a rejected item stays rejected after re-reading');

  -- 8b. Choosing the other value credits the material it came from; typing one is marked as typed.
  PERFORM public.builder_save_draft(v_s, jsonb_build_array(jsonb_build_object('item_key','field:phone','kind','field','field','phone','value','{"value":"1"}'::jsonb,
    'origin','found','source_ids',jsonb_build_array(v_note),'evidence','Call 1','needs_choice',true,'alternatives',jsonb_build_array(jsonb_build_object('value','2','source_id',v_img)))), false);
  SELECT id INTO v_i FROM public.builder_items WHERE session_id = v_s AND field = 'phone';
  PERFORM public.builder_update_item(v_i, '{"value":"2"}');
  IF NOT EXISTS (SELECT 1 FROM public.builder_items WHERE id = v_i AND source_ids = ARRAY[v_img] AND evidence = '' AND NOT typed AND NOT needs_choice) THEN RAISE EXCEPTION 'assert: wrong material credited'; END IF;
  PERFORM public.builder_update_item(v_i, '{"value":"3"}');
  IF NOT (SELECT typed FROM public.builder_items WHERE id = v_i) THEN RAISE EXCEPTION 'assert: typed value passed off as found'; END IF;
  SELECT id INTO v_i FROM public.builder_items WHERE session_id = v_s AND item_key = 'service:catering';

  -- 9. One reader at a time.
  IF NOT public.builder_claim_reading(v_s) OR public.builder_claim_reading(v_s) THEN RAISE EXCEPTION 'assert: reading lease'; END IF;
  INSERT INTO _ok (name) VALUES ('one reader at a time');

  -- 9b. Collections: each picture in one place, all published together, undone together.
  v_dir := 'https://wvayqqfqqocwjripugnb.supabase.co/storage/v1/object/public/business-images/builder/' || v_biz || '/';
  FOR v_n IN 1..4 LOOP
    v_p[v_n] := public.builder_add_source(v_s, jsonb_build_object('kind','image','label','cake'||v_n,'storage_path',v_s||'/c'||v_n,'read_path',v_s||'/c'||v_n||'.jpg','sha256','c'||v_n,'thumb',repeat('0a',768)));
  END LOOP;
  PERFORM public.builder_save_draft(v_s, (SELECT jsonb_agg(jsonb_build_object('item_key','gallery:'||x,'kind','gallery','value',jsonb_build_object('caption','cake','image_source',x),'origin','found','source_ids',jsonb_build_array(x))) FROM unnest(v_p) x), false);
  v_c := public.builder_make_collection(v_s, 'Wedding cakes', v_p[1:3]);
  IF (SELECT count(*) FROM public.builder_items WHERE session_id = v_s AND kind = 'gallery' AND (value ->> 'image_source')::uuid = ANY (v_p)) <> 1 THEN RAISE EXCEPTION 'assert: collected pictures still in the gallery'; END IF;
  BEGIN PERFORM public.builder_make_collection(v_s, 'Again', v_p[1:2]); RAISE EXCEPTION 'assert: picture in two collections';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE 'assert%' THEN RAISE; END IF; END;
  PERFORM public.builder_update_item(v_c, jsonb_build_object('title','Wedding cakes','summary','','image_source',v_p[4],'images',jsonb_build_array(v_p[1])));
  IF (SELECT count(*) FROM public.builder_items WHERE session_id = v_s AND kind = 'gallery' AND (value ->> 'image_source')::uuid = ANY (v_p[2:3])) <> 2
     OR EXISTS (SELECT 1 FROM public.builder_items WHERE session_id = v_s AND kind = 'gallery' AND value ->> 'image_source' = v_p[4]::text) THEN RAISE EXCEPTION 'assert: pictures did not move'; END IF;
  BEGIN PERFORM public.builder_approve(v_c, v_url); RAISE EXCEPTION 'assert: half a collection published';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE 'assert%' THEN RAISE; END IF; END;
  BEGIN PERFORM public.builder_approve(v_c, v_url, '["https://evil.example/x.webp"]'); RAISE EXCEPTION 'assert: foreign picture in a collection';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE 'assert%' THEN RAISE; END IF; END;
  PERFORM public.builder_approve(v_c, v_url, jsonb_build_array(v_dir || 'two.webp'));
  IF (SELECT images -> 0 ->> 'url' FROM public.business_projects WHERE business_id = v_biz) IS DISTINCT FROM v_dir || 'two.webp' THEN RAISE EXCEPTION 'assert: collection pictures'; END IF;
  BEGIN PERFORM public.builder_remove_source(v_p[1]); RAISE EXCEPTION 'assert: removed a published picture';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE 'assert%' THEN RAISE; END IF; END;
  PERFORM public.builder_undo(v_c);
  IF EXISTS (SELECT 1 FROM public.business_projects WHERE business_id = v_biz) THEN RAISE EXCEPTION 'assert: collection left behind'; END IF;
  PERFORM public.builder_remove_source(v_p[4]);
  IF (SELECT value ->> 'image_source' FROM public.builder_items WHERE id = v_c) IS DISTINCT FROM v_p[1]::text THEN RAISE EXCEPTION 'assert: collection lost with its cover'; END IF;

  -- 9c. A logo cut from a picture: a new material, the original kept, an earlier cut replaced.
  PERFORM public.builder_use_logo(v_p[2], jsonb_build_object('storage_path',v_s||'/l1.png','read_path',v_s||'/l1.jpg','sha256','l1','width',400,'height',200));
  v_paths := public.builder_use_logo(v_p[2], jsonb_build_object('storage_path',v_s||'/l2.png','read_path',v_s||'/l2.jpg','sha256','l2','width',400,'height',200));
  IF v_paths IS DISTINCT FROM ARRAY[v_s||'/l1.png', v_s||'/l1.jpg'] OR (SELECT count(*) FROM public.builder_sources WHERE derived_from = v_p[2]) <> 1
     OR (SELECT count(*) FROM public.builder_items WHERE session_id = v_s AND kind = 'logo') <> 1 THEN RAISE EXCEPTION 'assert: logo cut % ', v_paths; END IF;
  SELECT id INTO v_c FROM public.builder_items WHERE session_id = v_s AND kind = 'logo';
  PERFORM public.builder_approve(v_c, v_url);
  BEGIN PERFORM public.builder_use_logo(v_p[2], jsonb_build_object('storage_path',v_s||'/l3.png','read_path',v_s||'/l3.jpg','sha256','l3')); RAISE EXCEPTION 'assert: approved logo replaced';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE 'assert%' THEN RAISE; END IF; END;
  PERFORM public.builder_undo(v_c);

  -- 9d. Office text is a material; an empty one is not.
  IF public.builder_add_source(v_s, '{"kind":"document","label":"Prices.xlsx","input_text":"Cake | N5,000"}') IS NULL THEN RAISE EXCEPTION 'assert: document refused'; END IF;
  BEGIN PERFORM public.builder_add_source(v_s, '{"kind":"document","label":"Empty.docx","input_text":" "}'); RAISE EXCEPTION 'assert: empty document';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE 'assert%' THEN RAISE; END IF; END;

  -- 10. Claim pending or claimed: every door shuts.
  UPDATE public.businesses SET claim_status = 'claim_pending' WHERE id = v_biz;
  PERFORM public.builder_reject(v_i, false);
  RAISE EXCEPTION 'assert: edited under a pending claim';
EXCEPTION WHEN insufficient_privilege THEN
  IF SQLERRM NOT LIKE 'This listing is claimed%' THEN RAISE; END IF;
  -- The block above rolled back to its start; record what it proved.
  INSERT INTO _ok (name) SELECT unnest(ARRAY['a non-admin is refused', 'materials: one session and no duplicates or foreign paths',
    'drafts and internals are private', 'a draft cannot carry a field outside the list', 'every field type publishes; listing stays unclaimed',
    'undo restores the page exactly', 'later edits by a person are never overwritten silently', 'pictures need a choice and the right folder',
    'offers are visible to visitors as unconfirmed and undo cleanly', 'a rejected item stays rejected', 'a chosen value credits its own material', 'one reader at a time', 'collections: one place each, published and undone together', 'a cut logo keeps the original and replaces only an earlier cut', 'Office text is accepted', 'a pending claim shuts every door']);
END $check$;

-- Stage 3: the queue.
DO $queue$
DECLARE
  v_admin uuid; v_other uuid; v_a uuid; v_b uuid; v_c uuid; v_d uuid; v_r jsonb; v_t jsonb; v_s uuid; v_n int; v_batch uuid; v_next timestamptz := now() + interval '5 hours';
BEGIN
  SELECT id INTO v_admin FROM public.users WHERE role = 'admin' LIMIT 1;
  SELECT id INTO v_other FROM public.users WHERE role NOT IN ('admin') LIMIT 1;
  -- Only this check's own rows may be in play (rolled back with everything else).
  UPDATE public.builder_sessions SET queue_state = NULL, queue_started_at = NULL;
  INSERT INTO public.businesses (name, category, location, claim_status, website, social_links) VALUES
    ('Zzqueue Check A', 'Restaurant', 'Lagos', 'unclaimed', 'zzqueue-a.example.com', '{"instagram":"https://www.instagram.com/Zzqueue.A/?hl=en"}') RETURNING id INTO v_a;
  INSERT INTO public.businesses (name, category, location, claim_status, website) VALUES ('Zzqueue Check B', 'Restaurant', 'Lagos', 'unclaimed', 'https://www.facebook.com/zzqueueb') RETURNING id INTO v_b;
  INSERT INTO public.businesses (name, category, location, claim_status, website) VALUES ('Zzqueue Check C', 'Restaurant', 'Lagos', 'claim_pending', 'https://c.example.com') RETURNING id INTO v_c;
  INSERT INTO public.businesses (name, category, location, claim_status, website) VALUES ('Zzqueue Check D', 'Restaurant', 'Lagos', 'unclaimed', 'https://instagram.com/zzqueued') RETURNING id INTO v_d;

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_other, 'role', 'authenticated')::text, true);
  BEGIN PERFORM public.builder_queue_businesses(ARRAY[v_a], 'x'); RAISE EXCEPTION 'assert: non-admin queued'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM public.builder_find('{}'); RAISE EXCEPTION 'assert: non-admin searched'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM public.builder_overview(); RAISE EXCEPTION 'assert: non-admin overview'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  IF has_function_privilege('authenticated', 'public.builder_next_queued(integer)', 'EXECUTE') OR has_function_privilege('authenticated', 'public.tick_builder()', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.builder_queue_result(uuid,text,text,timestamptz,boolean)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.builder_find(jsonb)', 'EXECUTE') OR has_table_privilege('anon', 'public.builder_batches', 'SELECT')
     OR has_table_privilege('authenticated', 'public.builder_batches', 'UPDATE') THEN RAISE EXCEPTION 'assert: queue grants too wide'; END IF;
  INSERT INTO _ok (name) VALUES ('queue: admins only and the worker is private');

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  v_r := public.builder_find('{"search":"zzqueue check","links":"any"}');
  IF (v_r ->> 'total')::int <> 2 THEN RAISE EXCEPTION 'assert: find any %', v_r; END IF;
  IF (public.builder_find('{"search":"zzqueue check","links":"none"}') ->> 'total')::int <> 1 THEN RAISE EXCEPTION 'assert: find none'; END IF;
  IF (public.builder_find('{"search":"zzqueue%check","links":"all"}') ->> 'total')::int <> 0 THEN RAISE EXCEPTION 'assert: wildcard not escaped'; END IF;
  INSERT INTO _ok (name) VALUES ('search finds unclaimed listings by link');

  v_r := public.builder_queue_businesses(ARRAY[v_a, v_b, v_c, v_d, v_a], 'Check batch');
  v_batch := (v_r ->> 'batch')::uuid;
  IF (v_r ->> 'queued')::int <> 2 OR (v_r ->> 'materials')::int <> 1 OR jsonb_array_length(v_r -> 'skipped') <> 1 THEN RAISE EXCEPTION 'assert: queue counts %', v_r; END IF;
  SELECT count(*) INTO v_n FROM public.builder_sources x JOIN public.builder_sessions s ON s.id = x.session_id WHERE s.business_id = v_a
    AND x.url IN ('https://zzqueue-a.example.com', 'https://www.instagram.com/zzqueue.a/');
  IF v_n <> 2 THEN RAISE EXCEPTION 'assert: links not added (%)', v_n; END IF;
  IF (public.builder_queue_businesses(ARRAY[v_a], 'again') ->> 'batch') IS NOT NULL THEN RAISE EXCEPTION 'assert: queued twice'; END IF;
  IF (public.builder_find('{"search":"zzqueue check","links":"all"}') ->> 'total')::int <> 0 THEN RAISE EXCEPTION 'assert: still offered after queueing'; END IF;
  INSERT INTO _ok (name) VALUES ('a batch takes each listing once with its own links and skips claims');

  PERFORM public.builder_pause_batch(v_batch, true);
  IF public.builder_next_queued(200) IS NOT NULL THEN RAISE EXCEPTION 'assert: paused batch ran'; END IF;
  PERFORM public.builder_pause_batch(v_batch, false);
  v_t := public.builder_next_queued(200);
  IF (v_t ->> 'business_id')::uuid <> v_a THEN RAISE EXCEPTION 'assert: wrong first %', v_t; END IF;
  IF public.builder_next_queued(200) IS NOT NULL THEN RAISE EXCEPTION 'assert: two readers'; END IF;
  -- Out of allowance: everything waits, nothing is lost and no try is used.
  v_s := (v_t ->> 'session_id')::uuid;
  PERFORM public.builder_queue_result(v_s, 'queued', 'tomorrow', v_next, true);
  UPDATE public.builder_sessions SET reading_until = NULL WHERE id = v_s;
  IF public.builder_next_queued(200) IS NOT NULL THEN RAISE EXCEPTION 'assert: ran before its time'; END IF;
  IF (SELECT queue_tries FROM public.builder_sessions WHERE id = v_s) <> 0 THEN RAISE EXCEPTION 'assert: waiting cost a try'; END IF;
  INSERT INTO _ok (name) VALUES ('one at a time; pause and tomorrow both hold the queue');

  -- Three crashes stop it; a claim landing meanwhile stops the other.
  UPDATE public.builder_sessions SET queue_next_at = NULL, queue_tries = 3 WHERE id = v_s;
  UPDATE public.builder_sessions SET queue_next_at = NULL WHERE business_id = v_d;
  UPDATE public.businesses SET claim_status = 'claim_pending' WHERE id = v_d;
  IF public.builder_next_queued(200) IS NOT NULL THEN RAISE EXCEPTION 'assert: ran a claimed or crashed one'; END IF;
  IF (SELECT count(*) FROM public.builder_sessions WHERE batch_id = v_batch AND queue_state = 'failed' AND queue_note IS NOT NULL) <> 2 THEN RAISE EXCEPTION 'assert: not failed with reasons'; END IF;
  INSERT INTO _ok (name) VALUES ('crashes and late claims stop with a reason');

  PERFORM public.builder_queue_session(v_s);
  v_t := public.builder_next_queued(200);
  PERFORM public.builder_queue_result(v_s, 'done', NULL);
  UPDATE public.builder_sessions SET reading_until = NULL WHERE id = v_s;
  IF (SELECT queue_state FROM public.builder_sessions WHERE id = v_s) <> 'done' THEN RAISE EXCEPTION 'assert: not done'; END IF;
  BEGIN PERFORM public.builder_queue_session((SELECT id FROM public.builder_sessions WHERE business_id = v_b)); RAISE EXCEPTION 'assert: queued with nothing to read';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE 'assert%' THEN RAISE; END IF; END;
  -- The day's limit counts starts, whatever became of them.
  UPDATE public.builder_sessions SET queue_state = NULL WHERE id = v_s;
  PERFORM public.builder_add_source((SELECT id FROM public.builder_sessions WHERE business_id = v_b), '{"kind":"note","label":"n","input_text":"Tagline: Good food"}');
  PERFORM public.builder_queue_session((SELECT id FROM public.builder_sessions WHERE business_id = v_b));
  INSERT INTO public.builder_sessions (business_id, queue_started_at) SELECT x.id, now() FROM (SELECT id FROM public.businesses
    WHERE id NOT IN (SELECT business_id FROM public.builder_sessions) LIMIT public.builder_daily_limit()) x;
  IF public.builder_next_queued(200) IS NOT NULL THEN RAISE EXCEPTION 'assert: over the daily limit'; END IF;
  UPDATE public.builder_sessions SET queue_started_at = now() - interval '2 days' WHERE queue_started_at IS NOT NULL;
  IF (public.builder_next_queued(200) ->> 'business_id')::uuid <> v_b THEN RAISE EXCEPTION 'assert: next day did not resume'; END IF;
  INSERT INTO _ok (name) VALUES ('retry works and the daily limit holds');

  v_r := public.builder_overview();
  IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_r -> 'rows') x WHERE x ->> 'business_id' = v_b::text AND (x ->> 'sources')::int = 1 AND (x ->> 'reading')::boolean) THEN RAISE EXCEPTION 'assert: overview'; END IF;
  IF (SELECT count(*) FROM public.businesses WHERE id IN (v_a, v_b, v_d) AND (tagline IS NOT NULL OR user_id IS NOT NULL)) <> 0 THEN RAISE EXCEPTION 'assert: queue touched a page'; END IF;
  IF NOT EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'nowopen-builder-tick') OR (SELECT value FROM public.private_config WHERE key = 'builder_endpoint') NOT LIKE '%/ai-business-builder' THEN RAISE EXCEPTION 'assert: schedule or address missing'; END IF;
  INSERT INTO _ok (name) VALUES ('overview is right and no page changed');
END $queue$;

-- Stage 4: the owner's assistant.
DO $owner$
DECLARE
  v_admin uuid; v_owner uuid; v_new uuid; v_biz uuid; v_two uuid; v_as uuid; v_an uuid; v_os uuid; v_s2 uuid; v_note uuid; v_i uuid; v_r jsonb; v_n int; v_m int; v_row public.businesses; v_f text[];
  c_admin text; c_owner text; c_new text;
BEGIN
  SELECT id INTO v_admin FROM public.users WHERE role = 'admin' LIMIT 1;
  SELECT u.id INTO v_owner FROM public.users u JOIN auth.users a ON a.id = u.id WHERE u.role NOT IN ('admin') ORDER BY u.id LIMIT 1;
  SELECT u.id INTO v_new FROM public.users u JOIN auth.users a ON a.id = u.id WHERE u.role NOT IN ('admin') ORDER BY u.id OFFSET 1 LIMIT 1;
  c_admin := json_build_object('sub', v_admin, 'role', 'authenticated'); c_owner := json_build_object('sub', v_owner, 'role', 'authenticated'); c_new := json_build_object('sub', v_new, 'role', 'authenticated');
  INSERT INTO public.businesses (name, category, location, claim_status) VALUES ('Zzowner Check', 'Restaurant', 'Lagos', 'unclaimed') RETURNING id INTO v_biz;

  -- An admin prepares it, then it is claimed.
  PERFORM set_config('request.jwt.claims', c_admin, true);
  v_as := public.builder_open(v_biz);
  v_an := public.builder_add_source(v_as, '{"kind":"note","label":"Private","input_text":"An admin wrote this"}');
  PERFORM public.builder_save_draft(v_as, '[{"item_key":"field:story","kind":"field","field":"story","value":{"value":"Admin draft"},"origin":"found"}]', true);
  SELECT id INTO v_i FROM public.builder_items WHERE session_id = v_as;
  IF NOT public.builder_may_read(v_as) THEN RAISE EXCEPTION 'assert: admin reader refused'; END IF;
  PERFORM set_config('request.jwt.claims', '{"role":"service_role"}', true);
  UPDATE public.businesses SET user_id = v_owner, claim_status = 'claimed' WHERE id = v_biz;

  PERFORM set_config('request.jwt.claims', c_owner, true);
  v_os := public.builder_open(v_biz);
  IF v_os = v_as OR public.builder_open(v_biz) <> v_os THEN RAISE EXCEPTION 'assert: owner session'; END IF;
  v_note := public.builder_add_source(v_os, '{"kind":"note","label":"Note","input_text":"Tagline: Food like home"}');
  SET LOCAL ROLE authenticated;
  SELECT count(*), count(*) FILTER (WHERE id = v_note) INTO v_n, v_m FROM public.builder_sources;
  IF v_n <> 1 OR v_m <> 1 OR EXISTS (SELECT 1 FROM public.builder_items) OR (SELECT count(*) FROM public.builder_sessions) <> 1 THEN RAISE EXCEPTION 'assert: owner sees % sources', v_n; END IF;
  RESET ROLE;
  IF public.builder_may_read(v_as) OR NOT public.builder_may_read(v_os) OR public.builder_may_read(gen_random_uuid()) THEN RAISE EXCEPTION 'assert: may_read'; END IF;
  BEGIN PERFORM public.builder_remove_source(v_an); RAISE EXCEPTION 'assert: owner removed an admin material'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM public.builder_approve(v_i); RAISE EXCEPTION 'assert: owner approved an admin draft'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM public.builder_start_over(v_as); RAISE EXCEPTION 'assert: owner cleared an admin draft'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  INSERT INTO _ok (name) VALUES ('an owner gets a private workspace and never sees or changes the admin draft');

  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', c_admin, true);
  SELECT count(*) INTO v_n FROM public.builder_sources WHERE session_id = v_os;
  SELECT count(*) INTO v_m FROM storage.objects WHERE bucket_id = 'builder-materials' AND name LIKE v_os || '/%';
  RESET ROLE;
  IF v_n + v_m <> 0 OR public.builder_may_read(v_os) THEN RAISE EXCEPTION 'assert: admin sees an owner workspace'; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(public.builder_overview() -> 'rows') x WHERE x ->> 'session_id' = v_os::text) THEN RAISE EXCEPTION 'assert: owner workspace in the admin list'; END IF;
  BEGIN PERFORM public.builder_open(v_biz); RAISE EXCEPTION 'assert: admin opened a claimed listing'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM public.builder_remove_source(v_note); RAISE EXCEPTION 'assert: admin changed an owner workspace'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  PERFORM set_config('request.jwt.claims', c_owner, true);
  BEGIN PERFORM public.builder_find('{}'); RAISE EXCEPTION 'assert: owner used the bulk search'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM public.builder_queue_session(v_os); RAISE EXCEPTION 'assert: owner joined a batch'; EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE 'assert%' THEN RAISE; END IF; END;
  PERFORM set_config('request.jwt.claims', c_new, true);
  BEGIN PERFORM public.builder_open(v_biz); RAISE EXCEPTION 'assert: a stranger opened it'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  INSERT INTO _ok (name) VALUES ('admins and strangers are kept out of an owner workspace and bulk stays admin-only');

  -- Files, under the real storage rules.
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', c_owner, true);
  INSERT INTO storage.objects (bucket_id, name, owner) VALUES ('builder-materials', v_os || '/a.jpg', v_owner);
  BEGIN INSERT INTO storage.objects (bucket_id, name, owner) VALUES ('builder-materials', v_as || '/a.jpg', v_owner); RAISE EXCEPTION 'assert: file put in an admin folder'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  PERFORM set_config('request.jwt.claims', c_new, true);
  SELECT count(*) INTO v_n FROM storage.objects WHERE bucket_id = 'builder-materials';
  RESET ROLE;
  IF v_n <> 0 THEN RAISE EXCEPTION 'assert: a stranger sees files'; END IF;
  INSERT INTO _ok (name) VALUES ('files follow the workspace');

  -- Approval confirms.
  PERFORM set_config('request.jwt.claims', c_owner, true);
  PERFORM public.builder_save_draft(v_os, '[{"item_key":"field:tagline","kind":"field","field":"tagline","value":{"value":"Food like home"},"origin":"found"},
    {"item_key":"field:opening_hours","kind":"field","field":"opening_hours","value":{"value":"Mon-Sat: 9AM-8PM"},"origin":"found"},
    {"item_key":"field:social_links.instagram","kind":"field","field":"social_links.instagram","value":{"value":"https://www.instagram.com/zzowner/"},"origin":"found"},
    {"item_key":"service:x","kind":"service","value":{"name":"Event Catering","price":"5000"},"origin":"found"},{"item_key":"product:x","kind":"product","value":{"name":"Jollof"},"origin":"found"}]', true);
  FOR v_i IN SELECT id FROM public.builder_items WHERE session_id = v_os LOOP
    IF NOT (public.builder_approve(v_i) ->> 'ok')::boolean THEN RAISE EXCEPTION 'assert: owner approve'; END IF;
  END LOOP;
  SELECT * INTO v_row FROM public.businesses WHERE id = v_biz;
  IF v_row.tagline <> 'Food like home' OR v_row.opening_hours IS NULL OR v_row.hours_source <> 'owner' OR v_row.user_id <> v_owner OR v_row.claim_status <> 'claimed' OR v_row.verified THEN RAISE EXCEPTION 'assert: owner fields %', to_jsonb(v_row); END IF;
  IF (SELECT count(*) FROM public.business_services WHERE business_id = v_biz AND content_status = 'owner_confirmed' AND NOT requires_confirmation AND published)
   + (SELECT count(*) FROM public.business_products WHERE business_id = v_biz AND content_status = 'owner_confirmed' AND NOT requires_confirmation AND published) <> 2 THEN RAISE EXCEPTION 'assert: not owner-confirmed'; END IF;
  SELECT id INTO v_i FROM public.builder_items WHERE session_id = v_os AND field = 'tagline';
  v_r := public.builder_undo(v_i);
  IF NOT (v_r ->> 'ok')::boolean OR (SELECT tagline FROM public.businesses WHERE id = v_biz) IS NOT NULL THEN RAISE EXCEPTION 'assert: owner undo'; END IF;
  INSERT INTO _ok (name) VALUES ('an owner approval publishes as owner-confirmed and undoes');

  -- Starting over leaves the page alone.
  v_f := public.builder_start_over(v_os);
  IF EXISTS (SELECT 1 FROM public.builder_items WHERE session_id = v_os) OR EXISTS (SELECT 1 FROM public.builder_sources WHERE session_id = v_os)
     OR (SELECT opening_hours FROM public.businesses WHERE id = v_biz) IS NULL OR NOT EXISTS (SELECT 1 FROM public.business_services WHERE business_id = v_biz)
     OR NOT EXISTS (SELECT 1 FROM public.builder_items WHERE session_id = v_as) THEN RAISE EXCEPTION 'assert: start over'; END IF;
  INSERT INTO _ok (name) VALUES ('starting a new update clears the draft and keeps the page');

  -- The daily share, across two businesses.
  INSERT INTO public.businesses (name, category, location, claim_status, user_id) VALUES ('Zzowner Two', 'Restaurant', 'Lagos', 'claimed', v_owner) RETURNING id INTO v_two;
  v_s2 := public.builder_open(v_two);
  UPDATE public.builder_sessions SET usage_day = NULL, usage_reads = 0, usage_writes = 0 WHERE owner_id = v_owner;
  FOR v_n IN 1..20 LOOP IF NOT public.builder_spend(CASE WHEN v_n % 2 = 0 THEN v_os ELSE v_s2 END, 'read') THEN RAISE EXCEPTION 'assert: reading % refused', v_n; END IF; END LOOP;
  IF public.builder_spend(v_os, 'read') OR public.builder_spend(v_s2, 'read') OR NOT public.builder_spend(v_os, 'write') OR NOT public.builder_spend(v_as, 'read') OR public.builder_spend(gen_random_uuid(), 'read') THEN RAISE EXCEPTION 'assert: daily share'; END IF;
  PERFORM public.builder_spend(v_os, 'read', true);
  IF NOT public.builder_spend(v_os, 'read') OR public.builder_spend(v_os, 'read') THEN RAISE EXCEPTION 'assert: one handed back'; END IF;
  UPDATE public.builder_sessions SET usage_day = usage_day - 1 WHERE owner_id = v_owner;
  IF NOT public.builder_spend(v_os, 'read') THEN RAISE EXCEPTION 'assert: new day refused'; END IF;
  IF (SELECT usage_reads FROM public.builder_sessions WHERE id = v_os) <> 1 THEN RAISE EXCEPTION 'assert: new day'; END IF;
  IF has_function_privilege('authenticated', 'public.builder_spend(uuid,text,boolean)', 'EXECUTE') OR has_function_privilege('anon', 'public.builder_may_read(uuid)', 'EXECUTE') OR has_function_privilege('anon', 'public.builder_start_over(uuid)', 'EXECUTE') THEN RAISE EXCEPTION 'assert: stage 4 grants'; END IF;
  INSERT INTO _ok (name) VALUES ('the daily share covers all of an owner''s businesses and resets');

  -- A new owner starts clean; deleting the listing still works for an admin.
  PERFORM public.builder_add_source(v_os, '{"kind":"note","label":"Mine","input_text":"First owner"}');
  PERFORM set_config('request.jwt.claims', '{"role":"service_role"}', true);
  UPDATE public.businesses SET user_id = v_new WHERE id = v_biz;
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', c_owner, true);
  SELECT count(*) INTO v_n FROM public.builder_sources WHERE session_id = v_os;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', c_new, true);
  IF v_n <> 0 OR public.builder_open(v_biz) IN (v_os, v_as) THEN RAISE EXCEPTION 'assert: workspace passed on'; END IF;
  PERFORM set_config('request.jwt.claims', c_admin, true);
  DELETE FROM public.businesses WHERE id = v_biz;
  IF EXISTS (SELECT 1 FROM public.builder_sessions WHERE business_id = v_biz) THEN RAISE EXCEPTION 'assert: cascade'; END IF;
  INSERT INTO _ok (name) VALUES ('a new owner starts clean and a listing can still be deleted');
END $owner$;

-- Photos and videos from links.
DO $media$
DECLARE
  v_admin uuid; v_other uuid; v_biz uuid; v_s uuid; v_pic uuid; v_pic2 uuid; v_film uuid; v_yt uuid; v_ig uuid; v_i uuid; v_old uuid; v_r jsonb; v_row public.businesses; v_dir text; v_n int;
  c_bad text;
BEGIN
  SELECT id INTO v_admin FROM public.users WHERE role = 'admin' LIMIT 1;
  SELECT id INTO v_other FROM public.users WHERE role NOT IN ('admin') LIMIT 1;
  INSERT INTO public.businesses (name, category, location, claim_status, image_url, cover_video_url) VALUES ('Zzmedia Check', 'Restaurant', 'Lagos', 'unclaimed', 'https://x.example/old.jpg', 'https://x.example/old.mp4') RETURNING id INTO v_biz;
  v_dir := 'https://wvayqqfqqocwjripugnb.supabase.co/storage/v1/object/public/business-images/builder/' || v_biz || '/';
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  v_s := public.builder_open(v_biz);
  v_pic := public.builder_add_source(v_s, jsonb_build_object('kind','image','label','a','url','https://x.example/a.jpg','storage_path',v_s||'/a','read_path',v_s||'/a.jpg','sha256','a'));
  v_pic2 := public.builder_add_source(v_s, jsonb_build_object('kind','image','label','b','storage_path',v_s||'/b','read_path',v_s||'/b.jpg','sha256','b'));
  v_film := public.builder_add_source(v_s, jsonb_build_object('kind','video','label','film','storage_path',v_s||'/f.mp4','sha256','f'));
  v_yt := public.builder_add_source(v_s, '{"kind":"embed","label":"yt","url":"https://www.youtube.com/watch?v=dQw4w9WgXcQ"}');
  v_ig := public.builder_add_source(v_s, '{"kind":"embed","label":"ig","url":"https://www.instagram.com/reel/ABCDEF/"}');
  IF (SELECT count(*) FROM public.builder_sources WHERE session_id = v_s AND status = 'read') <> 3 THEN RAISE EXCEPTION 'assert: a video waits for the AI'; END IF;
  FOREACH c_bad IN ARRAY ARRAY['{"kind":"embed","label":"x","url":"https://evil.example/watch?v=1"}', '{"kind":"embed","label":"x","url":"javascript:alert(1)"}', '{"kind":"embed","label":"x","url":"https://www.instagram.com/shop/"}',
    '{"kind":"video","label":"x","storage_path":"other/x.mp4"}', '{"kind":"video","label":"x"}'] LOOP
    BEGIN PERFORM public.builder_add_source(v_s, c_bad::jsonb); RAISE EXCEPTION 'assert: accepted %', c_bad; EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE 'assert%' THEN RAISE; END IF; END;
  END LOOP;
  INSERT INTO _ok (name) VALUES ('videos and posts are materials and only from known players');

  -- A chosen place, without the AI.
  v_i := public.builder_place_media(v_pic, 'cover', 'Shop front');
  IF (SELECT status FROM public.builder_sources WHERE id = v_pic) <> 'read' OR (SELECT kind || edited FROM public.builder_items WHERE id = v_i) <> 'covertrue' OR (SELECT base FROM public.builder_items WHERE id = v_i) <> '"https://x.example/old.jpg"' THEN RAISE EXCEPTION 'assert: placing'; END IF;
  BEGIN PERFORM public.builder_place_media(v_pic, 'gallery'); RAISE EXCEPTION 'assert: placed twice'; EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE 'assert%' THEN RAISE; END IF; END;
  v_old := v_i;
  v_i := public.builder_place_media(v_film, 'cover', 'Tour');
  IF (SELECT kind FROM public.builder_items WHERE id = v_old) <> 'gallery' OR (SELECT base FROM public.builder_items WHERE id = v_i) <> '"https://x.example/old.mp4"' THEN RAISE EXCEPTION 'assert: a new cover drops the old one'; END IF;
  PERFORM public.builder_reject(v_old, true);
  PERFORM public.builder_place_media(v_pic, 'product', 'Jollof');
  INSERT INTO _ok (name) VALUES ('a person can place a picture without the AI and nothing is lost');

  FOREACH c_bad IN ARRAY ARRAY['logo', 'product', 'service'] LOOP
    BEGIN PERFORM public.builder_place_media(v_yt, c_bad, 'x'); RAISE EXCEPTION 'assert: video as %', c_bad; EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE 'assert%' THEN RAISE; END IF; END;
  END LOOP;
  BEGIN PERFORM public.builder_place_media(v_ig, 'cover', 'x'); RAISE EXCEPTION 'assert: instagram cover'; EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE 'assert%' THEN RAISE; END IF; END;
  BEGIN PERFORM public.builder_make_collection(v_s, 'Mix', ARRAY[v_pic2, v_yt]); RAISE EXCEPTION 'assert: video in a collection'; EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE 'assert%' THEN RAISE; END IF; END;
  INSERT INTO _ok (name) VALUES ('a video never becomes a logo product service or collection picture');

  -- Publishing: a cover video beside the photo, and back.
  BEGIN PERFORM public.builder_approve(v_i, 'https://evil.example/f.mp4'); RAISE EXCEPTION 'assert: foreign video'; EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE 'assert%' THEN RAISE; END IF; END;
  v_r := public.builder_approve(v_i, v_dir || 'f.mp4');
  SELECT * INTO v_row FROM public.businesses WHERE id = v_biz;
  IF NOT (v_r ->> 'ok')::boolean OR v_row.cover_video_url <> v_dir || 'f.mp4' OR v_row.image_url <> 'https://x.example/old.jpg' THEN RAISE EXCEPTION 'assert: cover video %', v_r; END IF;
  v_r := public.builder_undo(v_i);
  IF NOT (v_r ->> 'ok')::boolean OR (SELECT cover_video_url FROM public.businesses WHERE id = v_biz) <> 'https://x.example/old.mp4' THEN RAISE EXCEPTION 'assert: cover video undo %', v_r; END IF;
  UPDATE public.businesses SET cover_video_url = 'https://x.example/new.mp4' WHERE id = v_biz;
  IF (public.builder_approve(v_i, v_dir || 'f.mp4') ->> 'reason') IS DISTINCT FROM 'changed' THEN RAISE EXCEPTION 'assert: replaced a cover video nobody saw'; END IF;
  INSERT INTO _ok (name) VALUES ('a cover video leaves the photo alone and undoes exactly');

  v_i := public.builder_place_media(v_ig, 'gallery', 'New cake');
  BEGIN PERFORM public.builder_approve(v_i, 'https://www.instagram.com/reel/OTHER1/'); RAISE EXCEPTION 'assert: another post'; EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE 'assert%' THEN RAISE; END IF; END;
  PERFORM public.builder_approve(v_i, 'https://www.instagram.com/reel/ABCDEF/');
  v_i := public.builder_place_media(v_yt, 'project', 'Our kitchen');
  PERFORM public.builder_approve(v_i, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  IF NOT EXISTS (SELECT 1 FROM public.business_gallery WHERE business_id = v_biz AND image_url = 'https://www.instagram.com/reel/ABCDEF/')
     OR NOT EXISTS (SELECT 1 FROM public.business_projects WHERE business_id = v_biz AND cover_video_url LIKE '%dQw4w9WgXcQ' AND cover_url IS NULL) THEN RAISE EXCEPTION 'assert: posts published'; END IF;
  PERFORM public.builder_undo(v_i);
  IF EXISTS (SELECT 1 FROM public.business_projects WHERE business_id = v_biz) THEN RAISE EXCEPTION 'assert: project undo'; END IF;
  INSERT INTO _ok (name) VALUES ('a post publishes at the address reviewed and nowhere else');

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_other, 'role', 'authenticated')::text, true);
  BEGIN PERFORM public.builder_place_media(v_pic2, 'logo'); RAISE EXCEPTION 'assert: a stranger placed a picture'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  IF has_function_privilege('anon', 'public.builder_place_media(uuid,text,text)', 'EXECUTE') THEN RAISE EXCEPTION 'assert: anon may place'; END IF;
  -- An owner's hundred files a day.
  PERFORM set_config('request.jwt.claims', '{"role":"service_role"}', true);
  UPDATE public.businesses SET user_id = v_other, claim_status = 'claimed' WHERE id = v_biz;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_other, 'role', 'authenticated')::text, true);
  v_s := public.builder_open(v_biz);
  UPDATE public.builder_sessions SET usage_day = NULL, usage_files = 0 WHERE owner_id = v_other;
  FOR v_n IN 1..100 LOOP IF NOT public.builder_spend(v_s, 'file') THEN RAISE EXCEPTION 'assert: file % refused', v_n; END IF; END LOOP;
  IF public.builder_spend(v_s, 'file') OR NOT public.builder_spend(v_s, 'read') THEN RAISE EXCEPTION 'assert: file share'; END IF;
  INSERT INTO _ok (name) VALUES ('strangers cannot place and an owner has a daily file share');
END $media$;

SELECT string_agg(name, ', ' ORDER BY n) AS checks_passed FROM _ok;
ROLLBACK;
