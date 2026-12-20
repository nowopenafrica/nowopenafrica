# Motion templates

Customers use templates in **Template Studio** (`/motion/templates`):

1. Pick a template.
2. Change the words, colours and photo, logo or video clip. Video templates also offer a size and a length.
3. Watch it play.
4. Download a video or a still image.

Everything runs in the browser and nothing is uploaded.

![The 15 animated templates](templates-contact-sheet.png)

## Video templates (the customer's own footage)

Six templates are built around a clip the customer uploads. Each has four sizes, and each size has its own layout rather than a crop of another:

| Template | Main deliverable | Lengths | Vertical 9:16 | Portrait 4:5 | Square 1:1 | Landscape 16:9 |
|---|---|---|---|---|---|---|
| Video Promo Ad (`video-promo-ad`) | Reels advertisement | 15 / 20 / 30 s | Instagram Reel | Feed 4:5 | Feed 1:1 | YouTube HD |
| Captioned Talking Video (`captioned-video`) | Animated captions | 15 / 30 / 45 / 60 s | Instagram Reel | Feed 4:5 | Feed 1:1 | YouTube HD |
| Video Testimonial (`video-testimonial`) | Reels testimonial | 15 / 20 / 30 s | Instagram Reel | Feed 4:5 | Feed 1:1 | Social landscape |
| Event Highlights (`event-highlights-video`) | Event highlights | 15 / 20 / 30 s | Instagram Reel | Feed 4:5 | Feed 1:1 | Social landscape |
| App Demo in a Phone (`app-demo-video`) | App feature demonstration | 15 / 20 / 30 s | Instagram Reel | Feed 4:5 | Feed 1:1 | Social landscape |
| News Update (`news-update-video`) | Corporate news update | 15 / 20 / 30 s | Generic vertical story | Feed 4:5 | Feed 1:1 | Social landscape (default) |

![Video templates in all four sizes](video-templates-sheet.jpg)

### Multi-clip templates (collages, split screens, montages)

Five more video templates take two to four clips at once:

| Template | Clips | Main deliverable | Lengths | What it does |
|---|---|---|---|---|
| Video Collage (`video-collage`) | 2–4 (choose) | +Video Collage | 15 / 20 / 30 s | Clips play together in a grid. Each takes a turn in the spotlight, then a call to action lands. |
| Split-Screen Video (`split-screen-video`) | 2 | +Split-Screen Video | 15 / 20 / 30 s | Side by side (square, landscape) or stacked (vertical, portrait), labelled, with a badge on the seam. |
| Before & After Video (`before-after-video`) | 2 | +Before-and-After Video | 15 / 20 / 30 s | A slider wipes from before to after, holds both, then lands on the after. Runs down in vertical, across elsewhere. |
| Picture-in-Picture Video (`pip-video`) | 2 | Picture-in-Picture | 15–60 s | Main clip full frame, face clip in a corner bubble with a name tag. The corner is the customer's choice. |
| Multi-Clip Montage (`clip-montage`) | 4 | +Multi-Clip Video Montage | 15–45 s | Clips cut in turn with chapter captions and a story progress bar, ending on all four in a grid. |

![Multi-clip templates in all four sizes](collage-templates-sheet.jpg)

- **Catalogue:**
  - The catalogue had photo collages and split screens but nothing for several video clips. The new category "+Multi-Clip Video Layouts" sits in the Photo, Image & Slideshow family; its four deliverables are marked as additions beyond the brief.
  - Classifier examples check that video requests go to the new entries and photo requests still go to the photo ones.
- **Fields:**
  - `multiClipFields(labels)` (in `videoKit.ts`) gives `clip1…clipN`, each with a start point, plus one **Sound** choice: which clip's sound runs under the whole video, or Silent.
- **Montage timing:**
  - A template can define `clipTime(key, t, d)` to say where each clip should be.
  - The montage uses it so each clip starts from its own beginning when its turn comes. A clip whose turn hasn't come waits paused on its first frame.
- **Scrubbing:** while a clip is seeking it keeps showing its last frame, so scrubbing a multi-clip template doesn't flash the placeholder.

### Landscape business and brand videos

Ten templates for company and brand promotion on LinkedIn, Facebook, YouTube and in presentations, landscape first (1920×1080), some with a square 1:1 layout too. Each is built for an existing catalogue deliverable; no categories were added.

| Template | Clips | Main deliverable | Lengths | What it does |
|---|---|---|---|---|
| Company Profile (`company-profile-video`) | 3 | Company Profile Video | 30 / 45 / 60 s | Three chapters, one per clip: opening title, "who we are", "what we do" (up to 4 items), then a logo end card. Chapters change with an accent-bar wipe. |
| Service Showcase (`service-showcase-video`) | 1 | Service Introduction | 20 / 30 / 45 s | Up to five services listed beside the clip. Each opens in turn with its one-line description, then a call to action. |
| Impact in Numbers (`impact-stats-video`) | 1 | Company Statistics Animation | 15 / 20 / 30 s | Up to four of the customer's figures count up over the clip, then a closing line and logo. Also square (2×2 grid). |
| Product Commercial (`product-commercial-video`) | 1 | Product Launch Video | 15 / 20 / 30 s | Widescreen bars, a serif product title, three features in turn, then a pack shot (product photo or framed clip), price and where to buy. |
| We're Hiring (`hiring-video`) | 1 | Recruitment Campaign Animation | 15 / 20 / 30 s | Role, location and job type, up to three reasons to join, then how to apply and the closing date. Also square. |
| Brand Ident (`brand-ident-video`) | 1 (optional) | Corporate Brand Ident | 6 / 8 / 10 s | Footage, a sweep of light, then the logo locks up and the tagline types in. Landscape (YouTube spec) and square. |
| How It Works (`how-it-works-video`) | 3 | Customer Journey Animation | 20 / 30 / 45 s | Three steps, one clip each, with step numbers and a progress track, then all three ticked off with a call to action. |
| Company Announcement (`corporate-announcement-video`) | 1 | Corporate Announcement | 10 / 15 / 20 s | Kicker, headline, paragraph and date; add a person's photo for appointments and it appears in a ring with name and role. Also square. |
| Business Event Promo (`business-event-promo`) | 1 | Professional Event Promotion (LinkedIn) | 15 / 20 / 30 s | Event name, date, time and venue with drawn icons, up to three speakers, then register. Also square. |
| YouTube End Screen (`youtube-end-screen`) | 1 (optional) | Animated End Screen | 10 / 15 / 20 s | Branded end screen with guide frames for YouTube's own video and subscribe elements, placed in YouTube Studio (frames can be hidden). |

![Landscape business templates](business-templates-sheet.jpg)

