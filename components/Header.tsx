import React from 'react';
import { Moon, Sun } from 'lucide-react';
import { motion, AnimatePresence, useScroll, useSpring } from 'framer-motion';
import SiteMenu from './SiteMenu';
import { SPRING_SNAPPY } from '../utils/motionPresets';

interface HeaderProps {
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  accountEmail: string | null;
  onLogout: () => void;
  onManageRequests?: () => void;
}

const Header: React.FC<HeaderProps> = ({ theme, onToggleTheme, accountEmail, onLogout, onManageRequests }) => {
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, {
    stiffness: 280,
    damping: 32,
    restDelta: 0.001,
  });

  return (
    <header
      className="sticky top-0 z-40 border-b border-[var(--border-subtle)] backdrop-blur-md"
      style={{ backgroundColor: 'var(--header-bg)' }}
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-3">
        <motion.a
          href="#top"
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.98 }}
          transition={SPRING_SNAPPY}
          className="flex items-center gap-2.5 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] rounded-md"
        >
          <img
            src="/speech-brand-dark.png"
            alt=""
            className="brand-logo-dark h-6 w-auto object-contain"
          />
          <img
            src="/speech-brand-light.png"
            alt=""
            className="brand-logo-light h-6 w-auto object-contain"
          />
          <span className="font-display text-base font-semibold tracking-tight text-[var(--text-primary)]">
            SpeechOS
          </span>
        </motion.a>

        <div className="flex items-center gap-2 shrink-0">
          <motion.button
            type="button"
            onClick={onToggleTheme}
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.95 }}
            transition={SPRING_SNAPPY}
            aria-label={theme === 'dark' ? 'Licht thema' : 'Donker thema'}
            title={theme === 'dark' ? 'Licht thema' : 'Donker thema'}
            className="studio-header-action"
          >
            <AnimatePresence mode="wait" initial={false}>
              {theme === 'dark' ? (
                <motion.span
                  key="sun"
                  initial={{ rotate: -25, opacity: 0, scale: 0.8 }}
                  animate={{ rotate: 0, opacity: 1, scale: 1 }}
                  exit={{ rotate: 25, opacity: 0, scale: 0.8 }}
                  transition={{ duration: 0.16 }}
                  className="inline-flex items-center gap-1.5"
                >
                  <Sun className="w-4 h-4 text-[var(--text-muted)]" />

                </motion.span>
              ) : (
                <motion.span
                  key="moon"
                  initial={{ rotate: 25, opacity: 0, scale: 0.8 }}
                  animate={{ rotate: 0, opacity: 1, scale: 1 }}
                  exit={{ rotate: -25, opacity: 0, scale: 0.8 }}
                  transition={{ duration: 0.16 }}
                  className="inline-flex items-center gap-1.5"
                >
                  <Moon className="w-4 h-4 text-[var(--text-muted)]" />

                </motion.span>
              )}
            </AnimatePresence>
          </motion.button>
          <SiteMenu email={accountEmail} isAdmin={Boolean(onManageRequests)}>
            <a href="/prijzen/">Prijzen</a>
            {onManageRequests && <button type="button" onClick={onManageRequests}>Aanvragen beheren</button>}
            <button type="button" onClick={onLogout}>Uitloggen</button>
          </SiteMenu>
        </div>
      </div>

      {/* Scroll progress indicator */}
      <motion.div
        aria-hidden="true"
        className="absolute bottom-0 left-0 right-0 h-[2px] bg-gradient-to-r from-[var(--accent)] via-[var(--accent-hover)] to-[var(--emerald)] origin-left pointer-events-none"
        style={{ scaleX }}
      />
    </header>
  );
};

export default Header;
