import React, { useEffect, useId, useRef, useState } from 'react';
import { Menu, X } from 'lucide-react';

interface MenuProps {
  children: React.ReactNode;
  email?: string | null;
  isAdmin?: boolean;
}

export default function SiteMenu({ children, email, isAdmin }: MenuProps) {
  const [open, setOpen] = useState(false);
  const wrapper = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLElement>(null);
  const panelId = useId();
  useEffect(() => {
    if (!open) return;
    panel.current?.querySelector<HTMLElement>('a[href], button:not([disabled])')?.focus();
    function closeOutside(event: PointerEvent) {
      if (event.target instanceof Node && !wrapper.current?.contains(event.target)) setOpen(false);
    }
    function closeEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        setOpen(false);
        trigger.current?.focus();
      }
    }
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', closeEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('keydown', closeEscape);
    };
  }, [open]);

  return <div className="studio-site-menu" ref={wrapper}>
    <button ref={trigger} className="studio-header-action" type="button" aria-label="Menu" aria-expanded={open}
      aria-controls={open ? panelId : undefined} onClick={() => setOpen(value => !value)}>
      {open ? <X size={21} aria-hidden="true" /> : <Menu size={21} aria-hidden="true" />}
    </button>
    {open && <nav ref={panel} className="studio-site-menu-panel" id={panelId} aria-label="SpeechOS-menu" onClick={event => {
      const action = event.target instanceof Element && event.target.closest('button,a');
      if (!action || action.hasAttribute('data-menu-keep-open')) return;
      setOpen(false);
      if (document.activeElement && panel.current?.contains(document.activeElement)) trigger.current?.focus();
    }}>
      {email && <div className="studio-site-menu-account">
        <strong>{email}</strong>
        <span>{isAdmin ? 'Beheerder · geen SpeechOS-limiet' : 'Ingelogd'}</span>
      </div>}
      {children}
    </nav>}
  </div>;
}