![Landscape business templates, second set](business-templates-sheet-2.jpg)

- **Figures are typed, not calculated.** `countUp()` animates whatever the customer enters ("3,500+", "KSh 2.5M", "98%"), keeping its prefix, suffix and separators. Text with no number is shown as typed.
- **Logo or name.** `brandMark()` draws the uploaded logo, or the company name in bold when there is none.
- Company Profile and How It Works use `clipTime`, so each section's clip starts from its own start point when its turn comes.
- The YouTube end screen only draws guide frames: YouTube sets the size of its own end-screen elements, so creators line them up in YouTube Studio. The spec note keeps end screens to the last 5–20 s; the template's lengths stay inside that.

### Industry advertising

Eight video ads, each for an existing catalogue deliverable in its industry, each with its own signature element so they don't look alike. Shared pieces live in `src/motion/templates/adKit.ts`: the text-safe area per size (vertical keeps clear of the top ~250 px, bottom ~420 px and right ~120 px), a call-to-action pill, a price tag, drawn line icons and an end card.

| Template | Industry | Clips | Sizes | Signature |
|---|---|---|---|---|
| Restaurant & Food Delivery Ad (`restaurant-ad-video`) | Food & hospitality | 1 | 9:16, 4:5, 16:9 | Each dish with its price on a tag; hours and delivery with icons; end card rises from below. |
| Property Showcase (`property-showcase-video`) | Real estate | 1 | 9:16, 4:5, 16:9 | Price tag, location pin, bedrooms / bathrooms / size strip, ticked features, agent card with photo. |
| Salon & Beauty Services Ad (`salon-beauty-ad`) | Beauty | 1 | 9:16, 4:5, 1:1 | Serif price list card with dotted leaders writing in, offer ribbon, booking card. |
| Car Dealer Ad (`car-dealer-ad`) | Automotive | 1 | 16:9, 9:16 | Speed lines carry in make and model; dashboard spec strip (year, mileage, gearbox, fuel); price and the dealer's own payment offer. |
| Hotel & Travel Ad (`hotel-travel-ad`) | Travel & tourism | 3 | 16:9, 9:16 | Clips dissolve behind a postcard title; passport stamp with the rate; amenity icons picked from the words typed. |
| School Admissions Ad (`school-admissions-ad`) | Education | 1 | 16:9, 1:1 | "Admissions open" ribbon, reasons on a ruled notebook card, open day calendar tile. |
| Fundraising Campaign (`fundraising-campaign-ad`) | NGOs, churches, community | 1 | 4:5, 9:16, 16:9 | Progress bar filling to the amount raised against the goal, both typed by the organisation; how to give (e.g. M-Pesa paybill). |
| Fashion Drop (`fashion-drop-ad`) | Fashion | 3 | 9:16, 4:5 | Hard cuts with a punch-in and flash, huge outlined word sliding behind the collection, price and size tags. |

![Industry advertising templates](industry-templates-sheet.jpg)

- **No made-up claims.** Prices, payment offers, rates, amounts raised and goals are shown exactly as typed. The progress bar is raised ÷ goal from the two typed numbers; nothing is estimated.
- **Sizes follow the deliverables.** Each template's first size is one of its deliverable's specs; extra sizes use the platform specs already in the catalogue.
- In the NowOpen Create kit these appear under the group **Industry advertising**.

### Product showcase, collages and more industry ads

Ten more templates, each for a catalogue deliverable that had no template before. Product templates take the customer's own product photos (a plain or transparent background works best); with no photo yet they draw a plain stand-in shape so the thumbnail still reads. New shared pieces in `adKit.ts`: `productShot()` (a photo set on the scene with a floor shadow), more line icons (cart, tag, bolt, leaf, drop, shield, sun, download, plus), `mixHex()` and `parts()`.

| Template | Deliverable | Media | Sizes | Signature |
|---|---|---|---|---|
| Product Feature Callouts (`product-feature-callouts`) | Product benefits animation | 1 photo | 9:16, 4:5, 16:9 | Product floats in a lit studio; numbered hotspots pulse on it; leader lines to labels (landscape) or a numbered list (tall); price tag lands on the product. |
| Product Comparison (`product-compare-ad`) | Product comparison | 2 photos | 4:5, 9:16, 16:9 | Two of the customer's own products, VS badge, table filling row by row; "yes" and "no" become ticks and dashes; a price tag each. |
| Shop Catalogue (`shop-catalogue-ad`) | Product listing animation | 4 photos | 1:1, 4:5, 9:16 story | Four cards pop into a grid, then each lifts out to fill the frame with its name and price. |
| Limited Offer (`limited-offer-ad`) | Limited offer animation | 1 clip | 9:16 story, 1:1, 4:5 | Old price struck through, offer price slams in, saving on a spinning burst, the closing date typed by the seller. |
| Polaroid Photo Collage (`polaroid-collage`) | Polaroid animation | up to 6 photos | 4:5, 9:16 story, 16:9 | Instant prints drop onto a table and develop from grey, tape and handwritten captions, title card pinned at the end. Only the photos added are used. |
| Filmstrip Video Collage (`filmstrip-collage`) | Filmstrip animation | 4 clips | 16:9, 4:5, 9:16 story | Clips play in the frames of tilted film strips running in opposite directions; title band between; one clip grows to full screen at the end. |
| Supermarket Weekly Deals (`retail-deals-board`) | Retail price promotion | 6 photos | 16:9 menu board, 9:16 in-store portrait | Looping in-store screen: six deal cards with price and struck-through old price; a spotlight moves from deal to deal. Lengths 12 or 15 s (the portrait screen spec allows 6–15 s). |
| Skincare & Cosmetics (`skincare-product-ad`) | Skincare product animation | 1 clip | 9:16, 4:5, 16:9 | Footage in an arch window, serif product name, ingredient bubbles with icons, size and price. |
| App Launch (`app-launch-ad`) | Digital platform launch video | 1 screen recording | 16:9, 9:16, 1:1 | Screen recording inside a phone that swings in; feature cards; app icon (logo, or the first letter) with where to download it. |
| Health Awareness (`health-awareness-ad`) | Public health awareness animation | 1 clip | 1:1, 9:16, 16:9 | Topic badge and key message, up to three numbered steps that tick in, the named source of the advice, helpline card. |

![Product, collage and industry templates](product-collage-templates-sheet.jpg)

- **No made-up claims.** Prices, savings, closing dates, comparison facts, store availability and health advice are shown exactly as typed. Field help asks sellers to use their own product facts, only list app stores they are really in, and name where health advice comes from.
- **No invented categories.** There is no fitness or gym deliverable in the catalogue, so none was added.
- In the NowOpen Create kit these appear under the new groups **Product showcase & e-commerce** and **Photo & clip collages**, and under **Industry advertising**.

