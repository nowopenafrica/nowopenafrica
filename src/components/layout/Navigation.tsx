    import { useState } from 'react';
    import { Link, useLocation } from 'react-router-dom';
    import { Menu, X, LogOut, LogIn, User, Loader2, ChevronDown, Store, Heart, Sparkles, Download
} from 'lucide-react';
    import { useAuth } from '../../contexts/AuthContext';
    import { useRole } from '../../hooks/useRole';
    import AuthModal from '../auth/AuthModal';
    import Logo from '../Logo';
    import ThemeToggle from '../ThemeToggle';
    import CurrencySelector from '../CurrencySelector';
import CreditBalanceChip from '../credits/CreditBalanceChip';
import LanguageSelector from '../LanguageSelector';
import { useT } from '../../contexts/I18nContext';
import { useAudience } from '../../hooks/useAudience';
import { PRIMARY_NAV, NAV_ACCENT_CLASS, AFRICA_MENU, AFRICA_TONE_CLASS, menuFor, menuLabel, isNavItemActive } from '../../lib/navigation';
import AudienceSwitch from './AudienceSwitch';

/** Which guided-tour stop each primary link is (see lib/journeys/config TOUR). */
const TOUR_TARGET: Record<string, string> = { '/discover': 'discover', '/media': 'create', '/adverts': 'promote' };

    export default function Navigation() {
      const [isOpen, setIsOpen] = useState(false);
      const [showAuthModal, setShowAuthModal] = useState(false);
      const [isLoading, setIsLoading] = useState(false);
      const { user, signOut } = useAuth();
      const t = useT();
      const { role } = useRole();
      const isAdmin = role === 'admin';
      const location = useLocation();
      const { audience, canSwitch, setAudience } = useAudience();
      const menuItems = menuFor(audience);
      const isBusinessView = audience === 'business';

      const handleSignOut = async () => {
        setIsLoading(true);
        try {
          await signOut();
        } catch (err) {
          console.error('Sign out failed:', err);
        } finally {
          setIsLoading(false);
          setIsOpen(false);
        }
      };

      const closeMenu = () => setIsOpen(false);

      return (
        <>
          {/* Positioning lives on the <header> in App.tsx — see the note
              there. This element is only as tall as itself, so a sticky here
              had nothing to stick against.

              It used to slide away going down and return coming up. That was
              a misreading of the request, and it cost more than it looked:
              a sub-nav pinned beneath it needed a CSS rule to chase the gap,
              a keyboard user tabbing into an off-screen bar had to be
              rescued with onFocus, and the open mobile menu had to pin the
              bar so it did not leave with it. A bar that does not move needs
              none of that. */}
          <nav className="bg-white dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700 shadow-sm">
            <div className="site-container">
              <div className="flex items-center h-16 gap-4 2xl:gap-6">
                <div className="flex items-center gap-6 2xl:gap-8 shrink-0">
                  <Link to="/" className="flex items-center gap-2 font-bold text-xl shrink-0">
                    <Logo />
                  </Link>

                  {/* The primary lineup, shown to everyone. The people and
                      business surfaces live in the menu further along, so the
                      two never interleave here. */}
                  {/* xl, not lg (2026-12-07). Between 1024 and 1279 the full bar
                      measured wider than the screen even signed out (1038px
                      in a 1009px viewport at 1024), so that range now gets the
                      menu button, which already holds every one of these. */}
                  <div className="hidden xl:flex items-center gap-4 2xl:gap-8">
                    {PRIMARY_NAV.map((item) => {
                      const active = isNavItemActive(item, location.pathname, location.search);
                      const accent = NAV_ACCENT_CLASS[item.accent ?? 'blue'];
                      return (
                        <Link
                          key={item.to}
                          to={item.to}
                          data-tour={TOUR_TARGET[item.to]}
                          aria-current={active ? 'page' : undefined}
                          className={`whitespace-nowrap transition text-sm font-medium ${
                            active ? accent.active : accent.idle
                          }`}
                        >
                          {item.label}
                        </Link>
                      );
                    })}
                  </div>
                </div>

                <div className="ml-auto flex items-center gap-2 2xl:gap-4 shrink-0">
                  <div className="hidden xl:flex items-center gap-2 2xl:gap-4">
                    {/* The people surfaces, or the business ones — one menu,
                        never a blend of both. Which it is follows the
                        Browse/Manage switch. */}
                    <div className="relative group shrink-0">
                      <button
                        type="button"
                        className="flex items-center gap-1.5 whitespace-nowrap px-3 py-2 text-gray-700 dark:text-gray-300 hover:text-blue-600 rounded-lg transition text-sm font-medium"
                        aria-haspopup="true"
                      >
                        {isBusinessView ? <Store size={15} /> : <Heart size={15} />}
                        {menuLabel(audience)}
                        <ChevronDown size={14} className="transition group-hover:rotate-180" />
                      </button>
                      <div className="absolute right-0 top-full pt-2 hidden group-hover:block group-focus-within:block">
                        <div className="w-64 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl shadow-lg py-2">
                          {menuItems.map((item) => {
                            if (item.authOnly && !user) return null;
                            const Icon = item.icon;
                            const active = isNavItemActive(item, location.pathname, location.search);
                            return (
                              <Link
                                key={item.to}
                                to={item.to}
                                aria-current={active ? 'page' : undefined}
                                className={`flex items-start gap-3 px-4 py-2.5 hover:bg-gray-50 dark:hover:bg-gray-700 ${
                                  active ? 'bg-gray-50 dark:bg-gray-700/60' : ''
                                }`}
                              >
                                <Icon size={18} className="text-blue-600 dark:text-blue-400 mt-0.5 flex-shrink-0" />
                                <span>
                                  <span className="block text-sm font-medium text-gray-900 dark:text-white">{item.label}</span>
                                  {item.blurb && (
                                    <span className="block text-xs text-gray-500 dark:text-gray-400">{item.blurb}</span>
                                  )}
                                </span>
                              </Link>
                            );
                          })}
                          {/* A signed-out visitor sees Nearby and Open now but
                              not Keeps, so tell them what the missing one is
                              for rather than simply hiding it. */}
                          {!user && !isBusinessView && (
                            <>
                          <div className="my-2 border-t border-gray-100 dark:border-gray-700" />
                              <Link to="/register" className="flex items-start gap-3 px-4 py-2.5 hover:bg-gray-50 dark:hover:bg-gray-700">
                                <Heart size={18} className="text-rose-500 mt-0.5 flex-shrink-0" />
                                <span>
                                  <span className="block text-sm font-medium text-gray-900 dark:text-white">Keeps</span>
                                  <span className="block text-xs text-gray-500 dark:text-gray-400">Sign up to follow businesses</span>
                                </span>
                              </Link>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="relative group shrink-0">
                      <Link
                        to="/waitlist"
                        className="flex items-center gap-1.5 whitespace-nowrap px-3 2xl:px-4 py-2 bg-black text-white hover:bg-gray-800 rounded-lg transition text-sm font-medium"
                      >
                        {t('nav.africaNowOpen')}
                        <ChevronDown size={14} className="transition group-hover:rotate-180" />
                      </Link>
                      <div className="absolute right-0 top-full pt-2 hidden group-hover:block group-focus-within:block">
                        <div className="w-64 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl shadow-lg py-2">
                          {/*
                            * One array, two renderers. AFRICA_MENU in
                            * src/lib/navigation.ts is the source of truth for
                            * both this dropdown and the mobile menu below.
                            * The two were once written separately and drifted:
                            * Instagram and "Add your business" existed only on
                            * the pointer, so a phone could reach neither.
                            */}
                          {AFRICA_MENU.map((item) => {
                            const Icon = item.icon;
                            return (
                              <div key={item.to}>
                                {item.dividerBefore && (
                                  <div className="my-2 border-t border-gray-100 dark:border-gray-700" />
                                )}
                                <Link to={item.to} className="flex items-start gap-3 px-4 py-2.5 hover:bg-gray-50 dark:hover:bg-gray-700">
                                  <Icon size={18} className={`${AFRICA_TONE_CLASS[item.tone]} mt-0.5 flex-shrink-0`} />
                                  <span>
                                    <span className="block text-sm font-medium text-gray-900 dark:text-white">{t(item.labelKey)}</span>
                                    {item.descKey && (
                                      <span className="block text-xs text-gray-500 dark:text-gray-400">{t(item.descKey)}</span>
                                    )}
                                  </span>
                                </Link>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                    {canSwitch && <AudienceSwitch audience={audience} onChange={setAudience} />}
                    {user ? (
                      <>
                        <Link
                          to={isBusinessView ? '/dashboard' : '/profile'}
                          data-tour="account"
                          className="flex items-center gap-2 whitespace-nowrap px-3 2xl:px-4 py-2 text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition text-sm font-medium"
                          aria-label={isBusinessView ? t('nav.dashboard') : 'My NowOpen'}
                          title={isBusinessView ? t('nav.dashboard') : 'My NowOpen'}
                        >
                          <User size={18} />
                          <span className="hidden 2xl:inline">{isBusinessView ? t('nav.dashboard') : 'My NowOpen'}</span>
                        </Link>
                        {isAdmin && (
                          <Link
                            to="/admin-creator"
                            className="flex items-center gap-2 whitespace-nowrap px-3 2xl:px-4 py-2 text-purple-700 dark:text-purple-300 hover:bg-purple-50 dark:hover:bg-purple-900/30 rounded-lg transition text-sm font-medium"
                            aria-label={t('nav.adminCreator')}
                            title={t('nav.adminCreator')}
                          >
                            <Sparkles size={18} />
                            <span className="hidden 2xl:inline">{t('nav.adminCreator')}</span>
                          </Link>
                        )}
                        {/* Quiet on purpose. It was a red filled button, which
                            made leaving the loudest control in the bar. And at
                            1280px the signed-in bar measured 1561px wide (2026-12-07):
                            the Dashboard, Admin Creator and Sign Out labels all
                            switched on at xl, pushing language, currency,
                            credits and the theme toggle off-screen. Labels now
                            appear at 2xl; below that each control is an icon
                            with an aria-label and a title. */}
                        <button
                          onClick={handleSignOut}
                          className="flex items-center gap-2 whitespace-nowrap px-3 py-2 min-h-[40px] text-gray-600 dark:text-gray-300 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg transition text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
                          disabled={isLoading}
                          aria-label={t('nav.signOut')}
                          title={t('nav.signOut')}
                        >
                          {isLoading ? (
                            <Loader2 size={18} className="animate-spin" />
                          ) : (
                            <LogOut size={18} />
                          )}
                          <span className="hidden 2xl:inline">{t('nav.signOut')}</span>
                        </button>
                      </>
                    ) : (
                      <button
                        data-tour="account"
                        onClick={() => setShowAuthModal(true)}
                        className="flex items-center gap-2 whitespace-nowrap px-4 py-2 bg-black text-white hover:bg-gray-800 rounded-lg transition text-sm font-medium"
                      >
                        <LogIn size={18} />
                        {t('nav.signIn')}
                      </button>
                    )}
                  </div>

                  <div className="hidden xl:block h-6 w-px bg-gray-200 dark:bg-gray-700" aria-hidden="true" />

                  <div className="flex items-center gap-1">
                    <LanguageSelector compact className="hidden sm:inline-flex" />
                    <CurrencySelector compact className="hidden sm:inline-flex" />
                    {/* Signed-in only: NOC balance, low-balance flag, top-up. */}
                    <CreditBalanceChip className="ml-1" />
                    <ThemeToggle />
                    <button
                      onClick={() => setIsOpen(!isOpen)}
                      data-tour="menu"
                      /* 44x44 minimum. Measured at 35x35 on production — the
                         single most-tapped control on mobile, under both the
                         Apple and Android guideline and uncomfortable for a
                         thumb. -mr-1.5 keeps the icon optically where it was
                         so the header spacing does not shift. */
                      className="xl:hidden inline-flex items-center justify-center min-w-[44px] min-h-[44px] -mr-1.5 rounded-lg"
                      aria-label={isOpen ? t('nav.closeMenu') : t('nav.openMenu')}
                      aria-expanded={isOpen}
                      aria-controls="mobile-menu"
                    >
                      {isOpen ? <X size={24} aria-hidden="true" /> : <Menu size={24} aria-hidden="true" />}
                    </button>
                  </div>
                </div>
              </div>

              {isOpen && (
                <div id="mobile-menu" className="xl:hidden pb-4 space-y-2">
                  <div className="px-4 py-2 sm:hidden flex items-center gap-4">
                    <LanguageSelector />
                    <CurrencySelector />
                  </div>
                  {/* Primary lineup, same as the desktop bar. */}
                  {PRIMARY_NAV.map((item) => {
                    const Icon = item.icon;
                    const active = isNavItemActive(item, location.pathname, location.search);
                    const accent = NAV_ACCENT_CLASS[item.accent ?? 'blue'];
                    return (
                      <Link
                        key={item.to}
                        to={item.to}
                        onClick={closeMenu}
                        aria-current={active ? 'page' : undefined}
                        className={`flex items-center gap-2.5 px-4 py-2 min-h-[44px] rounded text-sm ${
                          active
                            ? `${accent.active} bg-gray-100 dark:bg-gray-700`
                            : `${accent.idle} hover:bg-gray-100 dark:hover:bg-gray-700`
                        }`}
                      >
                        <Icon size={16} /> {item.label}
                      </Link>
                    );
                  })}

                  {/* Then one audience menu — the people surfaces or the
                      business ones, never interleaved. */}
                  <p className="px-4 pt-2 pb-1 text-[11px] font-semibold uppercase tracking-wide text-gray-400">
                    {menuLabel(audience)}
                  </p>
                  {menuItems.map((item) => {
                    if (item.authOnly && !user) return null;
                    const Icon = item.icon;
                    return (
                      <Link
                        key={item.to}
                        to={item.to}
                        onClick={closeMenu}
                        className="flex items-center gap-2.5 px-4 py-2 min-h-[44px] text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 rounded text-sm"
                      >
                        <Icon size={16} /> {item.label}
                      </Link>
                    );
                  })}

                  {canSwitch && (
                    <button
                      type="button"
                      onClick={() => { setAudience(isBusinessView ? 'people' : 'business'); closeMenu(); }}
                      className="w-full text-left flex items-center gap-2.5 px-4 py-2 min-h-[44px] mt-1 text-blue-600 dark:text-blue-400 font-medium hover:bg-blue-50 dark:hover:bg-blue-900/30 rounded text-sm"
                    >
                      <Store size={16} /> {isBusinessView ? 'Browse as a customer' : 'Manage my business'}
                    </button>
                  )}

                  <>
                      <p className="px-4 pt-2 pb-1 text-[11px] font-semibold uppercase tracking-wide text-gray-400">{t('nav.africaNowOpen')}</p>
                      {/*
                        The same AFRICA_MENU the desktop dropdown renders, so
                        nothing can be pointer-only: an invitation missing here
                        is an invitation a phone cannot accept. Only /install
                        below is mobile-specific — it stays a phone concern.
                      */}
                      {AFRICA_MENU.map((item) => {
                        const Icon = item.icon;
                        return (
                          <div key={item.to}>
                            {item.dividerBefore && (
                              <div className="my-2 border-t border-gray-100 dark:border-gray-700" />
                            )}
                            <Link
                              to={item.to}
                              onClick={closeMenu}
                              className="flex items-center gap-2.5 px-4 py-2 min-h-[44px] text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 rounded text-sm"
                            >
                              <Icon size={16} className={AFRICA_TONE_CLASS[item.tone]} />
                              {t(item.mobileLabelKey ?? item.labelKey)}
                            </Link>
                          </div>
                        );
                      })}
                      {/*
                        The app, in the menu rather than only in the footer.

                        It was one link among twenty-six at the very bottom of
                        the page — present, and not findable. This is where
                        somebody goes when they are looking for something.
                      */}
                      <Link to="/install" onClick={closeMenu} className="flex items-center gap-2.5 px-4 py-2 min-h-[44px] text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 rounded text-sm">
                        <Download size={16} /> {t('footer.install')}
                      </Link>
                  </>
                  {/* Your account: managing things, kept apart from the public
                      links above (premium audit B6). */}
                  <div className="mt-2 border-t border-gray-100 dark:border-gray-700" />
                  <p className="px-4 pt-2 pb-1 text-[11px] font-semibold uppercase tracking-wide text-gray-400">
                    Your account
                  </p>
                  {user ? (
                    <>
                      <Link to="/dashboard" onClick={closeMenu} className="flex items-center px-4 py-2 min-h-[44px] text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 rounded text-sm">
                        {t('nav.dashboard')}
                      </Link>
                      {isAdmin && (
                        <Link to="/admin-creator" onClick={closeMenu} className="flex items-center px-4 py-2 min-h-[44px] text-purple-600 dark:text-purple-400 font-medium hover:bg-purple-50 dark:hover:bg-purple-900/30 rounded text-sm">
                          {t('nav.adminCreator')}
                        </Link>
                      )}
                      <button
                        onClick={handleSignOut}
                        className="w-full text-left flex items-center px-4 py-2 min-h-[44px] text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/30 rounded text-sm"
                        disabled={isLoading}
                      >
                        {isLoading ? (
                          <Loader2 size={18} className="animate-spin" />
                        ) : (
                          t('nav.signOut')
                        )}
                      </button>
                    </>
                  ) : (
                    <button
                      onClick={() => { setShowAuthModal(true); closeMenu(); }}
                      className="w-full text-left flex items-center px-4 py-2 min-h-[44px] text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-900/30 rounded text-sm">
                      {t('nav.signIn')}
                    </button>
                  )}
                </div>
              )}
            </div>
          </nav>

          {showAuthModal && <AuthModal onClose={() => setShowAuthModal(false)} />}
        </>
      );
    }
