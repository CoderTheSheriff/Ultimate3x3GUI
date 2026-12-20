import React from 'react';

export function IconX({ className = '', strokeWidth = 3.2 }) {
  return (
    <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
      <line x1="7" y1="7" x2="25" y2="25" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" />
      <line x1="25" y1="7" x2="7" y2="25" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" />
    </svg>
  );
}

export function IconO({ className = '', strokeWidth = 3.2 }) {
  return (
    <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
      <circle cx="16" cy="16" r="9.5" stroke="currentColor" strokeWidth={strokeWidth} />
    </svg>
  );
}

export function IconDraw({ className = '' }) {
  return (
    <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
      <line x1="7" y1="12.5" x2="25" y2="12.5" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
      <line x1="7" y1="19.5" x2="25" y2="19.5" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

export function IconLogo({ className = '' }) {
  return (
    <svg viewBox="0 0 28 28" fill="none" className={className} aria-hidden="true">
      <rect x="2" y="2" width="24" height="24" rx="6" fill="var(--x-soft)" stroke="var(--x-color)" strokeWidth="1.8" />
      <line x1="10" y1="4.5" x2="10" y2="23.5" stroke="var(--x-border)" strokeWidth="1.4" />
      <line x1="18" y1="4.5" x2="18" y2="23.5" stroke="var(--x-border)" strokeWidth="1.4" />
      <line x1="4.5" y1="10" x2="23.5" y2="10" stroke="var(--x-border)" strokeWidth="1.4" />
      <line x1="4.5" y1="18" x2="23.5" y2="18" stroke="var(--x-border)" strokeWidth="1.4" />
      <line x1="12" y1="12" x2="16" y2="16" stroke="var(--x-color)" strokeWidth="2" strokeLinecap="round" />
      <line x1="16" y1="12" x2="12" y2="16" stroke="var(--x-color)" strokeWidth="2" strokeLinecap="round" />
      <circle cx="21" cy="7" r="2" stroke="var(--o-color)" strokeWidth="1.8" />
    </svg>
  );
}

export function IconUpload({ className = '' }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
      <path d="M10 13V4M10 4L6.5 7.5M10 4L13.5 7.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M3.5 13.5V15C3.5 15.828 4.172 16.5 5 16.5H15C15.828 16.5 16.5 15.828 16.5 15V13.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export function IconPlay({ className = '' }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
      <path d="M6 4.5L15.5 10L6 15.5V4.5Z" fill="currentColor" />
    </svg>
  );
}

export function IconStop({ className = '' }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
      <rect x="5" y="5" width="10" height="10" rx="2" fill="currentColor" />
    </svg>
  );
}

export function IconUndo({ className = '' }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
      <path d="M5 8H12.5C14.709 8 16.5 9.791 16.5 12C16.5 14.209 14.709 16 12.5 16H9" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M8 5L4.5 8L8 11" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function IconPlus({ className = '' }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
      <path d="M10 4.5V15.5M4.5 10H15.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export function IconCopy({ className = '' }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
      <rect x="7" y="7" width="9" height="9" rx="1.8" stroke="currentColor" strokeWidth="1.6" />
      <path d="M13 7V5.5C13 4.672 12.328 4 11.5 4H5.5C4.672 4 4 4.672 4 5.5V11.5C4 12.328 4.672 13 5.5 13H7" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}

export function IconFlag({ className = '' }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
      <path d="M5 3.5V16.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M5 4.5H14.5L12.5 8L14.5 11.5H5" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
    </svg>
  );
}

export function IconHandshake({ className = '' }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
      <path d="M3.5 10.5L7 7L10 9.5L13.5 6.5L16.5 9.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M6.5 12.5L9.5 15L13.5 12" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function IconFolder({ className = '' }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
      <path d="M3 6.5C3 5.672 3.672 5 4.5 5H8L9.5 6.8H15.5C16.328 6.8 17 7.472 17 8.3V14.5C17 15.328 16.328 16 15.5 16H4.5C3.672 16 3 15.328 3 14.5V6.5Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
    </svg>
  );
}

export function IconRefresh({ className = '' }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
      <path d="M15.5 10A5.5 5.5 0 1 1 13.8 6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M14.5 3.5V6.5H11.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function IconChevronLeft({ className = '' }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
      <path d="M12.5 5L7.5 10L12.5 15" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function IconChevronRight({ className = '' }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
      <path d="M7.5 5L12.5 10L7.5 15" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function IconChevronsLeft({ className = '' }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
      <path d="M10.5 5.5L6 10L10.5 14.5M14.5 5.5L10 10L14.5 14.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function IconChevronsRight({ className = '' }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
      <path d="M5.5 5.5L10 10L5.5 14.5M9.5 5.5L14 10L9.5 14.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function IconChevronDown({ className = '' }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
      <path d="M5.5 7.5L10 12L14.5 7.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function IconSun({ className = '' }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
      <circle cx="10" cy="10" r="3.5" stroke="currentColor" strokeWidth="1.7" />
      <path d="M10 2.5V4.2M10 15.8V17.5M2.5 10H4.2M15.8 10H17.5M4.7 4.7L5.9 5.9M14.1 14.1L15.3 15.3M15.3 4.7L14.1 5.9M5.9 14.1L4.7 15.3" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

export function IconMoon({ className = '' }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
      <path d="M15.8 12.6A6.4 6.4 0 0 1 7.4 4.2A6.5 6.5 0 1 0 15.8 12.6Z" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