### Events, church and real estate

Twelve more templates, each for a catalogue deliverable that had no template before. New shared pieces in `adKit.ts`: `personCircle()` (a photo in a ringed circle, with a stand-in when there is none) and `clock()` (m:ss).

| Template | Deliverable | Media | Sizes | Lengths | Signature |
|---|---|---|---|---|---|
| Speaker Lineup (`event-speaker-lineup`) | Event speaker introduction | up to 4 photos | 9:16 story, 4:5, 16:9 stage | 15, 20, 30 s | Each speaker gets a moment (photo, ring drawing round it, name and role), then all of them in a grid, then the event end card. |
| Event Programme (`event-programme`) | Event schedule animation | none | 9:16 story, 4:5, 16:9 stage | 10, 15, 20 s | Timeline line draws down, time pills and sessions arrive, a highlight tours the programme. |
| Concert & Music Event Promo (`concert-promo`) | Concert promotion | 1 clip | 9:16 story, 4:5 | 10, 15, 20 s | Footage punches in on the beat (choose the bpm), headliner with a colour split, acts stacked, date strip, ticket stub with price and button. |
| Award Winner Reveal (`award-winner`) | Award winner announcement | 1 photo | 16:9 stage, 4:5, 9:16 story | 10, 15 s | Spotlight sweep, "And the winner is…" typed, then rays, flash, the winner's photo and confetti. |
| Memorial Tribute (`memorial-tribute`) | Memorial and funeral announcement | 1 photo | 4:5, 9:16 story, 16:9 | 15, 20, 30 s | Quiet and slow: photo in an oval with a gold line drawing round it, name, years, a line of tribute, the arrangements, the family's sign-off. |
| Sermon Series Opener (`sermon-series-opener`) | Sermon series opener | optional clip | 16:9 stage, 9:16 story, 4:5 | 10, 15, 20 s | Series title letter by letter in a serif with a light sweep; part number, message title, speaker, scripture. |
| Worship Lyrics (`worship-lyrics`) | Worship lyrics animation | optional clip | 16:9 stage | 30, 60, 90 s | Lyrics split into slides at blank lines, crossfading; song credit and licence number at the foot. |
| Bible Verse (`bible-verse`) | Bible verse animation | optional photo | 4:5, 9:16 story, 16:9 stage | 10, 15, 20 s | Light rays; the verse sized to fit and revealed word by word; reference and translation; church name. |
| Service Countdown (`service-countdown`) | Sunday service countdown | optional clip | 16:9 stage | 1, 5, 10 min | Big clock counting down the video's own length, a ring emptying with it, welcome line, announcements rotating every 8 s. |
| Real Estate Agent Introduction (`real-estate-agent-intro`) | Real estate agent introduction | 1 clip | 9:16 reel, 4:5, 16:9 | 15, 20, 30 s | Nameplate over the agent's own footage, track record numbers counting up, area chips, end card. |
| Development Project (`development-project`) | Development project introduction | 1 clip (render or site) | 16:9, 9:16 reel, 4:5 | 15, 20, 30 s | Blueprint grid draws in, completion badge, unit types with prices, then the payment plan as numbered steps, end card. |
| Property Location Map (`property-location-map`) | Property location map | optional photo | 9:16 reel, 4:5, 16:9 | 10, 15, 20 s | An illustrative street map; the property pin drops, numbered places appear with dashed routes and travel times in a list. |

![Events, church and real estate templates](events-church-property-sheet.jpg)

- **No made-up facts.** Speaker roles, prices, payment plans, sales figures, ratings and travel times are shown exactly as typed. Field help asks agents and developers to use their own verifiable figures.
- **The map is illustrative.** It is drawn, not real map data, and always says "Illustrative map, not to scale". Travel times are the seller's own.
- **Lyrics need a licence.** The default lyrics are placeholders; field help says to use songs the church is licensed to project (for example under a CCLI licence) and to show the licence number.
- **Verses are copied, not generated.** Field help asks for the verse to be copied exactly from the translation named beside it.
- **The countdown counts the video's length.** Start it so it ends when the service begins. A 10-minute export takes real time to render.
- **No invented categories.** Every template maps to an existing deliverable in the catalogue.
- In the NowOpen Create kit these appear under the new groups **Events & celebrations**, **Church & faith** and **Real estate**. Earlier templates for those deliverables (event highlights, wedding invitation, speaker lower third, church fundraising, property listing and feature showcase) moved into these groups too.

### Weddings, birthdays and restaurants

Twelve more templates. Each maps to an existing catalogue deliverable; no new category was added.

| Template | Deliverable | Media | Sizes | Lengths | Signature |
|---|---|---|---|---|---|
| Wedding Opening Sequence (`wedding-opening-sequence`) | Wedding opening sequence | 1 clip | 16:9, 9:16 story, 4:5 | 10, 15, 20 s | Cinema bars slide in, the couple's names rise from behind a gold line with an "&", then date and venue; bars close on a final line. |
| Wedding Photo Slideshow (`wedding-photo-slideshow`) | Wedding photo slideshow | up to 8 photos | 16:9, 9:16 reel, 1:1 | 20, 30, 60 s | Slow Ken Burns crossfades with captions, names over the first photo, a framed thank-you card to close. |
| Save the Date (`save-the-date`) | Celebration announcement | 1 photo | 9:16 story, 4:5, 1:1 | 10, 12, 15 s | A calendar for the chosen month fills with days, a hand-drawn heart loops the day, then the photo rises in an arch with names, city and "invitation to follow". |
| Anniversary Celebration (`anniversary-celebration`) | Anniversary animation (also church anniversary) | 2 photos (then and now) | 9:16 story, 4:5, 16:9 | 10, 15, 20 s | A laurel and a number counting up to the years, then-and-now prints, a message and who it is from. |
| Birthday Wishes Wall (`birthday-wishes-wall`) | Birthday animation | 1 photo | 9:16 story, 4:5, 1:1 | 15, 20, 30 s | Balloons drift, the photo with an age badge, wish notes from friends stack one by one, then confetti and "Happy birthday!". |
| Birthday Through the Years (`birthday-through-the-years`) | Birthday photo slideshow | up to 6 photos | 16:9, 9:16 reel, 1:1 | 15, 20, 30 s | A timeline of years; each print lands big, then shrinks onto its dot; all of them gather into a grid for the closing line. |
| Birthday Party Invite (`birthday-party-invite`) | Animated birthday flyer | none | 9:16 story, 4:5, 1:1 | 10, 12, 15 s | Neon "You're invited", a shiny foil-balloon age, then a card with date, place, dress code and RSVP. |
| Restaurant Grand Opening (`restaurant-grand-opening`) | Restaurant opening announcement | 1 clip | 9:16 reel, 4:5, 16:9 | 10, 15, 20 s | A ribbon is cut by scissors, confetti, "GRAND OPENING" stamps in, address and hours, an opening-day offer badge, button. |
| Chef Introduction (`chef-introduction`) | Chef introduction | 1 clip | 9:16 reel, 4:5, 16:9 | 15, 20, 30 s | A kitchen ticket with a torn edge carries the chef's name, role, story and signature dishes ticked off; end card. |
| Recipe Steps (`recipe-steps`) | Recipe animation | 1 clip | 9:16 reel, 4:5, 16:9 | 20, 30, 45 s | Recipe card with time and serves chips, ingredients ticking in, numbered steps with a progress bar, "Enjoy!" and the credit. |
| Signature Dish Spotlight (`signature-dish-spotlight`) | Food product commercial | 1 photo | 9:16 reel, 4:5, 16:9 menu board | 10, 15, 20 s (loops) | The dish on a plate under a spotlight with steam, labelled components, a price tag and button. Loops, so it can run on a menu board. |
| Private Dining & Catering (`private-dining-catering`) | Hospitality service showcase | 1 clip | 9:16 reel, 4:5, 16:9 | 15, 20, 30 s | Headline, occasion chips, then package cards (name, what is included, price), end card. |

