/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      /*
        Tailwind stops at 2xl (1536px), which on a 1920 or 2560 monitor means
        every grid freezes at its 2xl column count and the extra width becomes
        wider cards or empty margin. These let a layout keep answering the
        question "how many fit?" past that point.
      */
      /*
        THE BRAND COLOUR, WHICH DID NOT EXIST.
        
        `nowopen-*` was used at 75 call sites across 10 files — every button in
        Business Intelligence, and the submit button on the PUBLIC
        /add-business page — and it was never defined here. Tailwind emits
        nothing for an unknown colour, so `bg-nowopen-500 text-white` rendered
        as white text on no background: an invisible button. Measured by
        grepping the built CSS, which contained zero occurrences of any
        nowopen shade.
        
        The values are the brand's own, not invented: 600 is the #2563eb in
        index.html's theme-color, and 500 is the #3b82f6 the hero gradient
        starts from. The rest of the ramp follows that hue so any shade a
        component reaches for resolves.
      */
      colors: {
        // Semantic roles. `brand` IS the nowopen ramp (one source of truth);
        // success/warning/danger pick one family each where the code mixed
        // green with emerald and amber with yellow.
        brand: {
          50: '#eff6ff', 100: '#dbeafe', 200: '#bfdbfe', 300: '#93c5fd', 400: '#60a5fa',
          500: '#3b82f6', 600: '#2563eb', 700: '#1d4ed8', 800: '#1e40af', 900: '#1e3a8a', 950: '#172554',
        },
        ink: '#111827',
        success: {
          50: '#ecfdf5', 100: '#d1fae5', 500: '#10b981', 600: '#059669', 700: '#047857', 800: '#065f46',
        },
        warning: {
          50: '#fffbeb', 100: '#fef3c7', 500: '#f59e0b', 600: '#d97706', 700: '#b45309', 800: '#92400e',
        },
        danger: {
          50: '#fef2f2', 100: '#fee2e2', 500: '#ef4444', 600: '#dc2626', 700: '#b91c1c', 800: '#991b1b',
        },
        nowopen: {
          50: '#eff6ff',
          100: '#dbeafe',
          200: '#bfdbfe',
          300: '#93c5fd',
          400: '#60a5fa',
          500: '#3b82f6',
          600: '#2563eb',
          700: '#1d4ed8',
          800: '#1e40af',
          900: '#1e3a8a',
          950: '#172554',
        },
      },
      /*
        DESIGN TOKENS (Premium refinement, Stage 2, 2026-12-07).

        Measured before: 19 colour families, five radii and five shadows used
        with no rule (rounded-lg 1.8k, -xl 796, -2xl 469; shadow-2xl 52x).
        These names say what a value is FOR, so a new component picks by role
        instead of by taste. Existing classes keep working; pages move over as
        they are touched, never in a bulk rewrite. Reference:
        docs/engineering/design-system.md.
      */
      borderRadius: {
        control: '0.5rem', // buttons, inputs, chips (= rounded-lg)
        card: '0.75rem',   // cards, tiles (= rounded-xl)
        panel: '1rem',     // sheets, modals, large panels (= rounded-2xl)
      },
      boxShadow: {
        // Resting card: a hairline lift that reads on white and gray-50.
        card: '0 1px 2px 0 rgb(15 23 42 / 0.05)',
        // Hover / focus on an interactive card.
        raised: '0 4px 12px -2px rgb(15 23 42 / 0.10), 0 2px 4px -2px rgb(15 23 42 / 0.06)',
        // Menus, popovers, dialogs: the only place a heavy shadow belongs.
        overlay: '0 16px 40px -8px rgb(15 23 42 / 0.20), 0 4px 12px -4px rgb(15 23 42 / 0.10)',
      },
      screens: {
        '3xl': '1800px',
        '4xl': '2200px',
      },
      // Fluid heading scale: clamp(mobile-min, fluid, desktop-max). The max
      // is the reduced "web" size from before; the min is noticeably
      // smaller so titles look cute/compact on phones instead of just
      // scaling down 1:1 with everything else. Same class works at every
      // breakpoint — no md:/lg: overrides needed. Body sizes are untouched.
      fontSize: {
        '2xl': ['clamp(1.05rem, 1rem + 0.9vw, 1.4rem)', { lineHeight: '1.5' }],
        '3xl': ['clamp(1.2rem, 1.15rem + 1.1vw, 1.7rem)', { lineHeight: '1.3' }],
        '4xl': ['clamp(1.35rem, 1.3rem + 1.3vw, 2rem)', { lineHeight: '1.2' }],
        '5xl': ['clamp(1.9rem, 1.4rem + 2.6vw, 2.6rem)', { lineHeight: '1.12' }],
        '6xl': ['clamp(2.1rem, 1.7rem + 3.2vw, 3.2rem)', { lineHeight: '1.1' }],
      },
      fontFamily: {
        // Coolvetica is self-hosted via @font-face in index.css (see the
        // comment there) so it renders identically for every visitor —
        // system-ui/sans-serif only kick in for the instant before the
        // webfont finishes loading, not as a permanent substitute.
        // Coolvetica is the site's official face for everything, body and
        // headings alike. Restored 2026-12-07 on the founder's instruction,
        // after a short spell with Outfit as the body face.
        'sans': ['Coolvetica', 'system-ui', 'sans-serif'],
        // Kept as an alias so `font-display` classes keep working.
        'display': ['Coolvetica', 'system-ui', 'sans-serif'],
        'coolvetica': ['Coolvetica', 'system-ui', 'sans-serif'],
      },
      typography: {
        DEFAULT: {
          css: {
            fontFamily: '"Coolvetica", system-ui, sans-serif',
          },
        },
      },
    },
  },
  plugins: [],
};
