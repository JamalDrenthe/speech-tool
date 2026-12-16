import React from 'react';
import { Moon, Sun } from 'lucide-react';
import { motion, useScroll, useSpring } from 'framer-motion';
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
          <SiteMenu email={accountEmail} isAdmin={Boolean(onManageRequests)}>
            <button type="button" onClick={onToggleTheme} data-menu-keep-open>
              {theme === 'dark' ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
              {theme === 'dark' ? 'Licht thema' : 'Donker thema'}
            </button>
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