![Weddings, birthdays and restaurants templates](weddings-birthdays-restaurants-sheet.jpg)

- **No made-up facts or prices.** Dates, venues, menu items, prices, packages and hours are shown exactly as typed. Field help asks for real details and current prices.
- **Offers must be real.** The grand-opening badge and similar fields are for offers the business will honour.
- **The calendar is computed.** Save the Date draws the real calendar for the month and year entered and circles the day given.
- **Slideshows use only the photos added.** Empty photo slots are skipped; stand-ins show only when there are no photos at all.
- **No invented categories.** Every template maps to an existing deliverable in the catalogue.
- In the NowOpen Create kit these appear under the new groups **Weddings & birthdays** and **Restaurants & food**. The earlier wedding invitation, birthday flyer, menu board and restaurant promo templates moved into these groups too.

### Schools, salons, fashion, products and services

Thirteen more templates. Each one maps to a catalogue deliverable that had no template before; no new category was added. Two sizes not used until now come straight from the catalogue's spec presets: **Presentation 16:9** (`presentation-16x9`) for the course and lesson openers, and **WhatsApp Status** (`whatsapp-status`) for the chat promo. Both export as MP4.

| Template | Deliverable | Media | Sizes | Lengths | Signature |
|---|---|---|---|---|---|
| Graduation Celebration (`graduation-celebration`) | Graduation animation | 1 photo | 9:16 story, 4:5, 1:1 | 10, 15, 20 s | Mortarboards toss across the screen, "Class of" stamps in, the photo lands in a ring with a cap on it, name, degree and school, a message on a ribbon, caps fly again for "Congratulations!". |
| Course Introduction (`course-introduction`) | Course introduction (also training video opener) | 1 clip, optional tutor photo | 16:9 presentation, 9:16 reel, 4:5 | 15, 20, 30 s | Footage panel with the course title and level; modules as stops on a learning path with a travelling marker; fact tiles (starts, format, fee) and the tutor; end card. |
| Chalkboard Lesson Opener (`lesson-opener`) | Educational lesson opener (also lesson and tutorial openers) | none | 16:9 presentation, 9:16 reel, 1:1 | 5, 8, 10 s | A chalk stick writes the subject and topic on a framed chalkboard, underlines it, doodles round the edge and chalks in the lesson number and teacher. |
| Salon Price List (`salon-price-list`) | Service promotion story (also salon promotional video) | 1 photo | 9:16 story, 4:5, 1:1 | 10, 15, 20 s | Photo in an arch, then category tabs (Hair, Nails, Lashes…) with a sliding underline while each tab's services and prices fill in with dotted leaders; booking button. |
| Makeup Tutorial Opener (`makeup-tutorial-opener`) | Makeup tutorial opener | 1 clip | 9:16 reel, 4:5, 1:1 | 5, 8, 10 s | Four painted swatch strokes sweep over the footage uncovering the look's name; products used pop in beside round swatches; episode tag and handle. |
| Salon & Beauty Ident (`beauty-brand-ident`) | Beauty brand ident | optional logo | 9:16 reel, 4:5, 1:1 | 5, 6, 8 s | Scissors (or a comb, or a sparkle) snip a gold line that opens like a window on the salon name; sparkles; services letter-spaced beneath. |
| Fashion Collection Lookbook (`fashion-collection-reveal`) | Fashion collection reveal (also lookbook animation) | up to 6 photos | 9:16 reel, 4:5, 16:9 | 15, 20, 30 s | Collection title sets the page; each look opens through vertical blinds with a big look number and name; a rule counts the looks; contact-strip finale with the shop button. |
| Fashion Sale Rail (`fashion-sale-rail`) | Fashion sale animation | up to 3 photos | 9:16 reel, 4:5, 1:1 | 10, 15, 20 s | Hangers slide onto a rail and swing; swing tags strike through the old price and show the sale price; a discount stamp thumps on; dates and where to shop. |
| Fashion Magazine Montage (`fashion-magazine-montage`) | Fashion photo montage | up to 6 photos | 16:9, 9:16 reel, 1:1 | 15, 20, 30 s | Each photo becomes a magazine cover with masthead, issue line, cover line and barcode; covers slide over each other; landscape sets the cover line large beside it. |
| Product Reveal (Box Opening) (`product-reveal`) | Product reveal (also product announcement) | 1 product photo | 4:5, 9:16 reel, 16:9 | 8, 10, 15 s | Teaser types on, a gift box rattles in a spotlight, the lid pops off with light beams, the product rises into a glow; name with a light sweep, price, availability, button. |
| Product Photo Carousel (`product-image-slideshow`) | Product image slideshow | up to 5 photos | 1:1, 4:5, 9:16 story | 10, 15, 20 s | Shop-style carousel: cards swipe with the next one peeking in, page dots, a thumbnail strip with a gliding frame, a caption per photo, price tag and order button. |
| Service Explainer (`service-explainer`) | Service explainer (also 30-second explainer) | none | 16:9, 1:1, 9:16 reel | 20, 30, 45 s | The problem in a red panel with a shaking icon, wiped green for the promise; how it works as numbered cards on a dashed path; what's included with ticks and the starting price; end card with areas covered. |
| Chat-Style Service Promo (`chat-service-promo`) | Animated service promotion (WhatsApp & messaging) | optional logo | 9:16 status, 4:5, 1:1 | 10, 15, 20 s | A plain chat screen: the customer's question, typing dots, the business's replies one by one, then a card with the button and number. |

