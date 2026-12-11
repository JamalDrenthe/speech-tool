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
  onWorkspace?: () => void;
  onProfile?: () => void;
  onHelp?: () => void;
}

const Header: React.FC<HeaderProps> = ({ theme, onToggleTheme, accountEmail, onLogout, onManageRequests, onWorkspace, onProfile, onHelp }) => {
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, {
    stiffness: 280,
    damping: 32,
    restDelta: 0.001,
  });

  return (
    <header
      className="studio-header"
      style={{ backgroundColor: 'var(--header-bg)' }}
    >
      <div className="studio-header-inner">
        <motion.a
          href="#top"
          onClick={onWorkspace ? e => { e.preventDefault(); onWorkspace(); } : undefined}
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.98 }}
          transition={SPRING_SNAPPY}
          className="studio-header-brand"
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

        <div className="studio-header-controls">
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
            {onWorkspace && <button type="button" onClick={onWorkspace}>Werkruimte</button>}
            {onProfile && <button type="button" onClick={onProfile}>Profiel</button>}
            {onHelp && <button type="button" onClick={onHelp}>Hulp</button>}
            <a href="/prijzen/">Prijzen</a>
            {onManageRequests && <button type="button" onClick={onManageRequests}>Aanvragen beheren</button>}
            <button type="button" onClick={onLogout}>Uitloggen</button>
          </SiteMenu>
        </div>
      </div>

      {/* Scroll progress indicator */}
      <motion.div
        aria-hidden="true"
        className="studio-header-progress"
        style={{ scaleX }}
      />
    </header>
  );
};

export default Header;
