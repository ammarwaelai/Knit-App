// Bespoke Sumi-e Ink Wash & Crimson Calligraphy SVG Icon Library for NexusHub
// Every icon across the entire PC & Mobile UI follows one cohesive hand-inked aesthetic:
// charcoal brush strokes (`currentColor`), subtle vermilion wash (`.ico-wash`), and selective crimson seals (`.ico-crimson-fill` / `.ico-crimson-stroke`).

export const SUMI_ICON_PATHS = {
  // Navigation & Brand
  torii: `<circle cx="12" cy="14.5" r="4.6" class="ico-wash"/><path d="M2.4 6.2Q12 8.8 21.6 6.2" stroke-width="2.4" class="ico-crimson-stroke"/><path d="M4.6 10.6h14.8" stroke-width="1.9"/><path d="M7.6 7.5L6.8 21M16.4 7.5L17.2 21" stroke-width="2"/><path d="M12 7.6v3" stroke-width="2.2" class="ico-crimson-stroke"/>`,
  monitor: `<circle cx="15.8" cy="9" r="2.2" class="ico-crimson-fill"/><path d="M3 6.4c0-1.2 1-2.1 2.2-2.1h13.6c1.2 0 2.2.9 2.2 2.1v8.8c0 1.2-1 2.1-2.2 2.1H5.2c-1.2 0-2.2-.9-2.2-2.1z" stroke-width="1.9"/><path d="M4.2 15Q8.5 11 12.6 13.8T19.8 13.4" stroke-width="1.5" opacity=".78"/><path d="M8.2 20.8Q12 19.6 15.8 20.8M12 17.3v2.8" stroke-width="2"/>`,
  phone: `<circle cx="12" cy="11.2" r="4.2" class="ico-wash"/><rect x="6.2" y="2.2" width="11.6" height="19.6" rx="3" stroke-width="1.9"/><path d="M9.8 5.2h4.4" stroke-width="1.6"/><path d="M8.6 14.2L15.4 8.6" stroke-width="1.8" class="ico-crimson-stroke"/><circle cx="12" cy="18.2" r="1.45" class="ico-crimson-fill"/>`,
  aperture: `<circle cx="12" cy="12" r="4.6" class="ico-wash"/><path d="M18.6 7.8A7.6 7.6 0 1 0 19.4 13.8" stroke-width="2.1"/><circle cx="12" cy="12" r="2.1" class="ico-crimson-fill"/><path d="M18.8 4.6l2.4-1.4M17.8 6.8l3.2-.8" stroke-width="1.7" class="ico-crimson-stroke"/>`,
  sakura: `<circle cx="12" cy="12" r="5" class="ico-wash"/><path d="M12 2.2C13 7.8 16.2 11 21.8 12C16.2 13 13 16.2 12 21.8C11 16.2 7.8 13 2.2 12C7.8 11 11 7.8 12 2.2z" stroke-width="1.85"/><circle cx="12" cy="12" r="2.1" class="ico-crimson-fill"/>`,
  kamon: `<circle cx="12" cy="12" r="6.6" stroke-width="1.8" stroke-dasharray="5.2 2.4"/><path d="M12 2.2v2.6M12 19.2v2.6M2.2 12h2.6M19.2 12h2.6M5 5l1.9 1.9M17.1 17.1L19 19M19 5l-1.9 1.9M6.9 17.1L5 19" stroke-width="2"/><circle cx="12" cy="12" r="3" class="ico-crimson-fill"/>`,
  hanko: `<rect x="4" y="4" width="16" height="16" rx="3" stroke-width="1.9" class="ico-crimson-stroke"/><path d="M8.2 8.5h7.6M12 8.5v7M8.5 15.5h7" stroke-width="1.9"/><circle cx="12" cy="12" r="4.5" class="ico-wash"/>`,

  // Performance & Eco
  bolt: `<circle cx="12" cy="12" r="5" class="ico-wash"/><path d="M13.6 2.2L4.4 13.2h6.8L10.4 21.8l9.2-11h-6.8z" stroke-width="1.9"/><path d="M13.6 2.2L10.4 21.8" stroke-width="1.3" class="ico-crimson-stroke" opacity=".75"/>`,
  leaf: `<circle cx="12" cy="13" r="4.6" class="ico-wash"/><path d="M19.8 4.2C13 4.2 6.8 7.5 5.2 14.8c-.4 1.8.4 3.4 2 3.8 7.2 1.6 12.6-4.6 12.6-14.4z" stroke-width="1.9"/><path d="M4.2 19.8Q10.5 14 16.5 8" stroke-width="1.8" class="ico-crimson-stroke"/>`,

  // Audio & Media
  globe: `<circle cx="12" cy="12" r="8.4" stroke-width="1.85"/><path d="M3.8 12h16.4M12 3.6Q16.2 12 12 20.4M12 3.6Q7.8 12 12 20.4" stroke-width="1.5"/><circle cx="12" cy="12" r="2.2" class="ico-crimson-fill"/>`,
  spotify: `<circle cx="12" cy="12" r="8.5" stroke-width="1.85"/><path d="M7.4 9.6Q12 8.1 16.8 10.2" stroke-width="2" class="ico-spotify-stroke"/><path d="M8.3 12.8Q12 11.7 15.8 13.4" stroke-width="1.8" class="ico-spotify-stroke"/><path d="M9.4 15.8Q12 15.1 14.8 16.3" stroke-width="1.6"/>`,
  speaker: `<path d="M11 5.5L6.2 9.2H2.8v5.6h3.4L11 18.5z" stroke-width="1.9"/><path d="M15.2 8.8Q17.6 12 15.2 15.2" stroke-width="2" class="ico-crimson-stroke"/><path d="M18.4 6Q22 12 18.4 18" stroke-width="1.7" opacity=".78"/>`,
  speakerLow: `<path d="M11.5 5.5L6.7 9.2H3.3v5.6h3.4l4.8 3.7z" stroke-width="1.9"/><path d="M15.8 9.2Q18 12 15.8 14.8" stroke-width="2" class="ico-crimson-stroke"/>`,
  speakerMute: `<path d="M11 5.5L6.2 9.2H2.8v5.6h3.4L11 18.5z" stroke-width="1.9"/><path d="M15.5 9.2l5.6 5.6M21.1 9.2l-5.6 5.6" stroke-width="2.2" class="ico-crimson-stroke"/>`,

  // Discord & Voice
  mic: `<circle cx="12" cy="8.5" r="4.6" class="ico-wash"/><rect x="9" y="2.8" width="6" height="10.4" rx="3" stroke-width="1.9"/><path d="M5.8 10.6a6.2 6.2 0 0 0 12.4 0M12 16.8v4.2M8.6 21.2h6.8" stroke-width="1.9"/><path d="M10.5 6.8h3" stroke-width="1.6" class="ico-crimson-stroke"/>`,
  micOff: `<rect x="9" y="2.8" width="6" height="10.4" rx="3" stroke-width="1.8" opacity=".7"/><path d="M5.8 10.6a6.2 6.2 0 0 0 12.4 0M12 16.8v4.2" stroke-width="1.8" opacity=".7"/><path d="M3.2 20.8L20.8 3.2" stroke-width="2.4" class="ico-crimson-stroke"/>`,
  headphones: `<circle cx="12" cy="12.5" r="5.2" class="ico-wash"/><path d="M3.6 16.5v-4.2a8.4 8.4 0 0 1 16.8 0v4.2" stroke-width="2"/><path d="M20.4 16a2 2 0 0 1-2 2h-1.2v-5.2h1.2a2 2 0 0 1 2 2zM3.6 16a2 2 0 0 0 2 2h1.2v-5.2H5.6a2 2 0 0 0-2 2z" stroke-width="1.8"/><path d="M7.6 7.4Q12 5.4 16.4 7.4" stroke-width="1.7" class="ico-crimson-stroke"/>`,
  deafenOff: `<path d="M3.6 16.5v-4.2a8.4 8.4 0 0 1 16.8 0v4.2" stroke-width="1.8" opacity=".72"/><path d="M20.4 16a2 2 0 0 1-2 2h-1.2v-5.2h1.2a2 2 0 0 1 2 2zM3.6 16a2 2 0 0 0 2 2h1.2v-5.2H5.6a2 2 0 0 0-2 2z" stroke-width="1.7" opacity=".72"/><path d="M3.2 20.8L20.8 3.2" stroke-width="2.4" class="ico-crimson-stroke"/>`,

  // Playback & Transport
  play: `<path d="M7 4.6L19.6 12L7 19.4z" stroke-width="1.9" fill="currentColor" fill-opacity=".22"/><path d="M7 4.6v14.8" stroke-width="2.3" class="ico-crimson-stroke"/>`,
  stop: `<rect x="5.2" y="5.2" width="13.6" height="13.6" rx="2.6" stroke-width="2" class="ico-crimson-stroke" fill="currentColor" fill-opacity=".18"/><circle cx="12" cy="12" r="2.2" class="ico-crimson-fill"/>`,
  back: `<path d="M15.8 4.8L8.2 12l7.6 7.2" stroke-width="2.3"/><path d="M8.2 12h4.2" stroke-width="2" class="ico-crimson-stroke"/>`,
  home: `<circle cx="12" cy="12" r="7.2" stroke-width="2"/><circle cx="12" cy="12" r="2.5" class="ico-crimson-fill"/>`,
  recents: `<rect x="5.2" y="5.2" width="13.6" height="13.6" rx="2.8" stroke-width="2"/><path d="M9.5 12h5" stroke-width="2" class="ico-crimson-stroke"/>`,
  power: `<path d="M7.2 6.6A7.6 7.6 0 1 0 16.8 6.6" stroke-width="2.1"/><path d="M12 2.8v8.4" stroke-width="2.4" class="ico-crimson-stroke"/>`,

  // Touch, Drag, Pointer, Keyboard, Fullscreen HUD
  touch: `<circle cx="11.2" cy="6.2" r="3.4" class="ico-wash"/><path d="M11.2 11.4V5.2a1.6 1.6 0 0 1 3.2 0v5.4l3.3 1.4a2.4 2.4 0 0 1 1.4 2.5l-.6 4.4a3 3 0 0 1-3 2.6H9.6a3 3 0 0 1-2.6-1.5l-2.6-4.5a1.5 1.5 0 0 1 2.2-1.9l2.4 1.6" stroke-width="1.85"/><circle cx="12.8" cy="5.2" r="1.4" class="ico-crimson-fill"/>`,
  drag: `<circle cx="12" cy="12" r="4.8" class="ico-wash"/><path d="M7.2 12.6V6.2a1.3 1.3 0 0 1 2.6 0v4.8M9.8 10.6V4.4a1.3 1.3 0 0 1 2.6 0v6.2M12.4 10.8V5.2a1.3 1.3 0 0 1 2.6 0v5.8M15 11.6V7.4a1.3 1.3 0 0 1 2.6 0v7.1a6.2 6.2 0 0 1-6.2 6.2H10a5.2 5.2 0 0 1-4.6-2.8l-1.9-3.8a1.4 1.4 0 0 1 2.2-1.6l1.5 1.3" stroke-width="1.75"/><circle cx="12" cy="16.2" r="1.6" class="ico-crimson-fill"/>`,
  trackpad: `<rect x="3.4" y="4.2" width="17.2" height="15.6" rx="2.8" stroke-width="1.9"/><path d="M3.6 15h16.8M12 15v4.6" stroke-width="1.6"/><circle cx="12" cy="9.6" r="2" class="ico-crimson-fill"/>`,
  rclick: `<rect x="6.5" y="2.8" width="11" height="18.4" rx="5.5" stroke-width="1.9"/><path d="M12 2.8v7.6M6.6 10.4h10.8" stroke-width="1.7"/><path d="M12.8 4.2a4.2 4.2 0 0 1 3.4 4.2v1.2h-3.4z" class="ico-crimson-fill"/>`,
  keyboard: `<rect x="2.6" y="5.4" width="18.8" height="13.2" rx="2.6" stroke-width="1.9"/><path d="M6.2 9.4h1.6M10 9.4h1.6M13.8 9.4h1.6M17.2 9.4h1.2M6.2 12.6h1.6M10 12.6h1.6M13.8 12.6h1.6M7.6 15.8h8.8" stroke-width="1.9"/><rect x="16.8" y="11.8" width="2.2" height="2.2" rx=".5" class="ico-crimson-fill"/>`,
  fill: `<path d="M4.2 10.2V4.2h6M19.8 13.8v6h-6M4.8 4.8l5.8 5.8M19.2 19.2l-5.8-5.8" stroke-width="2"/><circle cx="12" cy="12" r="1.7" class="ico-crimson-fill"/>`,
  fit: `<rect x="5" y="6.2" width="14" height="11.6" rx="2.2" stroke-width="1.9"/><path d="M9 12h6M12 9v6" stroke-width="1.8" class="ico-crimson-stroke"/>`,
  fullscreen: `<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" stroke-width="2.1"/><circle cx="12" cy="12" r="1.7" class="ico-crimson-fill"/>`,
  float: `<rect x="3" y="4" width="14" height="11" rx="2" stroke-width="1.9"/><rect x="10.8" y="10" width="10.2" height="9" rx="2" stroke-width="2" class="ico-crimson-stroke" fill="currentColor" fill-opacity=".14"/>`,
  viewfinder: `<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" stroke-width="2"/><circle cx="12" cy="13" r="4" stroke-width="2"/>`,
  close: `<path d="M5.6 5.6L18.4 18.4" stroke-width="2.3"/><path d="M18.4 5.6L5.6 18.4" stroke-width="2.3" class="ico-crimson-stroke"/>`,
  hudToggle: `<circle cx="12" cy="12" r="8.5" class="ico-wash"/><path d="M6.2 8.2h11.6M6.2 15.8h11.6" stroke-width="2.1"/><path d="M8.2 12h7.6" stroke-width="2.3" class="ico-crimson-stroke"/>`,
  chevronLeft: `<path d="M15 5.2L8.2 12l6.8 6.8" stroke-width="2.4"/><circle cx="15" cy="12" r="1.5" class="ico-crimson-fill"/>`,
  winKey: `<rect x="3.5" y="3.5" width="7.2" height="7.2" rx="1.2" stroke-width="1.8"/><rect x="13.3" y="3.5" width="7.2" height="7.2" rx="1.2" stroke-width="1.8"/><rect x="3.5" y="13.3" width="7.2" height="7.2" rx="1.2" stroke-width="1.8"/><rect x="13.6" y="13.6" width="6.6" height="6.6" rx="1.2" class="ico-crimson-fill"/>`,
  backspace: `<path d="M9 5.5h11a1.6 1.6 0 0 1 1.6 1.6v9.8a1.6 1.6 0 0 1-1.6 1.6H9L3.2 12z" stroke-width="1.9"/><path d="M12.2 9.4l5.2 5.2M17.4 9.4l-5.2 5.2" stroke-width="2" class="ico-crimson-stroke"/>`,
  enter: `<path d="M18.8 5.2v6.4a2.4 2.4 0 0 1-2.4 2.4H5.8" stroke-width="2"/><path d="M9.8 10L5.4 14l4.4 4" stroke-width="2.2" class="ico-crimson-stroke"/>`,
  clock: `<circle cx="12" cy="12" r="8.2" stroke-width="1.9"/><path d="M12 7.2V12l3.4 2.2" stroke-width="2" class="ico-crimson-stroke"/>`,
  scrollUpDown: `<path d="M12 4.2v15.6" stroke-width="2"/><path d="M8.4 7.8L12 4.2l3.6 3.6" stroke-width="2" class="ico-crimson-stroke"/><path d="M8.4 16.2L12 19.8l3.6-3.6" stroke-width="2"/>`,

  // Connectivity, Security & Camera
  wifi: `<path d="M3.2 9.4Q12 2.8 20.8 9.4" stroke-width="2"/><path d="M6.4 13.2Q12 8.8 17.6 13.2" stroke-width="2"/><path d="M9.4 16.8Q12 14.6 14.6 16.8" stroke-width="2"/><circle cx="12" cy="19.6" r="1.7" class="ico-crimson-fill"/>`,
  usb: `<path d="M12 3.2v17.6M12 3.2l-2.6 3h5.2zM12 15.2l-5-3.2V9.2M12 13.4l5-2.6V8.4" stroke-width="1.9"/><circle cx="7" cy="8.2" r="1.6" class="ico-crimson-fill"/><rect x="15.6" y="6.6" width="2.8" height="2.8" rx=".6" fill="currentColor"/>`,
  qr: `<rect x="3.5" y="3.5" width="6.5" height="6.5" rx="1.4" stroke-width="1.9"/><rect x="14" y="3.5" width="6.5" height="6.5" rx="1.4" stroke-width="1.9"/><rect x="3.5" y="14" width="6.5" height="6.5" rx="1.4" stroke-width="1.9"/><rect x="14.5" y="14.5" width="5.5" height="5.5" rx="1.2" class="ico-crimson-fill"/>`,
  refresh: `<path d="M19.4 8.2A7.8 7.8 0 0 0 5.6 7.4" stroke-width="2"/><path d="M4.6 15.8A7.8 7.8 0 0 0 18.4 16.6" stroke-width="2" class="ico-crimson-stroke"/><path d="M19.8 4.4v4h-4M4.2 19.6v-4h4" stroke-width="2"/>`,
  warn: `<path d="M12 3.4L21 19.6H3z" stroke-width="1.9"/><path d="M12 9.4v4.8" stroke-width="2.2" class="ico-crimson-stroke"/><circle cx="12" cy="16.8" r="1.2" class="ico-crimson-fill"/>`,
  check: `<circle cx="12" cy="12" r="8.2" class="ico-wash"/><path d="M5.4 12.6l4.4 4.4L18.8 7.4" stroke-width="2.4" class="ico-crimson-stroke"/>`,
  lock: `<rect x="4.5" y="10.8" width="15" height="10.2" rx="2.6" stroke-width="1.9"/><path d="M8 10.8V7.4a4 4 0 0 1 8 0v3.4" stroke-width="1.9"/><circle cx="12" cy="15.8" r="1.7" class="ico-crimson-fill"/>`,
  scroll: `<path d="M16 4.4h1.8a2 2 0 0 1 2 2v13.6a2 2 0 0 1-2 2H6.2a2 2 0 0 1-2-2V6.4a2 2 0 0 1 2-2H8" stroke-width="1.85"/><rect x="8.2" y="2.4" width="7.6" height="3.8" rx="1.2" stroke-width="1.8"/><path d="M8.5 11.5h7M8.5 15h4.5" stroke-width="1.7"/><rect x="14.5" y="14.5" width="3" height="3" rx=".6" class="ico-crimson-fill"/>`,
  flash: `<circle cx="12" cy="12" r="4.6" class="ico-wash"/><path d="M14.2 2.5L6.2 12.6h5.4L9.8 21.5l8-10.1h-5.4z" stroke-width="1.9"/><circle cx="12" cy="12" r="1.5" class="ico-crimson-fill"/>`,
  mirror: `<path d="M12 3v18" stroke-width="2" stroke-dasharray="2.4 2.4" class="ico-crimson-stroke"/><path d="M8.8 7.2L4.2 12l4.6 4.8zM15.2 7.2L19.8 12l-4.6 4.8z" stroke-width="1.8"/>`,
  rotate: `<path d="M19.2 12A7.2 7.2 0 1 1 15.6 5.8" stroke-width="2"/><path d="M15.8 2.6l.6 4.2-4.2-.4" stroke-width="2.1" class="ico-crimson-stroke"/>`,
  moon: `<circle cx="11" cy="13" r="4.8" class="ico-wash"/><path d="M20.2 13.4A8.6 8.6 0 1 1 10.6 3.8a6.6 6.6 0 0 0 9.6 9.6z" stroke-width="1.9"/><circle cx="17.8" cy="6.2" r="1.5" class="ico-crimson-fill"/>`,
  zoom: `<circle cx="10.8" cy="10.8" r="6.4" stroke-width="2"/><path d="M15.6 15.6L20.6 20.6" stroke-width="2.4" class="ico-crimson-stroke"/><path d="M8.4 10.8h4.8M10.8 8.4v4.8" stroke-width="1.7"/>`,
  vcam: `<rect x="2.8" y="6.2" width="13.2" height="11.6" rx="2.6" stroke-width="1.9"/><path d="M16 10l5.2-2.8v9.6L16 14z" stroke-width="1.9"/><circle cx="7.4" cy="10.2" r="1.6" class="ico-crimson-fill"/>`,
  directCam: `<circle cx="12" cy="12" r="4.8" class="ico-wash"/><path d="M12 3.2C16.2 4.8 18.8 8.4 19 14l-3.6 1.8L12 19.6l-3.4-3.8L5 14c.2-5.6 2.8-9.2 7-10.8z" stroke-width="1.85"/><circle cx="12" cy="10.4" r="2" class="ico-crimson-fill"/>`,
  popout: `<path d="M14 4.2h5.8V10M19.4 4.6L10.4 13.6" stroke-width="2.1" class="ico-crimson-stroke"/><path d="M17.2 14v4.4a1.8 1.8 0 0 1-1.8 1.8H5.8A1.8 1.8 0 0 1 4 18.4V8.6a1.8 1.8 0 0 1 1.8-1.8H10" stroke-width="1.9"/>`,
  liveDot: `<circle cx="12" cy="12" r="7.5" class="ico-wash"/><circle cx="12" cy="12" r="4.2" class="ico-crimson-fill"/>`,

  // Camera Color Grading (Sumi-e Studio Optics)
  sliders: `<path d="M4 6h16M4 12h16M4 18h16" stroke-width="1.8"/><circle cx="9" cy="6" r="2.3" class="ico-crimson-fill"/><circle cx="15.5" cy="12" r="2.3" fill="currentColor"/><circle cx="10.5" cy="18" r="2.3" class="ico-crimson-fill"/>`,
  brightness: `<circle cx="12" cy="12" r="4.4" stroke-width="1.9"/><circle cx="12" cy="12" r="2" class="ico-crimson-fill"/><path d="M12 2.4v2.4M12 19.2v2.4M2.4 12h2.4M19.2 12h2.4M5.2 5.2l1.7 1.7M17.1 17.1l1.7 1.7M18.8 5.2l-1.7 1.7M6.9 17.1l-1.7 1.7" stroke-width="1.9"/>`,
  contrast: `<circle cx="12" cy="12" r="8.2" stroke-width="1.9"/><path d="M12 3.8a8.2 8.2 0 0 1 0 16.4z" class="ico-crimson-fill"/>`,
  saturation: `<path d="M12 3C8 8.2 5.8 11.4 5.8 14.6a6.2 6.2 0 0 0 12.4 0C18.2 11.4 16 8.2 12 3z" stroke-width="1.9"/><path d="M12 8.5c-2.1 2.7-3.2 4.4-3.2 6.1a3.2 3.2 0 0 0 6.4 0c0-1.7-1.1-3.4-3.2-6.1z" class="ico-crimson-fill"/>`,
  vignette: `<rect x="3" y="4.5" width="18" height="15" rx="3" stroke-width="1.9"/><ellipse cx="12" cy="12" rx="5.6" ry="4.2" stroke-width="1.8" class="ico-crimson-stroke"/><circle cx="12" cy="12" r="4.8" class="ico-wash"/>`,

  // App Info & Social Platforms (Sumi-e styled)
  infoSeal: `<circle cx="12" cy="12" r="5" class="ico-wash"/><path d="M18.6 7.4A8.2 8.2 0 1 0 19.6 13.6" stroke-width="2"/><circle cx="12" cy="8.2" r="1.5" class="ico-crimson-fill"/><path d="M12 11.6v5.2" stroke-width="2.2" class="ico-crimson-stroke"/>`,
  // Multi-AI Hub Brand Icons (Sumi-e harmonized)
  aiHub: `<circle cx="12" cy="12" r="5.4" class="ico-wash"/><path d="M12 2.4L14.4 9.6L21.6 12L14.4 14.4L12 21.6L9.6 14.4L2.4 12L9.6 9.6Z" stroke-width="1.85"/><circle cx="12" cy="12" r="2.1" class="ico-crimson-fill"/><circle cx="18.6" cy="5.4" r="1.2" class="ico-crimson-fill"/>`,
  aiAntigravity: `<circle cx="12" cy="12" r="5" class="ico-wash"/><path d="M12 2.2C13 7.8 16.2 11 21.8 12C16.2 13 13 16.2 12 21.8C11 16.2 7.8 13 2.2 12C7.8 11 11 7.8 12 2.2z" stroke-width="1.9" class="ico-crimson-stroke"/><circle cx="12" cy="12" r="2.2" class="ico-crimson-fill"/>`,
  aiClaude: `<circle cx="12" cy="12" r="4.8" class="ico-claude-wash"/><path d="M12 2.4v5.2M12 16.4v5.2M2.4 12h5.2M16.4 12h5.2M5.1 5.1l3.7 3.7M15.2 15.2l3.7 3.7M18.9 5.1l-3.7 3.7M8.8 15.2l-3.7 3.7M8.3 3.2l1.8 4.4M13.9 16.4l1.8 4.4M3.2 15.7l4.4-1.8M16.4 10.1l4.4-1.8" stroke-width="1.95" class="ico-claude-stroke"/><circle cx="12" cy="12" r="2" class="ico-claude-fill"/>`,
  aiChatgpt: `<circle cx="12" cy="12" r="5" class="ico-chatgpt-wash"/><path d="M12 3.2a4 4 0 0 1 3.5 2.1l2.8 4.8a4 4 0 0 1-1.4 5.5l-4.9 2.8a4 4 0 0 1-5.5-1.4L3.7 12.2a4 4 0 0 1 1.4-5.5l4.9-2.8A4 4 0 0 1 12 3.2z" stroke-width="1.7" class="ico-chatgpt-stroke"/><path d="M9.4 7.4L14.6 7.4L17.2 12L14.6 16.6L9.4 16.6L6.8 12Z" stroke-width="1.8" class="ico-chatgpt-stroke"/><path d="M12 3.4v4M17.2 12h3.4M6.8 12H3.4M14.6 16.6l2 3.4M9.4 7.4l-2-3.4" stroke-width="1.55" class="ico-chatgpt-stroke"/>`,
  aiGemini: `<circle cx="12" cy="12" r="5.2" class="ico-gemini-wash"/><path d="M12 2.2C12.8 8.2 15.8 11.2 21.8 12C15.8 12.8 12.8 15.8 12 21.8C11.2 15.8 8.2 12.8 2.2 12C8.2 11.2 11.2 8.2 12 2.2Z" stroke-width="1.9" class="ico-gemini-stroke" fill="currentColor" fill-opacity=".10"/><path d="M18.6 3.2C18.8 4.8 19.6 5.6 21.2 5.8C19.6 6 18.8 6.8 18.6 8.4C18.4 6.8 17.6 6 16 5.8C17.6 5.6 18.4 4.8 18.6 3.2Z" stroke-width="1.4" class="ico-gemini-stroke ico-gemini-fill"/>`,
  instagram: `<rect x="3.2" y="3.2" width="17.6" height="17.6" rx="5" stroke-width="1.9"/><circle cx="12" cy="12" r="4.1" stroke-width="1.9"/><circle cx="17.2" cy="6.8" r="1.35" class="ico-crimson-fill"/>`,
  reddit: `<circle cx="12" cy="13.8" r="6.8" stroke-width="1.85"/><path d="M12 7l1.8-4.2 3.8.9" stroke-width="1.8"/><circle cx="18.6" cy="4" r="1.4" class="ico-crimson-fill"/><circle cx="5.2" cy="12.2" r="1.7" stroke-width="1.7"/><circle cx="18.8" cy="12.2" r="1.7" stroke-width="1.7"/><circle cx="9.6" cy="13.2" r="1.25" class="ico-crimson-fill"/><circle cx="14.4" cy="13.2" r="1.25" class="ico-crimson-fill"/><path d="M9.2 16.5Q12 18.4 14.8 16.5" stroke-width="1.7"/>`,
  facebook: `<rect x="3.2" y="3.2" width="17.6" height="17.6" rx="5" stroke-width="1.9"/><path d="M15.4 7.8h-1.9c-1.2 0-1.9.7-1.9 2v11" stroke-width="2.2" class="ico-crimson-stroke"/><path d="M9.6 13.4h5.2" stroke-width="2.2" class="ico-crimson-stroke"/>`,
  github: `<path d="M9 19c-4.3 1.4-4.3-2.5-6-3m12 5v-3.5c0-1 .1-1.4-.5-2 2.8-.3 5.5-1.4 5.5-6a4.6 4.6 0 0 0-1.3-3.2 4.2 4.2 0 0 0-.1-3.2s-1.1-.3-3.5 1.3a12.3 12.3 0 0 0-6.2 0C6.5 2.8 5.4 3.1 5.4 3.1a4.2 4.2 0 0 0-.1 3.2A4.6 4.6 0 0 0 4 9.5c0 4.6 2.7 5.7 5.5 6-.6.6-.6 1.2-.5 2V21" stroke-width="1.85"/><circle cx="12" cy="10.2" r="1.35" class="ico-crimson-fill"/>`,
  linkedin: `<rect x="3.2" y="3.2" width="17.6" height="17.6" rx="5" stroke-width="1.9"/><circle cx="8.2" cy="8.1" r="1.25" class="ico-crimson-fill"/><path d="M8.2 11.2v5.6" stroke-width="2.1" class="ico-crimson-stroke"/><path d="M12.1 16.8v-5.6m0 2c.6-1.4 1.6-2.1 2.9-2.1 1.7 0 2.7 1.1 2.7 3v2.7" stroke-width="2.05"/>`,
};

export function sumiIcon(name, extraClass = 'btn-ico') {
  const inner = SUMI_ICON_PATHS[name] || SUMI_ICON_PATHS.sakura;
  return `<svg class="sumi-ico ${extraClass}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
}

export function hydrateSumiIcons(root = document) {
  root.querySelectorAll('[data-sumi-icon]').forEach((el) => {
    const name = el.getAttribute('data-sumi-icon');
    const sizeCls = el.getAttribute('data-sumi-cls') || 'btn-ico';
    el.innerHTML = sumiIcon(name, sizeCls);
  });
}