![Schools, salons, fashion, products and services templates](schools-salons-fashion-products-services-sheet.jpg)

- **No made-up facts or prices.** Fees, start dates, service prices, sale prices, discounts and call-out charges are shown exactly as typed; field help asks for current, real figures.
- **Sale prices must be honest.** The sale rail's "was" price must be the price the item really sold for before the sale; field help says so.
- **Promises must be keepable.** The service explainer's promise field asks for something the business can deliver every time.
- **The chat promo is generic.** It is a plain chat layout in the business's own colour, with no messaging app's name, logo or colours, so it never passes for a real screenshot of another product.
- **Slideshows use only the photos added.** Empty photo slots are skipped; stand-ins show only when no photos are added.
- In the NowOpen Create kit these appear under the new groups **Schools & education**, **Salons & beauty**, **Fashion** and **Services**; the product reveal and carousel join **Product showcase & e-commerce**. Earlier templates for the same sectors (school admissions, salon ad, skincare ad, fashion drop, service showcase) moved into these groups too.

### Healthcare, gyms and churches

Twelve more templates. Healthcare and church templates map to existing catalogue deliverables. The catalogue has **no gym or fitness deliverables**, so the gym templates map to the generic social, campaign and tutorial deliverables they really are; no fitness category was added.

| Template | Deliverable | Media | Sizes | Lengths | Signature |
|---|---|---|---|---|---|
| Clinic Services Promo (`clinic-services-promo`) | Animated promotional post (also Facebook feed post) | 1 clip | 4:5, 9:16 story, 1:1 | 15, 20, 30 s | Footage under a curved band, a medical cross badge pops in, services tick in as chips, opening hours and an emergency number. |
| Hospital Information Screen (`hospital-info-screen`) | Hospital digital information display | optional logo | 16:9 DOOH, 9:16 DOOH | 10, 15 s (loops, no audio) | The hospital name, then three panels in turn (departments and where to find them, a health tip, visiting hours) over a soft pulse line. |
| Meet the Doctor (`meet-the-doctor`) | Brand introduction story | 1 photo | 9:16 story, 4:5, 1:1 | 10, 15, 20 s | An ECG line traces across and curls into the photo ring; name, specialty, credentials and clinic days. |
| Health Tips Countdown (`health-tips-countdown`) | TikTok explainer (also Reels text animation) | optional logo | 9:16 TikTok, 4:5, 1:1 | 15, 20, 30 s | Each tip on its own numbered card with an icon, stacking like a deck; the closing card names the source of the advice and says to see a doctor. |
| Gym Membership Promo (`gym-membership-promo`) | Animated Facebook reel (also TikTok campaign creative) | 1 clip | 9:16 reel, 4:5, 1:1 | 15, 20, 30 s | Three punch words slam in over the footage between slanted stripes, then plan cards with prices, the highlighted plan glows, an offer badge spins in. |
| Gym Class Timetable (`gym-class-timetable`) | Animated announcement (also WhatsApp status) | optional logo | 4:5, 9:16 status, 1:1 | 10, 15, 20 s | A split-flap board flips through the days; each day's classes, times and coaches drop in. |
| Workout of the Day (`workout-of-the-day`) | Step-by-step tutorial (also how-to animation) | 1 clip | 16:9, 9:16 reel, 1:1 | 15, 20, 30 s | Footage beside the workout card; the title and format stamp in, each exercise lights up in turn while a ring fills around its reps; closes with the safety note and coach. |
| Fitness Challenge (`fitness-challenge`) | Animated campaign post | optional photo | 1:1, 9:16 story, 4:5 | 10, 15, 20 s | The day count races up over a tinted photo, a calendar of that many days fills dot by dot, perks tick in, start date and fee. |
| Church Announcements (`church-announcements`) | Church announcement | optional logo | 16:9 stage LED, 9:16 story, 4:5 | 15, 20, 30, 60 s | Notices one at a time on a large card (title, detail, when) beside an index that highlights the current one, over slow drifting light. |
| Church Event Invitation (`church-event-invitation`) | Church event invitation | 1 photo | 4:5, 9:16 story, 16:9 stage LED | 10, 15, 20 s | A ticket slides in with notched edges; event, time, venue and guest minister; the date stub tears away. |
| Worship Background Loop (`worship-background-loop`) | Worship background loop (also prayer session background) | none | 16:9 stage LED, 9:16, 4:5 | 10, 20, 30 s (seamless loop) | Light rays, rising particles or flowing waves in the church's colours, with optional quiet words; every motion repeats exactly. |
| Church Testimony (`church-testimony`) | Church testimony video | 1 clip | 9:16 story, 4:5, 16:9 stage LED | 30, 45, 60 s | A title card with the testimony's headline over the footage, the name on a lower third while key lines appear as large quotes, closing on the church, a scripture and service times. |

![Healthcare, gyms and churches templates](healthcare-gyms-church-sheet.jpg)

- **No medical claims.** Health tips carry a source field, and the closing card tells viewers to see a doctor. Use advice from a qualified source, never cures or guarantees.
- **Real details only.** Doctors' credentials, clinic hours, emergency numbers, gym prices and church service times are shown exactly as typed.
- **Hospital screens follow the screen owner's spec.** The 16:9 and 9:16 DOOH sizes come from the catalogue's presets; no universal display spec is assumed. They loop and are silent.
- **Fitness safety.** The workout template closes with a safety note ("Warm up first. Stop if you feel pain or dizziness." by default).
- In the NowOpen Create kit these appear under the new groups **Healthcare** (with the existing health awareness ad) and **Gyms & fitness**; the church templates join **Church & faith**.

### Hotels, travel and logistics

Thirteen more templates. Hotel and travel templates map to the catalogue's food-and-hospitality and travel-and-tourism deliverables. The catalogue has **no logistics, courier or freight deliverables**, so the logistics templates map to the generic process, location-map, campaign and statistics deliverables they really are; no logistics category was added. The departure board maps to the existing public transport information screen.

| Template | Deliverable | Media | Sizes | Lengths | Signature |
|---|---|---|---|---|---|
| Hotel Room Showcase (`hotel-room-showcase`) | Hotel promotional video (also hotel showcase) | 1 clip | 9:16 reel, 16:9, 4:5 | 15, 20, 30 s | A key card slides into the door lock and the doors part on the footage; brass room plates with nightly rates, then amenity chips and the booking card. |
| Hotel Weekend Offer (`hotel-weekend-offer`) | Animated promotional offer (also hospitality campaign) | optional photo | 1:1, 4:5, 9:16 story | 10, 15, 20 s | A door hanger swings in with the offer and price, then flips to show what the stay includes. |
| Hotel Lobby Screen (`hotel-lobby-screen`) | Animated promotional screen | optional logo | 16:9 info screen, 9:16 DOOH | 10, 15 s (loops, no audio) | A gold frame with a travelling light; welcome, today's events and good-to-know panels open in turn, each with a ring of the reception bell. |
| Hotel Guest Book (`hotel-guest-book`) | Hospitality campaign | optional photo | 9:16 story, 4:5, 1:1 | 15, 20, 30 s | The rating fills in star by star, then a guest book opens and each quote writes itself in before the page turns. |
| Travel Itinerary (`travel-itinerary`) | Travel itinerary animation | up to 4 photos | 9:16 reel, 16:9, 4:5 | 15, 20, 30 s | A plane draws a trail under the title; each day is a polaroid with a DAY stamp, a route strip tracks the trip, closing on the package price. |
| Destination Map (`destination-map`) | Destination map animation | optional logo | 16:9, 9:16 reel, 1:1 | 10, 15, 20 s | An illustrative island; pins drop along the route as a plane, car or boat travels it, with a stop list (landscape) or one large stop card (vertical). |
| Travel Package Deal (`travel-package-deal`) | Travel agency promotion (also animated promotional offer) | optional photo | 9:16 reel, 4:5, 16:9 | 10, 15, 20 s | A boarding pass prints out, the plane flies between the airport codes, the price stub tears off and flips to what is included. |
| Cultural Tourism (`cultural-tourism`) | Cultural tourism video (also tourism campaign) | 1 clip | 16:9, 9:16 reel, 4:5 | 20, 30, 45 s | Woven pattern strips open the film; chapter words with patterned underlines over the footage, band wipes between chapters, an end panel. |
| Delivery Steps (`delivery-steps`) | Animated process diagram (also business explainer video) | optional logo | 16:9, 9:16 reel, 1:1 | 10, 15, 20 s | A parcel travels the track step by step, lighting each stage; a DELIVERED stamp lands and a truck drives off with the promise and call to action. |
| Logistics Company Promo (`logistics-company-promo`) | Animated digital campaign (also LinkedIn business promotion) | 1 clip | 4:5, 1:1, 9:16 story | 15, 20, 30 s | A truck drives in and its cargo box opens into the footage; services appear as shipping labels, then the coverage line and end card. |
| Delivery Coverage (`delivery-coverage`) | Animated location map | optional logo | 16:9, 9:16 reel, 1:1 | 10, 15, 20 s | The hub in the centre with a ring per delivery-time tier; cities placed on their tier and parcels running out along the routes. |
| Logistics in Numbers (`logistics-in-numbers`) | Animated LinkedIn business statistics (also animated counters) | optional logo | 1:1, 16:9, 4:5 | 10, 15, 20 s | Shipping containers are lowered on cables and stacked, each counting up to its figure, with the period the figures cover. |
| Departure Board (`departure-board`) | Public transport information screen | optional logo | 16:9 DOOH, 9:16 DOOH | 10, 15 s (loops, no audio) | A split-flap departures board whose panels ripple over, with a seamless ticker of notices along the bottom. |

![Hotels, travel and logistics templates](hotels-travel-logistics-sheet.jpg)

- **Maps are illustrative.** The destination map is labelled "Illustrative map, not to scale", and the coverage rings show delivery time, not distance or location (it says so on screen).
- **The departure board is a timetable, not live running status.** It shows only the times typed in, has no clock, and says so in its help text. Screens follow the screen owner's spec; the 16:9 and 9:16 sizes are the catalogue's presets.
- **Real prices, reviews and figures only.** Room rates, package prices, guest reviews (real guests' words, used with permission) and logistics statistics are shown exactly as typed.
- **No Wi-Fi passwords on public screens.** The lobby screen's help text warns against it.
- In the NowOpen Create kit these appear under the new groups **Hotels & hospitality** (with the existing hotel travel ad), **Travel & tourism** and **Logistics & transport**.

### Launch campaigns (19 industries × 10 designs)

A hundred and ninety launch-style ad designs for **drinks, phones, sportswear, supermarkets, banks, telecoms, fast food, beauty, cars, fashion, pharmacies, electronics stores, airlines, hospitals, insurance, real estate developers, jewellery, furniture and home appliances**: the kind of work big consumer brands run for a product launch, built so any business can use it. Each industry gets the same ten layouts with its own colours, type, product drawing, motif and realistic copy (naira prices, Lagos and Abuja venues).

**Brands are fictional placeholders.** Real brands (Coca-Cola, iPhone, Nike and so on) cannot be used. Each industry has a made-up brand in the same category (Zesta drinks, Novu phones, Rivo sneakers, OjaFresh, Tidewell bank, Linkra mobile, StackHouse, Ivoire, Aurex cars, Maison Adire, Wellora pharmacy, Lumexa electronics, Kestra Air, Avenmed Hospital, Covara insurance, Havenridge Homes, Aurelle Jewellers, Nestwell furniture, Kelvo Home appliances), and the products are drawn shapes (a can, a phone, a running shoe, a vitamin bottle, a TV, an airliner, a hospital building, a shield, an apartment tower, a solitaire ring, a three-seat sofa, a front-loading washing machine…) that copy no real product, logo or slogan. Customers replace the brand, words, colours and product with their own: every design has a product photo slot (or a lifestyle photo plus a product card, or four product photos for the range).

| Design | Deliverable (catalogue) | Animated sizes | Lengths | Print version |
|---|---|---|---|---|
| Launch Poster (`<industry>-launch-poster`) | Animated product launch flyer (also product launch advertisement) | 4:5, 9:16 story, 1:1 | 6, 10, 15 s | Printed poster, A4–A1 |
| Billboard (`<industry>-billboard`) | Animated billboard product advertisement (also brand awareness billboard) | 16:9 DOOH, 9:16 DOOH | 10, 15 s (loops) | Printed billboard (static artwork), size from the media owner |
| Offer Flyer (`<industry>-offer-flyer`) | Animated promotional poster (also animated promotional offer) | 4:5, WhatsApp status, 1:1 | 6, 10, 15 s | Printed flyer, A5/A4 |
| Feature Poster (`<industry>-feature-poster`) | Product feature animation | 4:5, 9:16 reel, 16:9 | 6, 10, 15 s | Printed poster, A4–A2 |
| Coming Soon Teaser (`<industry>-teaser`) | Countdown story (also product launch advertisement) | 9:16 story, 4:5, 1:1 | 6, 10, 15 s | Printed poster, A3–A1 |
| Lifestyle Ad (`<industry>-lifestyle-ad`) | Animated digital campaign | 4:5, 1:1, 9:16 | 6, 10, 15 s | Printed poster, A3–A1 |
| Range Line-up (`<industry>-range-lineup`) | Product launch advertisement | 1:1, 4:5, 16:9 | 6, 10, 15 s | Printed poster, A4–A2 landscape |
| Big Offer (`<industry>-big-offer`) | Animated sale poster; animated promotional offer for banks, telecoms and cars | 4:5, 9:16, 1:1 | 6, 10, 15 s | Printed poster, A4–A2 |
| Launch Event Flyer (`<industry>-launch-event`) | Animated event flyer | 4:5, 9:16 story, 1:1 | 6, 10, 15 s | Printed flyer, A5/A4 |
| Story Ad (`<industry>-story-ad`) | Animated promotional offer (also product launch advertisement) | 9:16 story | 10, 15 s | Printed lamppost banner, size from the media owner |

Industries with their own catalogue families also fit those deliverables: food-and-beverage and food product commercials, cosmetic product reveal, fashion product showcase and collection reveal, product launch video, electronics product commercial (electronics stores), tourism campaign (airlines) and development project introduction and property launch announcement (real estate developers), luxury product commercial (jewellery), furniture product showcase (furniture) and electronics product commercial and consumer goods advertisement (home appliances). Supermarkets, banks, telecoms, pharmacies, hospitals and insurance have **no catalogue family**, so they map only to the generic deliverables above; no category was invented.

![Launch campaigns: 19 industries × 10 designs](launch-campaigns-sheet.jpg)

**Print designs** (`/print`, code in `src/print/`): every design also comes as a static print piece, drawn by the same layout at its finished frame.
- **They are print deliverables, not motion content.** They are not motion templates, are not in `motion_templates`, and do not count towards template totals.
- Each one names the static product as the catalogue lists it (printed poster, flyer, billboard, lamppost banner) and the catalogue deliverable that lists it. `npm run motion:print` checks every pair.
- **Sizes:** ISO 216 A5–A1, which can be turned sideways. Billboards and street-pole banners have **no preset size**: the customer types the finished size their printer or media owner gives them.
- **Bleed and safe area:** bleed 3 mm by default, and editable. The safe area is 5 mm inside the trim, or 4% of the short side on large pieces.
- **Resolution:** 300–25 dpi. It is lowered, with a notice, when a browser cannot make an image that large.
- **Output:** PNG (with dpi) and a one-page PDF with TrimBox and BleedBox. The PDF is RGB with no CMYK conversion and no crop marks, and the page says so.

**Regulated copy:**
- **Banks and telecoms:** small print and terms are always on the design. Their help text tells customers to use their own published rates and prices and their licence statement. The placeholder rates are marked as examples.
- **Cars:** "Illustration only".
- **Pharmacies:** no prescription-only medicines in the copy; supplements carry dose and "food supplement" wording; the help text says medicine and health-product adverts may need the regulator's approval. Offers exclude prescription medicines.
- **Airlines:** fares are shown one way including taxes and charges, with limited-seat and bag conditions; the help text asks for the full fare and the main conditions.
- **Electronics:** "Was" prices and discounts are stated against the prices actually charged before the sale, and TV pictures are marked "Screen image simulated".
- **Hospitals:** no promised outcomes or cures; health-check results are "a guide; your doctor will advise"; the help text asks for facility registration details and written consent for patient stories or photos.
- **Insurance:** prices are marked as examples ("Get your own quote"), cover is "subject to policy terms and exclusions", and the help text asks for the licence statement and the main exclusions.
- **Real estate developers:** drawings are an "Artist's impression", prices and payment plans are "subject to contract", and the help text asks for title or approval status.
- **Jewellers:** metal and purity (18-carat gold) and stone details only as hallmarked or certified; "certificates on request"; the help text asks for full prices and when a gold rate was set.
- **Home appliances:** energy, noise and capacity figures are "from the manufacturer"; instalment offers show the full price; the help text asks for warranty terms and any fees.
- **Offers:** terms are always shown.
- **Prices** are shown exactly as typed.

**In the NowOpen Create kit:** these appear in one group per industry, "Launch campaigns: <industry>". The print designs are in `manifest/print-designs.json` with `PRINT.md`, kept apart from the motion templates.

### Product showcase (5 layouts × 19 industries)

Ninety-five templates that put **one product** at the centre (or two, compared), for every launch-campaign industry, with the same fictional brands and drawn products. Code: `src/motion/ads/showcase.ts` (layouts) and `showcaseCopy.ts` (default words). Every sequence finishes by about 6.5 s and holds, so any length from 8 s shows the finished design.

| Layout | Deliverable (catalogue) | Also fits | Sizes | Lengths | Print version |
|---|---|---|---|---|---|
| Product Spotlight (`<industry>-spotlight`): the product rises and turns under a light, three selling points pop in around it, the price tag swings in | Product showcase | Product reveal, plus the industry's own families | 4:5, 9:16 reel, 16:9 | 8, 12, 15 s | Printed poster, A4–A2 |
| Detail Close-up (`<industry>-closeup`): a lens visits three parts of the product in turn; numbered markers and a numbered list stay | Product detail showcase | Product showcase | 4:5, 1:1, 9:16 story | 8, 12, 15 s | none (motion only) |
| Colours & Options (`<industry>-colours`): the product switches through up to four colours, sizes or plans with a circular wipe from each swatch | New arrival announcement | Product image slideshow, product showcase | 1:1, 4:5, 9:16 story | 8, 12, 15 s | none |
| Shop Card (`<industry>-shop-card`): a product listing builds up (badge, name, price, options, delivery), the button is tapped and the cart count goes up | Product listing animation | Product discount animation, online store promotion | 1:1, 4:5, 9:16 story | 8, 12, 15 s | none |
| Side-by-side Compare (`<industry>-compare`): two products or plans, a table filling row by row, both prices | Product comparison | Product showcase | 4:5, 9:16 reel, 16:9 | 8, 12, 15 s | Printed poster, A4–A2 |

- **Photos:** one product photo (spotlight, close-up, shop card), one per option (colours, up to four), or two (compare). Each replaces the drawing. The close-up's markers move with the photo.
- **Plans and services as products:** where the "product" is a plan, a room type or a ticket (banks' cards, telecom bundles, insurance cover, health-check packages, floor plans, fares, supermarket boxes), the options and comparisons use a labelled plan card, floor plan, boarding pass or pack.
- **No invented reviews:** the shop card's star rating and review count are **empty by default** and only shown when typed; the help text says "Only a real average from real reviews". "Was" prices must be prices really charged before.
- **Comparisons state facts, not winners:** the compare layout shows both values side by side and never marks one as better.
- **Print:** only Spotlight and Compare have print versions (38 designs, printed poster, staticOf the product launch flyer and the promotional poster). The other three are motion only, because a still of a lens, a wipe or a tap is not a print piece.
- **In the NowOpen Create kit:** five groups, "Product showcase: <layout>", each with all nineteen industries.

![Product showcase: 5 layouts × 19 industries](product-showcase-sheet.jpg)

## Kit for NowOpen Create (video editor)

`npm run motion:kit` builds `exports/nowopen-create-kit/`: the engine, every template, an **editor adapter** (`src/motion/editorAdapter.ts`), a JSON manifest with schema, thumbnails per size, a standalone demo page, integration examples and onboarding docs (`ONBOARDING.md`, `INTEGRATION.md`, `ADDING_TEMPLATES.md`, `QA.md`, a `CLAUDE.md` and a ready-to-paste `PROMPT.md` for a Claude Code session in the Create repo). Add `-- --zip` for `exports/nowopen-create-kit.zip` (not committed). The kit's hand-written parts live in `scripts/motion/create-kit/`; everything else is generated, so edit templates here and rebuild.

The adapter treats a placed template as one timeline item: a JSON `TemplateInstance` (template, size, length, values, media asset IDs), `clipSourceTime()` to seek each clip, `audioSlot()` for the sound, `renderInstance()` to draw a frame at any scale, and `validateInstance()` / `parseInstance()` for the inspector and saved projects.

**Editable scenes.** For design-tool style editing (click a word on the canvas to edit its field, layer tracks, snapping, selection boxes) the kit includes a **scene file** per template and size: `scenes/<id>/<size>.scene.json`, listed in `scenes/index.json` and linked from each size in the manifest (`scene`). Each scene lists every text and media layer, the field or media slot it is bound to, and keyframed boxes (x, y, w, h, rotation, opacity) across the timeline. Scenes are generated by `traceScene()` (`src/motion/sceneTrace.ts`), which records the real renderer drawing at default values, so they always match the code. They are a map for the editor's UI, not a second renderer: frames still come from `render()`. `SCENES.md`, `manifest/scene.schema.json`, `manifest/templates.csv` and `examples/scene-overlay.ts` explain and demonstrate them. The repo had no exported layer format for the static designs to copy, so this format was built for the editor kit.

How the layouts differ by size:
- **Vertical** keeps text and buttons out of the bottom ~420 px and the right ~120 px, where Reels and TikTok draw their own controls.
- **Landscape** moves text beside the footage (promo panel, testimonial and app demo) instead of stacking it.
- **Testimonial and app demo** put the clip on top in tall sizes and beside the words in square and landscape.

The clip:
- The customer picks a file (MP4 plays everywhere; WebM and MOV where the browser can decode them).
- They can choose where to start it. A clip shorter than the template loops.
- They choose **Keep clip sound** or **Silent**.
- The preview is muted. The export records the clip's sound through Web Audio, into H.264 + AAC, or H.264 + Opus where the browser has no AAC encoder, or WebM + Opus.
- Clips stay on the device. They are never uploaded.
- With no clip, the template draws moving out-of-focus light so the layout still reads. Thumbnails show this.

Sizes and lengths in code:
- `sizes` (see `FOUR_SIZES` in `src/motion/templates/videoKit.ts`) and `durations` on the template.
- `render` receives `shape` (`vertical` | `portrait` | `square` | `landscape`) and branches its layout on it.
- `sized(tpl, key)` gives the template at one size. The Studio keeps the choice in `?size=`, and the length in `values.__duration`.

## How it works

| Part | File |
|---|---|
| Drawing helpers: easing, text fitting, images, colours | `src/motion/engine.ts` |
| One file per template | `src/motion/templates/*.ts` |
| The template bank, and `templatesFor(deliverableId)` | `src/motion/templates/index.ts` |
| Playback, video recording, PNG still, download | `src/motion/player.ts` |
| Gallery and editor | `src/pages/MotionStudio.tsx` |

**Templates are pure drawing functions.** `render({ ctx, w, h, t, d, shape, v, img })` paints one moment `t` (in seconds) using the field values `v`.
- The same function drives the gallery thumbnail, the live preview, the timeline scrubber and the export.
- Every frame can be reproduced exactly.
- Randomness must use `rng(seed)`.

**Export:**
- Export uses `canvas.captureStream()` with `MediaRecorder`. It runs in real time: a 10-second template takes about 10 seconds, and the tab must stay visible.
- Format: MP4 (H.264) where the browser can record it (recent Chrome, Edge, Safari), otherwise WebM (Firefox).
- Audio: only video templates have sound, and it is the customer's own clip sound. No music is added.
- No transparent video. The name strap renders on green for keying, or on black.

## Adding a template

1. Copy a template file of the same shape from `src/motion/templates/`.
2. Give it a new `id`, a `deliverableId` (and optional `alsoFits`) from the catalogue, and a `specId` whose size it matches.
   - For a video template, spread in `clipFields()` and set `sizes: FOUR_SIZES(...)` and `durations`. `width`/`height`/`specId` must match the first size.
3. Write the fields:
   - Every field except images and video clips needs a `default`.
   - Keep text inside the safe zone: for 9:16, leave about 250 px clear at the top and bottom.
   - Fit text with `fitSize` / `fitWrapped` so long words never overflow.
4. Register it in `src/motion/templates/index.ts`.
5. Render the thumbnails: `npm run motion:thumbs` (needs Playwright). Templates with several sizes also get `<id>--<size>.jpg`.
6. Validate it and regenerate the seed and docs: `npm run motion:build`.
   - The build fails if the deliverable or spec doesn't exist, the size doesn't match the spec, the length is outside the spec's range, or a loop is required but missing.
   - For templates with several sizes and lengths, every size is checked against its own spec, at every length on offer. A template that can carry clip sound may not use a spec that forbids audio.
7. Apply the regenerated seed migration.

## Review and publishing

The seed adds every template to `motion_templates` as `in_review`, with:
- its live preview (`/motion/templates/<id>`)
- its thumbnail (`/motion/thumbs/<id>.jpg`)

In **Admin → Motion Bible → Templates**, a reviewer opens the template, works through the checklist and enters a quality score.

`Publish` needs a score of 85 or more. The database enforces this (`motion_templates_publishable`).

Re-running the seed refreshes the metadata from code, but never changes `status` or `quality_score`.

Templates are usable in Template Studio whatever their review status. The status records the quality check for the template bank and the coverage report.

## What it is not

Template Studio is fill-in-the-blanks. It has no timeline, keyframes, multiple scenes, audio or server rendering. Those belong to a full video editor, which this codebase does not contain.
