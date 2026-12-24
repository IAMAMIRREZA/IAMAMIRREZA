'use strict'

try {
  document.addEventListener('gesturestart', function (e) { e.preventDefault() }, { passive: false })
  document.addEventListener('dblclick', function (e) {
    if (e.target && !/^(INPUT|TEXTAREA)$/i.test(e.target.tagName)) e.preventDefault()
  }, { passive: false })
} catch (_) {}

const $ = id => document.getElementById(id)

const ICONS = {
  link: '<path d="M10 13a5 5 0 0 0 7.07 0l3-3a5 5 0 0 0-7.07-7.07l-1.5 1.5"/><path d="M14 11a5 5 0 0 0-7.07 0l-3 3a5 5 0 0 0 7.07 7.07l1.5-1.5"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  device: '<rect x="7" y="3" width="10" height="18" rx="2"/><path d="M11 18h2"/>',
  eye: '<path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6-10-6-10-6z"/><circle cx="12" cy="12" r="2.6"/>',
  heart: '<path d="M12 20s-7.5-4.6-7.5-9.4A4.1 4.1 0 0 1 12 8a4.1 4.1 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z"/>',
  thumbUp: '<path d="M7 21V10l4.5-7 1.2.6a2 2 0 0 1 1 2.3L13 10h5.2a2 2 0 0 1 2 2.5l-1.6 6.5a2 2 0 0 1-2 1.5H7z"/><path d="M7 10H4v11h3"/>',
  thumbDown: '<path d="M17 3v11l-4.5 7-1.2-.6a2 2 0 0 1-1-2.3L11 14H5.8a2 2 0 0 1-2-2.5l1.6-6.5A2 2 0 0 1 7.4 3H17z"/><path d="M17 14h3V3h-3"/>',
  fire: '<path d="M12 22c3.9 0 6.5-2.5 6.5-6 0-4.5-4-6.5-4-10.5 0 0-3 1.6-3 5 0 1.6-1 2.4-1.8 1.6-.7-.7-.9-2-.9-2S5.5 12 5.5 16c0 3.5 2.6 6 6.5 6z"/>',
  star: '<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.5 9.7l5.9-.8z"/>',
  poll: '<path d="M6 20V10M12 20V4M18 20v-7"/>',
  quiz: '<circle cx="12" cy="12" r="9"/><path d="M9.2 9.4a2.9 2.9 0 1 1 3.6 3.2v1.6"/><path d="M12.8 17.4h-.01"/>',
  leaf: '<path d="M4 20c0-8 5.5-13 16-13 0 9-5 14-13 14H4z"/><path d="M8.5 15.5C11 12.5 14 11 17 10.5"/>',
  food: '<path d="M5 4h11v6a5.5 5.5 0 0 1-11 0z"/><path d="M16 5.5h2a2.5 2.5 0 0 1 0 5h-2"/><path d="M4 19.5h13"/>',
  ball: '<circle cx="12" cy="12" r="8.6"/><path d="M12 3.4v4.1M12 16.5v4.1M3.4 12h4.1M16.5 12h4.1"/><circle cx="12" cy="12" r="3.6"/>',
  car: '<path d="M4.5 16v2.6h2.7V16M16.8 16v2.6h2.7V16"/><path d="M3.6 16v-4l1.9-4.4h13l1.9 4.4v4z"/><path d="M6.6 13.2h.01M17.4 13.2h.01"/>',
  bulb: '<path d="M9.4 17.5h5.2"/><path d="M10 20.5h4"/><path d="M8 13.6a5.2 5.2 0 1 1 8 0c-.9 1-1.3 1.7-1.4 3.1H9.4C9.3 15.3 8.9 14.6 8 13.6z"/>',
  star2: '<path d="M12 3.6l2.1 4.6 4.9.6-3.6 3.4.9 4.9L12 14.8 7.7 17.1l.9-4.9L5 8.8l4.9-.6z"/><path d="M19 18.5l.8 1.7 1.7.3-1.3 1.2"/>',
  flag: '<path d="M6 21V4"/><path d="M6 4.6h11.5l-2 3.6 2 3.6H6z"/>',
  clockOut: '<circle cx="12" cy="12" r="8.6"/><path d="M12 7.4V12l3 1.8"/>',
  phone: '<path d="M6.5 3.5h3l1.5 4-2 1.4a12 12 0 0 0 6.1 6.1l1.4-2 4 1.5v3c0 1-.8 1.8-1.8 1.7C10.6 18.8 5.2 13.4 4.8 5.3A1.7 1.7 0 0 1 6.5 3.5z"/>',
  video: '<rect x="3" y="6" width="12" height="12" rx="3"/><path d="M15 10.5l5.5-3v9l-5.5-3z"/>',
  key: '<circle cx="8" cy="12" r="3.6"/><path d="M11.6 12H20.5M17.5 12v3M14.6 12v2.2"/>',
  shield: '<path d="M12 3.2l7 2.8v5.3c0 4.3-2.9 7.7-7 9.5-4.1-1.8-7-5.2-7-9.5V6z"/><path d="M9 12.2l2.2 2.2 4-4.2"/>',
  report: '<path d="M12 3.6l9 15.8H3z"/><path d="M12 9.4v4.2M12 16.4v.1"/>',
  ban: '<circle cx="12" cy="12" r="8.4"/><path d="M6.1 6.1l11.8 11.8"/>',
  admin: '<circle cx="12" cy="7.6" r="3.4"/><path d="M5.4 20a6.6 6.6 0 0 1 13.2 0"/><path d="M17.6 3.4l.8 1.7 1.8.3-1.3 1.3.3 1.8-1.6-.9-1.6.9.3-1.8-1.3-1.3 1.8-.3z"/>',
  resize: '<path d="M9 5v14M15 5v14"/>',
  chart: '<path d="M4.5 19.5h15"/><path d="M7.5 16.5v-5M12 16.5v-9M16.5 16.5v-3"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
  back: '<path d="M4 12h16M13 5l7 7-7 7"/>',
  more: '<circle cx="12" cy="5" r="1.7" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.7" fill="currentColor" stroke="none"/><circle cx="12" cy="19" r="1.7" fill="currentColor" stroke="none"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  sticker: '<path d="M20 12.5A8.5 8.5 0 1 1 11.5 4c4.7 0 8.5 3.8 8.5 8.5 0 .2 0 .3 0 .5h-4.5a3 3 0 0 0-3 3v4.5"/><path d="M20 13l-7 7" opacity=".55"/><path d="M8.7 10.2h.01M14 9.6h.01M10.4 14.6h.01" stroke-width="2.2" stroke-linecap="round"/>',
  crop: '<path d="M6 2v14a2 2 0 0 0 2 2h14"/><path d="M2 6h14a2 2 0 0 1 2 2v14"/>',
  magic: '<path d="M15 4V2M15 10V8M11.5 6h-2M20.5 6h-2M4 20l9-9M17.5 3.5l1 1"/><path d="M12.5 11.5l2 2"/>',
  grip: '<path d="M9 6h.01M9 12h.01M9 18h.01M15 6h.01M15 12h.01M15 18h.01" stroke-width="2.4" stroke-linecap="round"/>',
  send: '<path d="M3.4 20.4L20.9 12 3.4 3.6l-.05 6.6 12.3 1.8-12.3 1.8z" fill="currentColor" stroke="none"/>',
  mic: '<rect x="9" y="3" width="6" height="11.5" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3.2M9 21.2h6"/>',
  attach: '<path d="M8.2 12.7l5.9-5.9a3.4 3.4 0 0 1 4.8 4.8l-7.8 7.8a5.4 5.4 0 0 1-7.6-7.6l7.8-7.8"/>',
  smile: '<circle cx="12" cy="12" r="8.6"/><path d="M8.7 14a4.2 4.2 0 0 0 6.6 0"/><circle cx="9.2" cy="9.8" r="1.1" fill="currentColor" stroke="none"/><circle cx="14.8" cy="9.8" r="1.1" fill="currentColor" stroke="none"/>',
  pin: '<path d="M9.5 3.5h5l-.7 6 3.2 3v1.2H7v-1.2l3.2-3z"/><path d="M12 13.7V20"/>',
  unpin: '<path d="M9.5 3.5h5l-.7 6 3.2 3v1.2H7v-1.2l3.2-3z"/><path d="M12 13.7V20M4 4l16 16"/>',
  check: '<path d="M5 12.8l4 4L19 7"/>',
  dblcheck: '<path d="M2.2 12.8l3.8 3.8L13.6 9"/><path d="M9.5 14.7l1.9 1.9L21.8 7"/>',
  clock: '<circle cx="12" cy="12" r="7.5"/><path d="M12 8.5V12l2.6 1.8"/>',
  gear: '<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="7.6" stroke-dasharray="3.3 2.66"/>',
  moon: '<path d="M20 13.6A8.2 8.2 0 1 1 10.4 4a6.6 6.6 0 0 0 9.6 9.6z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5V5M12 19v2.5M2.5 12H5M19 12h2.5M5 5l1.7 1.7M17.3 17.3L19 19M19 5l-1.7 1.7M6.7 17.3L5 19"/>',
  pencil: '<path d="M4.5 19.5l.9-3.8L16.7 4.4a2.1 2.1 0 0 1 3 3L8.3 18.6l-3.8.9z"/><path d="M14.7 6.4l3 3"/>',
  trash: '<path d="M4.5 7h15M9.5 7V5h5v2M6.8 7l.9 12.5h8.6L17.2 7"/><path d="M10 10.5v6M14 10.5v6"/>',
  reply: '<path d="M9.5 5.5L3.5 11l6 5.5"/><path d="M3.8 11H14a6.5 6.5 0 0 1 6.5 6.5v1"/>',
  forward: '<path d="M14.5 5.5l6 5.5-6 5.5"/><path d="M20.2 11H10a6.5 6.5 0 0 0-6.5 6.5v1"/>',
  copy: '<rect x="8.5" y="8.5" width="11.5" height="11.5" rx="2.2"/><path d="M15.5 8.5V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7.5a2 2 0 0 0 2 2h2.5"/>',
  bell: '<path d="M18.2 16.5H5.8c1.2-1.3 1.9-2.2 1.9-6.4a4.3 4.3 0 1 1 8.6 0c0 4.2.7 5.1 1.9 6.4z"/><path d="M10.2 19.3a1.9 1.9 0 0 0 3.6 0"/>',
  bellOff: '<path d="M18.2 16.5H5.8c1.2-1.3 1.9-2.2 1.9-6.4a4.3 4.3 0 0 1 6.4-3.8M16.3 10c0 4.3.7 5.2 1.9 6.5"/><path d="M10.2 19.3a1.9 1.9 0 0 0 3.6 0M4 4l16 16"/>',
  bookmark: '<path d="M6.5 4h11v16.5l-5.5-4.2-5.5 4.2z"/>',
  user: '<circle cx="12" cy="8" r="3.7"/><path d="M5 20a7 7 0 0 1 14 0"/>',
  userPlus: '<circle cx="10" cy="8" r="3.5"/><path d="M3.4 20a6.6 6.6 0 0 1 13.2 0"/><path d="M18.5 5.5v5M16 8h5"/>',
  userMinus: '<circle cx="10" cy="8" r="3.5"/><path d="M3.4 20a6.6 6.6 0 0 1 13.2 0"/><path d="M16 8h5"/>',
  users: '<circle cx="9.5" cy="8.5" r="3.3"/><path d="M3.5 19.5a6 6 0 0 1 12 0"/><path d="M15.8 5.5a3.3 3.3 0 0 1 0 6M17.3 13.8a6 6 0 0 1 3.2 5.2"/>',
  megaphone: '<path d="M3.5 10v4.5h3l7.5 4V6l-7.5 4h-3z"/><path d="M17.5 9.2a4.2 4.2 0 0 1 0 5.6"/>',
  logout: '<path d="M13.5 4H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h6.5"/><path d="M10 12h10.5M17.3 8.5L20.8 12l-3.5 3.5"/>',
  camera: '<rect x="3" y="7" width="18" height="13" rx="2.6"/><circle cx="12" cy="13.4" r="3.8"/><path d="M8.5 7L10 4.6h4L15.5 7"/>',
  file: '<path d="M6.5 3h7.5l4 4v14H6.5z"/><path d="M13.5 3.5V8H18"/>',
  image: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.6"/><circle cx="9" cy="9.6" r="1.6"/><path d="M4.5 17l4.5-4.5 2.8 2.8 3.7-3.7 4 4"/>',
  nexttrk: '<path d="M5 6l8 6-8 6z"/><path d="M17 6v12"/>',
  prevtrk: '<path d="M19 6l-8 6 8 6z"/><path d="M7 6v12"/>',
  shuffle: '<path d="M4 6h4l8 12h4"/><path d="M4 18h4l3-4.5"/><path d="M17 3.5L20 6l-3 2.5"/><path d="M17 15.5L20 18l-3 2.5"/>',
  repeat: '<path d="M6 8h10a3 3 0 0 1 3 3v1"/><path d="M18 16H8a3 3 0 0 1-3-3v-1"/><path d="M8.5 5.5L6 8l2.5 2.5"/><path d="M15.5 13.5L18 16l-2.5 2.5"/>',
  music: '<circle cx="7" cy="17.5" r="2.8"/><circle cx="17" cy="15.5" r="2.8"/><path d="M9.8 17.5V5.5l10-1.8v11.8"/>',
  download: '<path d="M12 4v11M7.5 11.5L12 16l4.5-4.5M5 19.5h14"/>',
  play: '<path d="M8.5 5.5l10.5 6.5-10.5 6.5z" fill="currentColor" stroke="none"/>',
  pause: '<path d="M9 6v12M15.5 6v12" stroke-width="2.8"/>',
  up: '<path d="M6 14.5l6-6 6 6"/>',
  down: '<path d="M6 9.5l6 6 6-6"/>',
  info: '<circle cx="12" cy="12" r="8.6"/><path d="M12 11.2v5"/><circle cx="12" cy="7.8" r="1.1" fill="currentColor" stroke="none"/>',
  textsize: '<path d="M4 19L9.7 5h1.2L16.5 19M6.3 13.6h8"/><path d="M17 19l2.6-6.4h.8L23 19" stroke-width="1.4"/>',
  eraser: '<path d="M4 20h16M7 16l9.8-9.8a2 2 0 0 1 2.8 0l1.2 1.2a2 2 0 0 1 0 2.8L13 18H9z"/>',
  gif: '<rect x="2.6" y="5" width="18.8" height="14" rx="3"/><path d="M10.4 9.9a2.6 2.6 0 1 0 0 4.2v-1.6H9.2M13.4 9.6v4.8M16.1 14.4V9.6h2.9M16.1 12.1h2.3"/>',
  lock: '<rect x="4.6" y="10.4" width="14.8" height="9.6" rx="2.4"/><path d="M8 10.4V7.8a4 4 0 0 1 8 0v2.6M12 14.2v2.4"/>',
  fingerprint: '<path d="M12 3.6c-2 0-3.8.7-5.2 1.9M18 6.2A7.8 7.8 0 0 0 12 3.6"/><path d="M4.4 8.6A8.3 8.3 0 0 1 12 6.1c2.6 0 5 1.2 6.6 3.1"/><path d="M6.6 12.4A6 6 0 0 1 12 9.1a6 6 0 0 1 5.6 3.8c.3.9.4 1.9.3 3"/><path d="M9.2 14.2A3.2 3.2 0 0 1 12 12.4c1.8 0 3.2 1.5 3.2 3.3v2.7"/><path d="M12 15.4v4.2M5.9 16.6c.3-1 .4-2 .3-3M8.9 20.4c.6-.9 1-1.9 1.1-3"/>',
  faceid: '<path d="M4 8.4V6.6A2.6 2.6 0 0 1 6.6 4h1.8M15.6 4h1.8A2.6 2.6 0 0 1 20 6.6v1.8M20 15.6v1.8A2.6 2.6 0 0 1 17.4 20h-1.8M8.4 20H6.6A2.6 2.6 0 0 1 4 17.4v-1.8"/><path d="M9 9.6v1.8M15 9.6v1.8M12 9.8v3.4h-1.1"/><path d="M9.2 15.6c.8.8 1.8 1.2 2.8 1.2s2-.4 2.8-1.2"/>',
  save: '<path d="M5 4.5h10.5L19.5 8.5V19a1 1 0 0 1-1 1h-13a1 1 0 0 1-1-1V5.5a1 1 0 0 1 1-1z"/><path d="M8 4.5v5h7M8 20v-5.5h8V20"/>',
  skip: '<path d="M5.5 6.5l7 5.5-7 5.5zM15.5 6.5l7 5.5-7 5.5z"/>',
  readall: '<path d="M4 12.8l4 4L18 7M13 16.8l1 1L21 10"/>',
  archive: '<rect x="3.5" y="4" width="17" height="5" rx="1.4"/><path d="M5.5 9v9a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2V9M12 11.5V17M9.5 14.7l2.5 2.5 2.5-2.5"/>',
  unarchive: '<rect x="3.5" y="4" width="17" height="5" rx="1.4"/><path d="M5.5 9v9a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2V9M12 17v-5.5M9.5 13.8L12 11.3l2.5 2.5"/>',
  flip: '<path d="M4.2 9.6A3 3 0 0 1 7.2 6.6h3l-1.4-1.8h3.5"/><path d="M19.8 15.2a3 3 0 0 1-3 3h-3l1.4 1.8h-3.5"/><circle cx="12" cy="12.4" r="3.2"/>',
  minus: '<path d="M5 12h14"/>',
  rotate: '<path d="M20 12a8 8 0 1 1-2.4-5.7"/><path d="M20 4.2V9h-4.8"/>',
  volume: '<path d="M4 10v4h3l4.5 3.6V6.4L7 10z"/><path d="M15.6 9.2a4 4 0 0 1 0 5.6M18 6.8a7.4 7.4 0 0 1 0 10.4"/>',
  volumeOff: '<path d="M4 10v4h3l4.5 3.6V6.4L7 10z"/><path d="M16 10l4.5 4.5M20.5 10L16 14.5"/>',
  expand: '<path d="M9 4.5H4.5V9M15 4.5h4.5V9M9 19.5H4.5V15M15 19.5h4.5V15"/>',
  shrink: '<path d="M4.5 9H9V4.5M19.5 9H15V4.5M4.5 15H9v4.5M19.5 15H15v4.5"/>',
  chevronStart: '<path d="M15 5.5L8 12l7 6.5"/>',
  chevronEnd: '<path d="M9 5.5L16 12l-7 6.5"/>',
  edit: '<path d="M12 5.5H6.5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V12"/><path d="M16.4 3.9a1.9 1.9 0 0 1 2.7 2.7L12.6 13l-3.2.8.8-3.2z"/>',
  globe: '<circle cx="12" cy="12" r="8.6"/><path d="M3.6 9.6h16.8M3.6 14.4h16.8"/><path d="M12 3.4c2.3 2.4 3.4 5.3 3.4 8.6S14.3 18.2 12 20.6C9.7 18.2 8.6 15.3 8.6 12S9.7 5.8 12 3.4z"/>',
  chat: '<path d="M20.5 12.4c0 4-3.8 7.2-8.5 7.2-1 0-2-.15-2.9-.42L4.5 20.5l1.35-3.6A6.9 6.9 0 0 1 3.5 12.4c0-4 3.8-7.2 8.5-7.2s8.5 3.2 8.5 7.2z"/>',
  comments: '<path d="M7.5 17.5l-3 3V5a2 2 0 0 1 2-2h11a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-10z"/><path d="M19.5 8h1a2 2 0 0 1 2 2v10l-3-3h-5a2 2 0 0 1-2-2"/>',
  chevronUp: '<path d="M6 14.5l6-6 6 6"/>',
  chevronDown: '<path d="M6 9.5l6 6 6-6"/>',
  compose: '<path d="M12 5.5H6.5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V12"/><path d="M16.4 3.9a1.9 1.9 0 0 1 2.7 2.7L12.6 13l-3.2.8.8-3.2z"/>',
  read: '<path d="M2.2 12.8l3.8 3.8L13.6 9"/><path d="M9.5 14.7l1.9 1.9L21.8 7"/>',
  delete: '<path d="M4.5 7h15M9.5 7V5h5v2M6.8 7l.9 12.5h8.6L17.2 7"/><path d="M10 10.5v6M14 10.5v6"/>',
  mute: '<path d="M18.2 16.5H5.8c1.2-1.3 1.9-2.2 1.9-6.4a4.3 4.3 0 0 1 6.4-3.8M16.3 10c0 4.3.7 5.2 1.9 6.5"/><path d="M10.2 19.3a1.9 1.9 0 0 0 3.6 0M4 4l16 16"/>',
  unmute: '<path d="M18.2 16.5H5.8c1.2-1.3 1.9-2.2 1.9-6.4a4.3 4.3 0 1 1 8.6 0c0 4.2.7 5.1 1.9 6.4z"/><path d="M10.2 19.3a1.9 1.9 0 0 0 3.6 0"/>',
}
function icon (name, size = 24) {
  const body = ICONS[name]
  if (!body) return ''
  return '<svg width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + body + '</svg>'
}
window.ICONS = ICONS
window.icon = icon
window.hasIcon = name => !!ICONS[name]
function iconSpan (name, size, cls) {
  const s = document.createElement('span')
  if (cls) s.className = cls
  s.style.display = 'flex'
  s.innerHTML = icon(name, size)
  return s
}
function injectIcons () {
  const map = {
    'menu-btn': 'menu', 'search-icon': 'search', 'new-chat': 'pencil', back: 'back',
    'chat-search-btn': 'search', 'chat-manage': 'gear', 'chat-more': 'more', 'cs-prev': 'up', 'cs-next': 'down',
    'cs-close': 'close', 'pin-close': 'close', 'jump-bottom': 'down', 'reply-close': 'close',
    'cbar-close': 'close',
    'emoji-btn': 'smile', 'attach-btn': 'attach', send: 'send', voice: 'mic',
    'info-close': 'close', 'settings-close': 'back',
    'sel-close': 'close', 'sel-copy': 'copy', 'sel-forward': 'forward', 'sel-delete': 'trash',
  }
  for (const [id, name] of Object.entries(map)) { const el = $(id); if (el) el.innerHTML = icon(name, id === 'search-icon' ? 18 : 24) }
  $('auth-logo').innerHTML = icon('send', 44)
}

const SET = Object.assign(
  { theme: localStorage.getItem('theme') === 'light' ? 'light' : 'dark', fontSize: 15, sound: true },
  JSON.parse(localStorage.getItem('settings') || '{}')
)
window.SET = SET
function saveSet () {
  localStorage.setItem('settings', JSON.stringify(SET))
  if (SET.theme) localStorage.setItem('theme', SET.theme)
}
window.saveSet = saveSet
function applySettings () {
  const currentUiTheme = (window.THEMES7 && typeof THEMES7.current === 'function') ? THEMES7.current() : (localStorage.getItem('uiTheme') || '')
  if (!currentUiTheme) {
    document.body.classList.toggle('light', SET.theme === 'light')
  }
  document.documentElement.style.setProperty('--msg-fs', SET.fontSize + 'px')
}

const DRAFTS = JSON.parse(localStorage.getItem('drafts') || '{}')
let draftTimer = null
function saveDraft (chatId, text) {
  if (text) DRAFTS[chatId] = text
  else delete DRAFTS[chatId]
  localStorage.setItem('drafts', JSON.stringify(DRAFTS))
  clearTimeout(draftTimer)
  draftTimer = setTimeout(() => {
    if (typeof api === 'function' && S && S.token && chatId) {
      api('draft', { chatId, text: text || '' }).catch(() => {})
    }
  }, 800)
}

/* ---------- State ---------- */
const S = {
  token: localStorage.getItem('token') || null,
  me: null,
  chats: new Map(),
  msgs: new Map(),
  hasMore: new Map(),
  loadingOlder: false,
  typing: new Map(),
  replyTo: null,
  editSeq: null,
  active: null,
  es: null,
  hits: [], hitIdx: -1,
  infoOpen: false,
  sel: null,
  avatarTarget: null,
  unreadMark: null,
  mentions: new Map(),
  version: '',
  apiVersion: '',
  contactNames: {},
}
window.S = S

function serverBase () {
  const saved = (localStorage.getItem('serverBase') || '').trim()
  const injected = (typeof window !== 'undefined' && window.MESSENGER_SERVER) ? String(window.MESSENGER_SERVER).trim() : ''
  const base = saved || injected || ''
  return base.replace(/\/+$/, '')
}
let API_BASE = serverBase()
function setServerBase (v) {
  API_BASE = String(v || '').trim().replace(/\/+$/, '')
  if (API_BASE) localStorage.setItem('serverBase', API_BASE)
  else localStorage.removeItem('serverBase')
}
const abs = u => (!u ? u : /^(https?:|blob:|data:)/i.test(u) ? u : API_BASE + u)
window.abs = abs
try { Object.defineProperty(window, 'API_BASE', { get: () => API_BASE, configurable: true }) } catch (e) {}
window.messengerSetServer = setServerBase

/* ---------- Helpers ---------- */

function deviceId () {
  try {
    let id = localStorage.getItem('deviceId')
    if (!id) {
      id = Math.random().toString(36).slice(2) + Date.now().toString(36)
      localStorage.setItem('deviceId', id)
    }
    return id
  } catch (e) { return 'web' }
}
async function api (path, body, method, opts) {
  const ms = (opts && opts.timeoutMs) || 15000
  let ctl = null
  let timer = null
  try { ctl = new AbortController() } catch (e) { ctl = null }
  if (ctl) timer = setTimeout(() => { try { ctl.abort() } catch (e) {} }, ms)
  let res
  try {
    res = await fetch(API_BASE + '/api/v1/' + path, {
      method: method || (body !== undefined ? 'POST' : 'GET'),
      headers: Object.assign(
        body !== undefined ? { 'Content-Type': 'application/json' } : {},
        S.token ? { Authorization: 'Bearer ' + S.token } : {},
        { 'X-Device-Id': deviceId() }
      ),
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: ctl ? ctl.signal : undefined,
    })
  } catch (e) {
    if (timer) clearTimeout(timer)
    const isEn = window.I18N && typeof I18N.lang === 'function' && I18N.lang() === 'en'
    const errMsg = e && e.name === 'AbortError'
      ? (isEn ? 'Connection timed out' : 'مهلت اتصال تمام شد')
      : (isEn ? 'Connection failed' : 'اتصال برقرار نشد')
    const err = new Error(errMsg)
    err.timeout = !!(e && e.name === 'AbortError')
    err.offline = true
    throw err
  }
  if (timer) clearTimeout(timer)
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    const ownershipError=data.code==='UPLOAD_OWNERSHIP_REQUIRED'||data.error==='UPLOAD_OWNERSHIP_REQUIRED'
    const english=window.I18N&&window.I18N.lang()==='en'
    const e = new Error(ownershipError?(english?'This upload could not be verified. Select the original file and send it again.':'مالکیت این بارگذاری تأیید نشد. فایل اصلی را دوباره انتخاب و ارسال کنید.'):(data.error || 'خطا'))
    e.code=data.code||data.error
    e.status = res.status
    e.slowModeLeft = data.slowModeLeft
    const authPath = /^(login|register|recover)\b/.test(path)
    if (res.status === 401 && !authPath && S.token) {
      S.token = null
      try {
        localStorage.removeItem('token')
        localStorage.removeItem('lastUser')
      } catch (e2) {}
      if (window.VAULT) { try { VAULT.wipe() } catch (e2) {} }
      try { toast('نشست شما منقضی شد — دوباره وارد شوید') } catch (e2) {}
      setTimeout(() => location.reload(), 900)
    }
    throw e
  }
  return data
}
let currentUploadAbort = null
async function uploadFile (file, name, signal) {
  // UPLOAD_DEVICE_14025: never upload under one identity and send under another.
  const token=S.token, dev=deviceId(), base=API_BASE
  const res = await fetch(base + '/api/v1/upload?name=' + encodeURIComponent(name || file.name || 'file'), {
    method: 'POST', headers: { Authorization: 'Bearer ' + token, 'X-Device-Id':dev }, body: file, signal: signal || (currentUploadAbort ? currentUploadAbort.signal : undefined)
  })
  const data = await res.json().catch(() => ({}))
  if(S.token!==token||deviceId()!==dev||API_BASE!==base)throw new Error('Upload account changed; select the file again.')
  if (!res.ok) throw new Error(data.error || 'آپلود ناموفق بود')
  return data
}
const faNum = n => {
  let latin = SET.numbers === 'en'
  if (!latin && SET.numbers !== 'fa') {
    try { latin = window.I18N && window.I18N.lang() === 'en' } catch (e) {}
  }
  return latin ? String(n) : String(n).replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d])
}
const pctSign = () => (faNum(0) === '0' ? '%' : '٪')
window.pctSign = pctSign
function uiLocale () {
  try { return (window.I18N && I18N.lang() === 'en') ? 'en-US' : 'fa-IR' } catch (e) { return 'fa-IR' }
}
/* v14.0.89: one Intl formatter per locale instead of a new one for every
   message time (toLocale*String builds a formatter on each call) */
const DTF = {}
function dtf (loc, k) {
  const id = loc + k
  return DTF[id] || (DTF[id] = new Intl.DateTimeFormat(loc, k === 't' ? { hour: '2-digit', minute: '2-digit' } : { day: 'numeric', month: 'long' }))
}
const fmtTime = ts => faNum(dtf(uiLocale(), 't').format(new Date(ts)))
const fmtDate = ts => dtf(uiLocale(), 'd').format(new Date(ts))
const dayKey = ts => new Date(ts).toDateString()
function relTime (ts) {
  if (!ts) return (window.I18N && I18N.lang() === 'en') ? 'last seen unknown' : 'آخرین بازدید نامشخص'
  const en = window.I18N && I18N.lang() === 'en'
  const d = Date.now() - ts
  if (d < 60e3) return en ? 'last seen just now' : 'همین حالا آنلاین بود'
  if (d < 3600e3) {
    const mins = Math.max(1, Math.floor(d / 60e3))
    return en ? `last seen ${mins} minutes ago` : `آخرین بازدید ${faNum(mins)} دقیقه پیش`
  }
  const isToday = new Date(ts).toDateString() === new Date().toDateString()
  if (d < 43200e3 && isToday) {
    const hours = Math.max(1, Math.floor(d / 3600e3))
    if (en) return hours === 1 ? 'last seen 1 hour ago' : `last seen ${hours} hours ago`
    return hours === 1 ? 'آخرین بازدید ۱ ساعت پیش' : `آخرین بازدید ${faNum(hours)} ساعت پیش`
  }
  if (isToday) {
    const time = fmtTime(ts)
    return en ? `last seen today at ${new Date(ts).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}` : `امروز ساعت ${time}`
  }
  const isYesterday = new Date(ts).toDateString() === new Date(Date.now() - 86400e3).toDateString()
  if (isYesterday) {
    const time = fmtTime(ts)
    return en ? `last seen yesterday at ${new Date(ts).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}` : `دیروز ساعت ${time}`
  }
  return (en ? 'last seen ' : 'آخرین بازدید ') + fmtDate(ts)
}
const fmtSize = b => b > 1e6 ? (b / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1e3)) + ' KB'
const fmtDur = s => { s = Math.round(s || 0); return faNum(Math.floor(s / 60)) + ':' + faNum(String(s % 60).padStart(2, '0')) }

function burstReactionEffect (anchor, emoji, isLarge = false) {
  if (!anchor || !document.body) return
  const rect = anchor.getBoundingClientRect()
  const startX = rect.left + rect.width / 2
  const startY = rect.top + rect.height / 2
  const count = isLarge ? 14 : 7
  const particles = []
  const symbol = emoji.trim()
  let img = null
  if (window.EMOJIIMG && EMOJIIMG.imgFor) {
    const im = EMOJIIMG.imgFor(symbol)
    if (im && im.src) {
      img = new Image()
      img.src = im.src
    }
  }
  for (let i = 0; i < count; i++) {
    const angle = (Math.PI * 2 * i / count) + (Math.random() * 0.4 - 0.2)
    const speed = (isLarge ? 60 : 35) + Math.random() * 30
    particles.push({
      x: startX, y: startY,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - (isLarge ? 25 : 15),
      size: (isLarge ? 26 : 18) + Math.random() * 8,
      char: symbol
    })
  }
  const canvas = document.createElement('canvas')
  canvas.className = 'reaction-burst-canvas'
  canvas.width = window.innerWidth
  canvas.height = window.innerHeight
  document.body.appendChild(canvas)
  const ctx = canvas.getContext('2d')
  const startTime = performance.now()
  const duration = isLarge ? 1100 : 700
  function frame (now) {
    const elapsed = now - startTime
    const t = Math.min(1, elapsed / duration)
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    const alpha = t < 0.6 ? 1 : ((1 - t) / 0.4)
    ctx.globalAlpha = Math.max(0, alpha)
    for (const p of particles) {
      const curX = p.x + p.vx * t
      const curY = p.y + p.vy * t + (60 * t * t)
      const sz = p.size * (1 - t * 0.2)
      if (img && img.complete && img.naturalWidth > 0) {
        ctx.drawImage(img, curX - sz / 2, curY - sz / 2, sz, sz)
      } else {
        ctx.font = `${sz}px sans-serif`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText(p.char, curX, curY)
      }
    }
    if (t < 1) requestAnimationFrame(frame)
    else canvas.remove()
  }
  requestAnimationFrame(frame)
}
window.burstReactionEffect = burstReactionEffect
window.faNum = faNum
window.uiLocale = uiLocale
window.fmtDate = fmtDate
window.fmtTime = fmtTime
window.relTime = relTime
window.fmtSize = fmtSize
window.fmtDur = fmtDur
window.setTheme = function (t) {
  SET.theme = t === 'light' ? 'light' : 'dark'
  saveSet()
  localStorage.setItem('theme', SET.theme)
  if (typeof window.applySettings === 'function') window.applySettings()
  else applySettings()
}
const COLORS = ['#e17076', '#eda86c', '#a695e7', '#7bc862', '#6ec9cb', '#65aadd', '#ee7aae']
function colorOf (id) { let h = 0; for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return COLORS[h % COLORS.length] }
const GRADS = [['#ff885e', '#ff516a'], ['#ffcd6a', '#ffa85c'], ['#82b1ff', '#665fff'], ['#a0de7e', '#54cb68'], ['#53edd6', '#28c9b7'], ['#72d5fd', '#2a9ef1'], ['#e0a2f3', '#d669ed']]
function gradOf (id) { let h = 0; for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) >>> 0; const g = GRADS[h % GRADS.length]; return 'linear-gradient(135deg,' + g[0] + ' 0%,' + g[1] + ' 100%)' }
function avatarEl (u, cls = '') {
  const el = document.createElement('div')
  el.className = 'avatar ' + cls
  if (u && u.deleted) {
    /* The server already renames these to "Deleted Account" and points the
       avatar at the ghost; guard here too so a cached copy of the user
       cannot leak the old picture or initial. */
    el.classList.add('is-deleted')
    el.style.background = '#7c8598'
    const img = document.createElement('img')
    img.src = abs('/ghost.svg')
    img.alt = ''
    el.appendChild(img)
    return el
  }
  if (u && u.avatar) {
    const img = document.createElement('img')
    img.src = abs(u.avatar); img.alt = ''
    el.appendChild(img)
  } else {
    el.style.background = gradOf(u ? u.id || u.name : '?')
    el.textContent = (u && u.name ? u.name : '؟').trim()[0] || '؟'
  }
  return el
}
window.avatarEl = avatarEl
function chatAvatar (c, cls = '') {
  if (c.type === 'saved') {
    const el = document.createElement('div')
    el.className = 'avatar ' + cls + ' av-saved'
    el.style.background = '#65aadd'
    el.innerHTML = '<span class="av-icon">' + icon('bookmark', cls === 'lg' ? 44 : 24) + '</span>'
    return el
  }
  /* The service account ships its own artwork in public/sysbot.svg. */
  if (c.system === true || (c.peer && c.peer.id === 'sysbot')) {
    const el = document.createElement('div')
    el.className = 'avatar ' + cls + ' av-sysbot'
    el.style.background = '#5b9bd5'
    const img = document.createElement('img')
    img.src = abs('/sysbot.svg')
    img.alt = ''
    el.appendChild(img)
    return el
  }
  const el = avatarEl(c.type === 'private' ? c.peer : { id: c.id, name: c.title, avatar: c.avatar }, cls)
  if (c.type === 'private' && c.peer && c.peer.online) {
    el.appendChild(Object.assign(document.createElement('span'), { className: 'dot' }))
  }
  try { if (typeof bindPeek === 'function') bindPeek(el, c) } catch (_) {}
  return el
}
function isVerifiedAccount (id, username, superAdmin) {
  if (!id && !username) return false
  if (id === 'public' || id === 'sysbot') return true
  const u = String(username || '').toLowerCase().replace(/^@/, '')
  if (u === 'iamamir') return true
  if (superAdmin) return true
  return false
}

function verifiedBadge () {
  const s = document.createElement('span')
  s.className = 'verified-badge'
  s.setAttribute('title', tr('حساب تأییدشده', 'Verified account'))
  s.innerHTML = '✓'
  return s
}
window.isVerifiedAccount = isVerifiedAccount
window.verifiedBadge = verifiedBadge

function chatTitle (c) {
  const t = String((c && c.title) || '')
  if (!t) return t
  const sys = c.type === 'saved' || c.system === true || (c.peer && c.peer.id === 'sysbot')
  if (!sys) return t
  try { return (window.I18N && I18N.t(t)) || t } catch (e) { return t }
}
function toast (msg) {
  const t = $('toast')
  if (!t) return
  t.textContent = tr(msg)
  t.classList.remove('hidden')
  clearTimeout(toast._t)
  toast._t = setTimeout(() => t.classList.add('hidden'), 2500)
}

function autoHintsOn () {
  try { return localStorage.getItem('autoToasts') !== '0' } catch (e) { return true }
}

let pendingHint = ''

function hint (msg) {
  if (!msg) return
  if (!autoHintsOn()) { pendingHint = String(msg); return }
  toast(msg)
}

function flushHint () {
  if (!pendingHint) return false
  const m = pendingHint
  pendingHint = ''
  toast(m)
  return true
}

window.autoHintsOn = autoHintsOn
window.hint = hint
window.flushHint = flushHint

const UNDO = { timer: null, tick: null, flush: null }

function undoable (label, preview, commit, revert, ico) {
  if (UNDO.flush) { try { UNDO.flush() } catch (e) {} }

  const SECONDS = 5
  let left = SECONDS
  try { preview() } catch (e) {}

  const bar = document.createElement('div')
  bar.className = 'undo-bar'
  bar.setAttribute('role', 'status')
  const ic = document.createElement('span')
  ic.className = 'undo-ic'
  ic.innerHTML = icon(ico && window.hasIcon && window.hasIcon(ico) ? ico : 'check', 17)
  const txt = document.createElement('span')
  txt.className = 'undo-txt'
  txt.textContent = label
  const btn = document.createElement('button')
  btn.type = 'button'
  btn.className = 'undo-btn'
  const ring = document.createElement('span')
  ring.className = 'undo-ring'
  const num = document.createElement('i')
  num.className = 'undo-num'
  ring.appendChild(num)
  const lbl = document.createElement('span')
  lbl.className = 'undo-lbl'
  lbl.textContent = tr('بازگردانی')
  btn.append(ring, lbl)
  btn.setAttribute('aria-label', tr('بازگردانی'))
  const prg = document.createElement('span')
  prg.className = 'undo-prg'
  bar.append(ic, txt, btn, prg)
  document.body.appendChild(bar)
  requestAnimationFrame(() => bar.classList.add('on'))

  const paint = () => {
    num.textContent = faNum(left)
    bar.style.setProperty('--undo-p', ((SECONDS - left) / SECONDS * 100) + '%')
  }
  paint()

  const close = () => {
    clearTimeout(UNDO.timer)
    clearInterval(UNDO.tick)
    UNDO.timer = null; UNDO.tick = null; UNDO.flush = null
    bar.classList.remove('on')
    setTimeout(() => bar.remove(), 260)
  }

  const done = () => { close(); Promise.resolve().then(commit).catch(e => toast(e.message)) }
  UNDO.flush = done

  UNDO.tick = setInterval(() => {
    left -= 1
    if (left <= 0) { paint(); return }
    paint()
  }, 1000)
  UNDO.timer = setTimeout(done, SECONDS * 1000)

  btn.onclick = () => {
    close()
    try { revert() } catch (e) {}
  }
}
window.undoable = undoable
function linkify (text) {
  const frag = document.createDocumentFragment()
  if (!text) return frag
  const INLINE = /(\[[^\]\n]+\]\((?:https?:\/\/|\/)[^\)\s]+\))|(\*\*[^*\n]+\*\*)|(__[^_\n]+__)|(~~[^~\n]+~~)|(`[^`\n]+`)|(\|\|[^|\n]+\|\|)|(https?:\/\/[^\s]+)|(@[A-Za-z0-9_]{2,32})|(#[\wآ-ی_]{2,40})/g

  function parseLine (target, str) {
    let last = 0
    let m
    const rx = new RegExp(INLINE.source, 'g')
    while ((m = rx.exec(str)) !== null) {
      if (m[0] === '') { rx.lastIndex++; continue }
      if (m.index > last) target.appendChild(document.createTextNode(str.slice(last, m.index)))
      const tok = m[0]
      if (m[1]) {
        const linkMatch = /^\[([^\]\n]+)\]\(([^\)\s]+)\)$/.exec(tok)
        if (linkMatch) {
          const a = document.createElement('a')
          a.className = 'md-link'
          a.href = linkMatch[2]; a.textContent = linkMatch[1]; a.target = '_blank'; a.rel = 'noopener'
          target.appendChild(a)
        }
      } else if (m[2]) {
        const b = document.createElement('b')
        b.className = 'md-b'
        parseLine(b, tok.slice(2, -2))
        target.appendChild(b)
      } else if (m[3]) {
        const it = document.createElement('i')
        it.className = 'md-i'
        parseLine(it, tok.slice(2, -2))
        target.appendChild(it)
      } else if (m[4]) {
        const s = document.createElement('s')
        s.className = 'md-s'
        parseLine(s, tok.slice(2, -2))
        target.appendChild(s)
      } else if (m[5]) {
        const cd = document.createElement('code')
        cd.className = 'md-code'
        cd.textContent = tok.slice(1, -1)
        cd.setAttribute('dir', 'ltr')
        target.appendChild(cd)
      } else if (m[6]) {
        const sp = document.createElement('span')
        sp.className = 'md-spoiler'
        const isEn = window.I18N && typeof I18N.lang === 'function' && I18N.lang() === 'en'
        sp.title = isEn ? 'Click to reveal' : 'برای نمایش کلیک کنید'
        const inner = document.createElement('span')
        inner.className = 'spoiler-inner'
        parseLine(inner, tok.slice(2, -2))
        sp.appendChild(inner)
        const reveal = e => {
          e.stopPropagation()
          sp.classList.add('shown')
        }
        sp.addEventListener('click', reveal)
        target.appendChild(sp)
      } else if (m[7]) {
        const a = document.createElement('a')
        a.className = 'md-link'
        a.href = tok; a.textContent = tok; a.target = '_blank'; a.rel = 'noopener'
        a.setAttribute('dir', 'ltr')
        target.appendChild(a)
      } else if (m[8]) {
        const uSpan = document.createElement('span')
        uSpan.className = 'md-mention'
        uSpan.textContent = tok
        uSpan.onclick = async ev => {
          ev.stopPropagation()
          try {
            const r = await api('username?u=' + encodeURIComponent(tok.slice(1)))
            if (r && r.user && typeof openUserChat === 'function') openUserChat(r.user)
            else toast(tr('کاربری با این شناسه پیدا نشد', 'User not found'))
          } catch (e) {}
        }
        target.appendChild(uSpan)
      } else {
        const tSpan = document.createElement('span')
        tSpan.className = 'md-tag'
        tSpan.textContent = tok
        tSpan.onclick = ev => {
          ev.stopPropagation()
          const s = $('search')
          if (s) { s.value = tok.slice(1); s.dispatchEvent(new Event('input', { bubbles: true })); s.focus() }
        }
        target.appendChild(tSpan)
      }
      last = rx.lastIndex
    }
    if (last < str.length) target.appendChild(document.createTextNode(str.slice(last)))
  }

  const lines = String(text).split('\n')
  for (let i = 0; i < lines.length; i++) {
    parseLine(frag, lines[i])
    if (i < lines.length - 1) frag.appendChild(document.createElement('br'))
  }
  return frag
}
function plainText (s) {
  if (!s) return ''
  return String(s)
    .replace(/\|\|([^|\n]+)\|\|/g, (mm, inner) => '•'.repeat(Math.min(8, [...inner].length)))
    .replace(/```[\s\S]*?```/g, 'کد')
    .replace(/\*\*([^*\n]+)\*\*/g, '$1')
    .replace(/__([^_\n]+)__/g, '$1')
    .replace(/~~([^~\n]+)~~/g, '$1')
    .replace(/`([^`\n]+)`/g, '$1')
    .replace(/^>\s?/gm, '')
}
window.plainText = plainText

function previewOf (m) {
  if (!m) return ''
  if (m.media) {
    const lbl = { image: 'عکس', video: 'ویدیو', gif: 'گیف', voice: 'پیام صوتی', audio: 'موسیقی', sticker: 'برچسب' }[m.media.kind] || m.media.name
    return lbl + (m.text ? ' — ' + plainText(m.text) : '')
  }
  return plainText(m.text || '')
}
function beep () {
  try {
    const ctx = beep._ctx || (beep._ctx = new (window.AudioContext || window.webkitAudioContext)())
    const o = ctx.createOscillator(); const g = ctx.createGain()
    o.frequency.value = 830; g.gain.value = 0.05
    o.connect(g); g.connect(ctx.destination)
    o.start(); o.stop(ctx.currentTime + 0.09)
  } catch {}
}
function tdots () {
  const s = document.createElement('span')
  s.className = 'tdots'
  for (let i = 0; i < 3; i++) s.appendChild(document.createElement('i'))
  return s
}

function showMenu (x, y, items, opts) {
  const menu = $('menu')
  menu.innerHTML = ''
  for (const it of items) {
    if (it.header || it.disabled) {
      const h = document.createElement('div')
      h.className = 'mi-header'
      h.style.padding = '8px 14px 6px'
      h.style.fontSize = '12px'
      h.style.fontWeight = '600'
      h.style.color = 'var(--sub)'
      h.style.display = 'flex'
      h.style.alignItems = 'center'
      h.style.gap = '8px'
      h.style.userSelect = 'none'
      h.style.opacity = '0.9'
      if (it.icon) {
        const ic = document.createElement('span')
        ic.className = 'mi-icon'
        ic.style.width = '18px'
        ic.style.height = '18px'
        ic.innerHTML = icon(it.icon, 16)
        h.appendChild(ic)
      }
      const tx = document.createElement('span')
      tx.textContent = it.label
      h.appendChild(tx)
      menu.appendChild(h)
      continue
    }
    if (it.reacts) {
      const row = document.createElement('div')
      row.className = 'quick-reacts'
      for (const r of it.reacts) {
        const b = document.createElement('button')
        b.type = 'button'; b.title = r.label; b.className = 'qr-' + (r.cls || 'x')
        if (r.ic) b.innerHTML = icon(r.ic, 20)
        else { b.textContent = r.k; b.style.fontSize = '19px' }
        b.onclick = ev => { if (ev) ev.stopPropagation(); hideMenu(); it.fn(r.k) }
        row.appendChild(b)
      }
      menu.appendChild(row)
      continue
    }
    const b = document.createElement('button')
    b.type = 'button'
    b.className = 'mi' + (it.danger ? ' danger' : '')
    const ic = document.createElement('span'); ic.className = 'mi-icon'; ic.innerHTML = icon(it.icon, 20)
    const tx = document.createElement('span')
    tx.textContent = window.I18N ? I18N.t(it.label) : it.label
    b.append(ic, tx)
    b.onclick = ev => { if (ev) ev.stopPropagation(); hideMenu(); it.fn() }
    menu.appendChild(b)
  }
  menu.classList.remove('hidden')
  /* Layout size, not getBoundingClientRect(): the menuPop animation starts at
     scale(.94), so the rect right after unhiding is ~6% short. Positioning a
     tall menu from that number pushed its foot below the fold, where the last
     rows could not be reached by scrolling either. offsetHeight ignores the
     transform and already respects max-height. */
  menu.style.maxHeight = ''
  menu.style.maxWidth = 'calc(100vw - 20px)'
  const r = { width: menu.offsetWidth, height: menu.offsetHeight }
  let ty = y
  if (opts && opts.above) ty = y - r.height - 8
  let txPos = x
  if (opts && opts.alignEnd) {
    txPos = x - r.width
  } else if (txPos + r.width > window.innerWidth - 8) {
    txPos = window.innerWidth - r.width - 8
  }
  txPos = Math.max(8, txPos)
  menu.style.left = txPos + 'px'
  menu.style.right = ''
  const top = Math.max(8, Math.min(ty, innerHeight - r.height - 8))
  menu.style.top = top + 'px'
  /* Whatever room is left under the menu is its height budget, so it can
     never hang past the viewport; the sheet variant sizes itself. */
  if (!menu.classList.contains('as-sheet')) {
    menu.style.maxHeight = Math.max(140, innerHeight - top - 8) + 'px'
  }
}
function hideMenu () { $('menu').classList.add('hidden') }
document.addEventListener('click', () => {
  hideMenu()
  $('emoji-panel').classList.add('hidden')
  document.body.classList.remove('emoji-open')
})

function showModal (build, cls) {
  const m = $('modal')
  m.innerHTML = ''
  m.className = 'modal' + (cls ? ' ' + cls : '')
  build(m)
  $('overlay').classList.remove('hidden')
}
function closeModal () { $('overlay').classList.add('hidden') }
window.closeModal = closeModal
window.hideMenu = hideMenu
window.closeDrawer = closeDrawer
$('overlay').onclick = e => { if (e.target === $('overlay')) closeModal() }
function confirmModal (title, okLabel, fn) {
  showModal(m => {
    const h = document.createElement('h3'); h.textContent = title
    const acts = document.createElement('div'); acts.className = 'row-actions'
    const cancel = document.createElement('button'); cancel.type = 'button'; cancel.textContent = 'انصراف'; cancel.onclick = closeModal
    const ok = document.createElement('button'); ok.type = 'button'; ok.className = 'danger-btn'; ok.textContent = okLabel
    ok.onclick = () => { closeModal(); fn() }
    acts.append(cancel, ok)
    m.append(h, acts)
  })
}

let mode = 'login'
let phoneField = null
function phoneHost () {
  const host = $('f-phone-host')
  if (!host) return null
  if (!phoneField && window.PHONE7) {
    phoneField = PHONE7.field(host, {})
  }
  return host
}
function setMode (m) {
  mode = m
  $('tab-login').classList.toggle('active', m === 'login')
  $('tab-register').classList.toggle('active', m === 'register')
  $('f-name').classList.toggle('hidden', m === 'login')
  const ph = phoneHost()
  if (ph) ph.classList.toggle('hidden', m === 'login')
  $('auth-submit').textContent = m === 'login' ? 'ورود' : 'ثبت‌نام'
  $('auth-error').classList.add('hidden')
}
$('tab-login').onclick = () => setMode('login')
$('tab-register').onclick = () => setMode('register')

const NEEDS_SERVER = location.protocol === 'file:' || !!window.MESSENGER_FORCE_SERVER_PROMPT
if ($('f-server')) {
  $('f-server').value = API_BASE
  if (API_BASE || NEEDS_SERVER) $('f-server').classList.remove('hidden')
  $('server-toggle').onclick = () => $('f-server').classList.toggle('hidden')
  $('f-server').onchange = () => setServerBase($('f-server').value)
}
$('auth-form').onsubmit = async e => {
  e.preventDefault()
  const btn = $('auth-submit')
  btn.disabled = true
  try {
    if ($('f-server') && !$('f-server').classList.contains('hidden')) setServerBase($('f-server').value)
    const payload = { username: $('f-username').value, password: $('f-password').value }
    if (mode === 'register') {
      payload.name = $('f-name').value
      if (phoneField) {
        const r = phoneField.paint()
        if (!r.ok) { btn.disabled = false; return }
        if (!r.empty) {
          payload.phone = r.e164
          payload.phoneCountry = r.country
        }
      }
    }
    const { token, user } = await api(mode, payload)
    S.token = token; S.me = user
    localStorage.setItem('token', token)
    enterMain()
  } catch (err) {
    $('auth-error').textContent = err.message
    $('auth-error').classList.remove('hidden')
  } finally { btn.disabled = false }
}
const recFa = (n) => String(n).replace(/[0-9]/g, d => '۰۱۲۳۴۵۶۷۸۹'[d])
const recWords = (t) => String(t || '').trim().split(/\s+/).filter(Boolean)

function recoverGate () {
  const M = window.TG11 && TG11.modal
  if (!M) { alert('بازیابی در دسترس نیست'); return }
  M('بازیابی حساب', (body, close) => {
    const wrap = document.createElement('div')
    wrap.className = 'rec-form'

    const note = document.createElement('p')
    note.className = 'rec-note'
    note.textContent = '۱۲ کلمهٔ پشتیبان خود را به ترتیب وارد کنید. پس از بازیابی، رمز تازه جایگزین می‌شود، دومرحله‌ای خاموش می‌شود و دستگاه‌های دیگر خارج می‌شوند.'

    const u = document.createElement('input')
    u.placeholder = 'نام کاربری'
    u.dir = 'ltr'
    u.value = ($('f-username') && $('f-username').value) || ''

    const w = document.createElement('textarea')
    w.placeholder = '۱۲ کلمه را با فاصله وارد کنید'
    w.rows = 3
    w.dir = 'ltr'

    const cnt = document.createElement('div')
    cnt.className = 'rec-count'
    cnt.textContent = recFa(0) + ' از ۱۲ کلمه'

    const np = document.createElement('input')
    np.type = 'password'
    np.placeholder = 'رمز تازه'

    const err = document.createElement('div')
    err.className = 'error hidden'

    const go = document.createElement('button')
    go.className = 'btn rec-go'
    go.type = 'button'
    go.textContent = 'بازیابی حساب'

    w.oninput = () => {
      const n = recWords(w.value).length
      cnt.textContent = recFa(n) + ' از ۱۲ کلمه'
      cnt.classList.toggle('ok', n === 12)
    }

    go.onclick = async () => {
      const list = recWords(w.value)
      err.classList.add('hidden')
      if (!u.value.trim() || list.length < 12) {
        err.textContent = 'نام کاربری و هر ۱۲ کلمه لازم است'
        err.classList.remove('hidden')
        wrap.classList.remove('shake'); void wrap.offsetWidth; wrap.classList.add('shake')
        return
      }
      if (np.value.length < 4) {
        err.textContent = 'رمز تازه حداقل ۴ کاراکتر باشد'
        err.classList.remove('hidden')
        wrap.classList.remove('shake'); void wrap.offsetWidth; wrap.classList.add('shake')
        return
      }
      go.disabled = true
      go.classList.add('busy')
      try {
        const r = await api('recover', {
          username: u.value.trim().replace(/^@/, ''),
          phrase: list.join(' '),
          newPassword: np.value,
        })
        S.token = r.token
        S.me = r.user
        localStorage.setItem('token', r.token)
        close()
        await enterMain()
        const fresh = r.recoveryWords || recWords(r.recoveryPhrase)
        if (fresh.length && TG11.phraseGate) setTimeout(() => TG11.phraseGate(fresh), 350)
      } catch (e) {
        err.textContent = (e && e.message) || 'بازیابی انجام نشد'
        err.classList.remove('hidden')
        wrap.classList.remove('shake'); void wrap.offsetWidth; wrap.classList.add('shake')
      } finally {
        go.disabled = false
        go.classList.remove('busy')
      }
    }

    wrap.append(note, u, w, cnt, np, err, go)
    body.appendChild(wrap)
    setTimeout(() => u.focus(), 120)
  })
}

if ($('recover-link')) $('recover-link').onclick = recoverGate

function logout () {
  if (window.ACCOUNTS && window.S && S.me && S.me.id) {
    ACCOUNTS.remove(S.me.id)
    return
  }
  try { if (window.S && S.me && S.me.id && window.ChatLock && ChatLock.forget) ChatLock.forget(S.me.id) } catch (e) {}
  localStorage.removeItem('token')
  localStorage.removeItem('chatsCache')
  localStorage.removeItem('lastUser')
  const done = () => location.reload()
  if (window.VAULT) {
    let fired = false
    const once = () => { if (!fired) { fired = true; done() } }
    setTimeout(once, 900)
    VAULT.wipe().then(once, once)
  } else done()
}

async function enterMain () {
  $('auth').classList.add('hidden')
  $('main').classList.remove('hidden')
  try { await loadChats() } catch (e) {}
  loadFolders()
  loadContactIds()
  if (window.STICKERS7) STICKERS7.load()
  connect()
  registerDevice()
  askNotifOnce()
}

async function registerDevice () {
  try {
    const id = deviceId()
    const platform = window.Capacitor ? (window.Capacitor.getPlatform ? window.Capacitor.getPlatform() : 'android') : 'web'
    await api('devices', { deviceId: id, platform, name: navigator.userAgent.slice(0, 60), pushToken: window.MESSENGER_PUSH_TOKEN || null })
  } catch {}
}

async function refreshChats () { try { await loadChats() } catch {} }

let coldRetry = 0
function retryChatsSoon () {
  if (coldRetry >= 6) return
  coldRetry += 1
  const wait = Math.min(30000, 2000 * Math.pow(2, coldRetry - 1))
  setTimeout(async () => {
    if (!S.token) return
    try {
      await loadChats()
      coldRetry = 0
    } catch (e) { retryChatsSoon() }
  }, wait)
}

function applyChats (chats, cache) {
  S.chats.clear()
  for (const c of chats) S.chats.set(c.id, c)
  renderChatList()
  if (S.active && S.chats.has(S.active)) { updateChatHead(); updatePinBar() }
  else if (S.active && !S.chats.has(S.active)) closeChat()
  if (cache !== false) {
    if (window.VAULT && !VAULT.isOff()) {
      VAULT.saveChats(chats)
      VAULT.prune(chats.map(c => c.id))
    } else {
      try { localStorage.setItem('chatsCache', JSON.stringify(chats.slice(0, 40))) } catch (e) {}
    }
  }
  try { window.dispatchEvent(new Event('mrx-app-ready')) } catch (e) {}
  if (window.Stories && Stories.load) {
    try { Stories.load() } catch (_) {}
  }
}

function paintCachedChats () {
  try {
    const raw = localStorage.getItem('chatsCache')
    if (!raw) return false
    const chats = JSON.parse(raw)
    if (!Array.isArray(chats) || !chats.length) return false
    applyChats(chats, false)
    return true
  } catch (e) { return false }
}

async function paintVaultChats () {
  if (!window.VAULT || VAULT.isOff()) return false
  try {
    const list = await VAULT.loadChats()
    if (!Array.isArray(list) || !list.length) return false
    if (S.chats.size > 0) return false
    applyChats(list, false)
    return true
  } catch (e) { return false }
}

async function loadChats () {
  if (S.chatsPrefetched && Date.now() - S.chatsPrefetched < 1500) {
    S.chatsPrefetched = 0
    return
  }
  const { chats } = await api('chats')
  applyChats(chats)
}
function sortedChats () {
  return [...S.chats.values()].sort((a, b) => {
    if (!!b.pinnedChat - !!a.pinnedChat) return (!!b.pinnedChat) - (!!a.pinnedChat)
    return b.sortKey - a.sortKey
  })
}
let FOLDER = 'all'
S.folders = S.folders || []
function chatInFolder (c, f) {
  if (f === 'archived') return !!c.archived
  if (c.archived) return false
  if (f === 'all') return true
  if (f === 'unread') return c.unread > 0
  if (f === 'private') return c.type === 'private' || c.type === 'saved'
  if (f === 'groups') return c.type === 'group'
  if (f === 'channels') return c.type === 'channel'
  if (typeof f === 'string' && f.startsWith('f:')) {
    const fo = S.folders.find(x => x.id === f.slice(2))
    return !!(fo && fo.chatIds && fo.chatIds.includes(c.id))
  }
  return true
}
async function loadFolders () {
  try { const d = await api('folders'); S.folders = d.folders || []; renderFolders() } catch (e) {}
}
function renderFolders () {
  const bar = $('folders')
  const defs = [['all', 'همه', null], ['unread', 'خوانده‌نشده', 'bell'], ['private', 'خصوصی', 'user'], ['groups', 'گروه‌ها', 'users'], ['channels', 'کانال‌ها', 'megaphone']]
  for (const fo of (S.folders || [])) defs.push(['f:' + fo.id, fo.title, fo.emoji || 'folder'])
  if ([...S.chats.values()].some(c => c.archived)) defs.push(['archived', 'بایگانی', 'archive'])
  else if (FOLDER === 'archived') FOLDER = 'all'
  if (!defs.some(d => d[0] === FOLDER)) FOLDER = 'all'
  /* Reuse the existing chips instead of rebuilding the strip.

     renderChatList() calls this on every repaint - a new message, a read
     receipt, a presence change. Clearing the container each time handed back a
     brand new button, which meant the glass runtime lost the classes and
     custom properties it had written on the old one, and the pressed chip came
     back flat with the accent reset to its default. Keying by folder id keeps
     the same node alive for the lifetime of the folder, so only the parts that
     actually changed get touched. */
  const chips = new Map()
  for (const el of [...bar.children]) {
    // Decorative selection layers are owned by the motion runtime, not folders.
    // Keeping the glass drop attached lets it animate immediately on selection.
    if (el.classList.contains('lq-drop') || el.classList.contains('tab-morph-indicator')) continue
    const k = el.dataset ? el.dataset.fid : null
    if (k && !chips.has(k)) chips.set(k, el)
    else el.remove()
  }
  let at = 0
  for (const [id, label, ic] of defs) {
    let btn = chips.get(id)
    if (btn) {
      chips.delete(id)
    } else {
      btn = document.createElement('button')
      btn.type = 'button'
      btn.dataset.fid = id
      if (ic && ICONS[ic]) {
        const s = document.createElement('span')
        s.className = 'ft-ic'
        s.innerHTML = icon(ic, 14)
        btn.appendChild(s)
      }
      const t = document.createElement('span')
      t.className = 'ft-label'
      btn.appendChild(t)
    }
    /* className is assigned rather than rewritten so the runtime classes the
       glass layer owns (lg-on, lg-hold, lg-rel) survive the repaint. */
    btn.classList.toggle('active', FOLDER === id)
    btn.classList.add('folder-tab')
    const t = btn.querySelector('.ft-label')
    if (t && t.textContent !== label) t.textContent = label
    let n = 0
    if (id !== 'archived') {
      n = [...S.chats.values()].filter(ch => chatInFolder(ch, id) && ch.unread > 0 && !ch.muted).length
    }
    let bd = btn.querySelector('.f-badge')
    if (n) {
      if (!bd) { bd = document.createElement('span'); bd.className = 'f-badge'; btn.appendChild(bd) }
      const txt = faNum(n)
      if (bd.textContent !== txt) bd.textContent = txt
    } else if (bd) {
      bd.remove()
    }
    btn.onclick = () => { FOLDER = id; renderChatList() }
    btn.oncontextmenu = e => { e.preventDefault(); if (window.TG6) TG6.foldersModal() }
    if (bar.children[at] !== btn) bar.insertBefore(btn, bar.children[at] || null)
    at++
  }
  for (const el of chips.values()) el.remove()
  bar.classList.toggle('hidden', defs.length < 2)
}
window.ChatSelect = {
  active: false,
  selected: new Set(),
  toggle: function () {
    if (this.active) this.end(); else this.start()
  },
  start: function () {
    this.active = true
    this.selected.clear()
    const list = $('chat-list')
    if (list) list.classList.add('chat-sel-mode')
    const btn = $('chat-select-btn')
    if (btn) {
      btn.classList.add('active')
      btn.title = tr('لغو انتخاب', 'Cancel selection')
    }
    this.updateBar()
  },
  end: function () {
    this.active = false
    this.selected.clear()
    const list = $('chat-list')
    if (list) {
      list.classList.remove('chat-sel-mode')
      list.querySelectorAll('.chat-item.selected').forEach(el => el.classList.remove('selected'))
    }
    const btn = $('chat-select-btn')
    if (btn) {
      btn.classList.remove('active')
      btn.title = tr('انتخاب گفتگوها', 'Select Chats')
    }
    const bar = $('chat-sel-bar')
    if (bar) bar.classList.add('hidden')
  },
  toggleChat: function (chatId) {
    if (!this.active || !chatId) return
    if (this.selected.has(chatId)) this.selected.delete(chatId)
    else this.selected.add(chatId)
    const item = document.querySelector('.chat-item[data-chat="' + chatId + '"]')
    if (item) item.classList.toggle('selected', this.selected.has(chatId))
    this.updateBar()
  },
  updateBar: function () {
    let bar = $('chat-sel-bar')
    if (!bar) {
      bar = document.createElement('div')
      bar.id = 'chat-sel-bar'
      bar.className = 'chat-sel-bar'
      bar.innerHTML = '<div class="csb-info"><button type="button" class="icon-btn csb-cancel">✕</button><span class="csb-count"></span></div>' +
        '<div class="csb-acts">' +
        '<button type="button" class="icon-btn csb-read" title="' + tr('علامت خوانده‌شده', 'Mark as read') + '">' + (icon('readall', 19) || '✓') + '</button>' +
        '<button type="button" class="icon-btn csb-mute" title="' + tr('بی‌صدا کردن', 'Mute') + '">' + (icon('bellOff', 19) || '🔇') + '</button>' +
        '<button type="button" class="icon-btn csb-del danger" title="' + tr('حذف گفتگوها', 'Delete') + '">' + (icon('trash', 19) || '🗑') + '</button>' +
        '</div>'
      const side = $('sidebar')
      if (side) side.appendChild(bar)

      bar.querySelector('.csb-cancel').onclick = () => window.ChatSelect.end()
      bar.querySelector('.csb-read').onclick = () => {
        const ids = Array.from(window.ChatSelect.selected)
        ids.forEach(cid => {
          const c = S.chats.get(cid)
          if (c && c.lastSeq) api('read', { chatId: cid, maxSeq: c.lastSeq }).catch(() => {})
        })
        toast(tr('گفتگوها خوانده شدند', 'Marked as read'))
        window.ChatSelect.end()
      }
      bar.querySelector('.csb-mute').onclick = () => {
        const ids = Array.from(window.ChatSelect.selected)
        ids.forEach(cid => {
          api('pref', { chatId: cid, muted: true }).catch(() => {})
        })
        toast(tr('گفتگوها بی‌صدا شدند', 'Muted'))
        window.ChatSelect.end()
      }
      bar.querySelector('.csb-del').onclick = () => {
        const ids = Array.from(window.ChatSelect.selected)
        if (!ids.length) return
        const msg = tr('آیا می‌خواهید این گفتگوها حذف شوند؟', 'Are you sure you want to delete selected chats?')
        const doDel = () => {
          ids.forEach(cid => {
            if (cid !== 'public') api('leave', { chatId: cid }).catch(() => {})
          })
          window.ChatSelect.end()
        }
        if (typeof confirmModal === 'function') {
          confirmModal(msg, tr('حذف', 'Delete'), doDel)
        } else if (confirm(msg)) {
          doDel()
        }
      }
    }
    bar.classList.toggle('hidden', !this.active)
    const count = this.selected.size
    const cntEl = bar.querySelector('.csb-count')
    if (cntEl) cntEl.textContent = faNum(count) + ' ' + tr('گفتگو انتخاب شد', 'chats selected')
  }
}

function createChatItem (c) {
  const el = document.createElement('div')
  el.className = 'chat-item' + (c.id === S.active ? ' active' : '')
  el.dataset.chatId = c.id
  el.setAttribute('data-chat', c.id)
  if (S.mentions.get(c.id)) el.classList.add('has-mention')
  if (window.ChatSelect && window.ChatSelect.active && window.ChatSelect.selected.has(c.id)) {
    el.classList.add('selected')
  }
  const selCheck = document.createElement('div')
  selCheck.className = 'ci-sel-check'
  selCheck.innerHTML = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>'
  el.appendChild(selCheck)
  el.appendChild(chatAvatar(c))
  const body = document.createElement('div')
  body.className = 'ci-body'
  const top = document.createElement('div')
  top.className = 'ci-top'
  const nm = document.createElement('div')
  nm.className = 'name'
  if (c.type === 'group' && c.id !== 'public') nm.appendChild(iconSpan('users', 15, 'ci-type-icon'))
  if (c.type === 'channel') nm.appendChild(iconSpan('megaphone', 15, 'ci-type-icon'))
  if (c.secret) { const lk = iconSpan('lock', 14, 'chat-secret-lock'); lk.title = tr('چت سرّی'); lk.setAttribute('aria-label', tr('چت سرّی')); nm.appendChild(lk) }
  const nmText = document.createElement('span')
  nmText.className = 'ci-name-text'
  nmText.textContent = chatTitle(c)
  nm.appendChild(nmText)
  if (isVerifiedAccount(c.id, (c.peer && c.peer.username) || c.username, (c.peer && c.peer.superAdmin) || (c.peer && c.peer.username === 'iamamir'))) {
    nm.appendChild(verifiedBadge())
  }
  if (c.muted) nm.appendChild(iconSpan('bellOff', 14, 'ci-type-icon'))
  const tm = document.createElement('div')
  tm.className = 'time'
  tm.textContent = c.last ? fmtTime(c.last.sentAt) : ''
  top.append(nm, tm)
  const bottom = document.createElement('div')
  bottom.className = 'ci-last'
  const lastEl = document.createElement('div')
  lastEl.className = 'sub'
  const typing = S.typing.get(c.id)
  const draft = DRAFTS[c.id]
  if (typing && typing.size) {
    lastEl.className = 'typing-hint'
    const k = [...typing.values()][0]
    const kk = k && k.kind
    lastEl.textContent = kk === 'voice' ? 'در حال ضبط صدا'
      : kk === 'video' ? 'در حال ضبط ویدیو'
        : kk === 'photo' ? 'در حال فرستادن عکس'
          : kk === 'file' ? 'در حال فرستادن فایل'
            : 'در حال نوشتن'
    lastEl.appendChild(tdots())
  } else if (draft && c.id !== S.active) {
    const d1 = document.createElement('span'); d1.className = 'draft'; d1.textContent = 'پیش‌نویس: '
    lastEl.append(d1, document.createTextNode(draft))
  } else if (c.last) {
    const myId = S.me ? S.me.id : null
    const pre = c.last.service ? ''
      : (myId && c.last.authorId === myId) ? 'شما: '
        : (c.type !== 'private' && c.type !== 'saved' ? c.last.authorName + ': ' : '')
    lastEl.textContent = pre + previewOf(c.last)
    if (window.EMOJIIMG && typeof EMOJIIMG.walk === 'function') {
      try { EMOJIIMG.walk(lastEl) } catch (_) {}
    }
  } else lastEl.textContent = c.type === 'saved' ? 'یادداشت‌های شخصی شما' : 'گفتگو را شروع کنید'
  bottom.appendChild(lastEl)
  if (c.reactionBadge) {
    const b = document.createElement('div')
    b.className = 'badge reaction-badge'
    b.textContent = c.reactionBadge
    bottom.appendChild(b)
  }
  if (c.unread > 0) {
    const b = document.createElement('div')
    b.className = 'badge' + (c.muted ? ' muted' : '')
    b.textContent = faNum(c.unread)
    bottom.appendChild(b)
  } else if (c.pinnedChat) {
    bottom.appendChild(iconSpan('pin', 15, 'ci-pin'))
  }
  body.append(top, bottom)
  el.appendChild(body)
  el.onclick = () => {
    if (window.ChatSelect && window.ChatSelect.active) {
      window.ChatSelect.toggleChat(c.id)
      return
    }
    openChat(c.id)
  }
  el.oncontextmenu = e => {
    if (e.target && e.target.closest && e.target.closest('.avatar')) {
      e.preventDefault()
      return
    }
    e.preventDefault()
    chatMenu(e.clientX, e.clientY, c)
  }
  return el
}

function renderChatList () {
  renderFolders()
  const list = $('chat-list')
  if (!list) return
  const existing = new Map()
  for (let i = 0; i < list.children.length; i++) {
    const ch = list.children[i]
    if (ch.dataset && ch.dataset.chatId) existing.set(ch.dataset.chatId, ch)
  }

  let index = 0
  for (const c of sortedChats()) {
    if (!chatInFolder(c, FOLDER)) continue
    let el = existing.get(c.id)
    if (el) {
      existing.delete(c.id)
      el.classList.toggle('active', c.id === S.active)
      el.classList.toggle('has-mention', !!S.mentions.get(c.id))

      const nmText = el.querySelector('.ci-name-text')
      const targetTitle = chatTitle(c)
      if (nmText && nmText.textContent !== targetTitle) nmText.textContent = targetTitle

      const av = el.querySelector('.avatar')
      if (av) {
        const isOnline = c.type === 'private' && c.peer && c.peer.online
        let dot = av.querySelector('.dot')
        if (isOnline && !dot) av.appendChild(Object.assign(document.createElement('span'), { className: 'dot' }))
        else if (!isOnline && dot) dot.remove()
      }

      const tm = el.querySelector('.time')
      const tmStr = c.last ? fmtTime(c.last.sentAt) : ''
      if (tm && tm.textContent !== tmStr) tm.textContent = tmStr

      const lastEl = el.querySelector('.ci-last .sub, .ci-last .typing-hint')
      if (lastEl) {
        const typing = S.typing.get(c.id)
        const draft = DRAFTS[c.id]
        if (typing && typing.size) {
          lastEl.className = 'typing-hint'
          const k = [...typing.values()][0]
          const kk = k && k.kind
          lastEl.textContent = kk === 'voice' ? 'در حال ضبط صدا'
            : kk === 'video' ? 'در حال ضبط ویدیو'
              : kk === 'photo' ? 'در حال فرستادن عکس'
                : kk === 'file' ? 'در حال فرستادن فایل'
                  : 'در حال نوشتن'
          lastEl.appendChild(tdots())
        } else if (draft && c.id !== S.active) {
          lastEl.className = 'sub'
          lastEl.innerHTML = ''
          const d1 = document.createElement('span'); d1.className = 'draft'; d1.textContent = 'پیش‌نویس: '
          lastEl.append(d1, document.createTextNode(draft))
        } else if (c.last) {
          lastEl.className = 'sub'
          const myId = S.me ? S.me.id : null
          const pre = c.last.service ? ''
            : (myId && c.last.authorId === myId) ? 'شما: '
              : (c.type !== 'private' && c.type !== 'saved' ? c.last.authorName + ': ' : '')
          const previewText = pre + previewOf(c.last)
          if (lastEl.textContent !== previewText) {
            lastEl.textContent = previewText
            if (window.EMOJIIMG && typeof EMOJIIMG.walk === 'function') {
              try { EMOJIIMG.walk(lastEl) } catch (_) {}
            }
          }
        } else {
          lastEl.className = 'sub'
          const defTxt = c.type === 'saved' ? 'یادداشت‌های شخصی شما' : 'گفتگو را شروع کنید'
          if (lastEl.textContent !== defTxt) lastEl.textContent = defTxt
        }
      }

      const bottom = el.querySelector('.ci-last')
      if (bottom) {
        let rxBadge = bottom.querySelector('.reaction-badge')
        if (c.reactionBadge) {
          if (!rxBadge) {
            rxBadge = document.createElement('div')
            rxBadge.className = 'badge reaction-badge'
            bottom.appendChild(rxBadge)
          }
          if (rxBadge.textContent !== c.reactionBadge) rxBadge.textContent = c.reactionBadge
        } else if (rxBadge) {
          rxBadge.remove()
        }

        let unreadBadge = bottom.querySelector('.badge:not(.reaction-badge)')
        if (c.unread > 0) {
          if (!unreadBadge) {
            unreadBadge = document.createElement('div')
            bottom.appendChild(unreadBadge)
          }
          unreadBadge.className = 'badge' + (c.muted ? ' muted' : '')
          const unreadStr = faNum(c.unread)
          if (unreadBadge.textContent !== unreadStr) unreadBadge.textContent = unreadStr
        } else if (unreadBadge) {
          unreadBadge.remove()
        }

        let pinIcon = bottom.querySelector('.ci-pin')
        if (c.pinnedChat && c.unread <= 0) {
          if (!pinIcon) bottom.appendChild(iconSpan('pin', 15, 'ci-pin'))
        } else if (pinIcon) {
          pinIcon.remove()
        }
      }
    } else {
      el = createChatItem(c)
    }

    if (list.children[index] !== el) {
      list.insertBefore(el, list.children[index] || null)
    }
    index++
  }

  for (const remaining of existing.values()) {
    remaining.remove()
  }
}
function chatMenu (x, y, c, opts) {
  const items = []
  const prefUndo = (patch, label, ico) => undoable(
    label,
    () => { Object.assign(c, patch.local); renderChatList() },
    () => api('pref', Object.assign({ chatId: c.id }, patch.remote)),
    () => { Object.assign(c, patch.undo); renderChatList() },
    ico
  )
  items.push(c.pinnedChat
    ? { icon: 'unpin', label: tr('برداشتن از سنجاق', 'Unpin'), fn: () => prefUndo({ local: { pinnedChat: false }, remote: { pinned: false }, undo: { pinnedChat: true } }, tr('سنجاق برداشته شد', 'Unpinned'), 'unpin') }
    : { icon: 'pin', label: tr('سنجاق در فهرست', 'Pin to top'), fn: () => prefUndo({ local: { pinnedChat: true }, remote: { pinned: true }, undo: { pinnedChat: false } }, tr('گفتگو سنجاق شد', 'Pinned'), 'pin') })
  items.push(c.muted
    ? { icon: 'bell', label: tr('باصدا کردن', 'Unmute'), fn: () => api('pref', { chatId: c.id, muted: false }).catch(e => toast(e.message)) }
    : { icon: 'bellOff', label: tr('بی‌صدا کردن', 'Mute'), fn: () => api('pref', { chatId: c.id, muted: true }).catch(e => toast(e.message)) })
  items.push(c.archived
    ? { icon: 'unarchive', label: tr('خروج از بایگانی', 'Unarchive'), fn: () => prefUndo({ local: { archived: false }, remote: { archived: false }, undo: { archived: true } }, tr('از بایگانی درآمد', 'Unarchived'), 'unarchive') }
    : { icon: 'archive', label: tr('بایگانی', 'Archive'), fn: () => prefUndo({ local: { archived: true }, remote: { archived: true }, undo: { archived: false } }, tr('به بایگانی رفت', 'Archived'), 'archive') })
  if (c.unread > 0) {
    items.push({ icon: 'readall', label: tr('خوانده شد', 'Mark as read'), fn: () => api('read', { chatId: c.id, maxSeq: c.lastSeq }).catch(e => toast(e.message)) })
  } else if (c.lastSeq > 0) {
    items.push({ icon: 'bell', label: tr('علامت خوانده‌نشده'), fn: async () => {
      try { await api('markUnread', { chatId: c.id }); c.unread = 1; renderChatList() } catch (e) { toast(e.message) }
    } })
  }
  if (c.type === 'private') {
    const ci = contactItem(c)
    if (ci) items.push(ci)
    items.push({ icon: 'phone', label: 'تماس صوتی', fn: () => window.CALL7 && CALL7.start(c.id, false) })
    items.push({ icon: 'video', label: 'تماس تصویری', fn: () => window.CALL7 && CALL7.start(c.id, true) })
    if (!c.secret && c.peer && window.E2ECHAT && E2ECHAT.ok) {
      items.push({ icon: 'lock', label: 'چت سرّی', fn: () => E2ECHAT.startWith(c.peer.id) })
    }
  }
  if (c.type === 'group' || c.type === 'channel') {
    items.push({ icon: 'phone', label: window.CALLG && CALLG.isLive(c.id) ? 'پیوستن به تماس گروهی' : 'تماس گروهی', fn: () => window.CALLG && CALLG.join(c.id, false) })
    items.push({ icon: 'video', label: 'تماس تصویری گروهی', fn: () => window.CALLG && CALLG.join(c.id, true) })
    if (c.isAdmin || c.creatorId === S.me.id) items.push({ icon: 'gear', label: 'مدیریت و دسترسی‌ها', fn: () => window.TG6 && TG6.adminPanel(c.id) })
    items.push({ icon: 'link', label: 'لینک دعوت', fn: () => window.TG6 && TG6.inviteModal(c.id) })
  }
  if (c.unread > 0) {
    items.push({ icon: 'readall', label: 'علامت خوانده‌شده', fn: async () => { await api('read', { chatId: c.id, maxSeq: c.lastSeq }); c.unread = 0; c.readSeq = c.lastSeq; renderChatList() } })
  }
  const canClear = c.id !== 'public' && (!(c.type === 'group' || c.type === 'channel') || c.creatorId === S.me.id)
  if (canClear) {
    items.push({ icon: 'eraser', label: 'پاک‌کردن تاریخچه', fn: () => confirmModal('تاریخچهٔ «' + c.title + '» برای همه پاک شود؟', 'پاک شود', () => api('clear', { chatId: c.id }).catch(e => toast(e.message))) })
  }
  if (c.type === 'private' && c.peer) {
    items.push(c.blocked
      ? { icon: 'lock', label: 'رفع مسدودی', fn: () => api('block', { userId: c.peer.id, block: false }).catch(e => toast(e.message)) }
      : { icon: 'lock', label: 'مسدود کردن', danger: true, fn: () => confirmModal('«' + c.title + '» مسدود شود؟', 'مسدود کردن', () => api('block', { userId: c.peer.id, block: true }).catch(e => toast(e.message))) })
  }
  if (c.id !== 'public') {
    const lbl = c.type === 'group' ? 'ترک گروه' : c.type === 'channel' ? 'ترک کانال' : 'حذف گفتگو'
    items.push({ icon: 'trash', label: lbl, danger: true, fn: () => confirmModal(lbl + ' «' + c.title + '»؟', lbl, () => api('leave', { chatId: c.id }).catch(e => toast(e.message))) })
    if (c.type === 'private') {
      items.push({
        icon: 'trash',
        label: 'حذف برای هر دو طرف',
        danger: true,
        fn: () => confirmModal(
          'گفتگو با «' + c.title + '» برای هر دو نفر پاک شود؟ این کار بازگشت‌پذیر نیست.',
          'حذف برای هر دو',
          () => api('leave', { chatId: c.id, forBoth: true }).catch(e => toast(e.message))
        )
      })
    }
  }
  showMenu(x, y, items, opts)
}

let searchTimer = null
$('search').oninput = () => {
  clearTimeout(searchTimer)
  const q = $('search').value.trim()
  if (!q) { $('search-results').classList.add('hidden'); $('chat-list').classList.remove('hidden'); return }
  searchTimer = setTimeout(() => renderSearch(q), 250)
}
function joinFoundChat (c, q) {
  const key = c.invite || c.username || q
  const title = c.title || ''
  confirmModal('عضویت در «' + title + '»؟', 'عضو شدن', async () => {
    try {
      const d = await api('join', { invite: key })
      const id = (d && (d.id || d.chatId)) || c.id
      $('search').value = ''
      $('search-results').classList.add('hidden')
      $('chat-list').classList.remove('hidden')
      try { await loadChats() } catch (e) {}
      openChat(id)
    } catch (e) { toast(e.message) }
  })
}

async function renderSearch (q) {
  const box = $('search-results')
  box.innerHTML = ''
  const ql = q.toLowerCase()
  for (const c of sortedChats()) {
    const titleMatch = c.title && c.title.toLowerCase().includes(ql)
    const userMatch = c.username && c.username.toLowerCase().includes(ql)
    const peerMatch = c.peer && ((c.peer.name && c.peer.name.toLowerCase().includes(ql)) || (c.peer.username && c.peer.username.toLowerCase().includes(ql)))
    if (!titleMatch && !userMatch && !peerMatch) continue
    const el = document.createElement('div')
    el.className = 'chat-item'
    el.appendChild(chatAvatar(c))
    const b = document.createElement('div'); b.className = 'ci-body'
    const nm = document.createElement('div'); nm.className = 'name'; nm.textContent = chatTitle(c)
    b.appendChild(nm)
    el.appendChild(b)
    el.onclick = () => { $('search').value = ''; box.classList.add('hidden'); $('chat-list').classList.remove('hidden'); openChat(c.id) }
    box.appendChild(el)
  }
  try {
    const { users } = await api('users?q=' + encodeURIComponent(q))
    if (users.length) {
      const h = document.createElement('div'); h.className = 'info-section-title'; h.textContent = tr('کاربران', 'Users')
      box.appendChild(h)
      for (const u of users) {
        const el = document.createElement('div')
        el.className = 'chat-item'
        el.appendChild(avatarEl(u))
        const b = document.createElement('div'); b.className = 'ci-body'
        const nm = document.createElement('div'); nm.className = 'name'; nm.textContent = u.name
        const un = document.createElement('div'); un.className = 'sub'; un.dir = 'ltr'; un.style.textAlign = 'end'; un.textContent = '@' + u.username
        b.append(nm, un)
        el.appendChild(b)
        el.onclick = () => { $('search').value = ''; box.classList.add('hidden'); $('chat-list').classList.remove('hidden'); openUserChat(u) }
        box.appendChild(el)
      }
    }
  } catch {}
  let gs = null
  try { gs = await api('search?q=' + encodeURIComponent(q)) } catch (e) {}
  const found = (gs && Array.isArray(gs.chats) ? gs.chats : []).filter(c => c && c.id && !S.chats.has(c.id))
  if (found.length) {
    const h = document.createElement('div'); h.className = 'info-section-title'; h.textContent = tr('گفتگوهای عمومی', 'Public Chats')
    box.appendChild(h)
    for (const c of found.slice(0, 12)) {
      const el = document.createElement('div')
      el.className = 'chat-item'
      el.appendChild(chatAvatar({ id: c.id, title: c.title || '', type: c.type, avatar: c.avatar || null }))
      const b = document.createElement('div'); b.className = 'ci-body'
      const nm = document.createElement('div'); nm.className = 'name'; nm.textContent = c.title || ''
      const sub = document.createElement('div'); sub.className = 'sub'
      sub.textContent = c.username
        ? '@' + c.username
        : (c.type === 'channel' ? 'کانال' : 'گروه')
      if (c.username) { sub.dir = 'ltr'; sub.style.textAlign = 'end' }
      b.append(nm, sub)
      el.appendChild(b)
      el.onclick = () => joinFoundChat(c, q)
      box.appendChild(el)
    }
  }
  try { if (window.TG6) await TG6.globalMessageSearch(q, box, gs) } catch {}
  if (!box.children.length) {
    const d = document.createElement('div'); d.className = 'sub'; d.style.padding = '20px'; d.style.textAlign = 'center'; d.textContent = 'چیزی پیدا نشد'
    box.appendChild(d)
  }
  box.classList.remove('hidden')
  $('chat-list').classList.add('hidden')
}
async function openUserChat (u) {
  try {
    if (!u) return
    if (typeof u === 'string') u = /^@/.test(u) ? { username: u.slice(1) } : { id: u }
    const pid = u.id || u.userId || u._id || ''
    const pun = String(u.username || '').replace(/^@/, '')
    if (!pid && !pun) { toast('کاربر پیدا نشد'); return }
    if (S.me && pid && pid === S.me.id) { const sv = await api('saved'); S.chats.set(sv.id, sv); renderChatList(); openChat(sv.id); return }
    const d = await api('chats', { peerId: pid, username: pun })
    S.chats.set(d.id, d)
    renderChatList()
    openChat(d.id)
  } catch (e) { toast(e.message) }
}

$('menu-btn').onclick = () => { buildDrawer(); $('drawer-wrap').classList.remove('hidden') }
$('drawer-wrap').onclick = e => { if (e.target === $('drawer-wrap')) closeDrawer() }
function closeDrawer () { $('drawer-wrap').classList.add('hidden') }
function drawerItem (ic, label, fn, endEl) {
  const el = document.createElement('div')
  el.className = 'drawer-item'
  const i = document.createElement('span'); i.className = 'di-icon'; i.innerHTML = icon(ic, 22)
  const t = document.createElement('span'); t.textContent = tr(label)
  el.append(i, t)
  if (endEl) { endEl.classList.add('di-end'); el.appendChild(endEl) }
  if (fn) el.onclick = fn
  return el
}
function switchEl (on, fn) {
  const sw = document.createElement('div')
  sw.className = 'switch' + (on ? ' on' : '')
  sw.onclick = e => { e.stopPropagation(); const now = !sw.classList.contains('on'); sw.classList.toggle('on', now); fn(now) }
  return sw
}
function isDarkNow () {
  return !document.body.classList.contains('light')
}

function setDarkMode (on) {
  try { if (window.THEMES7 && THEMES7.current && THEMES7.current()) THEMES7.clear() } catch (e) {}
  SET.theme = on ? 'dark' : 'light'
  saveSet()
  applySettings()
  if (typeof window.applyLook === 'function') { try { window.applyLook() } catch (e) {} }
}
window.isDarkNow = isDarkNow
window.setDarkMode = setDarkMode

function buildDrawer () {
  const d = $('drawer')
  d.innerHTML = ''
  const me = document.createElement('div')
  me.className = 'drawer-me'
  me.appendChild(avatarEl(S.me, 'sm'))
  const nm = document.createElement('div'); nm.className = 'name'; nm.textContent = S.me.name
  const un = document.createElement('div'); un.className = 'sub'; un.dir = 'ltr'; un.style.textAlign = 'start'; un.textContent = '@' + S.me.username
  me.append(nm, un)
  me.onclick = () => { closeDrawer(); openSettings() }
  d.appendChild(me)
  d.appendChild(drawerItem('bookmark', tr('پیام‌های ذخیره‌شده', 'Saved Messages'), async () => {
    closeDrawer()
    try { const dd = await api('saved', {}); S.chats.set(dd.id, dd); renderChatList(); openChat(dd.id) } catch (e) { toast(e.message) }
  }))
  d.appendChild(drawerItem('user', tr('مخاطبین', 'Contacts'), () => { closeDrawer(); contactsModal() }))
  d.appendChild(drawerItem('link', tr('پیوستن با لینک یا نام کاربری', 'Join by Link or Username'), () => { closeDrawer(); joinByIdModal() }))
  d.appendChild(drawerItem('clock', tr('پیام‌های زمان‌بندی‌شده', 'Scheduled Messages'), () => { closeDrawer(); window.TG6 && TG6.scheduledList() }))
  d.appendChild(drawerItem('folder', tr('پوشه‌های گفتگو', 'Chat Folders'), () => { closeDrawer(); window.TG6 && TG6.foldersModal() }))
  d.appendChild(drawerItem('lock', tr('مسدودشده‌ها', 'Blocked Users'), () => { closeDrawer(); window.TG6 && TG6.blockedModal() }))
  d.appendChild(drawerItem('device', tr('نشست‌های فعال', 'Active Sessions'), () => { closeDrawer(); window.TG6 && TG6.sessionsModal() }))
  d.appendChild(drawerItem('users', tr('گروه جدید', 'New Group'), () => { closeDrawer(); groupModal('group') }))
  d.appendChild(drawerItem('megaphone', tr('کانال جدید', 'New Channel'), () => { closeDrawer(); groupModal('channel') }))
  if (S.me && S.me.superAdmin) {
    d.appendChild(drawerItem('admin', tr('پنل مدیریت', 'Admin Panel'), () => { closeDrawer(); window.TG10 && TG10.adminPanel() }))
    d.appendChild(drawerItem('gear', tr('مدیریت سرور', 'Server Management'), () => { closeDrawer(); openSettings(); setTimeout(() => { const s2 = document.querySelector('.set-block'); if (s2) { const r = Array.from(s2.querySelectorAll('.set-row')).find(x => x.textContent.includes('مدیریت') || x.textContent.includes('Server')); if (r) r.click() } }, 150) }))
  }
  d.appendChild(drawerItem('gear', tr('تنظیمات', 'Settings'), () => { closeDrawer(); openSettings() }))
  const sw = switchEl(isDarkNow(), on => setDarkMode(on))
  d.appendChild(drawerItem('moon', tr('حالت شب', 'Night Mode'), () => { sw.click() }, sw))
  d.appendChild(drawerItem('logout', tr('خروج از حساب', 'Log Out'), () => confirmModal(tr('از حساب خارج می‌شوید؟', 'Log out of this account?'), tr('خروج', 'Log Out'), logout)))
  const f = document.createElement('div'); f.className = 'drawer-footer'
  f.textContent = tr('پیام‌رسان', 'Messenger') + (S.version ? ' — ' + (window.I18N && I18N.lang() === 'en' ? S.version : faNum(S.version)) : '')
  d.appendChild(f)
}

function joinByIdModal () {
  showModal(m => {
    const h = document.createElement('h3'); h.textContent = 'پیوستن با لینک یا شناسه'
    m.appendChild(h)
    const sub = document.createElement('div'); sub.className = 'sub'
    sub.textContent = 'شناسهٔ کاربر، شناسهٔ عمومی گروه/کانال، یا لینک دعوت را وارد کنید.'
    m.appendChild(sub)
    const inp = document.createElement('input')
    inp.type = 'text'; inp.dir = 'ltr'; inp.placeholder = '@username یا لینک دعوت'
    m.appendChild(inp)
    const err = document.createElement('div'); err.className = 'sub'; err.style.color = 'var(--danger)'
    m.appendChild(err)
    const acts = document.createElement('div'); acts.className = 'row-actions'
    const cancel = document.createElement('button'); cancel.type = 'button'
    cancel.textContent = 'انصراف'; cancel.onclick = closeModal
    const ok = document.createElement('button'); ok.type = 'button'; ok.className = 'primary'
    ok.textContent = 'باز کردن'
    const go = async () => {
      const raw = inp.value.trim()
      if (!raw) return
      err.textContent = ''
      ok.disabled = true
      try {
        if (/\/join\//.test(raw)) {
          const r = await api('join', { invite: raw.split('/join/').pop().trim() })
          closeModal(); await loadChats()
          const id = r && (r.id || r.chatId)
          if (id) openChat(id)
          return
        }
        const key = raw.replace(/^@/, '')
        if (!/^[A-Za-z0-9_]{3,32}$/.test(key)) { err.textContent = 'شناسه فقط حروف انگلیسی، عدد و _ (۳ تا ۳۲ نویسه)'; return }
        let ent = null
        try {
          const r = await api('resolveMentions', { usernames: [key] })
          ent = (r && r.resolved && r.resolved[key.toLowerCase()]) || null
        } catch (e2) {}
        if (ent && ent.type === 'chat') {
          const r = await api('join', { username: key })
          closeModal(); await loadChats()
          const id = r && (r.id || r.chatId)
          if (id) openChat(id)
          return
        }
        if (ent && ent.type === 'user') { closeModal(); await openUserChat(ent); return }
        const r = await api('join', { username: key })
        closeModal(); await loadChats()
        const id = r && (r.id || r.chatId)
        if (id) openChat(id)
      } catch (e) {
        err.textContent = e.message
      } finally { ok.disabled = false }
    }
    ok.onclick = go
    inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); go() } }
    acts.append(cancel, ok)
    m.appendChild(acts)
    setTimeout(() => inp.focus(), 40)
  })
}
window.joinByIdModal = joinByIdModal

/* ---------- Contacts ---------- */
async function findByPhoneModal () {
  if (!window.PHONE7) { toast('در دسترس نیست'); return }
  const canPick = !!(navigator.contacts && navigator.contacts.select)
  showModal(m => {
    const h = document.createElement('h3'); h.textContent = 'پیدا کردن مخاطبین'
    m.appendChild(h)
    const sub = document.createElement('div'); sub.className = 'sub'
    sub.textContent = 'شماره‌ها فقط به‌صورت رمزشده (هش) فرستاده می‌شوند و روی سرور ذخیره نمی‌شوند.'
    m.appendChild(sub)

    const ta = document.createElement('textarea')
    ta.rows = 4; ta.dir = 'ltr'
    ta.placeholder = 'شماره‌ها را با خط یا کاما جدا کنید'
    m.appendChild(ta)

    const cc = document.createElement('div'); cc.className = 'sub'
    cc.textContent = 'شماره‌های بدون کد کشور با کشور زیر سنجیده می‌شوند:'
    m.appendChild(cc)
    const csel = document.createElement('select'); csel.className = 'ph-cc'
    const guess = PHONE7.guess()
    PHONE7.countries.forEach(c => {
      const o = document.createElement('option')
      o.value = c[0]; o.textContent = PHONE7.label(c) + '  +' + c[3]
      if (c[0] === guess[0]) o.selected = true
      csel.appendChild(o)
    })
    m.appendChild(csel)

    const out = document.createElement('div'); out.className = 'sub'
    m.appendChild(out)

    const acts = document.createElement('div'); acts.className = 'row-actions'
    if (canPick) {
      const pick = document.createElement('button'); pick.type = 'button'
      pick.textContent = 'از دفترچهٔ تلفن'
      pick.onclick = async () => {
        try {
          const list = await navigator.contacts.select(['tel'], { multiple: true })
          const nums = []
          for (const c of (list || [])) for (const t of (c.tel || [])) nums.push(t)
          if (nums.length) ta.value = nums.join('\n')
        } catch (e) {}
      }
      acts.appendChild(pick)
    }
    const cancel = document.createElement('button'); cancel.type = 'button'
    cancel.textContent = 'انصراف'; cancel.onclick = closeModal
    const ok = document.createElement('button'); ok.type = 'button'; ok.className = 'primary'
    ok.textContent = 'جستجو'
    ok.onclick = async () => {
      const country = PHONE7.countries.filter(c => c[0] === csel.value)[0] || guess
      const raw = ta.value.split(/[\n,;]+/).map(s => s.trim()).filter(Boolean)
      const e164 = []
      for (const one of raw) {
        const r = PHONE7.normalize(country, one)
        if (r.ok && r.e164) e164.push(r.e164)
      }
      if (!e164.length) { out.textContent = 'هیچ شمارهٔ معتبری پیدا نشد'; return }
      ok.disabled = true
      out.textContent = 'در حال جستجو…'
      try {
        const hashes = await Promise.all([...new Set(e164)].map(PHONE7.hash))
        const r = await api('contacts/match', { hashes })
        const users = (r && r.users) || []
        closeModal()
        if (!users.length) { toast('هیچ‌کس از این شماره‌ها در پیام‌رسان نیست'); return }
        contactsModal()
        toast(faNum(users.length) + ' مخاطب پیدا شد')
      } catch (e) {
        out.textContent = e.message
      } finally { ok.disabled = false }
    }
    acts.append(cancel, ok)
    m.appendChild(acts)
    setTimeout(() => ta.focus(), 40)
  })
}
window.findByPhoneModal = findByPhoneModal

/* ---------- address book, Telegram style ----------
   Writing to someone does not make them a contact: until you say so they are
   just a dialog. The id set is loaded once, then kept in step with every
   add/remove, so the chat menu and the in-chat bar can label themselves without
   a round trip. */
const CONTACT_IDS = new Set()
let contactsFetched = false
function absorbContacts (list) {
  if (!Array.isArray(list)) return false
  CONTACT_IDS.clear()
  for (const u of list) {
    const id = typeof u === 'string' ? u : (u && u.id)
    if (id) CONTACT_IDS.add(id)
  }
  contactsFetched = true
  return true
}
async function loadContactIds (force) {
  if (contactsFetched && !force) return CONTACT_IDS
  try {
    const r = await api('contacts')
    absorbContacts(r.contacts || r.users || [])
  } catch (e) {}
  return CONTACT_IDS
}
function isContact (userId) { return !!userId && CONTACT_IDS.has(userId) }
/* the node server answers with bare ids, the worker with user objects: both
   shapes end up as ids, and if neither arrives the local guess still holds */
async function setContact (userId, add) {
  const r = await api('contacts', { userId, add: add !== false })
  if (!absorbContacts(r && (r.contacts || r.users))) {
    if (add === false) CONTACT_IDS.delete(userId); else CONTACT_IDS.add(userId)
  }
  try { renderChatList() } catch (e) {}
  try { refreshContactBar() } catch (e) {}
  try { if (S.infoOpen) buildInfo() } catch (e) {}
  return r
}
window.loadContactIds = loadContactIds
window.isContact = isContact
window.setContact = setContact

/* the peer of a plain private dialog, or null where "contact" is meaningless
   (groups, saved messages, the service bot) */
function contactPeer (c) {
  if (!c || c.type !== 'private' || !c.peer || !c.peer.id) return null
  if (c.system === true || c.peer.id === 'sysbot') return null
  if (S.me && c.peer.id === S.me.id) return null
  return c.peer
}
function contactItem (c) {
  const peer = contactPeer(c)
  if (!peer) return null
  const has = isContact(peer.id)
  return {
    icon: has ? 'userMinus' : 'userPlus',
    label: has ? 'حذف از مخاطبین' : 'افزودن به مخاطبین',
    fn: async () => {
      try {
        await setContact(peer.id, !has)
        toast(has ? 'از مخاطبین حذف شد' : 'به مخاطبین اضافه شد')
      } catch (e) { toast(e.message) }
    }
  }
}
window.contactItem = contactItem

async function contactsModal () {
  let users = []
  try { const r = await api('contacts'); users = r.contacts || r.users || [] } catch (e) { toast(e.message); return }
  showModal(m => {
    const h = document.createElement('h3'); h.textContent = 'مخاطبین'
    m.appendChild(h)
    const srow = document.createElement('div'); srow.className = 'pick-row'; srow.style.cursor = 'pointer'
    srow.innerHTML = icon('search', 18) + '<div class="p-name">جستجوی کاربر با شناسه برای افزودن</div>'
    srow.onclick = () => { closeModal(); joinByIdModal() }
    m.appendChild(srow)
    const prow = document.createElement('div'); prow.className = 'pick-row'; prow.style.cursor = 'pointer'
    prow.innerHTML = icon('phone', 18) + '<div class="p-name">پیدا کردن مخاطبین با شمارهٔ تلفن</div>'
    prow.onclick = () => { closeModal(); findByPhoneModal() }
    m.appendChild(prow)
    if (!users.length) {
      const d = document.createElement('div'); d.className = 'sub'; d.style.padding = '12px 0'
      d.textContent = 'هنوز مخاطبی ندارید — با شروع یک گفتگوی خصوصی، آن فرد به‌طور خودکار به مخاطبین اضافه می‌شود.'
      m.appendChild(d)
    }
    for (const u of users) {
      const row = document.createElement('div')
      row.className = 'member-row'
      row.appendChild(avatarEl(u, 'sm'))
      const inf = document.createElement('div'); inf.className = 'm-info'
      const nm = document.createElement('div'); nm.className = 'm-name'; nm.textContent = u.name
      const st = document.createElement('div'); st.className = 'sub'
      st.textContent = u.alias && u.realName && u.realName !== u.alias
        ? u.realName
        : (u.online ? 'آنلاین' : relTime(u.lastSeen))
      inf.append(nm, st)
      row.appendChild(inf)
      const ed = document.createElement('button')
      ed.type = 'button'; ed.className = 'mrow-act'
      ed.title = 'ویرایش نام مخاطب'
      ed.setAttribute('aria-label', 'ویرایش نام مخاطب')
      ed.innerHTML = icon('pencil', 16)
      ed.onclick = e => {
        e.stopPropagation()
        closeModal()
        renameContactModal({ id: u.id, name: u.name, alias: u.alias || '', realName: u.realName || u.name })
      }
      row.appendChild(ed)
      row.onclick = () => { closeModal(); openUserChat(u) }
      m.appendChild(row)
    }
  })
}


function pickerFor (users, sel, kindLabel) {
  const isCh = kindLabel === 'channel'
  const picker = document.createElement('div'); picker.className = 'pick-wrap'
  const pSearch = document.createElement('input')
  pSearch.type = 'text'
  pSearch.className = 'pick-search'
  pSearch.placeholder = 'جستجوی مخاطب…'
  const pList = document.createElement('div'); pList.className = 'pick-list'
  const pCount = document.createElement('div'); pCount.className = 'pick-count'

  const paintCount = () => {
    pCount.textContent = sel.size
      ? faNum(sel.size) + (isCh ? ' مشترک انتخاب شد' : ' نفر انتخاب شد')
      : (users.length ? 'کسی انتخاب نشده' : 'مخاطبی برای افزودن ندارید')
  }

  const rowFor = (u) => {
    const row = document.createElement('button')
    row.type = 'button'
    row.className = 'pick-row' + (sel.has(u.id) ? ' on' : '')
    row.appendChild(avatarEl(u, 'sm'))
    const box = document.createElement('span'); box.className = 'pick-main'
    const nm = document.createElement('span'); nm.className = 'p-name'; nm.textContent = u.name
    box.appendChild(nm)
    if (u.username) {
      const un = document.createElement('span'); un.className = 'p-sub'; un.textContent = '@' + u.username
      box.appendChild(un)
    }
    const tick = document.createElement('span'); tick.className = 'pick-tick'
    tick.innerHTML = icon('check', 14)
    row.append(box, tick)
    row.onclick = () => {
      if (sel.has(u.id)) sel.delete(u.id); else sel.add(u.id)
      row.classList.toggle('on', sel.has(u.id))
      paintCount()
    }
    return row
  }

  const paintList = () => {
    const q = pSearch.value.trim().toLowerCase()
    pList.innerHTML = ''
    const shown = users.filter(u => !q ||
      String(u.name || '').toLowerCase().includes(q) ||
      String(u.username || '').toLowerCase().includes(q))
    if (!shown.length) {
      const e = document.createElement('div'); e.className = 'pick-empty'
      e.textContent = users.length ? 'چیزی پیدا نشد' : 'ابتدا از بخش مخاطبین کسی را اضافه کنید'
      pList.appendChild(e)
    } else {
      for (const u of shown) pList.appendChild(rowFor(u))
    }
  }
  pSearch.oninput = paintList
  if (users.length > 8) picker.appendChild(pSearch)
  picker.append(pList, pCount)
  paintList()
  paintCount()
  return picker
}

async function groupModal (kind, secret) {
  let users = []
  try { users = (await api('users?all=1')).users } catch (e) { toast(e.message); return }
  const isCh = kind === 'channel'
  const sec = !!secret && !!(window.E2ECHAT && window.E2ECHAT.ok)
  showModal(m => {
    const h = document.createElement('h3'); h.textContent = isCh ? 'کانال جدید' : 'گروه جدید'
    const inp = document.createElement('input'); inp.type = 'text'; inp.placeholder = isCh ? 'نام کانال' : 'نام گروه'
    if (sec) {
      h.innerHTML = icon('lock', 17) + '<span>' + (isCh ? 'کانالِ سرّی' : 'گروهِ سرّی') + '</span>'
      h.classList.add('e2e-title')
    }
    m.append(h, inp)
    if (sec) {
      const sn = document.createElement('div'); sn.className = 'sub e2e-note'
      sn.textContent = 'پیام‌ها با کلیدِ فرستنده رمز می‌شوند و فقط روی دستگاهِ اعضا باز می‌شوند. سرور کلید ندارد، پس این گفت‌وگو نمی‌تواند عمومی باشد.'
      m.appendChild(sn)
    }
    const sel = new Set()
    if (isCh) {
      const d = document.createElement('div'); d.className = 'sub'; d.style.marginBottom = '8px'
      d.textContent = 'در کانال فقط شما می‌توانید پیام بفرستید؛ بقیه فقط می‌خوانند.'
      m.appendChild(d)
    }
    let isPub = false
    const seg = document.createElement('div'); seg.className = 'tg21-seg'
    const bPriv = document.createElement('button'); bPriv.type = 'button'; bPriv.className = 'tg21-seg-b on'
    bPriv.innerHTML = icon('lock', 15) + '<span>خصوصی</span>'
    const bPub = document.createElement('button'); bPub.type = 'button'; bPub.className = 'tg21-seg-b'
    bPub.innerHTML = icon('globe', 15) + '<span>عمومی</span>'
    const segPill = document.createElement('span'); segPill.className = 'tg21-seg-pill'
    seg.append(segPill, bPriv, bPub)
    const idWrap = document.createElement('div'); idWrap.className = 'tg21-idwrap'
    const atSign = document.createElement('span'); atSign.className = 'tg21-at'; atSign.textContent = '@'
    const uInp = document.createElement('input'); uInp.type = 'text'; uInp.dir = 'ltr'; uInp.className = 'tg21-idin'
    uInp.placeholder = isCh ? 'channel_id' : 'group_id'
    idWrap.append(atSign, uInp)
    const hintEl = document.createElement('div'); hintEl.className = 'tg21-hint'
    const setMode = v => {
      isPub = v
      bPub.classList.toggle('on', v); bPriv.classList.toggle('on', !v)
      seg.classList.toggle('pub', v)
      idWrap.classList.toggle('show', v)
      hintEl.textContent = v
        ? (isCh ? 'هرکسی با این شناسه کانال را پیدا می‌کند.' : 'هرکسی با این شناسه گروه را پیدا می‌کند.')
        : (isCh ? 'کانال خصوصی فقط با لینک دعوت باز می‌شود.' : 'گروه خصوصی فقط با لینک دعوت باز می‌شود.')
    }
    bPub.onclick = () => setMode(true)
    bPriv.onclick = () => setMode(false)
    uInp.oninput = () => { uInp.value = uInp.value.toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 32) }
    setMode(false)
    if (!sec) m.append(seg, idWrap, hintEl)
    const lbl = document.createElement('div'); lbl.className = 'info-section-title'; lbl.style.padding = '4px 0 6px'; lbl.textContent = isCh ? 'مشترک‌ها' : 'اعضا'
    m.appendChild(lbl)
    m.appendChild(pickerFor(users, sel, kind))
    const acts = document.createElement('div'); acts.className = 'row-actions'
    const cancel = document.createElement('button'); cancel.type = 'button'; cancel.textContent = 'انصراف'; cancel.onclick = closeModal
    const ok = document.createElement('button'); ok.type = 'button'; ok.className = 'primary'; ok.textContent = 'ساختن'
    ok.onclick = async () => {
      try {
        const d = await api('groups', { title: inp.value, memberIds: [...sel], kind, isPublic: sec ? false : isPub, username: (!sec && isPub) ? uInp.value.trim() : '', secret: sec })
        closeModal()
        S.chats.set(d.id, d)
        renderChatList()
        openChat(d.id)
      } catch (e) { toast(e.message) }
    }
    acts.append(cancel, ok)
    m.appendChild(acts)
    inp.focus()
  })
}
function manageChannelDiscussionModal (c) {
  showModal(m => {
    const h = document.createElement('h3')
    h.textContent = tr('گروه بحث و گفتگو (Comments)')

    const desc = document.createElement('p')
    desc.style.color = 'var(--sub)'
    desc.style.fontSize = '13.5px'
    desc.style.marginBottom = '16px'
    desc.textContent = tr('پست‌های منتشرشده در کانال به این گروه فرستاده می‌شوند تا اعضا بتوانند زیر آن نظر بدهند.')

    const optionsBox = document.createElement('div')
    optionsBox.style.display = 'flex'
    optionsBox.style.flexDirection = 'column'
    optionsBox.style.gap = '10px'
    optionsBox.style.marginBottom = '18px'

    // Option 1: Create a brand new discussion group
    const btnCreate = document.createElement('button')
    btnCreate.type = 'button'
    btnCreate.className = 'btn primary'
    btnCreate.textContent = tr('➕ ایجاد یک گروه بحث جدید برای این کانال')
    btnCreate.onclick = async () => {
      try {
        const res = await api('channels/link', { chatId: c.id, createGroup: true, groupTitle: c.title + ' ' + tr('بحث و گفتگو') })
        closeModal()
        if (res && res.linkedChatId) {
          c.linkedChatId = res.linkedChatId
          if (res.group) S.chats.set(res.group.id, res.group)
          renderChatList()
          if (S.infoOpen) buildInfo()
          toast(tr('گروه بحث ساخته و به کانال متصل شد'))
        }
      } catch (err) { toast(err.message) }
    }
    optionsBox.appendChild(btnCreate)

    // Option 2: Link existing group
    const myGroups = Array.from(S.chats.values()).filter(x => x.type === 'group' && (x.creatorId === S.me.id || x.isAdmin) && x.id !== c.linkedChatId)
    if (myGroups.length > 0) {
      const selectLabel = document.createElement('div')
      selectLabel.style.fontSize = '12.5px'
      selectLabel.style.color = 'var(--sub)'
      selectLabel.style.marginTop = '8px'
      selectLabel.textContent = tr('یا اتصال یکی از گروه‌های موجود:')
      optionsBox.appendChild(selectLabel)

      myGroups.slice(0, 10).forEach(grp => {
        const row = document.createElement('button')
        row.type = 'button'
        row.className = 'btn'
        row.style.background = 'var(--panel-2)'
        row.style.color = 'var(--text)'
        row.style.textAlign = 'start'
        row.textContent = '🔗 ' + grp.title
        row.onclick = async () => {
          try {
            await api('channels/link', { chatId: c.id, linkedChatId: grp.id })
            closeModal()
            c.linkedChatId = grp.id
            renderChatList()
            if (S.infoOpen) buildInfo()
            toast(tr('گروه با موفقیت به کانال متصل شد'))
          } catch (err) { toast(err.message) }
        }
        optionsBox.appendChild(row)
      })
    }

    // Option 3: Unlink if already linked
    if (c.linkedChatId) {
      const btnUnlink = document.createElement('button')
      btnUnlink.type = 'button'
      btnUnlink.className = 'btn danger-btn'
      btnUnlink.style.marginTop = '10px'
      btnUnlink.textContent = tr('قطع اتصال گروه بحث')
      btnUnlink.onclick = async () => {
        try {
          await api('channels/link', { chatId: c.id, linkedChatId: null })
          closeModal()
          c.linkedChatId = null
          renderChatList()
          if (S.infoOpen) buildInfo()
          toast(tr('اتصال گروه قطع شد'))
        } catch (err) { toast(err.message) }
      }
      optionsBox.appendChild(btnUnlink)
    }

    const acts = document.createElement('div')
    acts.className = 'row-actions'
    const cancel = document.createElement('button')
    cancel.type = 'button'
    cancel.textContent = tr('بستن')
    cancel.onclick = closeModal
    acts.appendChild(cancel)

    m.append(h, desc, optionsBox, acts)
  })
}
function renameChatModal (c) {
  showModal(m => {
    const h = document.createElement('h3'); h.textContent = 'تغییر نام'
    const inp = document.createElement('input'); inp.type = 'text'; inp.value = c.title
    const acts = document.createElement('div'); acts.className = 'row-actions'
    const cancel = document.createElement('button'); cancel.type = 'button'; cancel.textContent = 'انصراف'; cancel.onclick = closeModal
    const ok = document.createElement('button'); ok.type = 'button'; ok.className = 'primary'; ok.textContent = 'ذخیره'
    ok.onclick = async () => {
      try {
        const d = await api('updateChat', { chatId: c.id, title: inp.value })
        closeModal()
        S.chats.set(d.id, d)
        renderChatList()
        if (S.active === d.id) updateChatHead()
        if (S.infoOpen) buildInfo()
      } catch (e) { toast(e.message) }
    }
    acts.append(cancel, ok)
    m.append(h, inp, acts)
    inp.focus()
  })
}
function renameContactModal (peer) {
  if (!peer || !peer.id) return
  const real = peer.realName || peer.name || ''
  showModal(m => {
    const h = document.createElement('h3'); h.textContent = 'نام مخاطب'
    const inp = document.createElement('input')
    inp.type = 'text'; inp.maxLength = 64
    inp.value = peer.alias || real
    inp.placeholder = real
    const hint = document.createElement('div'); hint.className = 'modal-hint'
    hint.textContent = 'این نام را فقط شما می‌بینید. برای بازگشت به نام اصلی («' + real + '») کادر را خالی بگذارید.'
    const acts = document.createElement('div'); acts.className = 'row-actions'
    const cancel = document.createElement('button'); cancel.type = 'button'; cancel.textContent = 'انصراف'; cancel.onclick = closeModal
    const ok = document.createElement('button'); ok.type = 'button'; ok.className = 'primary'; ok.textContent = 'ذخیره'
    ok.onclick = async () => {
      const name = inp.value.trim()
      ok.disabled = true
      try {
        const d = await api('contacts/name', { userId: peer.id, name: name === real ? '' : name })
        closeModal()
        applyContactName(peer.id, d && d.name ? d.name : '', (d && d.realName) || real)
        toast(name && name !== real ? 'نام مخاطب ذخیره شد' : 'نام اصلی برگشت')
      } catch (e) { ok.disabled = false; toast(e.message) }
    }
    acts.append(cancel, ok)
    m.append(h, inp, hint, acts)
    inp.focus()
    try { inp.select() } catch (e) {}
  })
}

function applyContactName (userId, name, realName) {
  if (!userId) return
  try {
    S.contactNames = S.contactNames || {}
    if (name) S.contactNames[userId] = name
    else delete S.contactNames[userId]
  } catch (e) {}
  let touched = false
  try {
    S.chats.forEach(ch => {
      if (ch.type !== 'private' || !ch.peer || ch.peer.id !== userId) return
      if (realName && !ch.peer.realName) ch.peer.realName = realName
      const base = ch.peer.realName || realName || ch.peer.name || ''
      ch.peer.alias = name || ''
      ch.peer.name = name || base
      ch.title = ch.peer.name
      touched = true
    })
  } catch (e) {}
  try {
    if (Array.isArray(S.contacts)) {
      S.contacts.forEach(u => {
        if (!u || u.id !== userId) return
        if (realName && !u.realName) u.realName = realName
        u.alias = name || ''
        u.name = name || u.realName || realName || u.name
      })
    }
  } catch (e) {}
  if (touched || true) {
    try { renderChatList() } catch (e) {}
    try { updateChatHead() } catch (e) {}
    try { if (S.infoOpen) buildInfo() } catch (e) {}
  }
}
window.renameContactModal = renameContactModal
window.applyContactName = applyContactName

async function addMemberModal (c) {
  let users = []
  try {
    const [{ users: all }, { members }] = await Promise.all([api('users?all=1'), api('members?chatId=' + c.id)])
    const have = new Set(members.map(u => u.id))
    users = all.filter(u => !have.has(u.id))
  } catch (e) { toast(e.message); return }
  showModal(m => {
    const h = document.createElement('h3'); h.textContent = 'افزودن عضو'
    m.appendChild(h)
    if (!users.length) {
      const d = document.createElement('div'); d.className = 'sub'; d.textContent = 'کاربر دیگری برای افزودن نیست'
      m.appendChild(d)
    }
    const sel = new Set()
    m.appendChild(pickerFor(users, sel))
    const acts = document.createElement('div'); acts.className = 'row-actions'
    const cancel = document.createElement('button'); cancel.type = 'button'; cancel.textContent = 'انصراف'; cancel.onclick = closeModal
    const ok = document.createElement('button'); ok.type = 'button'; ok.className = 'primary'; ok.textContent = 'افزودن'
    ok.onclick = async () => {
      try {
        const d = await api('addMembers', { chatId: c.id, memberIds: [...sel] })
        closeModal()
        S.chats.set(d.id, d)
        renderChatList()
        if (S.active === d.id) updateChatHead()
        if (S.infoOpen) buildInfo()
        toast('اضافه شد')
      } catch (e) { toast(e.message) }
    }
    acts.append(cancel, ok)
    m.appendChild(acts)
  })
}
$('new-chat').onclick = () => contactsModal()

$('settings-close').onclick = () => $('settings').classList.add('hidden')
function openSettings () {
  if (window.SETTINGS6 && typeof window.SETTINGS6.open === 'function') {
    window.SETTINGS6.open()
  } else if (typeof window.openSettings === 'function' && window.openSettings !== openSettings) {
    window.openSettings()
  } else {
    buildSettings()
    $('settings').classList.remove('hidden')
  }
}
function setRow (ic, label, sub, endEl, fn, danger) {
  const el = document.createElement('div')
  el.className = 'set-row' + (danger ? ' danger' : '')
  const i = document.createElement('span'); i.className = 'sr-icon'; i.innerHTML = icon(ic, 22)
  const main = document.createElement('div'); main.className = 'sr-main'
  const t = document.createElement('div'); t.textContent = label
  main.appendChild(t)
  if (sub) { const s = document.createElement('div'); s.className = 'sr-sub'; s.textContent = sub; main.appendChild(s) }
  el.append(i, main)
  if (endEl) { const e2 = document.createElement('div'); e2.className = 'sr-end'; e2.appendChild(endEl); el.appendChild(e2) }
  if (fn) el.onclick = fn
  return el
}
function buildSettings () {
  if (window.SETTINGS6 && typeof window.SETTINGS6.open === 'function') {
    window.SETTINGS6.open()
    return
  }
  if (window.SETTINGS6 && typeof window.SETTINGS6.render === 'function') {
    window.SETTINGS6.render()
    return
  }
  if (typeof window.openSettings === 'function' && window.openSettings !== openSettings) {
    window.openSettings()
    return
  }
}
$('avatar-input').onchange = async () => {
  const file = $('avatar-input').files[0]
  $('avatar-input').value = ''
  const target = S.avatarTarget
  S.avatarTarget = null
  if (!file) return
  try {
    const up = await uploadFile(file)
    if (target) {
      const d = await api('updateChat', { chatId: target, avatar: up.url })
      S.chats.set(d.id, d)
      renderChatList()
      if (S.active === d.id) updateChatHead()
      if (S.infoOpen) buildInfo()
      toast('عکس به‌روز شد')
    } else {
      const { user } = await api('profile/photo', { url: up.url })
      S.me = user
      buildSettings()
      if (window.SETTINGS6 && typeof window.SETTINGS6.render === 'function') window.SETTINGS6.render()
      toast('عکس پروفایل اضافه شد')
    }
  } catch (e) { toast(e.message) }
}


function getTelegramPatternSvg (isDark) {
  const stroke = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,25,35,0.07)'
  const fill = isDark ? 'rgba(255,255,255,0.035)' : 'rgba(15,25,35,0.03)'
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="220" height="220" viewBox="0 0 220 220">
    <g fill="${fill}" stroke="${stroke}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <path d="M22 35 L48 10 L28 42 L34 30 Z M34 30 L48 10" />
      <path d="M125 15 L129 25 L140 25 L132 32 L135 42 L125 36 L115 42 L118 32 L110 25 L121 25 Z" />
      <rect x="175" y="20" width="30" height="20" rx="6" />
      <path d="M182 40 L176 46 L187 40" />
      <path d="M30 115 C20 102 12 118 20 128 C28 138 30 142 30 142 C30 142 32 138 40 128 C48 118 40 102 30 115 Z" />
      <rect x="85" y="115" width="22" height="22" rx="4" />
      <path d="M107 120 C114 120 114 130 107 130" />
      <line x1="90" y1="108" x2="90" y2="112" />
      <line x1="96" y1="106" x2="96" y2="112" />
      <ellipse cx="145" cy="135" rx="4" ry="3" />
      <ellipse cx="160" cy="131" rx="4" ry="3" />
      <line x1="149" y1="135" x2="149" y2="116" />
      <line x1="164" y1="131" x2="164" y2="112" />
      <line x1="149" y1="116" x2="164" y2="112" />
      <path d="M190 120 A 10 10 0 1 1 205 135 A 8 8 0 0 0 190 120 Z" />
      <circle cx="35" cy="190" r="9" />
      <line x1="31" y1="202" x2="39" y2="202" />
      <line x1="32" y1="205" x2="38" y2="205" />
      <rect x="82" y="185" width="28" height="18" rx="6" />
      <line x1="88" y1="194" x2="94" y2="194" />
      <line x1="91" y1="191" x2="91" y2="197" />
      <circle cx="102" cy="192" r="1.5" />
      <circle cx="105" cy="196" r="1.5" />
      <path d="M150 178 C158 184 159 196 159 200 L145 200 C145 196 146 184 150 178 Z" />
      <circle cx="152" cy="190" r="2.5" />
      <rect x="180" y="185" width="24" height="18" rx="4" />
      <rect x="186" y="181" width="8" height="4" rx="1.5" />
      <circle cx="192" cy="194" r="4.5" />
    </g>
  </svg>`
  return 'data:image/svg+xml,' + encodeURIComponent(svg)
}

const WP_PRESETS = {
  night: { dark: 'linear-gradient(135deg, #0A111A, #172638)', light: 'linear-gradient(135deg, #C8DCF0, #EDF4FA)' },
  cosmos: { dark: 'linear-gradient(135deg, #130924, #35135C)', light: 'linear-gradient(135deg, #E5D9F8, #F8F3FD)' },
  emerald: { dark: 'linear-gradient(180deg, #061712, #123D31)', light: 'linear-gradient(180deg, #D0EBE1, #EEF9F5)' },
  sunset: { dark: 'linear-gradient(180deg, #210B0B, #57201D)', light: 'linear-gradient(180deg, #FAD5C5, #FDF0E9)' },
  oceanic: { dark: 'linear-gradient(90deg, #061726, #133F63)', light: 'linear-gradient(90deg, #CCE2F5, #EDF7FD)' },
  neon: { dark: 'linear-gradient(135deg, #180629, #470F5E)', light: 'linear-gradient(135deg, #F0D4FC, #FBF2FE)' },
  black: { dark: 'linear-gradient(180deg, #000000, #101010)', light: 'linear-gradient(180deg, #E0E0E0, #F5F5F5)' },
  gray: { dark: 'linear-gradient(180deg, #12161C, #242E3B)', light: 'linear-gradient(180deg, #DDE1E6, #F2F4F7)' },
  light: { dark: 'linear-gradient(180deg, #181D24, #2B3440)', light: 'linear-gradient(180deg, #E4E8ED, #F8FAFC)' },
  cream: { dark: 'linear-gradient(180deg, #1C1814, #332C25)', light: 'linear-gradient(180deg, #ECE4D8, #FDF9F0)' },
  aurora: { dark: 'linear-gradient(135deg, #071b26, #0e3d3e, #1a234f)', light: 'linear-gradient(135deg, #cbebf2, #d5f5e8, #dfe3fa)' },
  sapphire: { dark: 'linear-gradient(135deg, #0a1738, #16326e)', light: 'linear-gradient(135deg, #d3e1fa, #e9f0fc)' },
  cyberpunk: { dark: 'linear-gradient(135deg, #230836, #521252, #191c4d)', light: 'linear-gradient(135deg, #f7dcf7, #fedff0, #e2e4fb)' },
  forest: { dark: 'linear-gradient(180deg, #0a1f18, #184232)', light: 'linear-gradient(180deg, #d4ebd9, #ebf7ee)' }
}
window.WP_PRESETS = WP_PRESETS

function applyChatWallpaper (chatId) {
  const bg = $('chat-pane-bg')
  const m = $('messages')
  const wp = (chatId && SET['chat_paper_' + chatId]) || SET.wallpaper || ''
  const blurVal = Number((chatId && SET['chat_blur_' + chatId]) || 0)

  if (!wp) {
    if (bg) { bg.style.background = ''; bg.style.backgroundImage = ''; bg.style.filter = '' }
    if (m) { m.style.background = ''; m.style.backgroundImage = ''; m.style.filter = '' }
    return
  }

  const blurStyle = blurVal > 0 ? ('blur(' + Math.min(25, blurVal) + 'px)') : ''
  if (bg) bg.style.filter = blurStyle
  if (m) m.style.filter = ''

  const isDark = document.body.classList.contains('dark') || !document.body.classList.contains('light')
  const preset = WP_PRESETS[wp]
  const patternSvg = getTelegramPatternSvg(isDark)

  if (bg) {
    if (preset) {
      const grad = typeof preset === 'string' ? preset : (isDark ? preset.dark : preset.light)
      bg.style.background = ''
      bg.style.backgroundImage = 'url("' + patternSvg + '"), ' + grad
      bg.style.backgroundRepeat = 'repeat, no-repeat'
      bg.style.backgroundSize = '220px 220px, cover'
      bg.style.backgroundPosition = '0 0, center'
    } else if (wp.startsWith('#')) {
      bg.style.background = ''
      bg.style.backgroundImage = 'url("' + patternSvg + '"), linear-gradient(' + wp + ', ' + wp + ')'
      bg.style.backgroundRepeat = 'repeat, no-repeat'
      bg.style.backgroundSize = '220px 220px, cover'
      bg.style.backgroundPosition = '0 0, center'
    } else {
      const imgUrl = typeof abs === 'function' ? abs(wp) : wp
      bg.style.background = ''
      bg.style.backgroundImage = 'url("' + imgUrl + '")'
      bg.style.backgroundSize = 'cover'
      bg.style.backgroundPosition = 'center'
      bg.style.backgroundRepeat = 'no-repeat'
    }
  }
}
window.applyChatWallpaper = applyChatWallpaper

function openWallpaperPreviewModal (wp, initialBlur, initialMotion) {
  showModal(box => {
    box.className = 'modal wallpaper-preview-modal'
    box.style.maxWidth = '360px'
    box.style.textAlign = 'center'

    const h = document.createElement('h3')
    h.textContent = tr('پیش‌نمایش پس‌زمینه', 'Wallpaper Preview')
    box.appendChild(h)

    const pv = document.createElement('div')
    pv.className = 'wp-pv-box'
    pv.style.width = '100%'
    pv.style.height = '240px'
    pv.style.borderRadius = '16px'
    pv.style.overflow = 'hidden'
    pv.style.position = 'relative'
    pv.style.display = 'flex'
    pv.style.flexDirection = 'column'
    pv.style.justifyContent = 'center'
    pv.style.padding = '12px'
    pv.style.boxSizing = 'border-box'
    pv.style.margin = '10px 0'
    pv.style.border = '1px solid var(--border)'

    const setBg = (blurPx) => {
      const bStyle = blurPx > 0 ? ('blur(' + blurPx + 'px)') : ''
      pv.style.filter = bStyle
      if (WP_PRESETS[wp]) {
        pv.style.background = WP_PRESETS[wp]
        pv.style.backgroundSize = ''
      } else if (wp.startsWith('#')) {
        pv.style.backgroundColor = wp
        pv.style.backgroundImage = 'none'
      } else if (wp) {
        pv.style.backgroundImage = 'url("' + (typeof abs === 'function' ? abs(wp) : wp) + '")'
        pv.style.backgroundSize = 'cover'
        pv.style.backgroundPosition = 'center'
      } else {
        pv.style.background = 'linear-gradient(180deg, #0E1621, #17212B)'
      }
    }
    setBg(initialBlur ? 8 : 0)

    const m1 = document.createElement('div')
    m1.className = 'pv-bubble pv-in'
    m1.style.background = 'var(--panel)'
    m1.style.color = 'var(--text)'
    m1.style.padding = '8px 12px'
    m1.style.borderRadius = '12px'
    m1.style.maxWidth = '80%'
    m1.style.alignSelf = 'flex-start'
    m1.style.marginBottom = '8px'
    m1.style.fontSize = '13px'
    m1.textContent = tr('چطور به نظر می‌رسه؟', 'How does it look?')

    const m2 = document.createElement('div')
    m2.className = 'pv-bubble pv-out'
    m2.style.background = 'var(--accent)'
    m2.style.color = '#fff'
    m2.style.padding = '8px 12px'
    m2.style.borderRadius = '12px'
    m2.style.maxWidth = '80%'
    m2.style.alignSelf = 'flex-end'
    m2.style.fontSize = '13px'
    m2.textContent = tr('عالیه، اعمالش کن!', 'Awesome, apply it!')

    pv.append(m1, m2)
    box.appendChild(pv)

    // Blur Slider
    const blurWrap = document.createElement('div')
    blurWrap.style.display = 'flex'
    blurWrap.style.alignItems = 'center'
    blurWrap.style.justifyContent = 'space-between'
    blurWrap.style.gap = '10px'
    blurWrap.style.margin = '10px 0'

    const blurLabel = document.createElement('span')
    blurLabel.style.fontSize = '13.5px'
    blurLabel.style.fontWeight = '600'
    blurLabel.textContent = tr('میزان تاری (Blur):', 'Blur amount:')

    const blurVal = document.createElement('span')
    blurVal.style.fontSize = '13px'
    blurVal.style.color = 'var(--accent)'
    blurVal.style.fontWeight = '700'
    blurVal.textContent = (initialBlur ? 8 : 0) + 'px'

    const slider = document.createElement('input')
    slider.type = 'range'
    slider.min = '0'
    slider.max = '20'
    slider.value = initialBlur ? '8' : '0'
    slider.style.flex = '1'
    slider.oninput = () => {
      const v = Number(slider.value)
      blurVal.textContent = v + 'px'
      setBg(v)
    }
    blurWrap.append(blurLabel, slider, blurVal)
    box.appendChild(blurWrap)

    const acts = document.createElement('div')
    acts.style.display = 'flex'
    acts.style.gap = '8px'
    acts.style.marginTop = '14px'

    const cancel = document.createElement('button')
    cancel.type = 'button'
    cancel.className = 'btn'
    cancel.style.background = 'var(--panel-2)'
    cancel.style.color = 'var(--text)'
    cancel.style.flex = '1'
    cancel.textContent = tr('انصراف', 'Cancel')
    cancel.onclick = closeModal

    const ok = document.createElement('button')
    ok.type = 'button'
    ok.className = 'btn'
    ok.style.background = '#3390EC'
    ok.style.color = '#fff'
    ok.style.flex = '1'
    ok.textContent = tr('اعمال برای این گفتگو', 'Apply for this chat')
    ok.onclick = () => {
      const v = Number(slider.value)
      if (window.SET) {
        SET['chat_paper_' + S.active] = wp
        SET['chat_blur_' + S.active] = v
        saveSet()
      }
      applyChatWallpaper(S.active)
      closeModal()
      toast(tr('پس‌زمینه برای این گفتگو اعمال شد', 'Wallpaper applied to this chat'))
    }
    acts.append(cancel, ok)
    box.appendChild(acts)
  })
}
window.openWallpaperPreviewModal = openWallpaperPreviewModal

let chatSpinTimer = null
function chatSpin (on) {
  const box = $('messages')
  if (!box) return
  clearTimeout(chatSpinTimer)
  if (!on) {
    document.querySelectorAll('.chat-spin').forEach(n => n.remove())
    return
  }
  chatSpinTimer = setTimeout(() => {
    if (document.querySelector('.chat-spin')) return
    const s = document.createElement('div')
    s.className = 'chat-spin'
    s.innerHTML = '<i></i>'
    box.appendChild(s)
  }, 180)
}

async function openChat (id) {
  let c = S.chats.get(id)
  if (!c) {
    for (const ch of S.chats.values()) {
      if (ch.type === 'private' && ch.peer && (ch.peer.id === id || ch.peer.userId === id)) {
        c = ch
        id = ch.id
        break
      }
    }
  }
  if (!c) {
    try {
      const d = await api('chats', { peerId: id })
      if (d && d.id) {
        S.chats.set(d.id, d)
        c = d
        id = d.id
        renderChatList()
      }
    } catch (e) {}
  }
  if (!c) return
  const switching = S.active !== id
  if (switching) {
    if (rec || recStarting) cancelRec()
    if (window.iMessageFx && typeof iMessageFx.stopScreenEffect === 'function') {
      iMessageFx.stopScreenEffect(true)
    }
  }
  if (switching && window.Web14024) Web14024.visitChat(id)
  const jumpToSeq = c.reactionSeq || null
  if (c.reactionBadge) delete c.reactionBadge
  if (c.reactionSeq) delete c.reactionSeq
  S.active = id
  applyChatWallpaper(id)
  S.replyTo = null; S.editSeq = null
  if (S.sel) endSel()
  S.unreadMark = c.unread > 0 ? (c.readSeq || 0) : null
  hideReplyBar()
  closeChatSearch()
  $('main').classList.add('chat-open')
  $('no-chat').classList.add('hidden')
  $('chat-ui').classList.remove('hidden')
  $('chat-ui').classList.toggle('is-channel', c.type === 'channel')
  if (window.iMessageFx) iMessageFx.stopScreenEffect(true)
  const chLockedBar = $('ch-locked')
  if (chLockedBar) {
    chLockedBar.innerHTML = ''
    chLockedBar.onclick = null
    chLockedBar.className = 'ch-locked hidden'
  }
  if (window.CALL7) CALL7.syncButtons()
  if (window.CALLG) CALLG.refresh(id)
  renderChatList()
  updateChatHead()
  composerVisibility(c)
  refreshContactBar()
  if(c.secret === true && c.type==='private' && c.secretState && c.secretState!=='active') {
    S.msgs.delete(id);S.hasMore.set(id,false);$('input').value='';$('messages').innerHTML='';chatSpin(false);return
  }
  $('input').value = DRAFTS[id] || ''
  autoGrow(); updateSendBtn()
  const needsFetch = !S.msgs.has(id) || !(S.msgs.get(id) || []).length
  if (switching && needsFetch) {
    const box = $('messages')
    if (box) box.innerHTML = ''
    chatSpin(true)
  }
  if (needsFetch) {
    let warm = null
    if (window.VAULT && !VAULT.isOff()) {
      try { warm = await VAULT.loadMsgs(id) } catch (e) { warm = null }
    }
    if (warm && warm.length && S.active === id && !S.msgs.has(id)) {
      S.msgs.set(id, warm)
      S.hasMore.set(id, true)
      chatSpin(false)
      renderMessages(true)
    }
    try {
      const r = await api('messages?chatId=' + encodeURIComponent(id) + '&limit=60')
      if (S.active !== id) return
      const current = msgsOf(id)
      const pendings = current.filter(x => x.pending || (x.tempId && !(r.messages || []).some(m => m.tempId === x.tempId || (x.seq && m.seq === x.seq))))
      S.msgs.set(id, (r.messages || []).concat(pendings))
      S.hasMore.set(id, !!r.hasMore)
      vaultSaveMsgs(id)
    } catch (e) {
      if (!S.msgs.has(id)) { chatSpin(false); toast(e.message); return }
    }
  }
  chatSpin(false)
  renderMessages(true)
  updatePinBar()
  markRead()
  if (jumpToSeq) {
    setTimeout(() => {
      const target = document.querySelector(`.msg[data-seq="${jumpToSeq}"]`)
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'center' })
        const bub = target.querySelector('.bubble') || target
        bub.classList.add('flash')
        setTimeout(() => bub.classList.remove('flash'), 1800)
      }
    }, 180)
  }
  if (S.infoOpen) buildInfo()
}
function closeChat () {
  S.active = null
  $('main').classList.remove('chat-open')
  $('chat-ui').classList.add('hidden')
  $('no-chat').classList.remove('hidden')
  closeInfo()
  renderChatList()
}
$('back').onclick = closeChat
function composerVisibility (c) {
  /* Either direction of a block closes the conversation outright: no
     composer, no attach, no voice -- the same way Telegram does it. */
  const iBlocked = c.type === 'private' && !!c.blocked
  const theyBlocked = c.type === 'private' && !!c.blockedByPeer
  const sealed = iBlocked || theyBlocked

  const channelOnly = c.type === 'channel' && !canSendTo(c)
  const muted = !sealed && !mayDo(c, 'sendMessages')
  const locked = sealed || !canSendTo(c)

  $('composer').classList.toggle('hidden', locked)
  const bar = $('ch-locked')
  bar.classList.toggle('hidden', !locked)
  bar.classList.toggle('ch-unblock', iBlocked)
  if (!channelOnly) {
    bar.classList.remove('channel-action-bar')
    bar.innerHTML = ''
    bar.onclick = null
  }

  if (!locked) {
    applyRightsToComposer(c)
    bar.innerHTML = ''
    bar.onclick = null
    bar.className = 'ch-locked hidden'
    return
  }

  if (iBlocked) {
    /* The one who blocked keeps a way back out. */
    bar.textContent = tr('رفع مسدودی', 'Unblock')
    bar.onclick = () => {
      api('block', { userId: c.peer.id, block: false })
        .then(() => {
          c.blocked = false
          composerVisibility(c)
          renderChatList()
          if (S.infoOpen) buildInfo()
        })
        .catch(e => toast(e.message))
    }
    return
  }

  bar.onclick = null
  if (theyBlocked) bar.textContent = tr('این کاربر شما را مسدود کرده است', 'This user has blocked you')
  else if (channelOnly) {
    bar.innerHTML = ''
    bar.className = 'ch-locked channel-action-bar'

    // Left: Discuss button if linked
    const discBtn = document.createElement('button')
    discBtn.type = 'button'
    discBtn.className = 'cab-btn discuss'
    discBtn.title = tr('بحث و گفتگو', 'Discussion')
    discBtn.innerHTML = icon('comments', 20)
    discBtn.onclick = (ev) => {
      ev.stopPropagation()
      if (c.linkedChatId) openChat(c.linkedChatId)
      else toast(tr('این کانال هنوز گروه بحث ندارد', 'This channel does not have a discussion group yet'))
    }

    // Center: Mute / Unmute Wide Pill
    const isMuted = !!((S.prefs && S.prefs[c.id]) ? S.prefs[c.id].muted : c.muted)
    const mutePill = document.createElement('button')
    mutePill.type = 'button'
    mutePill.className = 'cab-pill-mute' + (isMuted ? ' unmuted' : '')
    mutePill.innerHTML = `${icon(isMuted ? 'unmute' : 'mute', 18)} <span>${isMuted ? tr('باصدا', 'Unmute') : tr('بی‌صدا', 'Mute')}</span>`
    mutePill.onclick = async (ev) => {
      ev.stopPropagation()
      try {
        const nextMuted = !isMuted
        await api('pref', { chatId: c.id, muted: nextMuted })
        if (!S.prefs) S.prefs = {}
        if (!S.prefs[c.id]) S.prefs[c.id] = {}
        S.prefs[c.id].muted = nextMuted
        c.muted = nextMuted
        composerVisibility(c)
        renderChatList()
        const isEn = window.I18N && typeof I18N.lang === 'function' && I18N.lang() === 'en'
        toast(nextMuted ? (isEn ? 'Channel muted' : 'کانال بی‌صدا شد') : (isEn ? 'Channel unmuted' : 'صدای اعلان‌های کانال وصل شد'))
      } catch (e) { toast(e.message) }
    }

    // Right: Search in channel button
    const searchBtn = document.createElement('button')
    searchBtn.type = 'button'
    searchBtn.className = 'cab-btn search'
    searchBtn.title = tr('جستجو در کانال')
    searchBtn.innerHTML = icon('search', 20)
    searchBtn.onclick = (ev) => {
      ev.stopPropagation()
      $('chat-search-btn').click()
    }

    bar.append(discBtn, mutePill, searchBtn)
    return
  }
  else {
    const own = (c.myRestriction && c.myRestriction.rights) || {}
    bar.textContent = own.sendMessages === false
      ? restrictionNote(c)
      : 'ارسال پیام در این گروه بسته است'
  }
}

/* Grey out the controls whose right has been withdrawn, and restore them
   when it is granted again. Without this the buttons stayed live and the
   refusal only arrived from the server after a failed send. */
function applyRightsToComposer (c) {
  const mark = function (id, allowed, why) {
    const el = $(id)
    if (!el) return
    el.classList.toggle('right-off', !allowed)
    el.disabled = !allowed
    el.setAttribute('aria-disabled', allowed ? 'false' : 'true')
    if (allowed) el.removeAttribute('data-why')
    else el.setAttribute('data-why', why)
  }
  mark('voice', canSendKindHere(c, 'voice'), tr('ارسال پیام صوتی برای شما بسته است'))
  // The menu also contains polls and stickers; disabling it for sendMedia alone
  // accidentally hid independently granted capabilities. Each send is checked.
  mark('attach-btn', canSendTo(c) && ['image', 'gif', 'poll'].some(k => canSendKindHere(c, k)), tr('ارسال رسانه برای شما بسته است'))
}
window.applyRightsToComposer = applyRightsToComposer
/* Telegram puts a slim bar over the thread when a stranger writes to you: add
   them, or wave it away. Dismissal is per chat and sticks, so it never nags
   twice, and the bar borrows `.pin-bar` so every glass rule already covers it. */
function cbarDismissed (chatId) {
  try { return !!chatId && localStorage.getItem('cbar:' + chatId) === '1' } catch (e) { return false }
}
function refreshContactBar () {
  const bar = $('contact-bar')
  if (!bar) return
  const c = S.active ? S.chats.get(S.active) : null
  const peer = contactPeer(c)
  const show = !!peer && !isContact(peer.id) && !cbarDismissed(S.active) && !(c && c.blocked)
  bar.classList.toggle('hidden', !show)
  if (!show) return
  const nm = $('cbar-name')
  if (nm) nm.textContent = peer.name || (peer.username ? '@' + peer.username : '')
}
window.refreshContactBar = refreshContactBar
;(() => {
  const add = $('cbar-add')
  if (add) add.onclick = async () => {
    const c = S.active ? S.chats.get(S.active) : null
    const peer = contactPeer(c)
    if (!peer) return
    add.disabled = true
    try { await setContact(peer.id, true); toast('به مخاطبین اضافه شد') } catch (e) { toast(e.message) }
    add.disabled = false
    refreshContactBar()
  }
  const cls = $('cbar-close')
  if (cls) cls.onclick = () => {
    try { if (S.active) localStorage.setItem('cbar:' + S.active, '1') } catch (e) {}
    const bar = $('contact-bar')
    if (bar) bar.classList.add('hidden')
  }
})()

function updateChatHead () {
  const c = S.chats.get(S.active)
  if (!c) return
  $('chat-title').textContent = ''
  if (c.secret) { const lk = iconSpan('lock', 17, 'chat-secret-lock'); lk.setAttribute('aria-label', tr('چت سرّی')); lk.title = tr('چت سرّی'); $('chat-title').appendChild(lk) }
  $('chat-title').appendChild(document.createTextNode(chatTitle(c)))
  if (isVerifiedAccount(c.id, (c.peer && c.peer.username) || c.username, (c.peer && c.peer.superAdmin) || (c.peer && c.peer.username === 'iamamir'))) {
    $('chat-title').appendChild(verifiedBadge())
  }
  const av = chatAvatar(c)
  av.id = 'chat-avatar'
  $('chat-avatar').replaceWith(av)
  const st = $('chat-status')
  st.classList.remove('online')
  const typing = S.typing.get(c.id)
  if (typing && typing.size) {
    const list = [...typing.values()]
    const kind = list[0] && list[0].kind
    const verb = kind === 'voice' ? 'در حال ضبط صدا'
      : kind === 'video' ? 'در حال ضبط ویدیو'
        : kind === 'photo' ? 'در حال فرستادن عکس'
          : kind === 'file' ? 'در حال فرستادن فایل'
            : kind === 'effect' ? 'در حال تماشای انیمیشن…'
              : 'در حال نوشتن'
    st.textContent = list.map(x => x.name).join('، ') + ' ' + verb
    st.appendChild(tdots())
    st.classList.add('online')
    st.classList.toggle('rec-hint', kind === 'voice' || kind === 'video')
  } else if (c.type === 'private' && c.peer) {
    st.classList.remove('rec-hint')
    if (c.peer.online) { st.textContent = 'آنلاین'; st.classList.add('online') } else st.textContent = relTime(c.peer.lastSeen)
  } else if (c.type === 'saved') { st.classList.remove('rec-hint'); st.textContent = 'یادداشت‌های شخصی شما' }
  else if (c.type === 'channel') {
    st.classList.remove('rec-hint')
    st.textContent = faNum(c.memberCount) + ' مشترک'
    if (c.onlineCount > 0) {
      st.textContent += '، ' + faNum(c.onlineCount) + ' آنلاین'
      st.classList.add('online')
    }
  } else {
    st.classList.remove('rec-hint')
    st.textContent = faNum(c.memberCount) + ' عضو'
    if (c.onlineCount > 0) {
      st.textContent += '، ' + faNum(c.onlineCount) + ' آنلاین'
      st.classList.add('online')
    }
  }

  const canAdminGroup = (c.type === 'group' || c.type === 'channel') && (c.isAdmin || c.creatorId === S.me.id || (S.me && S.me.superAdmin))
  const mgBtn = $('chat-manage')
  if (mgBtn) {
    mgBtn.classList.toggle('hidden', !canAdminGroup)
    mgBtn.onclick = () => { if (window.GROUPS9) GROUPS9.open(c.id); else if (window.TG6) TG6.adminPanel(c.id) }
  }
}

function msgsOf (id) { return S.msgs.get(id) || [] }
window.msgsOf = msgsOf

const vaultTimers = new Map()
function vaultSaveMsgs (chatId) {
  if (!chatId || !window.VAULT || VAULT.isOff()) return
  const prev = vaultTimers.get(chatId)
  if (prev) clearTimeout(prev)
  vaultTimers.set(chatId, setTimeout(() => {
    vaultTimers.delete(chatId)
    const list = S.msgs.get(chatId)
    if (list) VAULT.saveMsgs(chatId, list)
  }, 1200))
}
window.vaultSaveMsgs = vaultSaveMsgs

const SCROLLER = {
  userAt: 0,
  hold: 600,
  touched () { this.userAt = Date.now() },
  busy () { return Date.now() - this.userAt < this.hold }
}
window.SCROLLER = SCROLLER

const msgScrollSubs = []
let msgScrollQueued = false
function onMsgScroll (fn) {
  if (typeof fn === 'function' && msgScrollSubs.indexOf(fn) < 0) msgScrollSubs.push(fn)
}
window.onMsgScroll = onMsgScroll
function initMsgScrollHub () {
  const box = $('messages')
  if (!box || box.__scrollHub) return
  box.__scrollHub = true
  const flush = () => {
    msgScrollQueued = false
    for (let i = 0; i < msgScrollSubs.length; i++) {
      try { msgScrollSubs[i](box) } catch (e) {}
    }
  }
  box.addEventListener('scroll', () => {
    if (!msgScrollQueued) { msgScrollQueued = true; requestAnimationFrame(flush) }
  }, { passive: true })
  const mark = () => SCROLLER.touched()
  box.addEventListener('wheel', mark, { passive: true })
  box.addEventListener('touchstart', mark, { passive: true })
  box.addEventListener('touchmove', mark, { passive: true })
  box.addEventListener('pointerdown', mark, { passive: true })
  box.addEventListener('keydown', mark, { passive: true })
  initWheelGlide(box)
  initGlobalWheelGlide()
}

let GLIDE = null
function scrollableUnder (node) {
  let el = node
  while (el && el.nodeType === 1 && el !== document.documentElement) {
    if (el === document.body) break
    const max = el.scrollHeight - el.clientHeight
    if (max > 4) {
      const st = getComputedStyle(el)
      const oy = st.overflowY
      if (oy === 'auto' || oy === 'scroll' || oy === 'overlay') return el
    }
    el = el.parentElement
  }
  return null
}
function initGlobalWheelGlide () {
  if (window.__wheelGlideAll) return
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
  if (matchMedia('(pointer: coarse)').matches) return
  window.__wheelGlideAll = true

  const stop = () => {
    if (GLIDE && GLIDE.raf) cancelAnimationFrame(GLIDE.raf)
    GLIDE = null
  }
  const step = (now) => {
    const g = GLIDE
    if (!g) return
    const box = g.el
    const cur = box.scrollTop
    const diff = g.target - cur
    if (Math.abs(diff) < 0.6) { box.scrollTop = g.target; stop(); return }
    const dt = g.last ? Math.min(48, now - g.last) : 16.7
    g.last = now
    const k = 1 - Math.pow(1 - 0.22, dt / 16.7)
    box.scrollTop = cur + diff * k
    if (box.scrollTop === cur) { box.scrollTop = g.target; stop(); return }
    g.raf = requestAnimationFrame(step)
  }

  document.addEventListener('wheel', (e) => {
    if (e.ctrlKey || e.shiftKey || e.deltaMode !== 0 || document.hidden) return
    const d = e.deltaY
    if (!d || Math.abs(d) < 26 || d !== Math.trunc(d)) { stop(); return }
    const box = scrollableUnder(e.target)
    if (!box || box.__glide) return
    const max = box.scrollHeight - box.clientHeight
    if (max <= 0) return
    const same = GLIDE && GLIDE.el === box
    const base = same ? GLIDE.target : box.scrollTop
    const next = Math.max(0, Math.min(max, base + d * 1.15))
    if (next === base) { if (!same) stop(); return }
    e.preventDefault()
    if (!same) { stop(); GLIDE = { el: box, target: next, raf: 0, last: 0 } } else { GLIDE.target = next }
    if (!GLIDE.raf) GLIDE.raf = requestAnimationFrame(step)
  }, { passive: false, capture: false })

  document.addEventListener('pointerdown', stop, { passive: true, capture: true })
  document.addEventListener('keydown', stop, { passive: true, capture: true })
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop() })
}

function initWheelGlide (box) {
  if (!box || box.__glide) return
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
  if (matchMedia('(pointer: coarse)').matches) return
  box.__glide = true
  let target = 0
  let raf = 0
  let last = 0
  const stop = () => { raf = 0; last = 0 }
  const step = (now) => {
    const cur = box.scrollTop
    const diff = target - cur
    if (Math.abs(diff) < 0.6) { box.scrollTop = target; stop(); return }
    const dt = last ? Math.min(48, now - last) : 16.7
    last = now
    const k = 1 - Math.pow(1 - 0.22, dt / 16.7)
    box.scrollTop = cur + diff * k
    if (box.scrollTop === cur) { box.scrollTop = target; stop(); return }
    raf = requestAnimationFrame(step)
  }
  box.addEventListener('wheel', (e) => {
    if (e.ctrlKey || e.shiftKey || e.deltaMode !== 0) return
    if (document.hidden) return
    const d = e.deltaY
    if (!d || Math.abs(d) < 26 || d !== Math.trunc(d)) { if (raf) { cancelAnimationFrame(raf); stop() } return }
    const max = box.scrollHeight - box.clientHeight
    if (max <= 0) return
    const base = raf ? target : box.scrollTop
    const next = Math.max(0, Math.min(max, base + d * 1.15))
    if (next === base) return
    e.preventDefault()
    target = next
    SCROLLER.touched()
    if (!raf) raf = requestAnimationFrame(step)
  }, { passive: false })
  const kill = () => { if (raf) { cancelAnimationFrame(raf); stop() } }
  box.addEventListener('pointerdown', kill, { passive: true })
  box.addEventListener('touchstart', kill, { passive: true })
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden || !raf) return
    cancelAnimationFrame(raf); stop()
    try { box.scrollTop = target } catch (e) {}
  })
}

function nearBottom () {
  const el = $('messages')
  return el.scrollHeight - el.scrollTop - el.clientHeight < 260
}
function scrollBottom (smooth) {
  const el = $('messages')
  if (smooth && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    try { el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' }); return } catch (e) {}
  }
  el.scrollTop = el.scrollHeight
}
const RM = { chat: null, keys: [] }
const msgSameGrp = (a, b) => !!a && !!b && a.authorId === b.authorId && dayKey(a.sentAt) === dayKey(b.sentAt) && Math.abs(b.sentAt - a.sentAt) < 600e3
function pollKey (p) {
  if (!p) return ''
  return [p.total || 0, (p.counts || []).join('.'), (p.my || []).join(','), p.closed ? 1 : 0].join('~')
}
/* Identity of a rendered message, used by the keyed diff in renderMessages().
   Two renders that produce the same key reuse the same DOM node, so every
   piece of state that changes a bubble's appearance has to appear here.

   `msgKeyExtra` is the extension point for layers that decorate a message
   after it has already been stored - end-to-end encryption is the main one.
   A secret bubble is first painted as "Decrypting..." and gets its real text
   once WebCrypto resolves; without that token the key would be unchanged and
   the placeholder node would be recycled forever. */
function msgKey (m) {
  let extra = ''
  try {
    if (typeof window.msgKeyExtra === 'function') extra = window.msgKeyExtra(m) || ''
  } catch (e) { extra = '' }
  return [m.seq, m.editedAt || 0, m.deleted ? 1 : 0, m.burned ? 1 : 0, (m.reactions ? JSON.stringify(m.reactions) : ''), m.status || '', m.pending ? 1 : 0, pollKey(m.poll), extra].join('|')
}
function daySepNode (ts) {
  const sep = document.createElement('div')
  sep.className = 'day-sep'
  sep.textContent = fmtDate(ts)
  return sep
}
const SVC_KINDS = { join: 1, leave: 1, kick: 1, add: 1 }
function svcChip (m) {
  if (!m || !m.service) return false
  if (!SVC_KINDS[String(m.service)]) return false
  const t = String(m.text || '')
  return t.length <= 160 && t.indexOf('\n') < 0
}
function svcSentence (m) {
  const n = Array.isArray(m.svc) ? m.svc : null
  const a = (n && n[0]) || m.authorName || ''
  const b = (n && n[1]) || ''
  let en = false
  try { en = !!(window.I18N && I18N.lang() === 'en') } catch (e) { en = false }
  const k = String(m.service || '')
  if (!n && String(m.text || '').trim()) return String(m.text).trim()
  if (en) {
    return k === 'leave' ? a + ' left the group'
      : k === 'kick' ? (b ? a + ' removed ' + b : a + ' was removed')
        : k === 'add' ? (b ? a + ' added ' + b : a + ' was added')
          : a + ' joined'
  }
  return k === 'leave' ? a + ' گروه را ترک کرد'
    : k === 'kick' ? (b ? a + '، ' + b + ' را حذف کرد' : a + ' حذف شد')
      : k === 'add' ? (b ? a + '، ' + b + ' را اضافه کرد' : a + ' اضافه شد')
        : a + ' عضو شد'
}
function serviceNode (m) {
  const sep = document.createElement('div')
  sep.className = 'day-sep svc-sep svc-' + String(m.service || '').replace(/[^a-z]/g, '')
  const txt = svcSentence(m)
  sep.textContent = txt
  if (m.seq) sep.dataset.seq = m.seq
  return sep
}
function renderMessages (forceBottom) {
  const c = S.chats.get(S.active)
  if (!c) return
  const box = $('messages')
  const atBottom = forceBottom || nearBottom()
  const vis = msgsOf(S.active).filter(m => !m.deleted && !m.burned && !(window.TimedMedia && TimedMedia.expired(S.active, m.seq)))

  const plan = []
  const seenDays = new Set()
  let unreadShown = false
  for (let i = 0; i < vis.length; i++) {
    const m = vis[i]
    const dk = dayKey(m.sentAt)
    if (!seenDays.has(dk)) {
      seenDays.add(dk)
      plan.push({ key: 'd|' + dk, ts: m.sentAt, kind: 'day' })
    }
    if (svcChip(m)) {
      plan.push({ key: 's|' + (m.seq || i) + '|' + m.service, kind: 'service', m: m })
      continue
    }
    if (!unreadShown && S.unreadMark !== null && m.seq > S.unreadMark && m.authorId !== S.me.id) {
      unreadShown = true
      plan.push({ key: 'u|' + m.seq, kind: 'unread' })
    }
    const grp = { first: !msgSameGrp(vis[i - 1], m), last: !msgSameGrp(m, vis[i + 1]) }
    const sel = S.sel ? (S.sel.has(m.seq) ? 2 : 1) : 0
    plan.push({
      key: 'm|' + (m.seq || ('t' + (m.tempId || m.localId || i))) + '|' + msgKey(m) +
           '|' + (grp.first ? 1 : 0) + (grp.last ? 1 : 0) + '|' + sel,
      kind: 'msg', m: m, grp: grp
    })
  }

  const switching = RM.chat !== S.active
  if (switching) box.innerHTML = ''
  RM.chat = S.active

  const keepBottom = box.scrollHeight - box.scrollTop - box.clientHeight
  const keepTop = box.scrollTop

  const pool = new Map()
  const kids = Array.prototype.slice.call(box.children)
  for (let i = 0; i < kids.length; i++) {
    const k = kids[i].dataset ? kids[i].dataset.rkey : null
    if (k && !pool.has(k)) pool.set(k, kids[i])
    else kids[i].remove()
  }

  const fresh = []
  let cursor = box.firstChild
  for (let i = 0; i < plan.length; i++) {
    const it = plan[i]
    let node = pool.get(it.key)
    if (node) {
      pool.delete(it.key)
    } else {
      if (it.kind === 'day') node = daySepNode(it.ts)
      else if (it.kind === 'service') node = serviceNode(it.m)
      else if (it.kind === 'unread') {
        node = document.createElement('div')
        node.className = 'unread-sep'
        node.textContent = tr('پیام‌های خوانده‌نشده')
      } else node = renderMsg(it.m, c, it.grp)
      node.dataset.rkey = it.key
      if (!switching && it.kind === 'msg') fresh.push(node)
    }
    if (node === cursor) cursor = cursor.nextSibling
    else box.insertBefore(node, cursor)
  }
  pool.forEach(n => { if (n.parentNode === box) n.remove() })

  if (fresh.length && fresh.length < 6 && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    for (let i = 0; i < fresh.length; i++) fresh[i].classList.add('msg-enter')
  }

  if (!box.__settleTimers) box.__settleTimers = []
  while (box.__settleTimers.length) clearTimeout(box.__settleTimers.pop())

  const smoothArrival = !switching && !forceBottom && atBottom && fresh.length > 0 && fresh.length < 3
  const settle = (force) => {
    if (!force && SCROLLER.busy() && !atBottom) return
    if (forceBottom || atBottom) { scrollBottom(smoothArrival); return }
    const want = box.scrollHeight - box.clientHeight - keepBottom
    const target = want > 0 ? want : keepTop
    if (Math.abs(box.scrollTop - target) > 1) box.scrollTop = target
  }
  settle(switching || forceBottom)
  requestAnimationFrame(() => settle(switching || forceBottom))
  if (switching || forceBottom) {
    box.__settleTimers.push(setTimeout(() => settle(true), 60))
    box.__settleTimers.push(setTimeout(() => settle(true), 260))
  }
  if (atBottom && fresh.length && typeof ResizeObserver !== 'undefined') {
    if (!box.__ro) {
      box.__ro = new ResizeObserver(() => {
        if (!box.__roArm) return
        if (SCROLLER.busy()) return
        if (nearBottom()) scrollBottom(false)
      })
      box.__ro.observe(box.firstChild || box)
    }
    box.__roArm = true
    clearTimeout(box.__roT)
    box.__roT = setTimeout(() => { box.__roArm = false }, 2600)
    for (let i = 0; i < fresh.length; i++) {
      fresh[i].querySelectorAll('img, video').forEach(el => {
        el.addEventListener('load', () => {
          if (SCROLLER.busy()) return
          if (nearBottom()) scrollBottom(false)
        }, { once: true })
      })
    }
  }
}

function findMsg (seq) { return msgsOf(S.active).find(x => x.seq === seq) }
let emojiClusterPattern, emojiScanner, emojiGraphemes
// A visual size decision is independent of the animated-emoji preference.
// Count complete grapheme clusters, including flags, skin tones and keycaps.
function standaloneEmojiCount (text) {
  const value = String(text || '').trim()
  if (!value || value.length > 80 || !/^(?:\p{Extended_Pictographic}|\p{Regional_Indicator}|[0-9#*])/u.test(value)) return 0
  const part = '(?:\\p{Extended_Pictographic}(?:\\uFE0E|\\uFE0F|\\p{Emoji_Modifier}|[\\u{E0020}-\\u{E007F}])*)'
  try {
    const token = emojiClusterPattern || (emojiClusterPattern = new RegExp('^(?:' + part + '(?:\\u200D' + part + ')*|\\p{Regional_Indicator}{2}|[0-9#*]\\uFE0F?\\u20E3)$', 'u'))
    let pieces
    if (typeof Intl.Segmenter === 'function') {
      if (!emojiGraphemes) emojiGraphemes = new Intl.Segmenter(undefined, {granularity:'grapheme'})
      pieces = Array.from(emojiGraphemes.segment(value), x => x.segment).filter(x => x.trim())
    }
    else {
      const scanner = emojiScanner || (emojiScanner = new RegExp(part + '(?:\\u200D' + part + ')*|\\p{Regional_Indicator}{2}|[0-9#*]\\uFE0F?\\u20E3|\\s+', 'gu'))
      const matches = value.match(scanner) || []
      if (matches.join('') !== value) return 0
      pieces = matches.filter(x => x.trim())
    }
    return pieces.length >= 1 && pieces.length <= 4 && pieces.every(x => token.test(x)) ? pieces.length : 0
  } catch (_) { return 0 }
}
function renderMsg (m, c, grp) {
  grp = grp || { first: true, last: true }
  const isOut = m.authorId === S.me.id
  const wrap = document.createElement('div')
  wrap.className = 'msg ' + (isOut ? 'out' : 'in') + (grp.last ? ' grp-last' : ' grp-tight') + (grp.first ? ' grp-first' : '')
  if (m.seq) wrap.dataset.seq = m.seq
  if (m.sentAt) wrap.dataset.ts = String(m.sentAt)
  wrap.dataset.chatId = c.id || S.active || ''
  if (m.seq && pinnedList(c).includes(m.seq)) wrap.appendChild(iconSpan('pin', 13, 'msg-pin'))
  if (S.sel) { wrap.classList.add('sel-mode'); if (S.sel.has(m.seq)) wrap.classList.add('selected') }
  const selCheck = document.createElement('div')
  selCheck.className = 'sel-tick'
  selCheck.innerHTML = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>'
  wrap.appendChild(selCheck)
  const isChannel = c.type === 'channel'
  if (isChannel) wrap.classList.add('is-channel-msg')
  const showAuthor = !isOut && !isChannel && (c.type === 'group' || c.id === 'public')
  if (showAuthor) {
    if (grp.last) wrap.appendChild(avatarEl({ id: m.authorId, name: m.authorName, avatar: m.authorAvatar || (S.chats.get(m.chatId || S.active) || {}).peerAvatar || null }, 'sm g-avatar'))
    else wrap.appendChild(Object.assign(document.createElement('div'), { className: 'av-spacer' }))
  }
  const b = document.createElement('div')
  b.className = 'bubble'
  if (window.iMessageFx) {
    /* v14.0.87: effects are played by the iMessageFx engine (WAAPI/canvas),
       never by a CSS class — re-renders no longer re-trigger animations. */
    if (m.effect && iMessageFx.decorate) iMessageFx.decorate(b, m)
    iMessageFx.setupBubbleStickerDrop(wrap, b, m)
    iMessageFx.renderStickersOnBubble(b, m)
    iMessageFx.checkAndAutoPlay(m, b)
  }
  if (showAuthor && grp.first) {
    const a = document.createElement('div')
    a.className = 'author'
    a.dataset.uid = m.authorId || ''
    const nmSpan = document.createElement('span')
    nmSpan.className = 'author-name'
    nmSpan.style.color = colorOf(m.authorId)
    nmSpan.textContent = m.authorName
    a.appendChild(nmSpan)
    if (m.authorBadge) {
      const uBg = document.createElement('span')
      uBg.className = 'msg-user-badge'
      uBg.style.marginInlineStart = '4px'
      uBg.textContent = m.authorBadge
      a.appendChild(uBg)
    }
    if (isVerifiedAccount(m.authorId, '', m.authorIsAdmin || m.authorId === 'sysbot')) {
      a.appendChild(verifiedBadge())
    }
    const role = m.authorTitle || (c.titles && c.titles[m.authorId]) || (m.authorId === c.creatorId ? tr('سازنده', 'Owner') : ((c.admins || []).includes(m.authorId) || m.authorIsAdmin ? tr('مدیر', 'Admin') : ''))
    if (role) { const badge = document.createElement('span'); badge.className = 'msg-admin-label'; badge.textContent = role; a.appendChild(badge) }
    b.appendChild(a)
  }
  if (m.fwdFrom) {
    const f = document.createElement('div')
    f.className = 'fwd'
    const from = typeof m.fwdFrom === 'object' ? m.fwdFrom : { name: m.fwdFrom }
    const who = [...S.chats.values()].map(ch => ch.peer).find(u => u && u.id === from.userId)
    const av = avatarEl(who || { id: from.userId || from.name || 'forward', name: from.name || tr('ناشناس'), avatar: from.avatar || null }, 'sm fwd-avatar')
    f.appendChild(av)
    const label = document.createElement('span'); label.textContent = tr('هدایت‌شده از') + ' ' + (from.name || tr('ناشناس')) + (from.title ? ' — ' + from.title : ''); f.appendChild(label)
    if (from.userId) { f.tabIndex = 0; f.setAttribute('role', 'button'); const go = e => { e.stopPropagation(); if (window.Web14024) Web14024.contactCard(who || { id: from.userId, name: from.name }) }; f.onclick = go; f.onkeydown = e => { if (e.key === 'Enter') go(e) } }
    b.appendChild(f)
  }
  if (m.replyTo) {
    const ref = findMsg(m.replyTo)
    const r = document.createElement('div')
    r.className = 'reply-ref'
    const rn = document.createElement('div'); rn.className = 'rr-name'; rn.textContent = ref ? ref.authorName : 'پیام'
    const rt = document.createElement('div'); rt.className = 'rr-text'; rt.textContent = ref ? (ref.deleted ? 'پیام حذف شد' : previewOf(ref)) : ''
    r.append(rn, rt)
    r.onclick = e => { e.stopPropagation(); scrollToSeq(m.replyTo) }
    b.appendChild(r)
  }

  // Handle both structured storyReply and plain text "[Story Reply]:" prefix
  let storyReplyData = m.storyReply
  let displayMsgText = m.text || ''
  if (!storyReplyData && displayMsgText.startsWith('[Story Reply]:')) {
    displayMsgText = displayMsgText.replace(/^\[Story Reply\]:\s*/, '').trim()
    storyReplyData = {
      userName: m.authorName || '',
      caption: tr('پاسخ به استوری', 'Story Reply')
    }
  } else if (storyReplyData && displayMsgText.startsWith('[Story Reply]:')) {
    displayMsgText = displayMsgText.replace(/^\[Story Reply\]:\s*/, '').trim()
  }

  if (storyReplyData) {
    try {
      const sr = document.createElement('div')
      sr.className = 'story-reply-card'
      const srContent = document.createElement('div')
      srContent.className = 'src-content'
      const srTitle = document.createElement('div')
      srTitle.className = 'src-title'
      const authorText = storyReplyData.userName ? ' · ' + storyReplyData.userName : ''
      srTitle.textContent = tr('استوری', 'Story') + authorText
      const srCap = document.createElement('div')
      srCap.className = 'src-caption'
      srCap.textContent = storyReplyData.caption || tr('مشاهده استوری', 'View Story')
      srContent.append(srTitle, srCap)
      if (storyReplyData.mediaUrl) {
        const srThumb = document.createElement('img')
        srThumb.className = 'src-thumb'
        srThumb.src = storyReplyData.mediaUrl
        sr.append(srThumb, srContent)
      } else {
        const iconDiv = document.createElement('span')
        iconDiv.className = 'src-icon'
        iconDiv.textContent = '📸'
        sr.append(iconDiv, srContent)
      }
      sr.onclick = e => {
        e.stopPropagation()
        if (window.STORIES && typeof STORIES.openViewer === 'function' && window.STORIES.state && Array.isArray(window.STORIES.state.groups)) {
          const sGroups = window.STORIES.state.groups
          const gIdx = sGroups.findIndex(g => g.userId === (storyReplyData.userId || m.authorId))
          if (gIdx >= 0) {
            STORIES.openViewer(sGroups, gIdx, 0)
            return
          }
        }
        if (window.STORIES && typeof STORIES.loadStories === 'function') {
          STORIES.loadStories()
        }
      }
      b.appendChild(sr)
    } catch (_) {}
  }

  const isWallpaperNotice = m.wallpaperOffer || (m.text && (m.text.includes('changed the chat wallpaper') || m.text.includes('تصویر پس‌زمینه گفتگو را تغییر داد') || m.text.includes('suggested a new chat wallpaper')))
  if (isWallpaperNotice) {
    displayMsgText = ''
    try {
      const woData = (m.wallpaperOffer && typeof m.wallpaperOffer === 'string' ? JSON.parse(m.wallpaperOffer) : m.wallpaperOffer) || {}
      const wo = document.createElement('div')
      wo.className = 'wallpaper-telegram-card'
      const circleWrap = document.createElement('div')
      circleWrap.className = 'wt-circle-wrap'
      const circle = document.createElement('div')
      circle.className = 'wt-circle'

      const wp = woData.wallpaperId || ''
      if (wp.startsWith('http') || wp.startsWith('/')) {
        circle.style.backgroundImage = 'url("' + (typeof abs === 'function' ? abs(wp) : wp) + '")'
        circle.style.backgroundSize = 'cover'
        circle.style.backgroundPosition = 'center'
      } else if (wp === 'night') {
        circle.style.background = 'linear-gradient(135deg, #0A111A, #172638)'
      } else if (wp === 'cosmos') {
        circle.style.background = 'linear-gradient(135deg, #130924, #35135C)'
      } else if (wp === 'emerald') {
        circle.style.background = 'linear-gradient(180deg, #061712, #123D31)'
      } else if (wp === 'sunset') {
        circle.style.background = 'linear-gradient(180deg, #210B0B, #57201D)'
      } else if (wp === 'oceanic') {
        circle.style.background = 'linear-gradient(90deg, #061726, #133F63)'
      } else if (wp === 'neon') {
        circle.style.background = 'linear-gradient(135deg, #180629, #470F5E)'
      } else {
        circle.style.background = 'linear-gradient(180deg, #0E1621, #17212B)'
      }
      circleWrap.appendChild(circle)

      const title = document.createElement('div')
      title.className = 'wt-title'
      title.textContent = isOut ? tr('شما یک پس‌زمینه تازه برای این گفتگو تنظیم کردید', 'You set a new wallpaper for this chat')
                                : (m.authorName || tr('مخاطب', 'Peer')) + ' ' + tr('یک پس‌زمینه تازه برای این گفتگو تنظیم کرد', 'set a new wallpaper for this chat')

      const applyBtn = document.createElement('button')
      applyBtn.type = 'button'
      applyBtn.className = 'btn wt-btn'
      applyBtn.textContent = tr('مشاهده پس‌زمینه', 'VIEW WALLPAPER')
      applyBtn.onclick = e => {
        e.stopPropagation()
        if (typeof openWallpaperPreviewModal === 'function') {
          openWallpaperPreviewModal(wp, woData.blur, woData.motion)
        } else if (window.SET) {
          SET['chat_paper_' + S.active] = wp
          saveSet()
          if (typeof applyChatWallpaper === 'function') applyChatWallpaper(S.active)
          toast(tr('پس‌زمینه برای این گفتگو اعمال شد', 'Wallpaper applied to this chat'))
        }
      }
      wo.append(circleWrap, title, applyBtn)
      b.appendChild(wo)
    } catch (_) {}
  }
  if (m.media) b.appendChild(spoilerHost(renderMedia(m), m))
  if (m.poll) b.appendChild(renderPoll(m))
  if (displayMsgText) {
    const t = document.createElement('div')
    t.className = 'text'
    t.appendChild(linkify(displayMsgText))
    b.appendChild(t)
    if (window.EMOJIIMG && typeof EMOJIIMG.walk === 'function') {
      try { EMOJIIMG.walk(t) } catch (_) {}
    }
    const trimmedText = displayMsgText.trim()
    const emojiCount = !m.media && !m.poll && !m.replyTo && !m.fwdFrom && !storyReplyData ? standaloneEmojiCount(trimmedText) : 0
    if (emojiCount) {
      b.classList.add('huge', 'emoji-size-' + emojiCount)
      if (SET.animatedEmojis !== false) {
        const txt = trimmedText
        if (txt.includes('❤️') || txt.includes('❤')) b.classList.add('anim-heart')
        else if (txt.includes('🔥')) b.classList.add('anim-flame')
        else if (txt.includes('😂') || txt.includes('🤣')) b.classList.add('anim-laugh')
        else if (txt.includes('👍')) b.classList.add('anim-like')
        else b.classList.add('anim-pulse')
      }
    }
  }
  if (m.reactions && Object.keys(m.reactions).length) {
    const rr = document.createElement('div')
    rr.className = 'reactions'
    for (const [em, ids] of Object.entries(m.reactions)) {
      const chip = document.createElement('button')
      chip.type = 'button'
      const rmeta = REACT_MAP[em]
      chip.className = 'react-chip' + (ids.includes(S.me.id) ? ' mine' : '') + (rmeta && rmeta.cls ? ' r-' + rmeta.cls : '')
      const sp = document.createElement('span')
      let done = false
      if (window.EMOJIIMG && EMOJIIMG.imgFor) {
        const im = EMOJIIMG.imgFor(em)
        if (im) { sp.className = 'rc-em'; sp.appendChild(im); done = true }
      }
      if (!done) {
        const ico = reactIcon(em, 15)
        if (ico) { sp.className = 'rc-ic'; sp.innerHTML = ico }
        else { sp.className = 'rc-em'; sp.textContent = em }
      }
      chip.appendChild(sp)
      const cnt = document.createElement('span'); cnt.textContent = faNum(ids.length)
      chip.appendChild(cnt)
      chip.title = (rmeta ? rmeta.label : em) + ' · ' + faNum(ids.length)
      chip.onclick = e => {
        e.stopPropagation()
        chip.classList.add('pop')
        setTimeout(() => chip.classList.remove('pop'), 300)
        if (typeof burstReactionEffect === 'function') burstReactionEffect(chip, em, false)
        api('react', { chatId: S.active, seq: m.seq, emoji: em }).catch(() => {})
      }
      rr.appendChild(chip)
    }
    b.appendChild(rr)
  }
  const meta = document.createElement('div')
  meta.className = 'meta'
  if (m.editedAt) {
    const e1 = document.createElement('time')
    e1.className = 'edited-tag'
    e1.dateTime = new Date(m.editedAt).toISOString()
    e1.textContent = tr('ویرایش‌شده', 'edited')
    e1.title = tr('ویرایش‌شده در: ', 'Edited at: ') + fmtTime(m.editedAt)
    meta.appendChild(e1)
  }
  if (m.views !== undefined && m.views !== null) {
    const vw = document.createElement('span'); vw.className = 'views-tag'; vw.innerHTML = icon('eye', 13) + '<i>' + faNum(m.views) + '</i>'
    meta.appendChild(vw)
  }
  if (m.silent) { const sl = document.createElement('span'); sl.className = 'edited-tag'; sl.textContent = 'بی‌صدا'; meta.appendChild(sl) }
  const tm = document.createElement('span'); tm.textContent = fmtTime(m.sentAt)
  meta.appendChild(tm)
  if (isOut && c.type !== 'saved') {
    const ticks = document.createElement('span')
    ticks.className = 'ticks'
    if (m.pending) ticks.innerHTML = icon('clock', 14)
    else if (c.type === 'private' && c.peerRead >= m.seq) { ticks.classList.add('read'); ticks.innerHTML = icon('dblcheck', 15) }
    else if (c.type !== 'private' && c.type !== 'saved' && c.groupRead >= m.seq && m.seq > 0) { ticks.classList.add('read'); ticks.innerHTML = icon('dblcheck', 15) }
    else ticks.innerHTML = icon('check', 15)
    meta.appendChild(ticks)
  }
  b.appendChild(meta)
  let lastTapTime = 0
  let singleTapTimer = null

  b.onclick = e => {
    e.stopPropagation()
    if (e.target.closest && e.target.closest('.bubble-sticker')) return
    const sel = window.getSelection ? window.getSelection().toString().trim() : ''
    if (sel.length > 0) return
    if (S.sel) { toggleSel(m.seq); return }
    if (m.pending || m.deleted) return
    const now = Date.now()

    if (m.effect && window.iMessageFx && iMessageFx.tapEffect) {
      if (iMessageFx.tapEffect(m, b, e)) return
    }

    if (now - lastTapTime < 320 && m.seq > 0) {
      if (singleTapTimer) { clearTimeout(singleTapTimer); singleTapTimer = null }
      lastTapTime = 0
      const qRx = (window.SET && SET.quickReaction) || '❤️'
      if (typeof burstReactionEffect === 'function') burstReactionEffect(b, qRx, true)
      api('react', { chatId: S.active, seq: m.seq, emoji: qRx, replace: !(window.SET && SET.tapStyle === 'chips') }).catch(err => toast(err.message))
      return
    }

    lastTapTime = now
    if (singleTapTimer) clearTimeout(singleTapTimer)
    const savedEvent = { clientX: e.clientX, clientY: e.clientY, target: e.target }
    singleTapTimer = setTimeout(() => {
      singleTapTimer = null
      const curSel = window.getSelection ? window.getSelection().toString().trim() : ''
      if (curSel.length > 0) return
      msgMenu(savedEvent, m)
    }, 280)
  }
  let bPressTimer = null
  let pStartX = 0
  let pStartY = 0
  b.addEventListener('pointerdown', ev => {
    if (ev.target.closest && ev.target.closest('.bubble-sticker')) return
    if (S.sel || m.pending || m.deleted) return
    pStartX = ev.clientX
    pStartY = ev.clientY
    bPressTimer = setTimeout(() => {
      bPressTimer = null
      const curSel = window.getSelection ? window.getSelection().toString().trim() : ''
      if (curSel.length > 0) return
      msgMenu({ clientX: ev.clientX, clientY: ev.clientY, target: ev.target }, m)
    }, 450)
  })
  const clearBP = () => { if (bPressTimer) { clearTimeout(bPressTimer); bPressTimer = null } }
  b.addEventListener('pointermove', ev => {
    if (bPressTimer && Math.hypot(ev.clientX - pStartX, ev.clientY - pStartY) > 5) {
      clearBP()
    }
  })
  b.addEventListener('pointerup', clearBP)
  b.addEventListener('pointercancel', clearBP)
  b.oncontextmenu = e => {
    if (e.target.closest && e.target.closest('.bubble-sticker')) return
    clearBP()
    const curSel = window.getSelection ? window.getSelection().toString().trim() : ''
    if (curSel.length > 0) return
    e.preventDefault()
    e.stopPropagation()
    if (singleTapTimer) { clearTimeout(singleTapTimer); singleTapTimer = null }
    if (S.sel) { toggleSel(m.seq); return }
    if (!m.pending) msgMenu(e, m)
  }
  wrap.onclick = () => { if (S.sel) toggleSel(m.seq) }
  // Telegram Channel Post Comments Strip
  if (isChannel && !m.deleted && (c.linkedChatId || m.commentCount !== undefined || m.discussionChatId)) {
    const count = Number(m.commentCount) || 0
    const strip = document.createElement('div')
    strip.className = 'msg-comments-strip'
    const textLabel = count > 0 ? (faNum(count) + ' ' + (count === 1 ? tr('دیدگاه', 'Comment') : tr('دیدگاه‌ها', 'Comments'))) : tr('ارسال دیدگاه', 'Leave a comment')
    strip.innerHTML = `
      <span class="mcs-left">
        <span class="mcs-ic">${icon('comments', 15)}</span>
        <span class="mcs-text">${textLabel}</span>
      </span>
      <span class="mcs-arrow">›</span>
    `
    strip.onclick = ev => {
      ev.stopPropagation()
      openCommentsDrawer(c, m)
    }
    b.appendChild(strip)
  }

  wrap.appendChild(b)
  if (window.Web14024) Web14024.decorateMessage(wrap, m, c)
  return wrap
}
async function openCommentsDrawer (chat, post) {
  showModal(m => {
    const wrap = document.createElement('div')
    wrap.className = 'discussion-modal'

    // Header
    const head = document.createElement('div')
    head.className = 'disc-head'
    const title = document.createElement('h3')
    title.innerHTML = `${icon('comments', 20)} <span>${tr('بحث و گفتگو')}</span>`
    const closeBtn = document.createElement('button')
    closeBtn.type = 'button'
    closeBtn.className = 'icon-btn'
    closeBtn.innerHTML = icon('close', 18)
    closeBtn.onclick = closeModal
    head.append(title, closeBtn)

    // Pinned Channel Post
    const pin = document.createElement('div')
    pin.className = 'disc-post-pin'
    const line = document.createElement('div')
    line.className = 'disc-pin-line'
    const pBody = document.createElement('div')
    pBody.className = 'disc-pin-body'
    const pTitle = document.createElement('div')
    pTitle.className = 'disc-pin-title'
    pTitle.textContent = chat.title || tr('کانال')
    const pText = document.createElement('div')
    pText.className = 'disc-pin-text'
    pText.textContent = post.text || (post.media ? ('[' + tr('فایل') + ']') : tr('پست کانال'))
    if (window.EMOJIIMG) {
      if (typeof EMOJIIMG.walk === 'function') EMOJIIMG.walk(pText)
      else if (typeof EMOJIIMG.sweepNode === 'function') EMOJIIMG.sweepNode(pText)
    }
    pBody.append(pTitle, pText)
    pin.append(line, pBody)

    // Comments list container
    const list = document.createElement('div')
    list.className = 'disc-comments-list'
    list.innerHTML = `<div class="disc-empty">${tr('در حال بارگذاری دیدگاه‌ها…')}</div>`

    // Composer
    const comp = document.createElement('div')
    comp.className = 'disc-compose'
    const inp = document.createElement('input')
    inp.type = 'text'
    inp.className = 'disc-input'
    inp.placeholder = tr('دیدگاه خود را بنویسید…')
    const sendBtn = document.createElement('button')
    sendBtn.type = 'button'
    sendBtn.className = 'disc-send-btn'
    sendBtn.title = tr('ارسال')
    sendBtn.innerHTML = icon('send', 18)

    const doSend = async () => {
      const text = inp.value.trim()
      if (!text) return
      inp.value = ''
      inp.focus()
      try {
        const res = await api('comments', { chatId: chat.id, postSeq: post.seq, text })
        if (res && res.comment) {
          appendComment(res.comment)
          post.commentCount = res.commentCount || (Number(post.commentCount) || 0) + 1
          renderMessages()
        }
      } catch (err) {
        toast(err.message)
      }
    }

    sendBtn.onclick = doSend
    inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); doSend() } }

    const emoBtn = document.createElement('button')
    emoBtn.type = 'button'
    emoBtn.className = 'icon-btn'
    emoBtn.title = tr('ایموجی', 'Emoji')
    emoBtn.innerHTML = icon('smile', 20)
    emoBtn.onclick = (ev) => {
      ev.stopPropagation()
      const pop = document.createElement('div')
      pop.className = 'menu'
      pop.style.display = 'grid'
      pop.style.gridTemplateColumns = 'repeat(6, 36px)'
      pop.style.gap = '4px'
      pop.style.padding = '8px'
      pop.style.maxHeight = '200px'
      pop.style.overflowY = 'auto'
      const emojis = ['😀','😂','😍','🥰','😎','👍','❤️','🔥','🎉','✨','🙏','👏','😭','🤔','💯','🌹','🌸','🇮🇷']
      emojis.forEach(ch => {
        const eb = document.createElement('button')
        eb.type = 'button'
        eb.className = 'ep-item'
        const im = (window.EMOJIIMG && EMOJIIMG.imgFor) ? EMOJIIMG.imgFor(ch) : null
        if (im) eb.appendChild(im); else eb.textContent = ch
        eb.onclick = (e2) => {
          e2.stopPropagation()
          inp.value += ch
          inp.focus()
          pop.remove()
        }
        pop.appendChild(eb)
      })
      const r = emoBtn.getBoundingClientRect()
      pop.style.position = 'fixed'
      pop.style.left = r.left + 'px'
      pop.style.bottom = (window.innerHeight - r.top + 8) + 'px'
      pop.style.zIndex = '100005'
      document.body.appendChild(pop)
      const closePop = () => { pop.remove(); document.removeEventListener('click', closePop) }
      setTimeout(() => document.addEventListener('click', closePop), 10)
    }

    comp.append(emoBtn, inp, sendBtn)
    wrap.append(head, pin, list, comp)
    m.append(wrap)

    function appendComment (cItem) {
      const empty = list.querySelector('.disc-empty')
      if (empty) empty.remove()

      const row = document.createElement('div')
      row.className = 'disc-item'
      const isMine = cItem.authorId === S.me.id
      const b = document.createElement('div')
      b.className = 'disc-bubble' + (isMine ? ' mine' : '')
      const aName = document.createElement('div')
      aName.className = 'disc-author'
      aName.textContent = cItem.authorName || tr('کاربر')
      const cTxt = document.createElement('div')
      cTxt.className = 'disc-text'
      cTxt.appendChild(linkify(cItem.text))
      if (window.EMOJIIMG) {
        if (typeof EMOJIIMG.walk === 'function') EMOJIIMG.walk(cTxt)
        else if (typeof EMOJIIMG.sweepNode === 'function') EMOJIIMG.sweepNode(cTxt)
      }
      const tTime = document.createElement('div')
      tTime.className = 'disc-time'
      tTime.textContent = cItem.sentAt ? fmtTime(cItem.sentAt) : ''
      b.append(aName, cTxt, tTime)
      row.append(b)
      list.appendChild(row)
      list.scrollTop = list.scrollHeight
    }

    // Fetch comments from server
    const loadComments = () => {
      list.innerHTML = `<div class="disc-empty">${tr('در حال بارگذاری دیدگاه‌ها…', 'Loading comments…')}</div>`
      api('comments?chatId=' + encodeURIComponent(chat.id) + '&postSeq=' + post.seq, null, 'GET')
        .then(res => {
          list.innerHTML = ''
          if (res && res.comments && res.comments.length) {
            res.comments.forEach(appendComment)
          } else {
            list.innerHTML = `<div class="disc-empty">${tr('هنوز دیدگاهی ثبت نشده است. اولین نفری باشید که دیدگاه می‌گذارد!', 'No comments yet. Be the first to comment!')}</div>`
          }
          setTimeout(() => inp.focus(), 120)
        })
        .catch(err => {
          list.innerHTML = `
            <div class="disc-empty" style="display:flex;flex-direction:column;align-items:center;gap:10px;">
              <span>${err.message || tr('اتصال برقرار نشد', 'Connection failed')}</span>
              <button type="button" class="btn sec-btn" style="padding:6px 16px;font-size:13px;" id="disc-retry-btn">${tr('تلاش دوباره', 'Retry')}</button>
            </div>`
          const rBtn = list.querySelector('#disc-retry-btn')
          if (rBtn) rBtn.onclick = loadComments
        })
    }
    loadComments()
  }, 'clean-modal')
}

function renderPoll (m) {
  const p = m.poll
  const box = document.createElement('div')
  box.className = 'poll' + (p.quiz ? ' quiz' : '') + (p.closed ? ' closed' : '')
  const head = document.createElement('div'); head.className = 'poll-head'
  const hIcon = document.createElement('span'); hIcon.className = 'poll-ic'; hIcon.innerHTML = icon(p.quiz ? 'quiz' : 'poll', 18)
  const hText = document.createElement('div'); hText.className = 'poll-htext'
  const q = document.createElement('div'); q.className = 'poll-q'; q.textContent = p.question
  const sub = document.createElement('div'); sub.className = 'poll-sub'
  const parts = [p.quiz ? 'آزمون' : (p.anonymous === false ? 'رأی‌گیری آشکار' : 'رأی‌گیری ناشناس')]
  if (p.multiple) parts.push('چندگزینه‌ای')
  if (p.closed) parts.push('بسته شد')
  sub.textContent = parts.join(' · ')
  hText.append(q, sub)
  head.append(hIcon, hText)
  box.appendChild(head)

  const counts = p.counts || []
  const mine = new Set(p.my || [])
  const voted = mine.size > 0 || p.closed
  const max = Math.max(1, ...counts)
  const pending = new Set(mine)
  const optEls = []

  ;(p.options || []).forEach((opt, i) => {
    const row = document.createElement('button')
    row.type = 'button'
    row.className = 'poll-opt' + (mine.has(i) ? ' mine' : '') + (voted ? ' voted' : '')
    const mark = document.createElement('span'); mark.className = 'po-mark' + (p.multiple ? ' sq' : '')
    if (mine.has(i)) mark.innerHTML = icon('check', 13)
    const pct = p.total ? Math.round((counts[i] || 0) / p.total * 100) : 0
    const pctEl = document.createElement('span'); pctEl.className = 'po-pct'; pctEl.textContent = voted ? faNum(pct) + pctSign() : ''
    const body = document.createElement('span'); body.className = 'po-body'
    const label = document.createElement('span'); label.className = 'po-label'; label.textContent = opt
    const track = document.createElement('span'); track.className = 'po-track'
    const bar = document.createElement('span'); bar.className = 'po-bar'
    track.appendChild(bar)
    body.append(label, track)
    row.append(mark, body, pctEl)
    if (voted) requestAnimationFrame(() => { bar.style.width = (counts[i] ? Math.max(4, Math.round((counts[i] || 0) / max * 100)) : 0) + '%' })
    row.onclick = ev => {
      ev.stopPropagation()
      if (p.closed) return
      if (p.multiple) {
        if (pending.has(i)) pending.delete(i); else pending.add(i)
        row.classList.toggle('picked', pending.has(i))
        mark.innerHTML = pending.has(i) ? icon('check', 13) : ''
        voteBtn.disabled = pending.size === 0
        return
      }
      row.classList.add('picked')
      api('poll/vote', { chatId: S.active, seq: m.seq, choices: [i] })
        .then(r => { if (r && r.poll) { m.poll = r.poll; renderMessages() } })
        .catch(err => { row.classList.remove('picked'); toast(err.message) })
    }
    optEls.push(row)
    box.appendChild(row)
  })

  let voteBtn = null
  if (p.multiple && !p.closed) {
    voteBtn = document.createElement('button')
    voteBtn.type = 'button'; voteBtn.className = 'poll-vote'
    voteBtn.textContent = 'ثبت رأی'
    voteBtn.disabled = pending.size === 0
    voteBtn.onclick = ev => {
      ev.stopPropagation()
      voteBtn.disabled = true
      api('poll/vote', { chatId: S.active, seq: m.seq, choices: [...pending] })
        .then(r => { if (r && r.poll) { m.poll = r.poll; renderMessages() } })
        .catch(err => { voteBtn.disabled = false; toast(err.message) })
    }
    box.appendChild(voteBtn)
  }

  const foot = document.createElement('div'); foot.className = 'poll-foot'
  const tot = document.createElement('span'); tot.className = 'poll-total'
  tot.textContent = p.total ? faNum(p.total) + ' رأی' : 'هنوز رأیی ثبت نشده'
  foot.appendChild(tot)
  const c = S.chats.get(S.active)
  if (!p.closed && (m.authorId === S.me.id || (c && c.isAdmin))) {
    const cl = document.createElement('button')
    cl.type = 'button'; cl.className = 'linklike'; cl.textContent = 'بستن رأی‌گیری'
    cl.onclick = ev => { ev.stopPropagation(); api('poll/close', { chatId: S.active, seq: m.seq }).catch(err => toast(err.message)) }
    foot.appendChild(cl)
  }
  box.appendChild(foot)

  if (p.explanation) {
    const exb = document.createElement('div'); exb.className = 'poll-explain'
    const ei = document.createElement('span'); ei.className = 'pex-ic'; ei.innerHTML = icon('bulb', 15)
    const et = document.createElement('span'); et.textContent = p.explanation
    exb.append(ei, et)
    box.appendChild(exb)
  }

  if (p.voters && p.voters.length) {
    const vs = document.createElement('div'); vs.className = 'poll-voters'
    vs.textContent = 'رأی‌دهندگان: ' + p.voters.map(v => (typeof v === 'string' ? v : v.name)).join('، ')
    box.appendChild(vs)
  }
  return box
}

const POLL_LIMITS = { question: 255, option: 100, max: 10, explain: 200 }

function el (tag, cls, text) {
  const n = document.createElement(tag)
  if (cls) n.className = cls
  if (text !== undefined) n.textContent = text
  return n
}

function pollModal () {
  showModal(box => {
    box.classList.add('poll-editor')
    let quizMode = false
    let correct = -1

    const head = el('div', 'pe-head')
    const hIc = el('span', 'pe-hic'); hIc.innerHTML = icon('poll', 22)
    const hTx = el('div', 'pe-htext')
    const hT = el('div', 'pe-h1'); hT.textContent = 'رأی‌گیری جدید'
    const hS = el('div', 'pe-h2'); hS.textContent = 'سؤال و گزینه‌ها را وارد کنید'
    hTx.append(hT, hS)
    head.append(hIc, hTx)

    const qWrap = el('div', 'pe-field')
    const qLab = el('label', 'pe-label'); qLab.textContent = 'سؤال'
    const q = document.createElement('textarea')
    q.className = 'pe-input pe-q'; q.rows = 1; q.maxLength = POLL_LIMITS.question
    q.placeholder = 'سؤال رأی‌گیری را بنویسید…'
    const qCount = el('span', 'pe-count')
    qWrap.append(qLab, q, qCount)

    /* ---------- Options ---------- */
    const oLab = el('div', 'pe-label pe-oplab'); oLab.textContent = 'گزینه‌ها'
    const opts = el('div', 'pe-opts')
    const more = document.createElement('button')
    more.type = 'button'; more.className = 'pe-add'
    more.innerHTML = icon('plus', 18) + '<span>افزودن گزینه</span>'
    more.onclick = () => { const r = addOpt(); if (r) r.querySelector('input').focus() }

    function optRows () { return [...opts.querySelectorAll('.pe-opt')] }
    function optValues () { return optRows().map(r => r.querySelector('input').value.trim()) }

    function addOpt (val) {
      if (optRows().length >= POLL_LIMITS.max) { toast('حداکثر ' + faNum(POLL_LIMITS.max) + ' گزینه'); return null }
      const r = el('div', 'pe-opt')
      r.draggable = true

      const grip = el('span', 'pe-grip'); grip.innerHTML = icon('grip', 18); grip.title = 'جابه‌جایی'
      const mark = document.createElement('button')
      mark.type = 'button'; mark.className = 'pe-mark'; mark.title = 'پاسخ درست'
      mark.innerHTML = icon('check', 14)
      mark.onclick = () => { correct = optRows().indexOf(r); paint() }

      const i = document.createElement('input')
      i.className = 'pe-input'; i.maxLength = POLL_LIMITS.option
      if (val) i.value = val
      i.oninput = () => { autoGrow(); paint() }
      i.onkeydown = e => {
        if (e.key === 'Enter') {
          e.preventDefault()
          const rows = optRows(); const at = rows.indexOf(r)
          if (at === rows.length - 1) { const n = addOpt(); if (n) n.querySelector('input').focus() }
          else rows[at + 1].querySelector('input').focus()
        }
        if (e.key === 'Backspace' && !i.value && optRows().length > 2) {
          e.preventDefault()
          const rows = optRows(); const at = rows.indexOf(r)
          r.remove(); paint()
          const prev = optRows()[Math.max(0, at - 1)]
          if (prev) prev.querySelector('input').focus()
        }
      }

      const del = document.createElement('button')
      del.type = 'button'; del.className = 'pe-del'; del.title = 'حذف گزینه'
      del.innerHTML = icon('close', 16)
      del.onclick = () => {
        if (optRows().length <= 2) { toast('دست‌کم دو گزینه لازم است'); return }
        const at = optRows().indexOf(r)
        if (correct === at) correct = -1
        else if (correct > at) correct--
        r.remove(); paint()
      }

      const cnt = el('span', 'pe-ocount')
      r.append(grip, mark, i, cnt, del)

      r.addEventListener('dragstart', () => { r.classList.add('drag'); opts.dataset.from = String(optRows().indexOf(r)) })
      r.addEventListener('dragend', () => { r.classList.remove('drag'); paint() })
      r.addEventListener('dragover', e => {
        e.preventDefault()
        const drag = opts.querySelector('.pe-opt.drag')
        if (!drag || drag === r) return
        const rows = optRows()
        const before = rows.indexOf(drag) > rows.indexOf(r)
        opts.insertBefore(drag, before ? r : r.nextSibling)
      })

      opts.appendChild(r)
      paint()
      return r
    }

    function toggleRow (ic, label, sub, on, fn) {
      const r = el('div', 'pe-toggle')
      const i = el('span', 'pe-tic'); i.innerHTML = icon(ic, 20)
      const t = el('div', 'pe-ttext')
      const t1 = el('div', 'pe-t1'); t1.textContent = label
      const t2 = el('div', 'pe-t2'); t2.textContent = sub
      t.append(t1, t2)
      const s = switchEl(on, fn)
      r.append(i, t, s)
      r.onclick = e => { if (e.target === s || s.contains(e.target)) return; s.click() }
      return r
    }

    let anon = true; let multi = false
    const rAnon = toggleRow('eye', 'رأی‌گیری ناشناس', 'نام رأی‌دهندگان نمایش داده نمی‌شود', true, v => { anon = v })
    const rMulti = toggleRow('check', 'چند پاسخی', 'هر نفر می‌تواند چند گزینه را انتخاب کند', false, v => { multi = v })
    const rQuiz = toggleRow('quiz', 'حالت آزمون', 'یک پاسخ درست مشخص کنید', false, v => {
      quizMode = v
      if (v) { multi = false; const s = rMulti.querySelector('.switch'); if (s && s.classList.contains('on')) s.click() }
      rMulti.classList.toggle('off', v)
      paint()
    })

    const exWrap = el('div', 'pe-field pe-explain hidden')
    const exLab = el('label', 'pe-label'); exLab.textContent = 'توضیح پاسخ (اختیاری)'
    const ex = document.createElement('input')
    ex.className = 'pe-input'; ex.maxLength = POLL_LIMITS.explain
    ex.placeholder = 'پس از پاسخ دادن نمایش داده می‌شود'
    exWrap.append(exLab, ex)

    const pvHead = el('div', 'pe-label pe-pvlab'); pvHead.textContent = 'پیش‌نمایش'
    const pv = el('div', 'pe-preview')

    const foot = el('div', 'pe-foot')
    const cancel = document.createElement('button')
    cancel.type = 'button'; cancel.className = 'pe-cancel'; cancel.textContent = 'انصراف'
    cancel.onclick = closeModal
    const ok = document.createElement('button')
    ok.type = 'button'; ok.className = 'btn pe-send'; ok.textContent = 'ارسال رأی‌گیری'
    foot.append(cancel, ok)

    function autoGrow () {
      q.style.height = 'auto'
      q.style.height = Math.min(120, q.scrollHeight) + 'px'
    }

    function paint () {
      const rows = optRows()
      qCount.textContent = faNum(POLL_LIMITS.question - q.value.length)
      qCount.classList.toggle('warn', POLL_LIMITS.question - q.value.length < 24)
      rows.forEach((r, n) => {
        const i = r.querySelector('input')
        i.placeholder = 'گزینه ' + faNum(n + 1)
        const left = POLL_LIMITS.option - i.value.length
        const c = r.querySelector('.pe-ocount')
        c.textContent = left < 24 ? faNum(left) : ''
        r.classList.toggle('correct', quizMode && correct === n)
        r.querySelector('.pe-mark').classList.toggle('hidden', !quizMode)
      })
      more.classList.toggle('hidden', rows.length >= POLL_LIMITS.max)
      exWrap.classList.toggle('hidden', !quizMode)
      box.classList.toggle('quiz-on', quizMode)

      const vals = optValues()
      pv.innerHTML = ''
      const fake = {
        poll: {
          question: q.value.trim() || 'سؤال رأی‌گیری…',
          options: (vals.some(Boolean) ? vals : ['گزینه ۱', 'گزینه ۲']).map((t, n) => ({ text: t || 'گزینه ' + faNum(n + 1), votes: 0 })),
          anonymous: anon, multiple: multi, quiz: quizMode, closed: false, total: 0, myVotes: []
        },
        authorId: '__preview__', seq: -1
      }
      try { pv.appendChild(renderPoll(fake)) } catch (e) {}

      const valid = q.value.trim().length > 0 && vals.filter(Boolean).length >= 2 && (!quizMode || correct >= 0)
      ok.disabled = !valid
      ok.classList.toggle('off', !valid)
    }

    q.oninput = () => { autoGrow(); paint() }

    ok.onclick = async () => {
      const vals = optValues()
      const options = vals.filter(Boolean)
      if (!q.value.trim()) { toast('سؤال را بنویسید'); q.focus(); return }
      if (options.length < 2) { toast('دست‌کم دو گزینه لازم است'); return }
      if (new Set(options).size !== options.length) { toast('گزینه‌ها نباید تکراری باشند'); return }
      if (quizMode && (correct < 0 || !vals[correct])) { toast('پاسخ درست را مشخص کنید'); return }
      const payload = {
        question: q.value.trim(), options,
        anonymous: anon, multiple: multi, quiz: quizMode
      }
      if (quizMode) {
        payload.quizAnswer = vals.slice(0, correct + 1).filter(Boolean).length - 1
        if (ex.value.trim()) payload.explanation = ex.value.trim()
      }
      closeModal()
      try { await api('messages', { chatId: S.active, poll: payload }) } catch (e) { toast(e.message) }
    }

    box.append(head, qWrap, oLab, opts, more, exWrap, rAnon, rMulti, rQuiz, pvHead, pv, foot)
    addOpt(); addOpt()
    autoGrow(); paint()
    setTimeout(() => q.focus(), 40)
  }, 'poll-modal')
}

const MEDIA_MAX_W = 320
const MEDIA_MAX_H = 340
function fitMediaWidth (node, w, h) {
  if (!(w > 0) || !(h > 0)) return
  let fw = Math.min(w, MEDIA_MAX_W)
  if (fw * h / w > MEDIA_MAX_H) fw = Math.round(MEDIA_MAX_H * w / h)
  node.style.maxWidth = 'min(' + fw + 'px, 78vw)'
}
function setPhotoDims (node, md) {
  const w = Number(md && md.width) || 0
  const h = Number(md && md.height) || 0
  if (w > 0 && h > 0) {
    node.setAttribute('width', String(w))
    node.setAttribute('height', String(h))
    fitMediaWidth(node, w, h)
    return
  }
  const grab = () => {
    const nw = node.naturalWidth || node.videoWidth || 0
    const nh = node.naturalHeight || node.videoHeight || 0
    if (nw > 0 && nh > 0) {
      node.setAttribute('width', String(nw))
      node.setAttribute('height', String(nh))
      fitMediaWidth(node, nw, nh)
    }
  }
  node.addEventListener('load', grab, { once: true })
  node.addEventListener('loadedmetadata', grab, { once: true })
}

function withDlBadge (host, md) {
  if (!host || !md || !md.url) return host
  let box = host
  if (!box.classList.contains('mg')) {
    box = document.createElement('div')
    box.className = 'med-wrap'
    host.parentNode ? host.parentNode.insertBefore(box, host) : null
    box.appendChild(host)
  }
  /* Media that burns after viewing carries a timer badge instead of a save
     control, and the bubble is marked so the viewer can lock it down. */
  var life = timedLifeOf(md)
  if (life) {
    box.__timedMedia = Object.assign({},md)
    box.dataset.mediaUrl = md.url
    var maxW = 320, maxH = 340
    if (md.width > 0 && md.height > 0) {
      var w = Number(md.width), h = Number(md.height)
      var calcW = maxW, calcH = maxH
      if (w / h > maxW / maxH) {
        calcW = Math.min(w, maxW)
        calcH = Math.round(calcW * h / w)
      } else {
        calcH = Math.min(h, maxH)
        calcW = Math.round(calcH * w / h)
      }
      box.style.width = 'min(' + Math.max(140, calcW) + 'px, 78vw)'
      box.style.height = Math.max(140, calcH) + 'px'
      box.style.aspectRatio = w + ' / ' + h
      box.classList.add('mg-ar')
    } else {
      box.style.width = 'min(280px, 78vw)'
      box.style.height = '200px'
    }
    box.classList.add('timed-media')
    box.dataset.ttl = String(life.ttl || 0)
    if (!box.querySelector('.timed-tag')) {
      var tag = document.createElement('span')
      tag.className = 'timed-tag'
      tag.innerHTML = (typeof icon === 'function' ? icon('clock', 13) : '') +
        '<i>' + (life.ttl ? numLabel(life.ttl) : numLabel(1)) + '</i>'
      box.appendChild(tag)
    }
    /* The picture stays blurred until it is opened, so it has to say that it
       can be opened at all: without this it reads as a broken thumbnail and
       the only obvious gesture left is saving it. */
    if (!box.querySelector('.timed-hint')) {
      var hint = document.createElement('span')
      hint.className = 'timed-hint'
      hint.textContent = tr('برای دیدن بزنید')
      box.appendChild(hint)
    }
    return box
  }
  /* One save control per bubble, drawn with the same arrow the viewer uses. */
  if (!box.querySelector('.med-dl')) {
    var a = document.createElement('a')
    a.className = 'med-dl'
    a.title = tr('دانلود')
    a.setAttribute('aria-label', tr('دانلود'))
    a.innerHTML = typeof icon === 'function' ? icon('download', 17) : ''
    var href = md.url
    if (md.name) href += (href.indexOf('?') < 0 ? '?' : '&') + 'name=' + encodeURIComponent(md.name)
    a.href = href
    a.setAttribute('download', md.name || '')
    a.addEventListener('click', function (ev) { ev.stopPropagation() })
    box.appendChild(a)
  }
  return box
}

/** Latin digits read as a foreign body in Persian text; swap them. */
function faDigits (v) {
  return String(v).replace(/[0-9]/g, function (d) {
    return '۰۱۲۳۴۵۶۷۸۹'[+d]
  })
}
window.faDigits = faDigits

/** Seconds a photo or video stays readable, or null when it does not burn. */
function timedLifeOf (md) {
  if (!md) return null
  var ttl = Number(md.ttl || 0)
  if (!md.once && !(ttl > 0)) return null
  return { ttl: ttl > 0 ? ttl : 0 }
}
window.timedLifeOf = timedLifeOf

function spoilerHost (node, m) {
  const md = m && m.media
  if (!node || !md || !md.spoiler) return node
  if (md.kind !== 'image' && md.kind !== 'video' && md.kind !== 'gif') return node
  const host = document.createElement('div')
  host.className = 'spo-host on spo-on'
  host.appendChild(node)
  const mask = document.createElement('span')
  mask.className = 'spo-mask'
  mask.setAttribute('role', 'button')
  mask.setAttribute('tabindex', '0')
  mask.title = (window.I18N && I18N.t) ? I18N.t('برای نمایش بزنید') : 'برای نمایش بزنید'
  const lab = document.createElement('span')
  lab.className = 'spo-lab'
  lab.innerHTML = icon('eye', 15)
  const b = document.createElement('b')
  b.textContent = (window.I18N && I18N.t) ? I18N.t('مخفی') : 'مخفی'
  lab.appendChild(b)
  mask.appendChild(lab)
  host.appendChild(mask)
  const vid = node.tagName === 'VIDEO' ? node : (node.querySelector ? node.querySelector('video') : null)
  const wasControls = !!(vid && vid.controls)
  if (vid) {
    try { vid.pause() } catch (e) {}
    vid.autoplay = false
    vid.controls = false
  }
  const reveal = e => {
    if (!host.classList.contains('on')) return
    if (e) { e.stopPropagation(); e.preventDefault() }
    host.classList.remove('on', 'spo-on')
    mask.remove()
    if (vid) {
      vid.controls = wasControls
      if (md.kind === 'gif') { vid.autoplay = true; vid.play().catch(() => {}) }
    }
  }
  host.addEventListener('click', reveal, true)
  mask.addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ' ') reveal(e)
  })
  return host
}

function renderMedia (m) {
  const md = m.media
  if (md.kind === 'album' || (Array.isArray(md.items) && md.items.length > 0)) {
    const box = document.createElement('div')
    box.className = 'media-album'
    const items = md.items || []
    const cols = items.length === 1 ? 1 : (items.length >= 5 ? 3 : 2)
    box.style.display = 'grid'
    box.style.gridTemplateColumns = 'repeat(' + cols + ', 1fr)'
    box.style.gap = '4px'
    box.style.width = '100%'
    box.style.maxWidth = 'min(520px, 86vw)'
    box.style.borderRadius = '10px'
    box.style.overflow = 'hidden'
    box.style.margin = '3px 0 5px'
    items.forEach((item) => {
      const im = document.createElement('img')
      im.className = 'photo album-photo'
      im.src = abs(item.url)
      im.style.width = '100%'
      im.style.height = items.length <= 2 ? '240px' : (items.length <= 4 ? '180px' : '140px')
      im.style.objectFit = 'cover'
      im.style.cursor = 'zoom-in'
      im.style.borderRadius = '6px'
      im.style.margin = '0'
      im.onclick = (e) => {
        e.stopPropagation()
        mediaViewer(item, m.seq, im)
      }
      box.appendChild(im)
    })
    return box
  }
  if (md.kind === 'gif') {
    const box = document.createElement('div')
    box.className = 'media-gif'
    const isVid = /\.(mp4|webm)($|\?)/i.test(md.url || '')
    let el
    if (isVid) {
      el = document.createElement('video')
      el.muted = true; el.loop = true; el.autoplay = true
      el.playsInline = true; el.setAttribute('playsinline', '')
      el.preload = 'metadata'
      el.className = 'video'
    } else {
      el = document.createElement('img')
      el.className = 'photo'
      el.alt = md.name || 'GIF'
      el.loading = 'eager'
    }
    setPhotoDims(el, md)
    el.src = abs(md.url)
    box.appendChild(el)
    const tag = document.createElement('span')
    tag.className = 'gif-badge'
    tag.textContent = 'GIF'
    box.appendChild(tag)
    box.onclick = e => {
      e.stopPropagation()
      if (isVid) { if (el.paused) el.play().catch(() => {}); else el.pause() }
      else mediaViewer(md, m.seq)
    }
    return box
  }
  if (md.kind === 'sticker') {
    const box = document.createElement('div')
    box.className = 'sticker-msg'
    const img = document.createElement('img')
    img.src = abs(md.url); img.alt = md.emoji || 'برچسب'; img.draggable = false
    img.onclick = e => {
      e.stopPropagation()
      if (md.packId && window.STICKERS7) {
        const pk = (STICKERS7.state.packs || []).find(p => p.id === md.packId)
        if (pk) { STICKERS7.packEditor(pk); return }
      }
      if (window.STICKERS7) STICKERS7.manager()
    }
    box.appendChild(img)
    return box
  }
  if (md.kind === 'image') {
    const img = document.createElement('img')
    img.className = 'photo'
    img.alt = md.name || ''
    img.loading = 'lazy'
    img.decoding = 'async'
    setPhotoDims(img, md)
    img.onclick = e => { e.stopPropagation(); mediaViewer(md, m.seq, img) }
    if (window.TG19 && TG19.gate) {
      TG19.gate(img, md, 'image')
      const host = (img.parentNode && img.parentNode.classList.contains('mg')) ? img.parentNode : img
      return withDlBadge(host, md)
    }
    img.src = abs(md.url)
    return withDlBadge(img, md)
  }
  if (md.kind === 'videonote' || (md.kind === 'video' && (/videonote/i.test(md.name || '') || /videonote/i.test(md.url || '')))) {
    const box = document.createElement('div')
    box.className = 'vnote'
    const v = document.createElement('video')
    v.className = 'video vnote-v'
    v.muted = true; v.loop = true; v.playsInline = true; v.setAttribute('playsinline', ''); v.preload = 'metadata'
    box.appendChild(v)
    const tme = document.createElement('span'); tme.className = 'vnote-time'; tme.textContent = fmtDur(md.duration || 0)
    const spk = document.createElement('button'); spk.type = 'button'; spk.className = 'vnote-spk'
    const paintSpk = () => { spk.innerHTML = icon(v.muted ? 'volumeOff' : 'volume', 14) }
    paintSpk()
    spk.title = 'صدا'
    spk.onclick = e => {
      e.stopPropagation()
      v.muted = !v.muted
      spk.classList.toggle('on', !v.muted)
      paintSpk()
      if (v.paused && v.src) v.play().catch(() => {})
    }
    box.append(tme, spk)
    v.ontimeupdate = () => {
      const total = md.duration || v.duration || 0
      tme.textContent = fmtDur(Math.max(0, total - v.currentTime))
    }
    box.onclick = e => {
      e.stopPropagation()
      if (!v.src) v.src = abs(md.url)
      if (v.paused) v.play().catch(() => {}); else v.pause()
    }
    v.src = abs(md.url)
    v.autoplay = true
    v.addEventListener('loadeddata', () => { box.classList.add('ready'); box.classList.remove('paused') })
    v.addEventListener('play', () => box.classList.remove('paused'))
    v.addEventListener('pause', () => box.classList.add('paused'))
    v.addEventListener('error', () => box.classList.add('failed'))
    box.appendChild(Object.assign(document.createElement('span'), { className: 'vnote-ring' }))
    box.appendChild(Object.assign(document.createElement('span'), { className: 'vnote-play' }))
    v.play().catch(() => box.classList.add('paused'))
    return box
  }
  if (md.kind === 'video') {
    const v = document.createElement('video')
    v.className = 'video'
    v.controls = true; v.preload = 'metadata'
    setPhotoDims(v, md)
    v.onclick = e => e.stopPropagation()
    if (window.TG19 && TG19.gate) {
      TG19.gate(v, md, 'video')
      const host = (v.parentNode && v.parentNode.classList.contains('mg')) ? v.parentNode : v
      return withDlBadge(host, md)
    }
    v.src = abs(md.url)
    return withDlBadge(v, md)
  }
  if (md.kind === 'voice') {
    const box = document.createElement('div')
    box.className = 'voice-msg'
    const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'vm-btn'; btn.innerHTML = icon('play', 22)
    const bars = document.createElement('div'); bars.className = 'vm-bars'
    let h = 7
    for (let i = 0; i < 24; i++) {
      const bar = document.createElement('i')
      h = (h * 31 + i * 7) % 16
      bar.style.height = (6 + h) + 'px'
      bars.appendChild(bar)
    }
    const tme = document.createElement('span'); tme.className = 'vm-time'; tme.textContent = fmtDur(md.duration)
    const prog = document.createElement('i'); prog.className = 'vm-prog'
    bars.appendChild(prog)
    const audio = new Audio()
    audio.preload = 'none'
    audio.src = abs(md.url)
    let playing = false
    btn.onclick = e => {
      e.stopPropagation()
      if (playing) { audio.pause(); return }
      if (window.NP && NP.stopOthers) NP.stopOthers(audio)
      const p = audio.play()
      if (p && p.catch) p.catch(() => toast('پخش صدا ممکن نشد'))
    }
    audio.onplay = () => {
      playing = true
      btn.innerHTML = icon('pause', 22)
      box.classList.add('playing')
      if (window.NP && NP.claim) {
        const ch = S.chats.get(S.active)
        NP.claim(audio, {
          kind: 'voice',
          title: m.authorName || 'پیام صوتی',
          sub: (ch && (ch.title || ch.name)) || 'پیام صوتی',
          chatId: S.active,
          seq: m.seq,
          duration: md.duration
        })
      }
    }
    audio.onpause = audio.onended = () => {
      playing = false
      btn.innerHTML = icon('play', 22)
      box.classList.remove('playing')
    }
    audio.onerror = () => toast('پخش صدا ممکن نشد')
    audio.ontimeupdate = () => {
      if (!playing) return
      tme.textContent = fmtDur(audio.currentTime)
      const total = audio.duration || md.duration || 0
      if (total) prog.style.width = Math.min(100, (audio.currentTime / total) * 100) + '%'
    }
    box.append(btn, bars, tme)
    return box
  }
  if (md.kind === 'audio' || (md.kind === 'file' && /\.(mp3|m4a|aac|ogg|oga|opus|wav|flac|wma)$/i.test(md.name || ''))) {
    trackRegister(md)
    const card = document.createElement('div')
    card.className = 'trk'
    card.dataset.trkUrl = md.url
    const cover = document.createElement('span'); cover.className = 'trk-cover'
    const nowUrl = (PLAYER && !PLAYER.paused && PL_STATE.i >= 0 && TRACKS[PL_STATE.i]) ? TRACKS[PL_STATE.i].url : null
    const live = !!(nowUrl && nowUrl === md.url)
    cover.innerHTML = icon(live ? 'pause' : 'play', 20)
    if (live) card.classList.add('playing')
    const inf = document.createElement('div'); inf.className = 'trk-info'
    const tn = document.createElement('div'); tn.className = 'trk-name'; tn.textContent = trackTitle(md)
    const tm = document.createElement('div'); tm.className = 'trk-meta'
    tm.textContent = [md.duration ? fmtDur(md.duration) : '', fmtSize(md.size || 0)].filter(Boolean).join(' \u00b7 ')
    inf.append(tn, tm)
    card.append(cover, inf)
    card.onclick = e => { e.stopPropagation(); openPlayer(md) }
    syncTrkIcons()
    return card
  }
  const doc = document.createElement('a')
  doc.className = 'doc'
  doc.href = abs(md.url); doc.target = '_blank'; doc.rel = 'noopener'
  doc.style.textDecoration = 'none'; doc.style.color = 'inherit'
  doc.onclick = e => {
    e.stopPropagation()
    e.preventDefault()
    openMediaChooser(md, m.seq)
  }
  const di = document.createElement('span'); di.className = 'doc-icon'; di.innerHTML = icon('download', 22)
  const inf = document.createElement('div')
  const dn = document.createElement('div'); dn.className = 'doc-name'; dn.textContent = md.name || 'فایل'
  const ds = document.createElement('div'); ds.className = 'doc-size'; ds.textContent = fmtSize(md.size || 0)
  inf.append(dn, ds)
  doc.append(di, inf)
  return doc
}
function downloadMedia (md) {
  if (!md || !md.url) return
  try {
    const a = document.createElement('a')
    a.href = abs(md.url)
    a.download = md.name || ''
    a.rel = 'noopener'
    a.target = '_blank'
    document.body.appendChild(a)
    a.click()
    setTimeout(() => { try { a.remove() } catch (e) {} }, 0)
  } catch (e) { toast('دانلود انجام نشد') }
}
window.downloadMedia = downloadMedia

const AUD_RE = /\.(mp3|m4a|aac|ogg|oga|opus|wav|flac|wma)$/i
const VID_RE = /\.(mp4|m4v|webm|ogv|mov|mkv|avi|3gp)$/i
const IMG_RE = /\.(jpe?g|png|gif|webp|avif|bmp|svg)$/i
const INLINE_RE = /\.(pdf|txt|log|json|csv|md|xml|html?)$/i

function mediaFlavor (md) {
  const k = String((md && md.kind) || '')
  const n = String((md && md.name) || '')
  if (k === 'image' || k === 'gif' || IMG_RE.test(n)) return 'image'
  if (k === 'video' || k === 'videonote' || VID_RE.test(n)) return 'video'
  if (k === 'voice' || k === 'audio' || AUD_RE.test(n)) return 'audio'
  if (INLINE_RE.test(n)) return 'inline'
  return 'file'
}

function openMediaChooser (md, seq) {
  if (!md || !md.url) return
  const flavor = mediaFlavor(md)
  const view = (m2, s2) => { try { (window.mediaViewer || mediaViewer)(m2, s2) } catch (e) { mediaViewer(m2, s2) } }
  const play = (m2) => { try { (window.openPlayer || openPlayer)(m2) } catch (e) { openPlayer(m2) } }
  const opts = []
  if (flavor === 'image' || flavor === 'video') {
    opts.push({ ic: 'eye', label: flavor === 'image' ? 'دیدن عکس' : 'پخش ویدیو', fn: () => view(md, seq) })
  }
  if (flavor === 'audio') {
    opts.push({ ic: 'play', label: 'پخش در همین صفحه', fn: () => play(md) })
  }
  if (flavor !== 'file') {
    opts.push({
      ic: 'link',
      label: 'باز کردن در مرورگر',
      fn: () => { try { window.open(abs(md.url), '_blank', 'noopener') } catch (e) { toast('باز نشد') } }
    })
  }
  if (seq != null) {
    opts.push({ ic: 'search', label: 'نمایش در گفتگو', fn: () => { closeInfo(); scrollToSeq(seq) } })
  }
  if (!secretActive()) opts.push({ ic: 'download', label: tr('دانلود'), fn: () => downloadMedia(md) })
  if (!secretActive() && !md.once && !md.ttl && window.VAULT && VAULT.keepFile) {
    const origin = S.active
    opts.push({ ic: 'eye', label: tr('باز کردن نسخهٔ آفلاین'), fn: () => window.Web14024 && Web14024.offlineMedia(md, origin) })
    opts.push({ ic: 'save', label: tr('نگهداری آفلاین در برنامه'), fn: async () => { const kept = await VAULT.keepFile(md.url, origin); toast(tr(kept ? 'در حافظهٔ آفلاین نگه داشته شد' : 'ذخیره ممکن نشد؛ سقف حافظه یا دسترسی را بررسی کنید')) } })
  }

  if (opts.length === 1) { downloadMedia(md); return }

  showModal(m => {
    const h = document.createElement('div')
    h.className = 'mc-title'
    h.textContent = md.name || 'رسانه'
    m.appendChild(h)
    for (const o of opts) {
      const b = document.createElement('button')
      b.type = 'button'
      b.className = 'mc-row'
      const i = document.createElement('span'); i.className = 'mc-ic'; i.innerHTML = icon(o.ic, 21)
      const t = document.createElement('span'); t.textContent = o.label
      b.append(i, t)
      b.onclick = () => { closeModal(); o.fn() }
      m.appendChild(b)
    }
  }, 'media-chooser')
}
window.openMediaChooser = openMediaChooser

function mediaViewer (md, seq) {
  if (seq != null && md && md.seq == null) { try { md = Object.assign({}, md, { seq }) } catch (e) {} }
  showModal(m => {
    const isGifVid = md.kind === 'gif' && /\.(mp4|webm)($|\?)/i.test(md.url || '')
    if (md.kind === 'video' || isGifVid) {
      const v = document.createElement('video'); v.src = abs(md.url); v.autoplay = true
      v.controls = !isGifVid
      if (isGifVid) { v.loop = true; v.muted = true }
      v.playsInline = true; v.setAttribute('playsinline', '')
      m.appendChild(v)
    } else {
      const img = document.createElement('img'); img.src = abs(md.url); img.alt = md.name || ''
      m.appendChild(img)
    }
    const dl = document.createElement('a')
    dl.href = abs(md.url); dl.download = md.name || 'file'
    dl.className = 'mv-download'
    dl.title = 'دانلود'
    dl.innerHTML = icon('download', 20)
    dl.onclick = e => e.stopPropagation()
    m.appendChild(dl)
  }, 'media-modal')
}
function scrollToSeq (seq) {
  const el = $('messages').querySelector('[data-seq="' + seq + '"]')
  if (!el) return
  el.scrollIntoView({ block: 'center', behavior: 'smooth' })
  el.classList.remove('flash')
  void el.offsetWidth
  el.classList.add('flash')
}

const REACTS = [
  { k: '👍', cls: 'like', ic: 'thumbUp', label: 'پسندیدم' },
  { k: '❤️', cls: 'love', ic: 'heart', label: 'دوست داشتم' },
  { k: '😂', cls: 'joy', ic: '', label: 'خنده' },
  { k: '😮', cls: 'wow', ic: '', label: 'شگفتی' },
  { k: '😢', cls: 'sad', ic: '', label: 'غم' },
  { k: '🔥', cls: 'fire', ic: 'fire', label: 'عالی' }
]
/* legacy keys kept so old reactions still render */
const LEGACY_REACTS = [
  { k: 'like', cls: 'like', ic: 'thumbUp', label: 'پسندیدم' },
  { k: 'love', cls: 'love', ic: 'heart', label: 'دوست داشتم' },
  { k: 'fire', cls: 'fire', ic: 'fire', label: 'عالی' },
  { k: 'star', cls: 'star', ic: 'star', label: 'مهم' },
  { k: 'done', cls: 'done', ic: 'check', label: 'انجام شد' },
  { k: 'dislike', cls: 'dislike', ic: 'thumbDown', label: 'مخالفم' }
]
const REACT_MAP = Object.fromEntries(REACTS.concat(LEGACY_REACTS).map(r => [r.k, r]))
function reactIcon (key, size) {
  const r = REACT_MAP[key]
  return r && r.ic ? icon(r.ic, size || 16) : null
}
const QUICK = REACTS
function reactPicker (m) {
  const back = document.createElement('div'); back.className = 'rp-back'
  const box = document.createElement('div'); box.className = 'rp-box'
  const h = document.createElement('div'); h.className = 'rp-title'; h.textContent = 'واکنش دلخواه'
  const grid = document.createElement('div'); grid.className = 'rp-grid'
  const seen = new Set()
  for (const c of (window.EMOJI_CATS || [])) {
    for (const e of c.list) {
      if (seen.has(e) || seen.size >= 240) continue
      seen.add(e)
      const b = document.createElement('button'); b.type = 'button'; b.className = 'rp-cell'
      const im = (window.EMOJIIMG && EMOJIIMG.imgFor) ? EMOJIIMG.imgFor(e) : null
      if (im) b.appendChild(im); else b.textContent = e
      b.onclick = ev => {
        ev.stopPropagation(); back.remove()
        const bubble = document.querySelector(`[data-seq="${m.seq}"] .bubble`) || document.querySelector(`[data-seq="${m.seq}"]`)
        if (bubble && typeof burstReactionEffect === 'function') {
          burstReactionEffect(bubble, e, true)
        }
        m.reactions = m.reactions || {}
        const me = S.me && S.me.id
        /* v14.0.88: one reaction per person (server: replace) — picking the one
           you already have takes it off, exactly like the server does */
        const had = !!(e && (m.reactions[e] || []).includes(me))
        for (const k of Object.keys(m.reactions)) {
          m.reactions[k] = (m.reactions[k] || []).filter(x => x !== me)
          if (!m.reactions[k].length) delete m.reactions[k]
        }
        if (e && !had) m.reactions[e] = (m.reactions[e] || []).concat(me)
        renderMessages()
        api('react', { chatId: S.active, seq: m.seq, emoji: e, replace: true }).catch(err => toast(err.message))
      }
      grid.appendChild(b)
    }
  }
  const close = document.createElement('button'); close.type = 'button'; close.className = 'rp-close'
  close.textContent = 'بستن'
  close.onclick = () => back.remove()
  box.append(h, grid, close); back.appendChild(box)
  back.onclick = ev => { if (ev.target === back) back.remove() }
  document.body.appendChild(back)
}
function msgMenu (e, m) {
  const c = S.chats.get(S.active)
  /* A secret message may not leave the conversation by any route the
     application controls. */
  const sealed = !!(c && c.secret)
  const items = []
  if (m.editedAt) {
    const isEn = window.I18N && I18N.lang() === 'en'
    items.push({
      icon: 'pencil',
      label: (isEn ? 'Edited ' : 'ویرایش‌شده: ') + fmtTime(m.editedAt),
      header: true
    })
  }
  items.push({
    reacts: QUICK,
    fn: em => {
      const bubble = document.querySelector(`[data-seq="${m.seq}"] .bubble`) || document.querySelector(`[data-seq="${m.seq}"]`)
      if (bubble && typeof burstReactionEffect === 'function') {
        burstReactionEffect(bubble, em, true)
      }
      m.reactions = m.reactions || {}
      const me = S.me && S.me.id
      const had = !!(em && (m.reactions[em] || []).includes(me))
      for (const k of Object.keys(m.reactions)) {
        m.reactions[k] = (m.reactions[k] || []).filter(x => x !== me)
        if (!m.reactions[k].length) delete m.reactions[k]
      }
      if (em && !had) m.reactions[em] = (m.reactions[em] || []).concat(me)
      renderMessages()
      api('react', { chatId: S.active, seq: m.seq, emoji: em, replace: true }).catch(err => toast(err.message))
    }
  })
  items.push({ icon: 'smile', label: 'واکنش دلخواه', fn: () => reactPicker(m) })
  items.push({ icon: 'reply', label: 'پاسخ', fn: () => startReply(m) })
  if (m.text && !sealed) items.push({ icon: 'copy', label: 'کپی متن', fn: () => { navigator.clipboard && navigator.clipboard.writeText(m.text); toast('کپی شد') } })
  if (!sealed) items.push({ icon: 'forward', label: 'هدایت (فوروارد)', fn: () => forwardModal(m) })
  const isPinned = (c.pinned || []).includes(m.seq) || c.pinnedSeq === m.seq
  if (canPinHere(c)) items.push(isPinned
    ? { icon: 'unpin', label: 'برداشتن سنجاق', fn: () => api('pin', { chatId: S.active, seq: m.seq }).catch(err => toast(err.message)) }
    : { icon: 'pin', label: 'سنجاق کردن', fn: () => api('pin', { chatId: S.active, seq: m.seq }).catch(err => toast(err.message)) })
  items.push({ icon: 'check', label: 'انتخاب', fn: () => startSel(m.seq) })
  if (m.media && m.media.url && m.media.kind !== 'sticker') {
    const k = m.media.kind
    const lb = k === 'image' ? 'ذخیرهٔ عکس'
      : (k === 'video' || k === 'gif' || k === 'videonote') ? 'ذخیرهٔ ویدیو'
        : (k === 'voice' || k === 'audio') ? 'ذخیرهٔ صدا' : 'ذخیرهٔ فایل'
    if (!sealed) items.push({ icon: 'download', label: lb, fn: () => downloadMedia(m.media) })
    items.push({ icon: 'eye', label: 'باز کردن رسانه', fn: () => openMediaChooser(m.media, m.seq) })
    if (k === 'gif' && window.TG9 && TG9.saveGif) {
      items.push({ icon: 'gif', label: 'ذخیره در گیف‌ها', fn: () => TG9.saveGif(m.media) })
    }
  }
  if (m.authorId !== S.me.id) {
    items.push({ icon: 'report', label: 'گزارش پیام', fn: () => { if (window.TG10 && TG10.reportModal) TG10.reportModal(m) } })
  }
  if (m.authorId === S.me.id && (m.text || m.media) && !m.poll) {
    items.push({ icon: 'pencil', label: m.media ? (m.text ? 'ویرایش زیرنویس' : 'افزودن زیرنویس') : 'ویرایش', fn: () => startEdit(m) })
  }
  if (canDeleteHere(c, m)) {
    const isEn = window.I18N && I18N.lang() === 'en'
    const peerName = c.peer ? (c.peer.name || '') : ''
    const forAllLabel = (c.type === 'private' && peerName)
      ? (isEn ? `Delete for me and ${peerName}` : `حذف برای من و ${peerName}`)
      : (isEn ? 'Delete for everyone' : 'حذف برای همه')
    items.push({ icon: 'trash', label: forAllLabel, danger: true, fn: () => api('delete', { chatId: S.active, seq: m.seq, forAll: true }).catch(err => toast(err.message)) })
  }
  items.push({ icon: 'trash', label: (window.I18N && I18N.lang() === 'en') ? 'Delete just for me' : 'حذف فقط برای من', danger: true, fn: () => api('delete', { chatId: S.active, seq: m.seq, forAll: false }).catch(err => toast(err.message)) })
  showMenu(e.clientX, e.clientY, items)
}
let selBarHideTimer = null
function startSel (seq) {
  if (selBarHideTimer) { clearTimeout(selBarHideTimer); selBarHideTimer = null }
  S.sel = new Set(seq != null ? [seq] : [])
  $('messages').querySelectorAll('.msg').forEach(el => {
    el.classList.add('sel-mode')
    el.classList.toggle('selected', S.sel.has(Number(el.dataset.seq)))
  })
  updateSelBar()
}
function endSel () {
  S.sel = null
  const bar = $('sel-bar')
  bar.parentElement.classList.remove('lq-selecting')
  bar.setAttribute('aria-hidden', 'true')
  if (selBarHideTimer) clearTimeout(selBarHideTimer)
  selBarHideTimer = setTimeout(() => { if (!S.sel) bar.classList.add('hidden'); selBarHideTimer = null }, 240)
  $('messages').querySelectorAll('.msg').forEach(el => el.classList.remove('sel-mode', 'selected'))
}
window.endSel = endSel
function toggleSel (seq) {
  if (!S.sel || !seq) return
  if (S.sel.has(seq)) S.sel.delete(seq); else S.sel.add(seq)
  if (!S.sel.size) { endSel(); return }
  const el = $('messages').querySelector('[data-seq="' + seq + '"]')
  if (el) el.classList.toggle('selected', S.sel.has(seq))
  updateSelBar()
}
function updateSelBar () {
  const bar = $('sel-bar')
  const opening = bar.classList.contains('hidden') || !bar.parentElement.classList.contains('lq-selecting')
  bar.classList.remove('hidden')
  bar.setAttribute('aria-hidden', 'false')
  if (opening) { requestAnimationFrame(() => { if (S.sel) bar.parentElement.classList.add('lq-selecting') }) }
  $('sel-count').textContent = (window.I18N && I18N.lang() === 'en') ? S.sel.size + ' selected' : faNum(S.sel.size) + ' انتخاب شد'
}
function selMsgs () {
  return msgsOf(S.active).filter(m => S.sel && S.sel.has(m.seq)).sort((a, b) => a.seq - b.seq)
}
$('sel-close').onclick = endSel
$('sel-copy').onclick = () => {
  const t = selMsgs().map(m => m.text || previewOf(m)).join('\n')
  if (navigator.clipboard) navigator.clipboard.writeText(t)
  toast('کپی شد')
  endSel()
}
$('sel-forward').onclick = () => {
  if (typeof secretActive === 'function' && secretActive()) { toast(tr('در چتِ سرّی هدایت ممکن نیست')); return }
  const ms = selMsgs(); endSel(); if (ms.length) forwardModal(ms)
}
$('sel-delete').onclick = () => {
  const all = selMsgs()
  const c0 = S.chats.get(S.active)
  showModal(box => {
    const isEn = window.I18N && I18N.lang() === 'en'
    const h = document.createElement('h3')
    h.textContent = isEn ? `Delete ${all.length} messages?` : `${faNum(all.length)} پیام حذف شود؟`
    box.appendChild(h)
    const mine = all.filter(m => canDeleteHere(c0, m))
    if (mine.length) {
      const peerName = c0 && c0.peer ? (c0.peer.name || '') : ''
      const b1 = document.createElement('button')
      b1.className = 'btn danger'
      b1.textContent = (c0 && c0.type === 'private' && peerName)
        ? (isEn ? `Delete for me and ${peerName}` : `حذف برای من و ${peerName}`)
        : (isEn ? 'Delete for everyone' : 'حذف برای همه')
      b1.onclick = async () => { closeModal(); try { await api('delete', { chatId: S.active, seqs: mine.map(m => m.seq), forAll: true }) } catch (e) { toast(e.message) } endSel() }
      box.appendChild(b1)
    }
    const b2 = document.createElement('button')
    b2.className = 'btn'
    b2.textContent = isEn ? 'Delete just for me' : 'حذف فقط برای من'
    b2.onclick = async () => { closeModal(); try { await api('delete', { chatId: S.active, seqs: all.map(m => m.seq), forAll: false }) } catch (e) { toast(e.message) } endSel() }
    box.appendChild(b2)
  })
}

function forwardModal (ms) {
  const fromChatId = S.active
  if (secretActive()) { toast(tr('در چتِ سرّی هدایت ممکن نیست', 'Cannot forward in secret chat')); return }
  const list = (Array.isArray(ms) ? ms : [ms]).slice().sort((a, b) => (a.seq || 0) - (b.seq || 0))
  if (!list.length) return

  const hasMediaMsg = list.some(m => !!m.media)
  const picked = new Set()
  let dropAuthor = false
  let dropCaption = false
  let silent = false
  let activeFolder = 'all'
  let searchQuery = ''

  showModal(box => {
    box.classList.add('fwd-modal')

    const head = document.createElement('div')
    head.className = 'fwd-head'
    const h = document.createElement('h3')
    h.textContent = tr('هدایت به…', 'Forward to…')
    const closeBtn = document.createElement('button')
    closeBtn.type = 'button'
    closeBtn.className = 'icon-btn'
    closeBtn.innerHTML = icon('close', 20) || '✕'
    closeBtn.onclick = closeModal
    head.append(h, closeBtn)
    box.appendChild(head)

    const chipsWrap = document.createElement('div')
    chipsWrap.className = 'fwd-chips hidden'
    box.appendChild(chipsWrap)

    const searchWrap = document.createElement('div')
    searchWrap.className = 'fwd-search-wrap'
    const sIcon = document.createElement('span')
    sIcon.className = 'fwd-search-icon'
    sIcon.innerHTML = icon('search', 18) || '🔍'
    const searchInput = document.createElement('input')
    searchInput.type = 'text'
    searchInput.className = 'fwd-search-input'
    searchInput.placeholder = tr('جستجوی گفتگوها...', 'Search chats...')
    searchWrap.append(sIcon, searchInput)
    box.appendChild(searchWrap)

    const tabs = document.createElement('div')
    tabs.className = 'fwd-tabs'
    const tabOpts = [
      { id: 'all', label: tr('همه', 'All') },
      { id: 'private', label: tr('شخصی', 'Private') },
      { id: 'group', label: tr('گروه‌ها', 'Groups') },
      { id: 'channel', label: tr('کانال‌ها', 'Channels') }
    ]
    tabOpts.forEach(o => {
      const tb = document.createElement('button')
      tb.type = 'button'
      tb.className = 'fwd-tab' + (o.id === activeFolder ? ' active' : '')
      tb.textContent = o.label
      tb.onclick = () => {
        activeFolder = o.id
        tabs.querySelectorAll('.fwd-tab').forEach(b => b.classList.toggle('active', b === tb))
        renderList()
      }
      tabs.appendChild(tb)
    })
    box.appendChild(tabs)

    const listEl = document.createElement('div')
    listEl.className = 'fwd-list'
    box.appendChild(listEl)

    const optsSection = document.createElement('div')
    optsSection.className = 'fwd-opts'

    const optAuth = document.createElement('label')
    optAuth.className = 'fwd-opt-row'
    const cbAuth = document.createElement('input')
    cbAuth.type = 'checkbox'
    cbAuth.checked = true
    cbAuth.onchange = () => { dropAuthor = !cbAuth.checked }
    const spanAuth = document.createElement('span')
    spanAuth.textContent = tr('نمایش نام فرستنده', 'Show sender name')
    optAuth.append(cbAuth, spanAuth)
    optsSection.appendChild(optAuth)

    if (hasMediaMsg) {
      const optCap = document.createElement('label')
      optCap.className = 'fwd-opt-row'
      const cbCap = document.createElement('input')
      cbCap.type = 'checkbox'
      cbCap.checked = true
      cbCap.onchange = () => { dropCaption = !cbCap.checked }
      const spanCap = document.createElement('span')
      spanCap.textContent = tr('نمایش زیرنویس رسانه', 'Show caption')
      optCap.append(cbCap, spanCap)
      optsSection.appendChild(optCap)
    }

    const optSilent = document.createElement('label')
    optSilent.className = 'fwd-opt-row'
    const cbSilent = document.createElement('input')
    cbSilent.type = 'checkbox'
    cbSilent.checked = false
    cbSilent.onchange = () => { silent = cbSilent.checked }
    const spanSilent = document.createElement('span')
    spanSilent.textContent = tr('ارسال بی‌صدا', 'Send silently')
    optSilent.append(cbSilent, spanSilent)
    optsSection.appendChild(optSilent)

    box.appendChild(optsSection)

    const commentInput = document.createElement('input')
    commentInput.type = 'text'
    commentInput.className = 'fwd-comment-input'
    commentInput.placeholder = tr('افزودن توضیح...', 'Add a comment...')
    box.appendChild(commentInput)

    const foot = document.createElement('div')
    foot.className = 'fwd-foot'
    const cancelBtn = document.createElement('button')
    cancelBtn.type = 'button'
    cancelBtn.className = 'btn ghost'
    cancelBtn.textContent = tr('انصراف', 'Cancel')
    cancelBtn.onclick = closeModal

    const sendBtn = document.createElement('button')
    sendBtn.type = 'button'
    sendBtn.className = 'btn primary'
    sendBtn.textContent = tr('ارسال', 'Send')
    sendBtn.disabled = true

    sendBtn.onclick = async () => {
      if (!picked.size) return
      sendBtn.disabled = true
      sendBtn.textContent = tr('در حال ارسال...', 'Sending...')
      const targetIds = Array.from(picked)
      try {
        const res = await api('forward', {
          fromChatId,
          seqs: list.map(m => m.seq).filter(Boolean),
          toChatIds: targetIds,
          dropAuthor,
          dropCaption,
          comment: commentInput.value.trim(),
          silent
        })
        closeModal()
        if (targetIds.length === 1 && targetIds[0] !== S.active) {
          openChat(targetIds[0])
        }
        if (res && res.errors && res.errors.length) {
          toast(tr('هدایت با برخی خطاها انجام شد', 'Forwarded with some errors'))
        } else {
          toast(tr('هدایت شد', 'Forwarded'))
        }
      } catch (err) {
        sendBtn.disabled = false
        sendBtn.textContent = tr('ارسال', 'Send')
        toast(err.message || tr('خطا در هدایت', 'Forward error'))
      }
    }

    foot.append(cancelBtn, sendBtn)
    box.appendChild(foot)

    function updateChips () {
      chipsWrap.innerHTML = ''
      if (!picked.size) {
        chipsWrap.classList.add('hidden')
        sendBtn.disabled = true
        sendBtn.textContent = tr('ارسال', 'Send')
        return
      }
      chipsWrap.classList.remove('hidden')
      sendBtn.disabled = false
      sendBtn.textContent = tr('ارسال به ', 'Send to ') + (typeof faNum === 'function' ? faNum(picked.size) : picked.size) + tr(' گفتگو', ' chats')

      picked.forEach(cid => {
        const c = S.chats.get(cid)
        if (!c) return
        const chip = document.createElement('div')
        chip.className = 'fwd-chip'
        chip.appendChild(chatAvatar(c, 'xs'))
        const nameSpan = document.createElement('span')
        nameSpan.textContent = chatTitle(c)
        const xBtn = document.createElement('span')
        xBtn.className = 'fwd-chip-x'
        xBtn.textContent = '✕'
        xBtn.onclick = (e) => {
          e.stopPropagation()
          picked.delete(cid)
          updateChips()
          renderList()
        }
        chip.append(nameSpan, xBtn)
        chipsWrap.appendChild(chip)
      })
    }

    function renderList () {
      listEl.innerHTML = ''
      const q = searchQuery.trim().toLowerCase()
      const chats = sortedChats().filter(c => {
        if (!canSendTo(c)) return false
        if (activeFolder !== 'all' && c.type !== activeFolder) return false
        if (q) {
          const t = (chatTitle(c) || '').toLowerCase()
          const u = ((c.peer && c.peer.username) || c.username || '').toLowerCase()
          if (!t.includes(q) && !u.includes(q)) return false
        }
        return true
      })

      if (!chats.length) {
        const empty = document.createElement('div')
        empty.className = 'fwd-empty'
        empty.textContent = tr('گفتگویی یافت نشد', 'No chats found')
        listEl.appendChild(empty)
        return
      }

      chats.forEach(c => {
        const row = document.createElement('div')
        row.className = 'fwd-row' + (picked.has(c.id) ? ' selected' : '')
        row.appendChild(chatAvatar(c, 'sm'))
        const info = document.createElement('div')
        info.className = 'fwd-info'
        const titleEl = document.createElement('div')
        titleEl.className = 'fwd-title'
        titleEl.textContent = chatTitle(c)
        const subEl = document.createElement('div')
        subEl.className = 'fwd-sub'
        subEl.textContent = c.type === 'channel' ? tr('کانال', 'Channel') : (c.type === 'group' ? tr('گروه', 'Group') : (c.peer && c.peer.online ? tr('آنلاین', 'Online') : ''))
        info.append(titleEl, subEl)
        row.appendChild(info)

        const check = document.createElement('div')
        check.className = 'fwd-check'
        check.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>'
        row.appendChild(check)

        row.onclick = () => {
          if (picked.has(c.id)) picked.delete(c.id); else picked.add(c.id)
          row.classList.toggle('selected', picked.has(c.id))
          updateChips()
        }
        listEl.appendChild(row)
      })
    }

    searchInput.oninput = () => {
      searchQuery = searchInput.value
      renderList()
    }

    renderList()
  }, 'modal-fwd')
}

function startReply (m) {
  S.replyTo = m.seq; S.editSeq = null
  $('reply-name').textContent = m.authorName
  $('reply-text').textContent = previewOf(m)
  $('reply-bar').classList.remove('hidden')
  $('input').focus()
}
function startEdit (m) {
  S.editSeq = m.seq; S.replyTo = null
  $('reply-name').textContent = m.media ? 'ویرایش زیرنویس' : 'ویرایش پیام'
  $('reply-text').textContent = m.text || previewOf(m)
  $('reply-bar').classList.remove('hidden')
  $('input').value = m.text || ''
  autoGrow(); updateSendBtn()
  $('input').focus()
}
function hideReplyBar () {
  S.replyTo = null; S.editSeq = null
  $('reply-bar').classList.add('hidden')
}
$('reply-close').onclick = () => { const wasEdit = S.editSeq; hideReplyBar(); if (wasEdit) { $('input').value = DRAFTS[S.active] || ''; autoGrow(); updateSendBtn() } }

/* ---------- Pinning ---------- */
let pinIdx = 0
function pinnedList (c) { return (c && c.pinned && c.pinned.length) ? c.pinned.slice() : (c && c.pinnedSeq ? [c.pinnedSeq] : []) }
function updatePinBar () {
  const c = S.chats.get(S.active)
  const list = pinnedList(c)
  if (!list.length) { $('pin-bar').classList.add('hidden'); return }
  if (pinIdx >= list.length) pinIdx = 0
  const m = findMsg(list[pinIdx])
  const label = list.length > 1 ? 'سنجاق ' + faNum(pinIdx + 1) + '/' + faNum(list.length) + ' — ' : ''
  $('pin-text').textContent = label + (m && !m.deleted ? previewOf(m) : 'پیام سنجاق‌شده')
  $('pin-bar').classList.remove('hidden')
}
$('pin-bar').onclick = () => {
  const c = S.chats.get(S.active)
  const list = pinnedList(c)
  if (!list.length) return
  scrollToSeq(list[pinIdx])
  pinIdx = (pinIdx + 1) % list.length
  updatePinBar()
}
$('pin-close').onclick = e => {
  e.stopPropagation()
  const c = S.chats.get(S.active)
  const list = pinnedList(c)
  if (!list.length) return
  api('pin', { chatId: S.active, seq: list[pinIdx] }).catch(err => toast(err.message))
}

/* ---------- Sending ---------- */
function updateSendBtn () {
  const locked = typeof recState === 'function' && recState() === 'locked'
  const hasText = $('input').value.trim().length > 0 || S.editSeq || locked
  const sb = $('send')
  const was = !sb.classList.contains('hidden')
  sb.classList.toggle('hidden', !hasText)
  $('voice').classList.toggle('hidden', !!hasText)
  if (hasText && !was) {
    sb.classList.remove('pop')
    void sb.offsetWidth
    sb.classList.add('pop')
  }
}
function autoGrow () {
  const t = $('input')
  if (!t) return
  const cs = getComputedStyle(t)
  const min = parseFloat(cs.minHeight) || 44
  const max = parseFloat(cs.maxHeight) || 140
  let want
  if (t.isContentEditable) {
    let inner = 0
    try {
      const rg = document.createRange()
      rg.selectNodeContents(t)
      const rects = rg.getClientRects()
      if (rects.length) {
        let top = Infinity, bottom = -Infinity
        for (let i = 0; i < rects.length; i++) {
          if (rects[i].top < top) top = rects[i].top
          if (rects[i].bottom > bottom) bottom = rects[i].bottom
        }
        inner = bottom - top
      }
    } catch (e) {}
    const lh = parseFloat(cs.lineHeight) || 22
    if (!(inner > 0)) inner = lh
    const lines = Math.max(1, Math.round(inner / lh))
    want = lines * lh + (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0)
  } else {
    t.style.height = 'auto'
    want = t.scrollHeight
  }
  const h = Math.max(min, Math.min(max, want))
  t.style.height = h + 'px'
  t.style.overflowY = want > max ? 'auto' : 'hidden'
}
function checkSmartEmojiSuggest () {
  const bar = $('emoji-suggest-bar')
  if (!SET.smartEmojiSuggest) {
    if (bar) bar.classList.add('hidden')
    return
  }
  const val = ($('input').value || '').trim()
  if (!val || val.length > 18 || val.includes('\n') || val.split(/\s+/).length > 2) {
    if (bar) bar.classList.add('hidden')
    return
  }
  const word = val.toLowerCase()
  const names = window.EMOJI_NAMES || {}
  const matches = []
  for (const [em, tags] of Object.entries(names)) {
    if (tags.includes(word)) {
      matches.push(em)
      if (matches.length >= 4) break
    }
  }
  if (!matches.length) {
    if (bar) bar.classList.add('hidden')
    return
  }
  let sBar = bar
  if (!sBar) {
    sBar = document.createElement('div')
    sBar.id = 'emoji-suggest-bar'
    sBar.className = 'emoji-suggest-bar'
    const comp = $('composer')
    if (comp) comp.parentNode.insertBefore(sBar, comp)
  }
  sBar.innerHTML = ''
  matches.forEach(em => {
    const chip = document.createElement('button')
    chip.type = 'button'
    chip.className = 'suggest-chip'
    const im = (window.EMOJIIMG && EMOJIIMG.imgFor) ? EMOJIIMG.imgFor(em) : null
    if (im) chip.appendChild(im); else chip.textContent = em
    chip.onclick = (e) => {
      e.stopPropagation()
      $('input').value = em + ' '
      autoGrow(); updateSendBtn()
      sBar.classList.add('hidden')
      try { $('input').focus() } catch (_) {}
    }
    sBar.appendChild(chip)
  })
  sBar.classList.remove('hidden')
}

let typingSent = 0
$('input').addEventListener('input', () => {
  autoGrow(); updateSendBtn()
  checkSmartEmojiSuggest()
  if (!S.editSeq) saveDraft(S.active, $('input').value)
  renderListDraftOnly()
  const now = Date.now()
  if (now - typingSent > 2500 && $('input').value) {
    typingSent = now
    api('typing', { chatId: S.active }).catch(() => {})
  }
})
let draftRenderT = null
function renderListDraftOnly () { clearTimeout(draftRenderT); draftRenderT = setTimeout(renderChatList, 600) }
$('input').addEventListener('keydown', e => {
  const coarse = (() => {
    try { return window.matchMedia && window.matchMedia('(pointer: coarse)').matches } catch (err) { return false }
  })()
  if (e.key === 'Enter' && !e.shiftKey && !coarse) {
    if (SET.sendOnEnter === false) return
    e.preventDefault()
    send()
    try { $('input').focus() } catch (_) {}
  }
  if (e.key === 'Enter' && e.ctrlKey && (SET.sendOnEnter === false || coarse)) {
    e.preventDefault()
    send()
    try { $('input').focus() } catch (_) {}
  }
  if (e.key === 'Escape') hideReplyBar()
  if (e.key === 'ArrowUp' && !$('input').value && !S.editSeq) {
    const own = msgsOf(S.active).filter(m => !m.deleted && m.authorId === S.me.id && m.text)
    if (own.length) { e.preventDefault(); startEdit(own[own.length - 1]) }
  }
})

const sendBtnEl = $('send')
if (sendBtnEl) {
  const keepFocus = e => {
    e.preventDefault()
  }
  sendBtnEl.addEventListener('pointerdown', keepFocus)
  sendBtnEl.addEventListener('touchstart', keepFocus, { passive: false })
  sendBtnEl.addEventListener('mousedown', keepFocus)
  sendBtnEl.onclick = e => {
    e.preventDefault()
    send()
    try { $('input').focus() } catch (_) {}
  }
}
async function send () {
  const c = S.chats.get(S.active)
  if (!c) return
  if (typeof recState === 'function' && recState() === 'locked') {
    stopRec()
    return
  }
  const text = $('input').value.trim()
  if (S.editSeq) {
    if (!text) return
    const seq = S.editSeq
    const original = (S.msgs.get(S.active) || []).find(x => x.seq === seq)
    const unchanged = original && !original.deleted && String(original.text || '').trim() === text
    hideReplyBar()
    $('input').value = DRAFTS[S.active] || ''
    autoGrow(); updateSendBtn()
    try { $('input').focus() } catch (_) {}
    if (unchanged) return
    try {
      await api('edit', { chatId: S.active, seq, text })
      const mm = (S.msgs.get(S.active) || []).find(x => x.seq === seq)
      if (mm) { mm.text = text; mm.editedAt = Date.now(); renderMessages() }
    } catch (e) { toast(e.message) }
    return
  }
  if (!text) return
  const replyTo = S.replyTo
  hideReplyBar()
  $('input').value = ''
  saveDraft(S.active, '')
  autoGrow(); updateSendBtn()
  try { $('input').focus() } catch (_) {}
  const pendingFx = window.iMessageFx && typeof iMessageFx.consumePendingEffect === 'function' ? iMessageFx.consumePendingEffect() : null
  await sendMessage({ text, replyTo: replyTo || undefined, effect: pendingFx || undefined })
  try { $('input').focus() } catch (_) {}
}
/* True when this account holds any administrative role in the chat. Admins
   are exempt from the member defaults and from per-user restrictions. */
function isAdminHere (chat) {
  if (!chat) return false
  if (chat.creatorId && S.me && chat.creatorId === S.me.id) return true
  if (S.me && S.me.superAdmin) return true
  return !!chat.myRights || chat.isAdmin === true
}
window.isAdminHere = isAdminHere

/* Mirrors memberMay() on the server: a personal restriction wins over the
   group default, and the group default only bites when it is explicitly off. */
function mayDo (chat, right) {
  if (!chat) return false
  if (chat.type === 'private' || chat.type === 'saved') return true
  if (isAdminHere(chat)) return true
  var restriction = chat.myRestriction
  if (restriction && restriction.until && restriction.until <= Date.now()) restriction = null
  var own = restriction && (restriction.rights || restriction)
  if (own && own[right] === false) return false
  if (chat.perms && chat.perms[right] === false) return false
  return true
}
window.mayDo = mayDo

/* Mirrors canDeleteAny() on the server. Anyone may take back their own
   message; a group or channel administrator holding the "delete other
   people's messages" right may take back anybody's, and the workspace
   super administrator may clear a public channel outright. */
function canDeleteHere (chat, msg) {
  if (!chat) return false
  if (chat.type === 'private' || chat.type === 'saved') return true
  if (msg && S.me && msg.authorId === S.me.id) return true
  if (S.me && S.me.superAdmin) return true
  if (chat.creatorId && S.me && chat.creatorId === S.me.id) return true
  return adminMayHere(chat, 'deleteMessages')
}
window.canDeleteHere = canDeleteHere

/* When a restriction is timed, say when it lifts -- an unexplained dead
   button is the thing that makes permissions feel broken. */
function restrictionNote (chat) {
  var r = chat && chat.myRestriction
  var until = r && r.until
  if (!until) return tr('شما در این گروه محدود شده‌اید')
  try {
    var d = new Date(until)
    var txt = d.toLocaleString(window.I18N && I18N.lang() === 'en' ? 'en-US' : 'fa-IR', {
      month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
    })
    return tr('محدودیت تا') + ' ' + txt
  } catch (e) { return tr('شما در این گروه محدود شده‌اید') }
}
window.restrictionNote = restrictionNote

function adminMayHere (chat, right) {
  if (!chat || !S.me) return false
  if (S.me.superAdmin || chat.creatorId === S.me.id) return true
  if (chat.myRights && typeof chat.myRights === 'object') return chat.myRights[right] === true
  // Legacy servers had a boolean admin flag with the documented default set.
  return (chat.myRights === true || chat.isAdmin === true) && !['addAdmins', 'anonymous'].includes(right)
}
window.adminMayHere = adminMayHere
function canPinHere (chat) {
  if (!chat) return false
  if (chat.type === 'private' || chat.type === 'saved') return true
  return isAdminHere(chat) ? adminMayHere(chat, 'pinMessages') : !!(chat.perms && chat.perms.pinMessages) && mayDo(chat, 'pinMessages')
}
window.canPinHere = canPinHere
function canSendTo (chat) {
  if (!chat || !S.me) return false
  if (chat.blocked || chat.blockedByPeer || chat.isBanned || chat.banned === true) return false
  if (Array.isArray(chat.banned) && chat.banned.includes(S.me.id)) return false
  // A server canSend:false used to override the owner's / superadmin's role.
  if (S.me.superAdmin || chat.creatorId === S.me.id) return true
  if (chat.canSend === false) return false
  if (chat.type === 'channel') {
    if (chat.myRights && typeof chat.myRights === 'object') return chat.myRights.postMessages === true
    return chat.canSend === true || adminMayHere(chat, 'postMessages')
  }
  return mayDo(chat, 'sendMessages')
}
window.canSendTo = canSendTo
function canSendKindHere (chat, kind) {
  if (!canSendTo(chat)) return false
  if (chat && chat.canSendVoice === false && (kind === 'voice' || kind === 'videonote')) return false
  if (chat.type !== 'group' || isAdminHere(chat)) return true
  const right = ({ voice: 'sendVoice', videonote: 'sendVoice', gif: 'sendStickers', sticker: 'sendStickers', poll: 'sendPolls', text: 'sendMessages' })[kind] || 'sendMedia'
  if (right === 'sendVoice') {
    let own = chat.myRestriction
    if (own && own.until && own.until <= Date.now()) own = null
    own = own && (own.rights || own)
    if (own && own.sendVoice === undefined && own.sendMedia === false) return false
    if (!own && chat.perms && chat.perms.sendVoice === undefined && chat.perms.sendMedia === false) return false
  }
  return mayDo(chat, right)
}
window.canSendKindHere = canSendKindHere

let slowModeTimer = null
function startSlowModeTimer (seconds) {
  if (slowModeTimer) clearInterval(slowModeTimer)
  let left = seconds
  const inp = $('input')
  const sendB = $('send')
  const origPh = inp ? (inp.dataset.origPh || inp.placeholder) : ''
  if (inp && !inp.dataset.origPh) inp.dataset.origPh = origPh
  if (sendB) { sendB.disabled = true; sendB.style.opacity = '0.45' }
  const tick = () => {
    if (left <= 0) {
      clearInterval(slowModeTimer)
      slowModeTimer = null
      if (inp) inp.placeholder = inp.dataset.origPh || ''
      if (sendB) { sendB.disabled = false; sendB.style.opacity = '' }
      return
    }
    const txt = (window.I18N && I18N.lang() === 'en') ? `Wait ${left}s` : `${faNum(left)} ثانیه صبر کنید`
    if (inp) inp.placeholder = txt
    left--
  }
  tick()
  slowModeTimer = setInterval(tick, 1000)
}

async function sendMessage (payload) {
  const target = S.chats.get(S.active)
  if (!canSendTo(target) || (payload.media && !canSendKindHere(target, payload.media.kind)) || (payload.poll && !canSendKindHere(target, 'poll'))) {
    toast('اجازهٔ ارسال پیام در این گفتگو را ندارید')
    return
  }
  const tempId = 'tmp' + Date.now() + Math.random().toString(36).slice(2, 6)
  const temp = {
    tempId, seq: 0, authorId: S.me.id, authorName: S.me.name,
    text: payload.text || '', media: payload.media, replyTo: payload.replyTo,
    fwdFrom: payload.fwdFrom, effect: payload.effect, sentAt: Date.now(), pending: true,
  }
  msgsOf(S.active).push(temp)
  S.msgs.set(S.active, msgsOf(S.active))
  renderMessages(true)
  const chatForSort = S.chats.get(S.active)
  if (chatForSort) {
    chatForSort.last = { text: temp.text, media: temp.media || null, authorId: temp.authorId, authorName: temp.authorName, sentAt: temp.sentAt, seq: 0 }
    chatForSort.sortKey = temp.sentAt
    renderChatList()
  }
  const chatAtSend=S.active, tokenAtSend=S.token
  for(let attempt=0;attempt<4;attempt++){
    if(S.token!==tokenAtSend)return
    try{
      const response=await api('messages',Object.assign({chatId:chatAtSend,tempId},payload))
      const msgObj = (response && response.message) || (response && response.seq ? {
        id: response.id || (chatAtSend + ':' + response.seq),
        seq: response.seq,
        chatId: chatAtSend,
        authorId: S.me.id,
        authorName: S.me.name,
        text: payload.text || '',
        media: payload.media,
        replyTo: payload.replyTo,
        fwdFrom: payload.fwdFrom,
        effect: payload.effect,
        sentAt: response.sentAt || Date.now(),
        tempId
      } : null)
      if (msgObj) {
        if (!msgObj.effect && payload.effect) msgObj.effect = payload.effect
        handleEvent('msg.new', { chatId: chatAtSend, message: Object.assign({}, msgObj, { tempId }) })
      }
      if(response&&response.scheduled){S.msgs.set(chatAtSend,msgsOf(chatAtSend).filter(x=>x.tempId!==tempId));if(S.active===chatAtSend)renderMessages()}
      if (target && target.slowMode > 0 && !isAdminHere(target)) {
        startSlowModeTimer(target.slowMode)
      }
      return response
    }catch(e){
      if (e.status === 429 && e.slowModeLeft) {
        startSlowModeTimer(e.slowModeLeft)
      }
      const retry=!e.status||[408,502,503,504].includes(e.status)
      if(retry&&attempt<3){await new Promise(r=>setTimeout(r,(attempt+1)*1200));continue}
      toast(e.message)
      const curList = msgsOf(chatAtSend)
      const stillPending = curList.some(x => x.tempId === tempId && x.pending)
      if (stillPending) {
        S.msgs.set(chatAtSend, curList.filter(x => x.tempId !== tempId))
        if(S.active===chatAtSend)renderMessages()
      }
      return
    }
  }
}

/* ---------- Attachments ---------- */
function tr (s, en) {
  try {
    const isEn = window.I18N && typeof I18N.lang === 'function' && I18N.lang() === 'en'
    if (isEn && en) return en
    return (window.I18N && I18N.t(s)) || (isEn && en) || s
  } catch (e) { return en || s }
}
$('attach-btn').onclick = e => {
  e.stopPropagation()
  const r = $('attach-btn').getBoundingClientRect()
  showMenu(r.left, r.top, [
    { icon: 'image', label: tr('عکس یا ویدیو', 'Photo or video'), fn: () => pickFile('image/*,video/*') },
    { icon: 'clock', label: tr('عکس تایمردار', 'Timed photo'), fn: () => timedPhotoMenu() },
    { icon: 'file', label: tr('فایل — هر فرمتی', 'File — any format'), fn: () => pickFile('') },
    { icon: 'magic', label: tr('عکس با ویرایشگر', 'Photo with editor'), fn: () => pickFile('image/*', true) },
    { icon: 'video', label: tr('ویدیو با ویرایشگر', 'Video with editor'), fn: () => pickFile('video/*', true) },
    { icon: 'gif', label: tr('گیف', 'GIF'), fn: () => (window.TG9 && TG9.gifPanel()) },
    { icon: 'sticker', label: tr('برچسب‌ها', 'Stickers'), fn: () => openStickerTab() },
    { icon: 'bookmark', label: tr('ساخت و مدیریت برچسب', 'Create and manage stickers'), fn: () => (window.STICKERS7 && STICKERS7.manager()) },
    { icon: 'music', label: tr('موسیقی', 'Music'), fn: () => pickFile('audio/*') },
    { icon: 'edit', label: tr('قالب‌بندی و ابزار متن', 'Rich Text & Table Tools'), fn: () => richTextToolsMenu() },
    { icon: 'check', label: tr('رأی‌گیری', 'Poll'), fn: () => pollModal() },
    { icon: 'clock', label: tr('ارسال زمان‌بندی‌شده', 'Scheduled message'), fn: () => (window.TG6 && TG6.scheduleModal()) },
    { icon: 'bell', label: tr('ارسال بی‌صدا', 'Send silently'), fn: () => { const t = $('input').value.trim(); if (!t) { toast(tr('متن خالی است', 'Text is empty')); return } $('input').value = ''; autoGrow(); updateSendBtn(); sendMessage({ text: t, silent: true }) } },
  ], { above: true })
}
function tableBuilderModal () {
  const isEn = window.I18N && typeof I18N.lang === 'function' && I18N.lang() === 'en'
  showModal(box => {
    box.className = 'modal table-builder-modal'
    box.style.maxWidth = '380px'
    const h = document.createElement('h3')
    h.textContent = isEn ? 'Table Builder' : 'ساخت جدول'
    box.appendChild(h)

    let cols = 2
    let rows = 2

    const form = document.createElement('div')
    form.style.display = 'flex'
    form.style.flexDirection = 'column'
    form.style.gap = '12px'
    form.style.margin = '14px 0'

    function makeStepper(label, initialVal, onChange) {
      let val = initialVal
      const row = document.createElement('div')
      row.style.display = 'flex'
      row.style.alignItems = 'center'
      row.style.justifyContent = 'space-between'
      const lb = document.createElement('span')
      lb.style.fontWeight = '600'
      lb.textContent = label
      const ctrl = document.createElement('div')
      ctrl.style.display = 'flex'
      ctrl.style.alignItems = 'center'
      ctrl.style.gap = '8px'
      const btnMinus = document.createElement('button')
      btnMinus.type = 'button'
      btnMinus.className = 'icon-btn'
      btnMinus.textContent = '−'
      btnMinus.style.width = '32px'
      btnMinus.style.height = '32px'
      btnMinus.style.fontSize = '18px'
      const valSpan = document.createElement('span')
      valSpan.textContent = String(val)
      valSpan.style.minWidth = '24px'
      valSpan.style.textAlign = 'center'
      valSpan.style.fontWeight = '700'
      const btnPlus = document.createElement('button')
      btnPlus.type = 'button'
      btnPlus.className = 'icon-btn'
      btnPlus.textContent = '+'
      btnPlus.style.width = '32px'
      btnPlus.style.height = '32px'
      btnPlus.style.fontSize = '18px'

      btnMinus.onclick = () => {
        if (val > 1) { val--; valSpan.textContent = String(val); onChange(val) }
      }
      btnPlus.onclick = () => {
        if (val < 6) { val++; valSpan.textContent = String(val); onChange(val) }
      }
      ctrl.append(btnMinus, valSpan, btnPlus)
      row.append(lb, ctrl)
      return row
    }

    const gridContainer = document.createElement('div')
    gridContainer.style.display = 'flex'
    gridContainer.style.flexDirection = 'column'
    gridContainer.style.gap = '8px'
    gridContainer.style.maxHeight = '240px'
    gridContainer.style.overflowY = 'auto'
    gridContainer.style.padding = '4px'

    function updateGrid () {
      gridContainer.innerHTML = ''
      const headLb = document.createElement('div')
      headLb.style.fontSize = '12.5px'
      headLb.style.color = 'var(--sub)'
      headLb.textContent = isEn ? 'Column Names:' : 'عناوین ستون‌ها:'
      gridContainer.appendChild(headLb)

      const headRow = document.createElement('div')
      headRow.style.display = 'flex'
      headRow.style.gap = '6px'
      for (let c = 1; c <= cols; c++) {
        const inp = document.createElement('input')
        inp.type = 'text'
        inp.className = 'tbl-head-input'
        inp.placeholder = isEn ? ('Col ' + c) : ('ستون ' + faNum(c))
        inp.value = isEn ? ('Header ' + c) : ('ستون ' + faNum(c))
        inp.style.flex = '1'
        inp.style.minWidth = '0'
        inp.style.background = 'var(--panel-2)'
        inp.style.border = '1px solid var(--border)'
        inp.style.borderRadius = '6px'
        inp.style.padding = '6px 8px'
        inp.style.color = 'var(--text)'
        inp.style.fontSize = '13px'
        headRow.appendChild(inp)
      }
      gridContainer.appendChild(headRow)

      const rowsLb = document.createElement('div')
      rowsLb.style.fontSize = '12.5px'
      rowsLb.style.color = 'var(--sub)'
      rowsLb.style.marginTop = '6px'
      rowsLb.textContent = isEn ? 'Row Contents:' : 'محتوای سطرها:'
      gridContainer.appendChild(rowsLb)

      for (let r = 1; r <= rows; r++) {
        const rowDiv = document.createElement('div')
        rowDiv.style.display = 'flex'
        rowDiv.style.gap = '6px'
        for (let c = 1; c <= cols; c++) {
          const inp = document.createElement('input')
          inp.type = 'text'
          inp.className = 'tbl-cell-input'
          inp.dataset.row = String(r)
          inp.dataset.col = String(c)
          inp.placeholder = isEn ? ('R' + r + ' C' + c) : ('سطر ' + faNum(r) + ' ست ' + faNum(c))
          inp.style.flex = '1'
          inp.style.minWidth = '0'
          inp.style.background = 'var(--panel-2)'
          inp.style.border = '1px solid var(--border)'
          inp.style.borderRadius = '6px'
          inp.style.padding = '6px 8px'
          inp.style.color = 'var(--text)'
          inp.style.fontSize = '13px'
          rowDiv.appendChild(inp)
        }
        gridContainer.appendChild(rowDiv)
      }
    }

    form.appendChild(makeStepper(isEn ? 'Columns' : 'تعداد ستون‌ها', cols, c => { cols = c; updateGrid() }))
    form.appendChild(makeStepper(isEn ? 'Rows' : 'تعداد سطرها', rows, r => { rows = r; updateGrid() }))
    updateGrid()
    form.appendChild(gridContainer)
    box.appendChild(form)

    const acts = document.createElement('div')
    acts.style.display = 'flex'
    acts.style.gap = '8px'

    const cancelBtn = document.createElement('button')
    cancelBtn.type = 'button'
    cancelBtn.className = 'btn'
    cancelBtn.style.flex = '1'
    cancelBtn.textContent = isEn ? 'Cancel' : 'انصراف'
    cancelBtn.onclick = closeModal

    const okBtn = document.createElement('button')
    okBtn.type = 'button'
    okBtn.className = 'btn'
    okBtn.style.flex = '1'
    okBtn.style.background = '#3390EC'
    okBtn.style.color = '#fff'
    okBtn.textContent = isEn ? 'Insert Table' : 'درج جدول'
    okBtn.onclick = () => {
      const inputs = gridContainer.querySelectorAll('.tbl-head-input')
      const colNames = Array.from(inputs).map((inp, idx) => inp.value.trim() || (isEn ? ('Column ' + (idx + 1)) : ('ستون ' + faNum(idx + 1))))
      let md = '\n| ' + colNames.join(' | ') + ' |\n'
      md += '|' + colNames.map(() => '---').join('|') + '|\n'
      for (let r = 1; r <= rows; r++) {
        const rowCells = []
        for (let c = 1; c <= cols; c++) {
          const cellInp = gridContainer.querySelector(`.tbl-cell-input[data-row="${r}"][data-col="${c}"]`)
          const val = cellInp ? cellInp.value.trim() : ''
          rowCells.push(val || (isEn ? '-' : '—'))
        }
        md += '| ' + rowCells.join(' | ') + ' |\n'
      }
      const inp = $('input')
      if (inp) {
        const s = inp.selectionStart
        const e = inp.selectionEnd
        inp.setRangeText(md, s, e, 'end')
        inp.dispatchEvent(new Event('input', { bubbles: true }))
        inp.focus()
      }
      closeModal()
    }
    acts.append(cancelBtn, okBtn)
    box.appendChild(acts)
  })
}
window.tableBuilderModal = tableBuilderModal

function richTextToolsMenu () {
  const isEn = window.I18N && typeof I18N.lang === 'function' && I18N.lang() === 'en'
  showModal(box => {
    box.className = 'modal rich-tools-modal'
    box.style.maxWidth = '420px'
    const h = document.createElement('h3')
    h.textContent = isEn ? 'Rich Text & Formatting Tools' : 'ابزارهای پیشرفته قالب‌بندی متن'
    box.appendChild(h)

    const list = document.createElement('div')
    list.style.display = 'flex'
    list.style.flexDirection = 'column'
    list.style.gap = '8px'
    list.style.margin = '14px 0'

    const tools = [
      { id: 'tbl', title: isEn ? 'Insert Table' : 'درج جدول', desc: isEn ? 'Create clean 2-column or multi-column table' : 'ایجاد جدول دو یا چندستونه منظم', tpl: '\n| ' + (isEn ? 'Header 1' : 'عنوان ۱') + ' | ' + (isEn ? 'Header 2' : 'عنوان ۲') + ' |\n|---|---|\n| ' + (isEn ? 'Item 1' : 'مورد ۱') + ' | ' + (isEn ? 'Item 2' : 'مورد ۲') + ' |\n' },
      { id: 'h1', title: isEn ? 'Large Heading (#)' : 'تیتر بزرگ (#)', desc: isEn ? 'Top-level section heading' : 'عنوان اصلی و تیتر بزرگ', tpl: '# ' },
      { id: 'h2', title: isEn ? 'Medium Heading (##)' : 'تیتر متوسط (##)', desc: isEn ? 'Sub-heading title' : 'زیرعنوان و تیتر بخش', tpl: '## ' },
      { id: 'q', title: isEn ? 'Quote Block (>)' : 'بخش نقل‌قول (>)', desc: isEn ? 'Highlighted quote block' : 'نقل‌قول و یادداشت رنگی', tpl: '> ' },
      { id: 'list', title: isEn ? 'Bullet List (•)' : 'فهرست نشانه‌دار (•)', desc: isEn ? 'Bulleted items list' : 'فهرست با نشانه‌های گلوله‌ای', tpl: '• ' },
      { id: 'link', title: isEn ? 'Hyperlink ([Text](URL))' : 'پیوند اینترنتی ([متن](آدرس))', desc: isEn ? 'Clickable web hyperlink' : 'ساخت لینک قابل کلیک', tpl: isEn ? '[Link text](https://example.com)' : '[متن لینک](https://example.com)' }
    ]

    tools.forEach(t => {
      const row = document.createElement('div')
      row.className = 'set-row'
      row.style.cursor = 'pointer'
      row.style.padding = '10px 12px'
      row.style.borderRadius = '10px'
      row.style.background = 'var(--panel-2)'
      row.style.display = 'flex'
      row.style.flexDirection = 'column'
      row.style.alignItems = 'flex-start'
      const title = document.createElement('div')
      title.style.fontWeight = '700'
      title.style.fontSize = '14px'
      title.textContent = t.title
      const desc = document.createElement('div')
      desc.style.fontSize = '12px'
      desc.style.color = 'var(--sub)'
      desc.textContent = t.desc
      row.append(title, desc)
      row.onclick = () => {
        closeModal()
        if (t.id === 'tbl') {
          tableBuilderModal()
          return
        }
        const inp = $('input')
        if (inp) {
          const s = inp.selectionStart
          const e = inp.selectionEnd
          inp.setRangeText(t.tpl, s, e, 'end')
          inp.dispatchEvent(new Event('input', { bubbles: true }))
          inp.focus()
        }
      }
      list.appendChild(row)
    })
    box.appendChild(list)

    const closeBtn = document.createElement('button')
    closeBtn.type = 'button'
    closeBtn.className = 'btn'
    closeBtn.style.width = '100%'
    closeBtn.textContent = isEn ? 'Close' : 'بستن'
    closeBtn.onclick = closeModal
    box.appendChild(closeBtn)
  })
}

function openStickerTab () {
  if (!window.STICKERS7) { openStickerPanel('stk:manage'); return }
  STICKERS7.load().then(s => {
    const first = (s && s.recent && s.recent.length)
      ? 'stk:recent'
      : ((s && s.packs && s.packs[0]) ? 'stk:' + s.packs[0].id : 'stk:manage')
    openStickerPanel(first)
  }).catch(() => openStickerPanel('stk:manage'))
}
let pickWantsEditor = false
function pickFile (accept, wantEdit) {
  const fi = $('file-input')
  fi.accept = accept
  pickWantsEditor = !!wantEdit
  fi.click()
}
$('file-input').onchange = async () => {
  const files = [...$('file-input').files]
  $('file-input').value = ''
  const wantEdit = pickWantsEditor
  pickWantsEditor = false
  if (!files.length) return
  const first = files[0]
  const kind = kindOf(first)
  if (files.length > 1) {
    toast(tr('در حال ارسال آلبوم…'))
    const albumItems = []
    const toSend = files.slice(0, 10)
    for (const f of toSend) {
      try {
        const up = await uploadFile(f)
        albumItems.push({
          url: up.url,
          kind: kindOf(f),
          name: f.name || 'photo',
          size: f.size || 0
        })
      } catch (_) {}
    }
    if (albumItems.length) {
      await sendMessage({
        text: '',
        media: { kind: 'album', items: albumItems }
      })
    }
    return
  }
  if (files.length === 1 && kind === 'gif') {
    if (window.Web14024) Web14024.gifEditor(first)
    else captionModal(first, 'gif')
    return
  }
  if (files.length === 1 && kind === 'video' && wantEdit && window.VEDIT7) {
    VEDIT7.open(first, (f2, cap, k2, dim, spo) => uploadSend(f2, k2 || 'video', cap, dim, spo, 'hd'))
    return
  }
  if (files.length === 1 && kind === 'image' && wantEdit && window.EDITOR7) {
    EDITOR7.open(first, (f2, cap, spo) => uploadSend(f2, 'image', cap, null, spo, 'hd'))
    return
  }
  if (files.length === 1 && (kind === 'image' || kind === 'video')) {
    captionModal(first, kind)
    return
  }
  for (const f of files) await uploadSend(f, kindOf(f), '', null, false, defQual())
}

function defQual () {
  try {
    const q = SET && SET.imgQuality
    return (q === 'hd' || q === 'file') ? q : 'compress'
  } catch (e) { return 'compress' }
}
function kindOf (f) {
  const t = f.type || ''
  const n = f.name || ''
  if (t === 'image/gif' || /\.gif$/i.test(n)) return 'gif'
  if (t.startsWith('image/')) return 'image'
  if (t.startsWith('video/')) return 'video'
  if (t.startsWith('audio/')) return 'audio'
  if (/\.(mp3|m4a|aac|ogg|oga|opus|wav|flac|wma)$/i.test(n)) return 'audio'
  return 'file'
}
function captionModal (file, kind) {
  const url = URL.createObjectURL(file)
  let qual = kind === 'video' || kind === 'gif' ? 'hd' : defQual()
  let pre = null
  showModal(m => {
    const h = document.createElement('h3'); h.textContent = kind === 'video' ? 'ارسال ویدیو' : 'ارسال عکس'
    m.appendChild(h)
    if (kind === 'video') {
      const v = document.createElement('video'); v.className = 'cap-preview'; v.src = url; v.controls = true
      m.appendChild(v)
    } else {
      const img = document.createElement('img'); img.className = 'cap-preview'; img.src = url
      m.appendChild(img)
    }
    const inp = document.createElement('input'); inp.type = 'text'; inp.placeholder = 'زیرنویس (اختیاری)'
    m.appendChild(inp)
    let spo = false
    const spoBtn = document.createElement('button')
    spoBtn.type = 'button'
    spoBtn.className = 'cap-spo'
    const spoTxt = document.createElement('span'); spoTxt.textContent = 'ارسال به‌صورت مخفی'
    spoBtn.innerHTML = icon('eye', 16)
    spoBtn.appendChild(spoTxt)
    spoBtn.onclick = () => { spo = !spo; spoBtn.classList.toggle('on', spo) }

    const qr = document.createElement('div')
    qr.className = 'cap-qual'
    qr.setAttribute('role', 'radiogroup')
    qr.setAttribute('aria-label', 'کیفیت ارسال')
    const opts = kind === 'video' || kind === 'gif'
      ? [['hd', 'ویدیو', 'پخش در گفت‌وگو'], ['file', 'فایل', 'به‌عنوان سند']]
      : [['compress', 'فشرده', 'حجمِ کم‌تر'], ['hd', 'اصل — HD', 'کیفیتِ کامل'], ['file', 'فایل', 'به‌عنوان سند']]
    const pills = {}
    const syncSpo = () => {
      const doc = qual === 'file'
      spoBtn.disabled = doc
      spoBtn.classList.toggle('off', doc)
      if (doc && spo) { spo = false; spoBtn.classList.remove('on') }
    }
    opts.forEach(o => {
      const id = o[0]
      const b = document.createElement('button')
      b.type = 'button'
      b.className = 'q-pill' + (id === qual ? ' on' : '')
      b.setAttribute('role', 'radio')
      b.setAttribute('aria-checked', id === qual ? 'true' : 'false')
      b.title = o[1] + ' — ' + o[2]
      const t = document.createElement('span'); t.className = 'q-t'; t.textContent = o[1]
      const sb = document.createElement('span'); sb.className = 'q-s'; sb.textContent = o[2]
      b.append(t, sb)
      b.onclick = () => {
        qual = id
        for (const k in pills) {
          const on = k === id
          pills[k].classList.toggle('on', on)
          pills[k].setAttribute('aria-checked', on ? 'true' : 'false')
        }
        syncSpo()
      }
      pills[id] = b
      qr.appendChild(b)
    })
    m.appendChild(qr)
    m.appendChild(spoBtn)
    syncSpo()

    const K = window.FILEKIT
    if (K && file.size && pills.hd) {
      const el = pills.hd.querySelector('.q-s')
      if (el) el.textContent = faNum(K.mb(file.size)) + ' مگابایت'
    }
    if (K && kind === 'image') {
      K.compressImage(file).then(r => {
        pre = r
        const el = pills.compress && pills.compress.querySelector('.q-s')
        if (!el) return
        el.textContent = r.shrunk ? faNum(K.mb(r.file.size)) + ' مگابایت' : 'بی‌تغییر می‌رود'
      }).catch(() => {})
    }

    if (kind === 'image' && window.EDITOR7) {
      const ed = document.createElement('button')
      ed.type = 'button'
      ed.className = 'cap-spo cap-edit'
      ed.innerHTML = icon('magic', 16)
      const et = document.createElement('span'); et.textContent = 'ویرایش عکس'
      ed.appendChild(et)
      ed.onclick = () => {
        const cap = inp.value.trim()
        URL.revokeObjectURL(url)
        closeModal()
        EDITOR7.open(file, (f2, c2, s2) => uploadSend(f2, 'image', c2 || cap, null, s2 === undefined ? spo : s2, 'hd'))
      }
      m.appendChild(ed)
    }

    const acts = document.createElement('div'); acts.className = 'row-actions'
    const cancel = document.createElement('button'); cancel.type = 'button'; cancel.textContent = 'انصراف'; cancel.onclick = () => { URL.revokeObjectURL(url); closeModal() }
    const ok = document.createElement('button'); ok.type = 'button'; ok.className = 'primary'; ok.textContent = 'ارسال'
    ok.onclick = async () => {
      const cap = inp.value.trim()
      URL.revokeObjectURL(url)
      closeModal()
      if (qual === 'compress' && pre && pre.file) {
        await uploadSend(pre.file, kind, cap, null, spo, 'hd')
        return
      }
      await uploadSend(file, kind, cap, null, spo, qual)
    }
    acts.append(cancel, ok)
    m.appendChild(acts)
    inp.focus()
  })
}
async function uploadSend (file, kind, caption, known, spoiler, qual) {
  const uploadChat = S.active, uploadAccount = S.me && S.me.id
  if (!canSendKindHere(S.chats.get(uploadChat), kind)) { toast(tr('اجازهٔ ارسال پیام در این گفتگو را ندارید')); return }
  if (!qual) qual = (kind === 'image') ? defQual() : 'hd'
  if (qual === 'file' && (kind === 'image' || kind === 'video' || kind === 'gif')) kind = 'file'
  if (kind === 'image' && qual === 'compress' && window.FILEKIT) {
    try {
      const r = await FILEKIT.compressImage(file)
      if (r && r.file) file = r.file
    } catch (e) {  }
  }
  if (window.FILEKIT && !FILEKIT.fits(file)) {
    toast('حجمِ فایل ' + faNum(FILEKIT.mb(file.size)) + ' مگابایت است؛ سقفِ ارسال ' + faNum(FILEKIT.mb(FILEKIT.maxUpload())) + ' مگابایت')
    return
  }
  currentUploadAbort = new AbortController()
  toast('در حال آپلود…')
  try {
    if (S.active) {
      const k = kind === 'image' ? 'photo' : (kind === 'video' ? 'video' : 'file')
      api('typing', { chatId: S.active, kind: k }).catch(() => {})
    }
  } catch (e) {}
  try {
    const up = await uploadFile(file, undefined, currentUploadAbort.signal)
    let blur = ''
    let dim = (known && known.width > 0 && known.height > 0) ? known : null
    if (dim) {
      if (kind === 'video') {
        const vt = await videoThumb(file)
        if (vt) blur = vt.blur
      }
    } else if (kind === 'image') {
      blur = await stripThumb(file)
      dim = await imageDims(file)
    } else if (kind === 'gif') {
      dim = (window.TG9 && TG9.gifDims) ? await TG9.gifDims(file) : await imageDims(file)
    } else if (kind === 'video') {
      const vt = await videoThumb(file)
      if (vt) { blur = vt.blur; dim = { width: vt.width, height: vt.height } }
    }
    /* The one-time switch is consumed here so a single armed send does
       not leak into the next attachment. */
    const oneTime = !!(typeof onceIsArmed === 'function' && onceIsArmed() && (kind === 'image' || kind === 'video'))
    /* Read the countdown BEFORE disarming. setOnceArmed(false) also resets the
       timer to zero, so reading it afterwards always returned 0 and every
       timed photo arrived as a plain view-once with no timer at all. */
    const oneTimeTtl = oneTime && typeof onceTtlOf === 'function' ? Math.max(0, Number(onceTtlOf() || 0)) : 0
    if (oneTime && typeof setOnceArmed === 'function') setOnceArmed(false)
    // Never send to a different room if navigation happened during upload.
    if (S.active !== uploadChat || !S.me || S.me.id !== uploadAccount) { toast(tr('گفتگو تغییر کرد؛ فایل ارسال نشد')); return }
    await sendMessage({
      text: caption || '',
      media: {
        url: up.url, kind, name: file.name || 'file', size: up.size,
        blur: blur || undefined,
        once: oneTime ? true : undefined,
        ttl: oneTimeTtl > 0 ? oneTimeTtl : undefined,
        spoiler: spoiler ? true : undefined,
        width: dim && dim.width ? dim.width : undefined,
        height: dim && dim.height ? dim.height : undefined
      }
    })
    if (kind === 'gif' && window.TG9 && TG9.saveGif) {
      TG9.saveGif({
        url: up.url, name: file.name || 'gif',
        width: dim && dim.width, height: dim && dim.height
      }, true)
    }
  } catch (e) { toast(e.message) }
  finally { updateChatHead() }
}

function imageDims (file) {
  return new Promise(function (resolve) {
    try {
      const url = URL.createObjectURL(file)
      const img = new Image()
      img.onload = function () {
        const d = { width: img.naturalWidth || 0, height: img.naturalHeight || 0 }
        URL.revokeObjectURL(url)
        resolve(d)
      }
      img.onerror = function () { URL.revokeObjectURL(url); resolve(null) }
      img.src = url
    } catch (e) { resolve(null) }
  })
}

function videoThumb (file) {
  return new Promise(function (resolve) {
    let url = ''
    let done = false
    const finish = (val) => {
      if (done) return
      done = true
      try { if (url) URL.revokeObjectURL(url) } catch (e) {}
      resolve(val)
    }
    try {
      url = URL.createObjectURL(file)
      const v = document.createElement('video')
      v.muted = true
      v.playsInline = true
      v.preload = 'metadata'
      setTimeout(() => finish(null), 3500)
      v.onloadeddata = function () {
        try { v.currentTime = Math.min(0.1, (v.duration || 1) / 2) } catch (e) { finish(null) }
      }
      v.onseeked = function () {
        try {
          const w = v.videoWidth || 0
          const h = v.videoHeight || 0
          if (!w || !h) return finish(null)
          const big = Math.max(w, h)
          const tw = Math.max(2, Math.round(w * 32 / big))
          const th = Math.max(2, Math.round(h * 32 / big))
          const cv = document.createElement('canvas')
          cv.width = tw; cv.height = th
          cv.getContext('2d').drawImage(v, 0, 0, tw, th)
          finish({ blur: cv.toDataURL('image/jpeg', 0.45), width: w, height: h })
        } catch (e) { finish(null) }
      }
      v.onerror = function () { finish(null) }
      v.src = url
    } catch (e) { finish(null) }
  })
}

let rec = null, recChunks = [], recStart = 0
let recMode = null, recAfter = 'send', recPing = null
let recPausedAt = 0, recPausedMs = 0, recStarting = false, recWanted = false
function recElapsed () { return Math.max(0, ((recPausedAt || Date.now()) - recStart - recPausedMs) / 1000) }
function recUi (on, locked) {
  const v = $('voice')
  if (v) { v.classList.toggle('recording', !!on); v.classList.toggle('locked', !!locked) }
  document.body.classList.toggle('rec-on', !!on); document.body.classList.toggle('rec-locked', !!locked)
  if (!on) document.body.classList.remove('rec-paused')
  updateSendBtn()
}
function recPingStart () {
  const beat = () => { if (!recMode || !S.active || recPausedAt) return; api('typing', { chatId: S.active, kind: 'voice' }).catch(() => {}) }
  beat(); clearInterval(recPing); recPing = setInterval(beat, 1800)
}
function recPingStop () { clearInterval(recPing); recPing = null }
async function startRec (mode) {
  if (rec || recStarting) return
  const curChat = S.chats.get(S.active)
  if (curChat && curChat.canSendVoice === false) {
    const isEn = window.I18N && window.I18N.lang() === 'en' /* v14.0.87: `W` was undefined here (ReferenceError) */
    toast(isEn ? 'This user has restricted voice messages' : 'این کاربر ارسال پیام صوتی را در تنظیمات حریم خصوصی محدود کرده است')
    return
  }
  if (!canSendKindHere(curChat, 'voice')) { toast(tr('ارسال پیام صوتی برای شما بسته است')); return }
  const originChat = S.active, originUser = S.me && S.me.id
  recStarting = true; recWanted = true
  let stream
  try {
    if (!navigator.mediaDevices || !window.MediaRecorder) throw new Error('Microphone unavailable')
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: SET.microphoneId ? { deviceId: { exact: SET.microphoneId } } : true }) }
    catch (e) { if (!SET.microphoneId || !['NotFoundError', 'OverconstrainedError'].includes(e.name)) throw e; stream = await navigator.mediaDevices.getUserMedia({ audio: true }) }
    if (!recWanted || S.active !== originChat || !S.me || S.me.id !== originUser) { stream.getTracks().forEach(t => t.stop()); return }
    const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'].find(x => MediaRecorder.isTypeSupported(x))
    rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined)
    const recorder = rec
    recChunks = []; recStart = Date.now(); recPausedAt = 0; recPausedMs = 0
    recMode = mode === 'locked' ? 'locked' : 'hold'; recAfter = 'send'
    rec.ondataavailable = e => { if (e.data && e.data.size) recChunks.push(e.data) }
    rec.onstop = async () => {
      const dur = recElapsed(), type = recorder.mimeType || (recChunks[0] && recChunks[0].type) || 'audio/webm'
      const blob = new Blob(recChunks, { type }), how = recAfter
      stream.getTracks().forEach(t => t.stop()); rec = null; recMode = null; recPausedAt = 0; recPingStop(); recUi(false, false)
      if (how === 'drop') return
      if (dur < .4 || !blob.size) { toast(tr('خیلی کوتاه بود — دوباره بزنید و کمی صبر کنید')); return }
      const deliver = async (audio, length) => {
        if (S.active !== originChat || !S.me || S.me.id !== originUser) { toast(tr('گفتگو تغییر کرد؛ فایل ارسال نشد')); return }
        const ext = /wav/.test(audio.type) ? 'wav' : /mp4/.test(audio.type) ? 'm4a' : /ogg/.test(audio.type) ? 'ogg' : 'webm'
        try { const up = await uploadFile(audio, 'voice.' + ext); if (S.active !== originChat || !S.me || S.me.id !== originUser) { toast(tr('گفتگو تغییر کرد؛ فایل ارسال نشد')); return } await sendMessage({ text: '', media: { url: up.url, kind: 'voice', name: 'voice.' + ext, size: up.size, duration: length } }) } catch (e) { toast(e.message) }
      }
      if (window.Web14024) Web14024.reviewVoice(blob, dur, deliver)
      else deliver(blob, dur)
    }
    rec.onerror = () => { recAfter = 'drop'; try { recorder.stop() } catch (_) {} stream.getTracks().forEach(t => t.stop()); rec = null; recMode = null; recPingStop(); recUi(false, false) }
    rec.start(250); recUi(true, recMode === 'locked'); recPingStart()
    if (window.RECBAR) RECBAR.show(recMode === 'locked')
  } catch (e) { if (stream) stream.getTracks().forEach(t => t.stop()); rec = null; toast(tr('دسترسی به میکروفون ممکن نیست')) }
  finally { recStarting = false }
}
function stopRec () { recWanted = false; if (!rec || rec.state === 'inactive') return; recAfter = 'send'; rec.stop() }
function cancelRec () { recWanted = false; if (!rec || rec.state === 'inactive') return; recAfter = 'drop'; rec.stop(); toast(tr('لغو شد')) }
function lockRec () { if (!rec || recMode !== 'hold') return; recMode = 'locked'; recUi(true, true); if (window.RECBAR) RECBAR.lock() }
function pauseRec () {
  if (!rec || !rec.pause || !rec.resume) return
  if (rec.state === 'recording') { rec.pause(); recPausedAt = Date.now(); if (recMode === 'hold') lockRec() }
  else if (rec.state === 'paused') { recPausedMs += Date.now() - recPausedAt; recPausedAt = 0; rec.resume() }
  document.body.classList.toggle('rec-paused', !!recPausedAt)
  if (window.RECBAR && RECBAR.paused) RECBAR.paused(!!recPausedAt)
}
function recState () { return recMode }
Object.assign(window, { startRec, stopRec, cancelRec, lockRec, pauseRec, recState, recElapsed })

function voiceTap (e) {
  if (e) { e.preventDefault(); e.stopPropagation() }
  /* video-note mode is handled by tg11 (pointer gestures)*/
  if (rec && rec.state === 'recording') { stopRec(); return }
  /* a tap never records: it swaps the composer button to video-note mode */
  if (window.TG11 && TG11.toggleVn) TG11.toggleVn()
}
$('voice').onclick = voiceTap
$('voice').title = 'پیام صوتی — نگه دارید، یا یک ضربه برای ضبطِ قفل‌شده'

const QUICK_TEXTS = [
  'سلام', 'ممنونم', 'باشه', 'رو چشم', 'در حال بررسی', 'انجام شد',
  'لطفاً صبر کنید', 'تماس می‌گیرم', 'بعداً پیام می‌دهم', 'موافقم', 'درست است', 'خواهش می‌کنم'
]
const EP = { tab: 'recent', q: '' }
function emojiRecents () {
  try { return JSON.parse(localStorage.getItem('emojiRecent') || '[]') } catch (e) { return [] }
}
function pushRecent (ch) {
  const list = emojiRecents().filter(x => x !== ch)
  list.unshift(ch)
  localStorage.setItem('emojiRecent', JSON.stringify(list.slice(0, 40)))
}
function insertEmoji (ch) {
  const inp = $('input')
  inp.setRangeText(ch, inp.selectionStart, inp.selectionEnd, 'end')
  inp.focus(); autoGrow(); updateSendBtn(); saveDraft(S.active, inp.value)
  pushRecent(ch)
  const g = document.querySelector('.ep-grid')
  if (g && EP.tab === 'recent') renderEmojiGrid()
}
function emojiTabs () {
  const cats = window.EMOJI_CATS || []
  const tabs = [['recent', 'اخیر', 'clockOut']]
  for (const c of cats) tabs.push([c.key, c.fa, c.icon])
  tabs.push(['texts', 'عبارت‌ها', 'textsize'])
  if (window.STICKERS7) for (const t of STICKERS7.tabs()) tabs.push(t)
  return tabs
}
function renderEmojiGrid () {
  const grid = document.querySelector('.ep-grid')
  if (!grid) return
  grid.innerHTML = ''
  grid.classList.toggle('texts', EP.tab === 'texts')
  grid.classList.toggle('stickers', EP.tab.startsWith('stk:'))
  if (EP.tab.startsWith('stk:')) {
    if (window.STICKERS7) STICKERS7.renderGrid(grid, EP.tab)
    return
  }
  if (EP.tab === 'texts') {
    QUICK_TEXTS.forEach(t => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'ep-text'; b.textContent = t
      b.onclick = e => {
        e.stopPropagation()
        const inp = $('input')
        inp.setRangeText((inp.value && !/\s$/.test(inp.value) ? ' ' : '') + t, inp.selectionStart, inp.selectionEnd, 'end')
        inp.focus(); autoGrow(); updateSendBtn(); saveDraft(S.active, inp.value)
      }
      grid.appendChild(b)
    })
    return
  }
  const cats = window.EMOJI_CATS || []
  const names = window.EMOJI_NAMES || {}
  let list = []
  if (EP.q) {
    const q = EP.q.toLowerCase().trim()
    const seen = new Set()
    for (const c of cats) {
      const matchCat = (c.fa || '').toLowerCase().includes(q) || (c.key || '').toLowerCase().includes(q)
      for (const ch of c.list) {
        if (seen.has(ch)) continue
        const n = (names[ch] || '').toLowerCase()
        if (n.includes(q) || matchCat || ch.includes(q)) {
          seen.add(ch)
          list.push(ch)
        }
      }
    }
    list = list.slice(0, 400)
  } else if (EP.tab === 'recent') {
    list = emojiRecents()
  } else {
    const c = cats.find(x => x.key === EP.tab)
    list = c ? c.list : []
  }
  if (!list.length) {
    const e0 = document.createElement('div'); e0.className = 'ep-empty'
    e0.textContent = EP.q ? 'چیزی پیدا نشد' : 'هنوز چیزی استفاده نکرده‌اید'
    grid.appendChild(e0)
    return
  }
  const frag = document.createDocumentFragment()
  for (const ch of list) {
    const b = document.createElement('button')
    b.type = 'button'; b.className = 'ep-item'
    b.setAttribute('data-emoji', ch)
    b.dataset.emoji = ch
    b.draggable = true
    b.ondragstart = (e) => {
      e.dataTransfer.setData('text/plain', ch)
      e.dataTransfer.setData('text', ch)
      setTimeout(() => {
        const p = $('emoji-panel')
        if (p) p.classList.add('ep-drag-hide')
      }, 0)
    }
    b.ondragend = () => {
      const p = $('emoji-panel')
      if (p) p.classList.remove('ep-drag-hide')
    }
    const im = (window.EMOJIIMG && EMOJIIMG.imgFor) ? EMOJIIMG.imgFor(ch) : null
    if (im) b.appendChild(im); else b.textContent = ch
    if (names[ch]) b.title = names[ch]
    b.onclick = e => { e.stopPropagation(); insertEmoji(ch) }
    frag.appendChild(b)
  }
  grid.appendChild(frag)
}
function buildEmojiPanel () {
  const p = $('emoji-panel')
  if (!p) return
  p.innerHTML = ''
  p.onclick = e => e.stopPropagation()
  const sw = document.createElement('div'); sw.className = 'ep-search'
  const si = document.createElement('span'); si.className = 'ep-sic'; si.innerHTML = icon('search', 15)
  const inp = document.createElement('input')
  inp.type = 'text'; inp.placeholder = 'جستجوی ایموجی (انگلیسی یا فارسی)'
  inp.value = EP.q
  inp.oninput = () => { EP.q = inp.value.trim(); renderEmojiGrid() }
  sw.append(si, inp)
  const grid = document.createElement('div'); grid.className = 'ep-grid'
  const tabs = document.createElement('div'); tabs.className = 'ep-tabs'
  emojiTabs().forEach(([k, fa, ic]) => {
    const b = document.createElement('button')
    b.type = 'button'; b.title = fa
    b.className = 'ep-tab' + (EP.tab === k ? ' on' : '')
    b.innerHTML = icon(ic, 19)
    b.onclick = e => {
      e.stopPropagation()
      EP.tab = k; EP.q = ''; inp.value = ''
      tabs.querySelectorAll('.ep-tab').forEach(x => x.classList.remove('on'))
      b.classList.add('on')
      renderEmojiGrid()
      grid.scrollTop = 0
    }
    tabs.appendChild(b)
  })
  const rowR = document.createElement('div'); rowR.className = 'ep-reacts'
  REACTS.forEach(r => {
    const b = document.createElement('button'); b.type = 'button'; b.title = 'واکنش: ' + r.label; b.className = 'qr-' + (r.cls || 'x')
    if (r.ic) b.innerHTML = icon(r.ic, 18)
    else { b.textContent = r.k; b.style.fontSize = '17px' }
    b.onclick = e => {
      e.stopPropagation()
      const list = msgsOf(S.active).filter(m => !m.deleted)
      const last = list[list.length - 1]
      if (!last) { toast('پیامی برای واکنش نیست'); return }
      api('react', { chatId: S.active, seq: last.seq, emoji: r.k, replace: !(window.SET && SET.tapStyle === 'chips') }).catch(err => toast(err.message))
      $('emoji-panel').classList.add('hidden')
      document.body.classList.remove('emoji-open')
    }
    rowR.appendChild(b)
  })
  p.append(sw, grid, tabs, rowR)
  renderEmojiGrid()
}
function syncEmojiOpen () {
  const p = $('emoji-panel')
  const open = !!(p && !p.classList.contains('hidden'))
  document.body.classList.toggle('emoji-open', open)
}
window.syncEmojiOpen = syncEmojiOpen

$('emoji-btn').onclick = e => {
  e.stopPropagation()
  const p = $('emoji-panel')
  if (p) p.classList.remove('ep-drag-hide')
  const willOpen = p.classList.contains('hidden')
  if (willOpen) { if (EP.tab.startsWith('stk:')) EP.tab = 'recent'; buildEmojiPanel() }
  p.classList.toggle('hidden')
  syncEmojiOpen()
}
function openStickerPanel (tab) {
  const p = $('emoji-panel')
  if (p) p.classList.remove('ep-drag-hide')
  EP.tab = tab || 'stk:recent'; EP.q = ''
  buildEmojiPanel()
  p.classList.remove('hidden')
  syncEmojiOpen()
  const on = p.querySelector('.ep-tab.on')
  if (on && on.scrollIntoView) on.scrollIntoView({ block: 'nearest', inline: 'center' })
}
$('emoji-btn').oncontextmenu = e => { e.preventDefault(); if (window.STICKERS7) STICKERS7.manager() }

$('chat-search-btn').onclick = () => {
  $('chat-search').classList.toggle('hidden')
  if (!$('chat-search').classList.contains('hidden')) $('cs-input').focus()
}
function closeChatSearch () {
  $('chat-search').classList.add('hidden')
  $('cs-input').value = ''
  $('cs-count').textContent = ''
  S.hits = []; S.hitIdx = -1
  document.querySelectorAll('.msg .bubble.hit').forEach(el => el.classList.remove('hit'))
}
$('cs-close').onclick = closeChatSearch
$('cs-input').oninput = () => {
  const q = $('cs-input').value.trim().toLowerCase()
  document.querySelectorAll('.msg .bubble.hit').forEach(el => el.classList.remove('hit'))
  S.hits = []; S.hitIdx = -1
  if (!q) { $('cs-count').textContent = ''; return }
  for (const m of msgsOf(S.active)) {
    if (!m.deleted && m.text && m.text.toLowerCase().includes(q)) S.hits.push(m.seq)
  }
  $('cs-count').textContent = S.hits.length ? faNum(S.hits.length) + ' نتیجه' : 'نتیجه‌ای نیست'
  if (S.hits.length) { S.hitIdx = S.hits.length - 1; gotoHit() }
}
function gotoHit () {
  if (S.hitIdx < 0 || !S.hits.length) return
  const seq = S.hits[S.hitIdx]
  document.querySelectorAll('.msg .bubble.hit').forEach(el => el.classList.remove('hit'))
  const el = $('messages').querySelector('[data-seq="' + seq + '"] .bubble')
  if (el) el.classList.add('hit')
  scrollToSeq(seq)
  $('cs-count').textContent = faNum(S.hitIdx + 1) + ' از ' + faNum(S.hits.length)
}
$('cs-prev').onclick = () => { if (S.hits.length) { S.hitIdx = (S.hitIdx - 1 + S.hits.length) % S.hits.length; gotoHit() } }
$('cs-next').onclick = () => { if (S.hits.length) { S.hitIdx = (S.hitIdx + 1) % S.hits.length; gotoHit() } }

initMsgScrollHub()
initGlobalWheelGlide()
onMsgScroll((box) => {
  $('jump-bottom').classList.toggle('hidden', nearBottom())
  /* prefetch older history well before the user reaches the top, so the
     prepend happens off-screen instead of as a visible jump */
  if (box.scrollTop < Math.max(900, box.clientHeight * 2)) loadOlder()
})
async function loadOlder () {
  const id = S.active
  if (!id || S.loadingOlder || !S.hasMore.get(id)) return
  const arr = msgsOf(id)
  const first = arr.find(m => m.seq)
  if (!first) return
  S.loadingOlder = true
  const box = $('messages')
  const anchor = box.querySelector('[data-seq]')
  const anchorTop = anchor ? anchor.offsetTop - box.scrollTop : 0
  const before = box.scrollHeight
  try {
    const r = await api('messages?chatId=' + id + '&limit=60&beforeSeq=' + first.seq)
    const older = r.messages || []
    if (older.length) {
      S.msgs.set(id, older.concat(arr))
      renderMessages()
      const fix = () => {
        if (anchor && anchor.parentNode) box.scrollTop = anchor.offsetTop - anchorTop
        else box.scrollTop = box.scrollHeight - before
      }
      fix()
      requestAnimationFrame(fix)
    }
    S.hasMore.set(id, !!r.hasMore)
    vaultSaveMsgs(id)
  } catch (e) {  }
  setTimeout(() => { S.loadingOlder = false }, 180)
}
$('jump-bottom').onclick = () => scrollBottom()

$('chat-more').onclick = e => {
  e.stopPropagation()
  const c = S.chats.get(S.active)
  if (!c) return
  /* v14.0.89: a programmatic click (profile "More" tile, keyboard) has no
     pointer position - anchor the menu to the button instead of 0,0 */
  const ltr = (document.documentElement.getAttribute('dir') || 'rtl') !== 'rtl'
  let x = e.clientX, y = e.clientY, opts
  const a = window.__wkMoreAnchor
  if (a && Date.now() - a.t < 600) {
    window.__wkMoreAnchor = null
    x = ltr ? a.r.right : a.r.left; y = a.r.bottom + 6
    if (ltr) opts = { alignEnd: true }
  } else if (!e.isTrusted || (!x && !y)) {
    const r = e.currentTarget && e.currentTarget.getBoundingClientRect ? e.currentTarget.getBoundingClientRect() : $('chat-more').getBoundingClientRect()
    x = ltr ? r.right : r.left; y = r.bottom + 6
    if (ltr) opts = { alignEnd: true }
  }
  chatMenu(x, y, c, opts)
}

/* ---------- Info panel ---------- */
$('chat-head-main').onclick = () => { S.infoOpen ? closeInfo() : openInfo() }
$('chat-avatar').onclick = (e) => {
  e.stopPropagation()
  const c = S.chats.get(S.active)
  const ph = (c && c.type === 'private' && c.peer && Array.isArray(c.peer.photos)) ? c.peer.photos : null
  openAvatarZoom($('chat-avatar'), ph)
}

function openAvatarZoom (fromEl, photos) {
  const img = fromEl && fromEl.querySelector('img')
  const list = (Array.isArray(photos) ? photos : [])
    .map(p => (typeof p === 'string' ? p : (p && p.url) || ''))
    .filter(Boolean)
  if (!list.length && img && img.src) list.push(img.src)
  if (!list.length) return
  let idx = 0
  if (img && img.src) {
    const at = list.findIndex(u => abs(u) === img.src || u === img.src)
    if (at >= 0) idx = at
  }
  const r = fromEl.getBoundingClientRect()
  const scrim = document.createElement('div')
  scrim.className = 'av-scrim'
  const v = document.createElement('div')
  v.className = 'av-viewer'
  v.style.top = r.top + 'px'
  v.style.left = r.left + 'px'
  v.style.width = r.width + 'px'
  v.style.height = r.height + 'px'
  v.style.borderRadius = '50%'
  const vi = document.createElement('img')
  vi.src = abs(list[idx])
  const close = document.createElement('div')
  close.className = 'av-close'
  close.innerHTML = icon('close', 18)
  v.append(vi, close)

  let dots = null
  const paint = () => {
    vi.src = abs(list[idx])
    if (!dots) return
    const kids = dots.children
    for (let i = 0; i < kids.length; i++) kids[i].classList.toggle('on', i === idx)
  }
  const go = (d) => {
    if (list.length < 2) return
    idx = (idx + d + list.length) % list.length
    paint()
  }
  if (list.length > 1) {
    dots = document.createElement('div')
    dots.className = 'av-dots'
    list.forEach((u, i) => {
      const dt = document.createElement('button')
      dt.type = 'button'
      dt.className = 'av-dot' + (i === idx ? ' on' : '')
      dt.onclick = (e) => { e.stopPropagation(); idx = i; paint() }
      dots.appendChild(dt)
    })
    v.appendChild(dots)
    let sx = null
    v.addEventListener('pointerdown', (e) => { sx = e.clientX })
    v.addEventListener('pointerup', (e) => {
      if (sx === null) return
      const dx = e.clientX - sx
      sx = null
      if (Math.abs(dx) > 44) go(dx < 0 ? 1 : -1)
    })
  }

  document.body.append(scrim, v)
  const targetSize = Math.min(window.innerWidth * 0.86, window.innerHeight * 0.6, 420)
  requestAnimationFrame(() => {
    scrim.classList.add('in')
    v.style.top = ((window.innerHeight - targetSize) / 2) + 'px'
    v.style.left = ((window.innerWidth - targetSize) / 2) + 'px'
    v.style.width = targetSize + 'px'
    v.style.height = targetSize + 'px'
    v.style.borderRadius = '18px'
  })
  const settle = () => { v.classList.add('settled'); v.removeEventListener('transitionend', settle) }
  v.addEventListener('transitionend', settle)
  const onKey = (e) => {
    if (e.key === 'Escape') closeZoom()
    else if (e.key === 'ArrowLeft') go(1)
    else if (e.key === 'ArrowRight') go(-1)
  }
  function closeZoom () {
    document.removeEventListener('keydown', onKey)
    v.classList.remove('settled')
    scrim.classList.remove('in')
    v.style.top = r.top + 'px'
    v.style.left = r.left + 'px'
    v.style.width = r.width + 'px'
    v.style.height = r.height + 'px'
    v.style.borderRadius = '50%'
    setTimeout(() => { scrim.remove(); v.remove() }, 320)
  }
  document.addEventListener('keydown', onKey)
  scrim.onclick = closeZoom
  close.onclick = closeZoom
}
$('info-close').onclick = () => closeInfo()
function openInfo () {
  S.infoOpen = true
  $('info-pane').classList.remove('hidden')
  buildInfo()
}
function closeInfo () {
  S.infoOpen = false
  $('info-pane').classList.add('hidden')
}
function infoRow (ic, value, label) {
  const el = document.createElement('div')
  el.className = 'info-row'
  const i = document.createElement('span'); i.className = 'ir-icon'; i.innerHTML = icon(ic, 22)
  const main = document.createElement('div'); main.className = 'ir-main'
  const v = document.createElement('div'); v.className = 'ir-value'; v.textContent = value
  const l = document.createElement('div'); l.className = 'ir-label'; l.textContent = label
  main.append(v, l)
  el.append(i, main)
  return el
}
function buildMediaTabs (b, chatId) {
  const all = msgsOf(chatId).filter(m => !m.deleted)
  const linkRe = /(https?:\/\/[^\s]+)/g
  const cats = [
    { key: 'photos', label: 'عکس و ویدیو', items: all.filter(m => m.media && (m.media.kind === 'image' || m.media.kind === 'video' || m.media.kind === 'gif')) },
    { key: 'files', label: 'فایل‌ها', items: all.filter(m => m.media && m.media.kind === 'file') },
    { key: 'voice', label: 'صداها', items: all.filter(m => m.media && (m.media.kind === 'voice' || m.media.kind === 'audio')) },
    { key: 'links', label: 'پیوندها', items: [] },
  ]
  for (const m of all) {
    if (!m.text) continue
    const found = String(m.text).match(linkRe)
    if (found) for (const u of found) cats[3].items.push({ url: u, at: m.sentAt, author: m.author })
  }
  if (!cats.some(c => c.items.length)) return
  b.appendChild(Object.assign(document.createElement('div'), { className: 'info-sep' }))
  const h = document.createElement('div')
  h.className = 'info-section-title'
  h.textContent = tr('رسانه و فایل')
  b.appendChild(h)
  const tabs = document.createElement('div')
  tabs.className = 'mt-tabs'
  const body = document.createElement('div')
  body.className = 'mt-body'
  let active = cats.findIndex(c => c.items.length)
  const btns = []
  cats.forEach((c, i) => {
    const t = document.createElement('button')
    t.type = 'button'
    t.className = 'mt-tab'
    t.textContent = tr(c.label) + (c.items.length ? ' · ' + faNum(c.items.length) : '')
    t.disabled = !c.items.length
    t.onclick = () => { active = i; paint() }
    btns.push(t)
    tabs.appendChild(t)
  })
  function paint () {
    btns.forEach((t, i) => t.classList.toggle('on', i === active))
    body.innerHTML = ''
    const c = cats[active]
    if (!c || !c.items.length) {
      const e = document.createElement('div')
      e.className = 'mt-empty'
      e.textContent = tr('چیزی برای نمایش نیست')
      body.appendChild(e)
      return
    }
    if (c.key === 'photos') {
      const grid = document.createElement('div')
      grid.className = 'media-grid'
      for (const m of c.items.slice(-60).reverse()) {
        if (m.media.kind === 'video') {
          const v = document.createElement('video')
          v.src = abs(m.media.url); v.preload = 'metadata'; v.muted = true
          v.onclick = () => mediaViewer(m.media, m.seq, v)
          grid.appendChild(v)
        } else {
          const img = document.createElement('img')
          img.src = abs(m.media.url)
          img.loading = 'lazy'
          img.decoding = 'async'
          img.onclick = () => mediaViewer(m.media, m.seq, img)
          grid.appendChild(img)
        }
      }
      body.appendChild(grid)
      return
    }
    if (c.key === 'links') {
      for (const l of c.items.slice(-60).reverse()) {
        const r = infoRow('link', l.url, [l.author, fmtDate(l.at)].filter(Boolean).join(' · '))
        r.classList.add('info-action')
        r.onclick = () => window.open(l.url, '_blank', 'noopener')
        body.appendChild(r)
      }
      return
    }
    for (const m of c.items.slice(-60).reverse()) {
      const isVoice = c.key === 'voice'
      const name = m.media.name || (isVoice ? tr('پیام صوتی') : tr('فایل'))
      const r = infoRow(isVoice ? 'music' : 'file', name, [m.author, fmtDate(m.sentAt)].filter(Boolean).join(' · '))
      r.classList.add('info-action')
      r.onclick = () => openMediaChooser(m.media, m.seq)
      body.appendChild(r)
    }
  }
  b.appendChild(tabs)
  b.appendChild(body)
  paint()
}

async function buildInfo () {
  const c = S.chats.get(S.active)
  if (!c) return
  const gen = (buildInfo._gen = (buildInfo._gen || 0) + 1)
  $('info-title').textContent = c.type === 'private' ? 'اطلاعات کاربر' : c.type === 'channel' ? 'اطلاعات کانال' : c.type === 'saved' ? 'پیام‌های ذخیره‌شده' : 'اطلاعات گروه'
  const b = $('info-body')
  b.innerHTML = ''
  const prof = document.createElement('div')
  prof.className = 'info-profile'
  const canEdit = (c.type === 'group' || c.type === 'channel') && c.creatorId === S.me.id
  if (canEdit) {
    const aw = document.createElement('div')
    aw.className = 'info-avatar-wrap'
    aw.appendChild(chatAvatar(c, 'lg'))
    const cam = document.createElement('div'); cam.className = 'cam'; cam.innerHTML = icon('camera', 14)
    aw.appendChild(cam)
    aw.title = 'تغییر عکس'
    aw.onclick = () => { S.avatarTarget = c.id; $('avatar-input').click() }
    prof.appendChild(aw)
  } else {
    const pav = chatAvatar(c, 'lg')
    pav.classList.add('tap')
    pav.onclick = (e) => {
      e.stopPropagation()
      const ph = (c.type === 'private' && c.peer && Array.isArray(c.peer.photos)) ? c.peer.photos : null
      openAvatarZoom(pav, ph)
    }
    prof.appendChild(pav)
  }
  const nm = document.createElement('div'); nm.className = 'name'; nm.textContent = chatTitle(c)
  const st = document.createElement('div'); st.className = 'sub'
  if (c.type === 'private' && c.peer) st.textContent = c.peer.online ? 'آنلاین' : relTime(c.peer.lastSeen)
  else if (c.type === 'channel') st.textContent = faNum(c.memberCount) + ' مشترک'
  else if (c.type !== 'saved') st.textContent = faNum(c.memberCount) + ' عضو'
  prof.append(nm, st)
  b.appendChild(prof)
  if (c.type === 'private' && c.peer) {
    b.appendChild(infoRow('user', '@' + c.peer.username, 'نام کاربری'))
    if (c.peer.phone) {
      const ph = infoRow('phone', c.peer.phone, 'شمارهٔ تلفن')
      const pv = ph.querySelector('.ir-value')
      if (pv) { pv.dir = 'ltr'; pv.style.textAlign = 'start' }
      ph.classList.add('info-action')
      ph.onclick = () => {
        try { navigator.clipboard.writeText(c.peer.phone) } catch (e) {}
        toast('شماره کپی شد')
      }
      b.appendChild(ph)
    }
    if (c.peer.bio) b.appendChild(infoRow('info', c.peer.bio, 'درباره'))
    /* address book, like Telegram's profile: one row that adds or removes */
    const inBook = isContact(c.peer.id)
    const cr = infoRow(inBook ? 'userMinus' : 'userPlus',
      inBook ? 'حذف از مخاطبین' : 'افزودن به مخاطبین',
      inBook ? 'در مخاطبین شما هست' : 'این شخص در مخاطبین شما نیست')
    cr.classList.add('info-action')
    cr.onclick = async () => {
      try {
        await setContact(c.peer.id, !inBook)
        toast(inBook ? 'از مخاطبین حذف شد' : 'به مخاطبین اضافه شد')
      } catch (e) { toast(e.message) }
    }
    b.appendChild(cr)
    const rn = infoRow('pencil', c.peer.alias ? 'تغییر نام مخاطب' : 'نام دلخواه برای این مخاطب',
      c.peer.alias ? 'نام اصلی: ' + (c.peer.realName || c.peer.name) : 'فقط شما این نام را می‌بینید')
    rn.classList.add('info-action')
    rn.onclick = () => renameContactModal(c.peer)
    b.appendChild(rn)
    const bl = infoRow('lock',
      c.blocked ? 'رفع مسدودی' : 'مسدود کردن کاربر',
      c.blocked ? 'این کاربر را مسدود کرده‌اید' : 'دیگر نمی‌تواند به شما پیام بدهد')
    bl.classList.add('info-action')
    if (!c.blocked) bl.classList.add('info-danger')
    bl.onclick = () => {
      const done = v => {
        c.blocked = v
        composerVisibility(c)
        renderChatList()
        buildInfo()
        toast(v ? 'کاربر مسدود شد' : 'رفع مسدودی شد')
      }
      if (c.blocked) {
        api('block', { userId: c.peer.id, block: false }).then(() => done(false)).catch(e => toast(e.message))
      } else {
        confirmModal('«' + c.title + '» مسدود شود؟', 'مسدود کردن',
          () => api('block', { userId: c.peer.id, block: true }).then(() => done(true)).catch(e => toast(e.message)))
      }
    }
    b.appendChild(bl)
  }
  if (c.type !== 'saved') {
    const sw = switchEl(!c.muted, on => api('pref', { chatId: c.id, muted: !on }).catch(e => toast(e.message)))
    const row = document.createElement('div')
    row.className = 'info-row'
    const i = document.createElement('span'); i.className = 'ir-icon'; i.innerHTML = icon('bell', 22)
    const main = document.createElement('div'); main.className = 'ir-main'
    const v = document.createElement('div'); v.className = 'ir-value'; v.textContent = 'اعلان‌ها'
    main.appendChild(v)
    row.append(i, main, sw)
    b.appendChild(row)
  }
  if ((c.type === 'group' || c.type === 'channel') && c.creatorId === S.me.id) {
    if (c.type === 'channel') {
      const discTitle = c.linkedChatId ? (S.chats.get(c.linkedChatId)?.title || tr('گروه بحث متصل')) : tr('اتصال گروه بحث و گفتگو')
      const discSub = c.linkedChatId ? tr('پست‌های کانال در این گروه برای نظردهی قرار می‌گیرند') : tr('افزودن امکان ارسال نظر زیر پست‌های کانال')
      const discRow = infoRow('comments', discTitle, discSub)
      discRow.classList.add('info-action')
      discRow.onclick = () => manageChannelDiscussionModal(c)
      b.appendChild(discRow)
    }

    const rn = infoRow('pencil', 'تغییر نام', c.type === 'channel' ? 'نام کانال' : 'نام گروه')
    rn.classList.add('info-action')
    rn.onclick = () => renameChatModal(c)
    b.appendChild(rn)
    const am = infoRow('user', 'افزودن عضو', c.type === 'channel' ? 'مشترک جدید' : 'عضو جدید')
    am.classList.add('info-action')
    am.onclick = () => addMemberModal(c)
    b.appendChild(am)
  }

  const isAdm = (c.type === 'group' || c.type === 'channel') && (c.creatorId === S.me.id || (c.admins || []).includes(S.me.id) || (S.me && S.me.superAdmin))
  if (isAdm) {
    const mgRow = infoRow('gear', c.type === 'channel' ? tr('مدیریت کانال', 'Manage Channel') : tr('مدیریت گروه', 'Manage Group'), tr('اعضا، اختیارات، لینک‌ها و اقدامات', 'Members, rights, links & recent actions'))
    mgRow.classList.add('info-action')
    mgRow.onclick = () => { if (window.GROUPS9) GROUPS9.open(c.id); else if (window.TG6) TG6.adminPanel(c.id) }
    b.appendChild(mgRow)
  }

  buildMediaTabs(b, S.active)
  if (c.type === 'group' || c.type === 'channel' || c.id === 'public') {
    try {
      const res = await api('members?chatId=' + c.id)
      if (gen !== buildInfo._gen) return
      const members = res.members || []
      const creatorId = res.creatorId
      const total = (typeof res.count === 'number') ? res.count : members.length
      b.appendChild(Object.assign(document.createElement('div'), { className: 'info-sep' }))
      const h = document.createElement('div'); h.className = 'info-section-title'
      h.textContent = tr(c.type === 'channel' ? 'مشترک‌ها' : 'اعضا') + ' · ' + faNum(total)
      b.appendChild(h)
      if (res.membersHidden) {
        const note = document.createElement('div')
        note.className = 'info-note'
        note.textContent = 'فهرست مشترک‌ها فقط برای مدیران دیده می‌شود'
        b.appendChild(note)
        return
      }
      for (const u of members) {
        const row = document.createElement('div')
        row.className = 'member-row'
        row.appendChild(avatarEl(u, 'sm'))
        const inf = document.createElement('div'); inf.className = 'm-info'
        const nm2 = document.createElement('div'); nm2.className = 'm-name'
        nm2.appendChild(document.createTextNode(u.name))
        if (u.id === creatorId) { const o = document.createElement('span'); o.className = 'owner-tag'; o.textContent = 'مالک'; nm2.appendChild(o) }
        const st2 = document.createElement('div'); st2.className = 'sub'; st2.textContent = u.online ? 'آنلاین' : relTime(u.lastSeen)
        inf.append(nm2, st2)
        row.appendChild(inf)
        if (u.id !== S.me.id) row.onclick = () => { closeInfo(); openUserChat(u) }
        b.appendChild(row)
      }
    } catch {}
  }
}

function markRead () {
  const c = S.chats.get(S.active)
  if (!c) return
  const msgs = msgsOf(S.active)
  const maxSeq = msgs.length ? Math.max(...msgs.map(m => m.seq || 0)) : 0
  if (maxSeq > (c.readSeq || 0)) {
    api('read', { chatId: c.id, maxSeq }).catch(() => {})
    c.readSeq = maxSeq
  }
  let cleared = false
  const men = S.mentions.get(c.id)
  if (men && men <= maxSeq) { S.mentions.delete(c.id); cleared = true }
  if (c.unread || cleared) { c.unread = 0; renderChatList() }
}
function markMention (chatId, seq) {
  if (!chatId) return
  const cur = S.mentions.get(chatId) || 0
  const sq = Number(seq) || 0
  if (sq <= cur) return
  S.mentions.set(chatId, sq)
  renderChatList()
}
window.markMention = markMention
window.addEventListener('focus', () => { if (S.active) markRead() })


function notifyReady () {
  return typeof Notification !== 'undefined' && Notification.permission === 'granted'
}

async function showNotif (title, opts) {
  if (!notifyReady()) return false
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.ready
      if (reg && reg.showNotification) {
        await reg.showNotification(title, opts)
        return true
      }
    }
  } catch (e) {}
  try {
    const n = new Notification(title, opts)
    if (opts && opts.data && opts.data.chatId) {
      n.onclick = () => { window.focus(); openChat(opts.data.chatId); n.close() }
    }
    return true
  } catch (e) { return false }
}

function notify (m, c) {
  if (!c || m.authorId === S.me.id || c.muted) return
  if (svcChip(m)) return
  if (c.id === S.active) return
  if (SET.sound) beep()
  if (window.DynamicIsland && window.DynamicIsland.enabled()) {
    window.DynamicIsland.show(m, c)
  }
  if (SET.notif !== false && !document.hasFocus()) {
    const en = (() => { try { return window.I18N && I18N.lang() === 'en' } catch (e) { return false } })()
    const body = SET.preview === false
      ? (en ? 'New message' : 'پیام جدید')
      : (c.type !== 'private' ? m.authorName + ': ' : '') + previewOf(m)
    showNotif(chatTitle(c), {
      body: body,
      icon: './icon-192.png',
      badge: './icon-192.png',
      tag: 'chat-' + c.id,
      renotify: true,
      dir: en ? 'ltr' : 'rtl',
      lang: en ? 'en' : 'fa',
      data: { chatId: c.id }
    })
  }
}

function askNotifOnce () {
  if (typeof Notification === 'undefined') return
  if (Notification.permission !== 'default') {
    if (Notification.permission === 'granted' && SET.notif === undefined) {
      SET.notif = true
      saveSet()
    }
    return
  }
  try { if (localStorage.getItem('notifAsked') === '1') return } catch (e) {}
  const fire = () => {
    document.removeEventListener('pointerdown', fire)
    try { localStorage.setItem('notifAsked', '1') } catch (e) {}
    Notification.requestPermission().then(p => {
      if (p === 'granted') { SET.notif = true; saveSet(); toast('اعلان‌ها روشن شد') }
    }).catch(() => {})
  }
  setTimeout(() => document.addEventListener('pointerdown', fire, { once: true }), 2500)
}
window.showNotif = showNotif

try {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', ev => {
      const d = ev && ev.data
      if (d && d.t === 'open-chat' && d.chatId && S.chats.has(d.chatId)) openChat(d.chatId)
    })
  }
} catch (e) {}

try {
  const hash = String(location.hash || '')
  const m0 = /#chat=([^&]+)/.exec(hash)
  if (m0) {
    const want = decodeURIComponent(m0[1])
    window.addEventListener('mrx-app-ready', () => {
      setTimeout(() => { if (S.chats.has(want)) openChat(want) }, 200)
    }, { once: true })
    try { history.replaceState(null, '', location.pathname + location.search) } catch (e) {}
  }
} catch (e) {}

try {
  const path = String(location.pathname || '')
  const mp = /\/join\/([A-Za-z0-9_-]{4,64})/.exec(path)
  const mh = /#join=([A-Za-z0-9_-]{4,64})/.exec(String(location.hash || ''))
  const token = (mp && mp[1]) || (mh && mh[1]) || ''
  if (token) {
    window.addEventListener('mrx-app-ready', () => {
      setTimeout(async () => {
        try {
          const r = await api('join', { invite: token })
          await loadChats()
          const id = r && (r.id || r.chatId)
          if (id) openChat(id)
          toast('عضو شدید')
        } catch (e) { toast(e.message) }
      }, 300)
    }, { once: true })
    try { history.replaceState(null, '', '/') } catch (e) {}
  }
} catch (e) {}


async function catchUp () {
  if (!S.token) return
  try {
    const r = await api('updates?pts=' + (S.pts || 0) + '&timeout=0', undefined, undefined, { timeoutMs: 6000 })
    if (r && r.unsupported) return
    if (r && r.tooLong) { S.pts = r.pts || 0; await refreshChats(); return }
    if (r && Array.isArray(r.updates)) {
      for (const u of r.updates) { if (u.pts) S.pts = u.pts; handleEvent(u.t, u.d) }
    }
    if (r && typeof r.pts === 'number' && r.pts > (S.pts || 0)) S.pts = r.pts
  } catch (e) {  }
}

function connect () {
  if (S.es) { try { S.es.close() } catch {} S.es = null }
  S.pollStop = true
  catchUp()
  const useSse = typeof EventSource !== 'undefined'
  if (useSse) {
    let fellBack = false
    let alive = false
    const toPoll = () => {
      if (fellBack) return
      fellBack = true
      try { if (S.es) S.es.close() } catch {}
      S.es = null
      startPolling()
    }
    S.es = new EventSource(API_BASE + '/api/v1/events?token=' + encodeURIComponent(S.token))
    setTimeout(() => { if (!alive) toPoll() }, 2500)
    S.es.onmessage = e => {
      alive = true
      S.lastFrame = Date.now()
      let ev
      try { ev = JSON.parse(e.data) } catch { return }
      if (ev.t === 'hb' || ev.t === 'hello') return
      handleEvent(ev.t, ev.d)
    }
    S.es.onerror = () => {
      if (fellBack || !S.es || S.es.readyState !== 2) return
      fellBack = true
      try { S.es.close() } catch {}
      S.es = null
      startPolling()
    }
    S.lastFrame = Date.now()
    if (S.sseBeat) clearInterval(S.sseBeat)
    S.sseBeat = setInterval(() => {
      if (!S.token) { clearInterval(S.sseBeat); S.sseBeat = null; return }
      if (!S.es || fellBack) return
      if (Date.now() - (S.lastFrame || 0) < 45000) return
      clearInterval(S.sseBeat); S.sseBeat = null
      toPoll()
      catchUp()
    }, 10000)
  } else startPolling()
  initConnRevive()
}

function initConnRevive () {
  if (window.__connRevive) return
  window.__connRevive = true
  let last = 0
  const revive = () => {
    if (!S.token) return
    const now = Date.now()
    if (now - last < 1500) return
    last = now
    const dead = !S.es || S.es.readyState === 2
    if (dead && !S.polling) connect()
    catchUp()
    try { refreshChats() } catch (e) {}
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) revive() })
  window.addEventListener('online', revive)
  window.addEventListener('focus', revive)
}

async function startPolling () {
  if (S.polling) return
  S.polling = true
  S.pollStop = false
  S.pts = S.pts || 0
  let fails = 0
  while (!S.pollStop && S.token) {
    try {
      const r = await api('updates?pts=' + S.pts + '&timeout=25000', undefined, undefined, { timeoutMs: 35000 })
      fails = 0
      if (r && r.unsupported) { S.pollStop = true; break }
      if (r.tooLong) { S.pts = r.pts; await refreshChats(); continue }
      if (Array.isArray(r.updates)) {
        for (const u of r.updates) { S.pts = u.pts; handleEvent(u.t, u.d) }
      }
      if (typeof r.pts === 'number' && r.pts > S.pts) S.pts = r.pts
    } catch (e) {
      if (e && e.status === 401) break
      fails++
      if (fails > 20) { S.pollStop = true; break }
      await new Promise(r => setTimeout(r, Math.min(8000, 1000 * fails)))
    }
  }
  S.polling = false
}
function handleEvent (t, d) {
  const c = d && d.chatId ? S.chats.get(d.chatId) : null
  if (t === 'contact.name') {
    try { applyContactName(d.userId, d.name || '', d.realName || '') } catch (e) {}
    return
  }
  if (t === 'msg.sticker') {
    if (d && d.chatId && d.seq && Array.isArray(d.stickers)) {
      const arr = msgsOf(d.chatId)
      const m = arr.find(x => x.seq === d.seq)
      if (m) {
        m.stickers = d.stickers
        if (S.active === d.chatId) {
          const wrap = document.querySelector(`.msg[data-seq="${d.seq}"]`)
          const b = wrap && wrap.querySelector('.bubble')
          if (b && window.iMessageFx) iMessageFx.renderStickersOnBubble(b, m)
        }
      }
    }
    return
  }
  if (t === 'post.comment') {
    if (d && d.chatId && d.postSeq) {
      const arr = msgsOf(d.chatId)
      const post = arr.find(x => x.seq === d.postSeq)
      if (post) {
        post.commentCount = d.commentCount
        if (S.active === d.chatId) renderMessages()
      }
    }
    return
  }
  if (t === 'msg.new') {
    const m = d.message
    if (!m) return
    const cid = d.chatId || m.chatId
    if (cid) {
      if (!S.msgs.has(cid) && cid === S.active) S.msgs.set(cid, [])
      if (S.msgs.has(cid)) {
        const arr = msgsOf(cid)
        const tId = m.tempId || d.tempId
        const ti = tId ? arr.findIndex(x => (x.tempId && x.tempId === tId) || (x.clientId && x.clientId === tId)) : -1
        if (ti >= 0) {
          if (!m.effect && arr[ti].effect) m.effect = arr[ti].effect
          arr[ti] = m
        } else {
          const exIdx = arr.findIndex(x => (m.id && x.id === m.id) || (m.seq && x.seq === m.seq))
          if (exIdx >= 0) arr[exIdx] = m
          else arr.push(m)
        }
        vaultSaveMsgs(cid)
      }
    }
    if (c) {
      c.last = { text: m.text, media: m.media || null, service: m.service || null, svc: m.svc || null, authorId: m.authorId, authorName: m.authorName, sentAt: m.sentAt, seq: m.seq }
      c.sortKey = m.sentAt
      c.lastSeq = m.seq
      if (m.authorId !== S.me.id && !(d.chatId === S.active && document.hasFocus())) c.unread++
      try {
        const un = S.me && S.me.username
        if (un && m.authorId !== S.me.id && m.text &&
            new RegExp('@' + un + '\\b', 'i').test(m.text)) {
          markMention(d.chatId, m.seq)
        }
      } catch (e) {}
      notify(m, c)
    } else { loadChats() }
    renderChatList()
    if (d.chatId === S.active) {
      renderMessages(m.authorId === S.me.id)
      if (document.hasFocus()) markRead()
    }
    return
  }
  if (t === 'msg.edited') {
    const m = (S.msgs.get(d.chatId) || []).find(x => x.seq === d.seq)
    if (m) {
      m.text = d.text
      m.editedAt = d.editedAt || Date.now()
    }
    if (c && c.last && c.last.seq === d.seq) { c.last.text = d.text; renderChatList() }
    if (d.chatId === S.active) { renderMessages(); updatePinBar() }
    vaultSaveMsgs(d.chatId)
    return
  }
  if (t === 'msg.deleted') {
    const rawSeqs = d.seqs || (d.seq != null ? [d.seq] : [])
    const seqs = rawSeqs.map(Number).filter(s => s > 0)
    const arr = S.msgs.get(d.chatId) || []
    if (window.Web14024 && d.chatId === S.active) Web14024.dust(seqs)
    if (d.forMe) {
      S.msgs.set(d.chatId, arr.filter(x => !seqs.includes(x.seq)))
    } else {
      for (const s of seqs) {
        const m = arr.find(x => x.seq === s)
        if (m) { m.deleted = true; m.text = null; delete m.media; delete m.poll; delete m.reactions }
      }
    }
    if (c && c.last && seqs.includes(c.last.seq)) loadChats()
    if (d.chatId === S.active) { renderMessages(); updatePinBar() }
    vaultSaveMsgs(d.chatId)
    return
  }
  if (t === 'gcall') {
    if (window.CALLG) CALLG.onEvent(d)
    return
  }
  if (t === 'call') {
    if (window.CALL7) CALL7.onSignal(d)
    return
  }
  if (t === 'folders.changed') {
    loadFolders()
    return
  }
  if (t === 'msg.react') {
    const m = (S.msgs.get(d.chatId) || []).find(x => x.seq === d.seq)
    const oldRx = m ? Object.assign({}, m.reactions) : {}
    if (m) m.reactions = d.reactions
    const cChat = S.chats.get(d.chatId)
    if (cChat && d.chatId !== S.active) {
      const keys = Object.keys(d.reactions || {})
      if (keys.length) {
        cChat.reactionBadge = keys[keys.length - 1]
        cChat.reactionSeq = d.seq
        renderChatList()
      }
    }
    if (d.chatId === S.active) {
      renderMessages()
      setTimeout(() => {
        const bubble = document.querySelector(`[data-seq="${d.seq}"] .bubble`) || document.querySelector(`[data-seq="${d.seq}"]`)
        if (bubble && typeof burstReactionEffect === 'function') {
          const keys = Object.keys(d.reactions || {})
          let addedEmoji = null
          for (const k of keys) {
            const nw = (d.reactions[k] || []).length
            const ol = (oldRx[k] || []).length
            if (nw > ol) { addedEmoji = k; break }
          }
          if (!addedEmoji && keys.length) addedEmoji = keys[keys.length - 1]
          if (addedEmoji) burstReactionEffect(bubble, addedEmoji, false)
        }
      }, 40)
    }
    return
  }
  if (t === 'msg.read') {
    if (!c) return
    if (d.userId === S.me.id) { c.readSeq = d.maxSeq; c.unread = 0; renderChatList() }
    else if (c.type === 'private') {
      c.peerRead = d.maxSeq
      if (d.chatId === S.active) renderMessages()
    } else if (c.type !== 'saved') {
      if ((d.maxSeq || 0) > (c.groupRead || 0)) c.groupRead = d.maxSeq
      if (d.chatId === S.active) renderMessages()
      renderChatList()
    }
    return
  }
  if (t === 'poll.update') {
    const m = (S.msgs.get(d.chatId) || []).find(x => x.seq === d.seq)
    if (m) m.poll = d.poll
    if (d.chatId === S.active) renderMessages()
    return
  }
  if (t === 'msg.views') {
    const m = (S.msgs.get(d.chatId) || []).find(x => x.seq === d.seq)
    if (m) m.views = d.views
    if (d.chatId === S.active) renderMessages()
    return
  }
  if (t === 'chat.admins') {
    if (c) { c.admins = d.admins; c.isAdmin = (d.admins || []).includes(S.me.id) }
    if (d.chatId === S.active) { composerVisibility(S.chats.get(S.active) || {}); if (S.infoOpen) buildInfo() }
    return
  }
  if (t === 'draft.updated') {
    if (c) c.draft = d.text
    return
  }
  if (t === 'folders.updated') {
    loadFolders()
    renderChatList()
    return
  }
  if (t === 'user.blocked') {
    for (const ch of S.chats.values()) {
      if (ch.type === 'private' && ch.peer && ch.peer.id === d.userId) ch.blocked = !!d.blocked
    }
    renderChatList()
    const ac = S.chats.get(S.active)
    if (ac) composerVisibility(ac)
    if (S.infoOpen) buildInfo()
    return
  }
  if (t === 'scheduled.new' || t === 'scheduled.removed') {
    return
  }
  if (t === 'contact.joined') {
    const isEn = window.I18N && window.I18N.lang() === 'en'
    const name = d.name || d.username || ''
    toast(isEn ? `${name} joined Messenger` : `«${name}» به پیام‌رسان پیوست`)
    return
  }
  if (t === 'applock.updated') {
    if (window.AppLock) AppLock.serverState((d && d.lock) || { on: false })
    return
  }
  if (t === 'chat.pin') {
    if (c) { c.pinnedSeq = d.seq; if (d.pinned) c.pinned = d.pinned }
    if (d.chatId === S.active) updatePinBar()
    return
  }
  if (t === 'chat.pref') {
    if (c) { c.muted = d.muted; c.pinnedChat = d.pinned; c.archived = !!d.archived }
    renderChatList()
    if (d.chatId === S.active && S.infoOpen) buildInfo()
    return
  }
  if (t === 'chat.cleared') {
    S.msgs.set(d.chatId, [])
    if (c) { c.last = null; c.unread = 0; c.pinnedSeq = null }
    renderChatList()
    if (d.chatId === S.active) { renderMessages(); updatePinBar(); if (S.infoOpen) buildInfo() }
    if (window.VAULT) VAULT.dropMsgs(d.chatId)
    return
  }
  if (t === 'chat.left') {
    S.chats.delete(d.chatId)
    S.msgs.delete(d.chatId)
    if (d.chatId === S.active) closeChat()
    renderChatList()
    if (window.VAULT) VAULT.dropMsgs(d.chatId)
    return
  }
  if (t === 'chat.updated') {
    if (!c) { loadChats(); return }
    c.title = d.title
    c.avatar = d.avatar
    renderChatList()
    if (d.chatId === S.active) { updateChatHead(); if (S.infoOpen) buildInfo() }
    return
  }
  if (t === 'stickers.updated') {
    if (window.STICKERS7) STICKERS7.load(true).then(() => { if (EP.tab.startsWith('stk:')) buildEmojiPanel() })
    return
  }
  if (t === 'chat.created') { loadChats(); return }
  if (t === 'typing') {
    if (d.userId === S.me.id) return
    if (d.kind === 'effect' && d.chatId === S.active) {
      const activeEl = document.querySelector('#msgs')
      if (activeEl && typeof burstReactionEffect === 'function') {
        burstReactionEffect(activeEl, d.emoji || '❤️', true)
      }
    }
    let map = S.typing.get(d.chatId)
    if (!map) { map = new Map(); S.typing.set(d.chatId, map) }
    clearTimeout((map.get(d.userId) || {}).timer)
    const kind = d.kind || 'typing'
    const ttl = (kind === 'voice' || kind === 'video') ? 7000 : 4000
    const timer = setTimeout(() => {
      map.delete(d.userId)
      renderChatList()
      if (d.chatId === S.active) updateChatHead()
    }, ttl)
    map.set(d.userId, { name: d.name, kind: kind, timer })
    renderChatList()
    if (d.chatId === S.active) updateChatHead()
    return
  }
  if (t === 'presence') {
    for (const ch of S.chats.values()) {
      if (ch.type === 'private' && ch.peer && ch.peer.id === d.userId) {
        ch.peer.online = d.online
        if (d.lastSeen) ch.peer.lastSeen = d.lastSeen
      }
    }
    renderChatList()
    if (S.active) updateChatHead()
    if (S.infoOpen) buildInfo()
    return
  }
  if (t === 'account.deleted') {
    try { localStorage.clear() } catch (e) {}
    if (window.VAULT && typeof VAULT.wipe === 'function') { try { VAULT.wipe() } catch (e) {} }
    try { toast('حساب شما حذف شد') } catch (e) {}
    setTimeout(() => location.reload(), 700)
    return
  }
  if (t === 'user.updated') {
    const u = d.user
    if (u.id === S.me.id) S.me = u
    for (const ch of S.chats.values()) {
      if (ch.type === 'private' && ch.peer && ch.peer.id === u.id) { ch.peer = u; ch.title = u.name }
    }
    renderChatList()
    if (S.active) updateChatHead()
    if (S.infoOpen) buildInfo()
    return
  }
}

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    hideMenu()
    closeDrawer()
    $('settings').classList.add('hidden')
    if (!$('overlay').classList.contains('hidden')) closeModal()
    if (S.sel) endSel()
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f' && S.active && !$('chat-ui').classList.contains('hidden')) {
    e.preventDefault()
    $('chat-search').classList.remove('hidden')
    $('cs-input').focus()
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault()
    if (window.TG6) TG6.globalMessageSearch()
  }
  if ((e.ctrlKey || e.metaKey) && e.key === 'ArrowDown' && S.active) {
    e.preventDefault()
    const box = $('messages'); if (box) box.scrollTop = box.scrollHeight
  }
})
injectIcons()
applySettings()
buildEmojiPanel()
if (S.token) {
  paintCachedChats()

  let revealed = false
  const reveal = () => {
    if (revealed) return
    revealed = true
    $('auth').classList.add('hidden')
    $('main').classList.remove('hidden')
    try { window.dispatchEvent(new Event('mrx-app-ready')) } catch (e) {}
  }

  const boot = async () => {
    if (window.VAULT && VAULT.persist) VAULT.persist()
    if (window.VAULT) {
      try {
        await VAULT.bind(localStorage.getItem('lastUser') || '', API_BASE || location.origin)
        await paintVaultChats()
      } catch (e) {}
    }
    if (S.chats.size > 0) reveal()

    let d = null
    try {
      d = await api('sync', undefined, undefined, { timeoutMs: 12000 })
    } catch (e) {
      const dead = e && (e.status === 401 || e.status === 403)
      if (dead) {
        localStorage.removeItem('token')
        localStorage.removeItem('lastUser')
        if (window.VAULT) VAULT.wipe()
        revealed = true
        $('auth').classList.remove('hidden')
        if (window.INTRO7) INTRO7.show()
        try { window.dispatchEvent(new Event('mrx-app-ready')) } catch (e2) {}
        return
      }
      reveal()
      if (S.chats.size === 0) toast('اتصال به سرور برقرار نشد — تلاش ادامه دارد')
      connect()
      retryChatsSoon()
      loadFolders()
      registerDevice()
      return
    }

    S.me = d.user
    if (typeof d.pts === 'number') S.pts = d.pts
    if (d.version) S.version = String(d.version)
    if (d.apiVersion) S.apiVersion = String(d.apiVersion)
    if (d.contactNames && typeof d.contactNames === 'object') S.contactNames = d.contactNames
    if (d.appLock && window.AppLock) AppLock.serverState(d.appLock)
    S.openReports = Number(d.openReports || 0)
    if (window.VAULT && d.user) {
      try { localStorage.setItem('lastUser', d.user.id) } catch (e) {}
      VAULT.bind(d.user.id, API_BASE || location.origin)
    }
    if (Array.isArray(d.chats)) { applyChats(d.chats); S.chatsPrefetched = Date.now() }
    reveal()
    enterMain()
  }
  boot()
} else {
  $('auth').classList.remove('hidden')
  if (window.INTRO7) INTRO7.show()
  try { window.dispatchEvent(new Event('mrx-app-ready')) } catch (e) {}
}

/* ---------- player (music) ---------- */
const TRACKS = []
let PLAYER = null
let PL_STATE = { i: -1, shuffle: false, repeat: false, ui: null }
function trackRegister (md) {
  if (!md || !md.url) return
  if (!TRACKS.some(t => t.url === md.url)) TRACKS.push(md)
}
function trackTitle (md) {
  const n = (md && md.name) ? md.name.replace(/\.[a-z0-9]{2,5}$/i, '') : '\u0645\u0648\u0633\u06cc\u0642\u06cc'
  return n || '\u0645\u0648\u0633\u06cc\u0642\u06cc'
}
function playerAudio () {
  if (!PLAYER) {
    PLAYER = new Audio(); PLAYER.preload = 'metadata'
    PLAYER.addEventListener('play', syncTrkIcons)
    PLAYER.addEventListener('pause', syncTrkIcons)
    PLAYER.addEventListener('ended', syncTrkIcons)
  }
  return PLAYER
}
function syncTrkIcons () {
  const a = PLAYER
  const cur = (a && PL_STATE.i >= 0 && TRACKS[PL_STATE.i]) ? TRACKS[PL_STATE.i].url : null
  document.querySelectorAll('.trk').forEach(el => {
    const isCur = !!(cur && a && !a.paused && el.dataset.trkUrl === cur)
    const cov = el.querySelector('.trk-cover')
    if (cov) cov.innerHTML = icon(isCur ? 'pause' : 'play', 20)
    el.classList.toggle('playing', isCur)
  })
}
function openPlayer (md) {
  trackRegister(md)
  // Auto-collect all audio tracks from active chat messages into playlist
  try {
    if (S && S.active) {
      const msgs = msgsOf(S.active) || []
      msgs.forEach(m => {
        if (m && m.media && (m.media.kind === 'audio' || (m.media.kind === 'file' && /\.(mp3|m4a|aac|wav|ogg|flac)$/i.test(m.media.name || '')))) {
          trackRegister(m.media)
        }
      })
    }
  } catch (_) {}
  const idx = TRACKS.findIndex(t => t.url === md.url)
  const a = playerAudio()
  document.querySelectorAll('.pl-wrap').forEach(n => n.remove())
  PL_STATE.ui = null
  const wrap = document.createElement('div')
  wrap.className = 'pl-wrap'
  wrap.innerHTML = '<div class="pl-sheet">' +
    '<div class="pl-head">' +
      '<button class="icon-btn pl-close" title="' + tr('\u0628\u0633\u062a\u0646', 'Close') + '"></button>' +
      '<span class="pl-h-title">' + tr('\u067e\u062e\u0634\u200c\u06a9\u0646\u0646\u062f\u0647 \u0635\u0648\u062a\u06cc', 'Music Player') + '</span>' +
      '<button class="icon-btn pl-speed" title="' + tr('\u0633\u0631\u0639\u062a \u067e\u062e\u0634', 'Playback speed') + '">1x</button>' +
    '</div>' +
    '<div class="pl-cover-box">' +
      '<div class="pl-cover"></div>' +
      '<div class="pl-vinyl-ring"></div>' +
    '</div>' +
    '<div class="pl-title"></div><div class="pl-artist"></div>' +
    '<div class="pl-seek-box">' +
      '<input class="pl-seek" type="range" min="0" max="1000" value="0">' +
      '<div class="pl-times"><span class="pl-cur">0:00</span><span class="pl-dur">0:00</span></div>' +
    '</div>' +
    '<div class="pl-ctrl">' +
      '<button class="icon-btn pl-shuffle" title="' + tr('\u067e\u062e\u0634 \u062a\u0635\u0627\u062f\u0641\u06cc', 'Shuffle') + '"></button>' +
      '<button class="icon-btn pl-prev" title="' + tr('\u0642\u0628\u0644\u06cc', 'Previous') + '"></button>' +
      '<button class="pl-play" title="' + tr('\u067e\u062e\u0634/\u062a\u0648\u0642\u0641', 'Play/Pause') + '"></button>' +
      '<button class="icon-btn pl-next" title="' + tr('\u0628\u0639\u062f\u06cc', 'Next') + '"></button>' +
      '<button class="icon-btn pl-repeat" title="' + tr('\u062a\u06a9\u0631\u0627\u0631', 'Repeat') + '"></button>' +
      '<button class="icon-btn pl-dl" title="' + tr('\u062f\u0627\u0646\u0644\u0648\u062f', 'Download') + '"></button>' +
    '</div>' +
    '<div class="pl-playlist-head"><span>' + tr('\u0641\u0647\u0631\u0633\u062a \u067e\u062e\u0634', 'Playlist') + '</span><span class="pl-count"></span></div>' +
    '<div class="pl-list"></div></div>'
  const q = c => wrap.querySelector(c)
  q('.pl-close').innerHTML = icon('close', 20) || '\u2715'
  q('.pl-cover').innerHTML = icon('music', 52) || '\ud83c\udfb5'
  q('.pl-shuffle').innerHTML = icon('shuffle', 20) || '\ud83d\udd00'
  q('.pl-prev').innerHTML = icon('prevtrk', 22) || '\u23ee'
  q('.pl-next').innerHTML = icon('nexttrk', 22) || '\u23ed'
  q('.pl-repeat').innerHTML = icon('repeat', 20) || '\ud83d\udd01'
  q('.pl-dl').innerHTML = icon('download', 20) || '\u2b07'
  q('.pl-count').textContent = '(' + (typeof faNum === 'function' ? faNum(TRACKS.length) : TRACKS.length) + ')'

  PL_STATE.ui = wrap
  const seek = q('.pl-seek')
  let currentSpeed = 1.0

  function syncMediaSession (t) {
    if (!('mediaSession' in navigator) || !t) return
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: trackTitle(t),
        artist: (t.author || t.authorName) || (S.chats.get(S.active)?.title || 'Messenger'),
        album: 'Messenger Audio',
        artwork: [
          { src: 'icon.svg', sizes: '192x192', type: 'image/svg+xml' }
        ]
      })
      navigator.mediaSession.setActionHandler('play', () => a.play())
      navigator.mediaSession.setActionHandler('pause', () => a.pause())
      navigator.mediaSession.setActionHandler('previoustrack', () => step(-1))
      navigator.mediaSession.setActionHandler('nexttrack', () => step(1))
      navigator.mediaSession.setActionHandler('seekto', (details) => {
        if (details.seekTime != null) a.currentTime = details.seekTime
      })
    } catch (_) {}
  }

  function paint () {
    const t = TRACKS[PL_STATE.i]
    if (!t) return
    q('.pl-title').textContent = trackTitle(t)
    q('.pl-artist').textContent = (t.author || t.authorName ? t.author + ' \u00b7 ' : '') + fmtSize(t.size || 0)
    q('.pl-play').innerHTML = icon(a.paused ? 'play' : 'pause', 30) || (a.paused ? '\u25b6' : '\u23f8')
    q('.pl-cover').classList.toggle('rotating', !a.paused)
    q('.pl-shuffle').classList.toggle('active', !!PL_STATE.shuffle)
    q('.pl-repeat').classList.toggle('active', !!PL_STATE.repeat)
    q('.pl-speed').textContent = currentSpeed + 'x'
    wrap.querySelectorAll('.pl-row').forEach((r, k) => r.classList.toggle('on', k === PL_STATE.i))
    syncMediaSession(t)
    if (typeof syncTrkIcons === 'function') syncTrkIcons()
  }

  function load (i, autoplay) {
    if (i < 0 || i >= TRACKS.length) return
    PL_STATE.i = i
    a.src = abs(TRACKS[i].url)
    a.playbackRate = currentSpeed
    if (autoplay !== false) a.play().catch(() => {})
    paint()
  }

  function step (d) {
    if (!TRACKS.length) return
    let n
    if (PL_STATE.shuffle) n = Math.floor(Math.random() * TRACKS.length)
    else n = (PL_STATE.i + d + TRACKS.length) % TRACKS.length
    load(n, true)
  }

  const speedBtn = q('.pl-speed')
  speedBtn.onclick = () => {
    if (currentSpeed === 1.0) currentSpeed = 1.5
    else if (currentSpeed === 1.5) currentSpeed = 2.0
    else currentSpeed = 1.0
    a.playbackRate = currentSpeed
    speedBtn.textContent = currentSpeed + 'x'
  }

  const list = q('.pl-list')
  TRACKS.forEach((t, k) => {
    const row = document.createElement('div')
    row.className = 'pl-row' + (k === PL_STATE.i ? ' on' : '')
    row.innerHTML = '<span class="pl-row-ic">' + (icon('music', 18) || '\ud83c\udfb5') + '</span><span class="pl-row-n"></span><span class="pl-row-d"></span>'
    row.querySelector('.pl-row-n').textContent = trackTitle(t)
    row.querySelector('.pl-row-d').textContent = t.duration ? fmtDur(t.duration) : fmtSize(t.size || 0)
    row.onclick = () => load(k, true)
    list.appendChild(row)
  })

  q('.pl-play').onclick = () => { if (a.paused) a.play().catch(() => {}); else a.pause() }
  q('.pl-next').onclick = () => step(1)
  q('.pl-prev').onclick = () => { if (a.currentTime > 3) { a.currentTime = 0 } else step(-1) }
  q('.pl-shuffle').onclick = () => { PL_STATE.shuffle = !PL_STATE.shuffle; paint() }
  q('.pl-repeat').onclick = () => { PL_STATE.repeat = !PL_STATE.repeat; paint() }
  q('.pl-dl').onclick = () => {
    const t = TRACKS[PL_STATE.i]; if (!t) return
    downloadMedia(t)
  }
  const close = () => { wrap.remove(); PL_STATE.ui = null }
  q('.pl-close').onclick = close
  wrap.onclick = e => { if (e.target === wrap) close() }

  a.onplay = a.onpause = paint
  a.onended = () => { if (PL_STATE.repeat) { a.currentTime = 0; a.play().catch(() => {}) } else step(1) }
  a.ontimeupdate = () => {
    if (!PL_STATE.ui) return
    q('.pl-cur').textContent = fmtDur(a.currentTime || 0)
    q('.pl-dur').textContent = fmtDur(a.duration || 0)
    if (a.duration) seek.value = String(Math.round((a.currentTime / a.duration) * 1000))
  }
  seek.oninput = () => { if (a.duration) a.currentTime = (Number(seek.value) / 1000) * a.duration }
  document.body.appendChild(wrap)
  if (PL_STATE.i !== idx || a.paused) load(idx, true)
  else paint()
}

function stripThumb (file) {
  return new Promise(function (resolve) {
    try {
      const url = URL.createObjectURL(file)
      const img = new Image()
      img.onload = function () {
        try {
          const big = Math.max(img.width, img.height) || 1
          const w = Math.max(2, Math.round(img.width * 32 / big))
          const h = Math.max(2, Math.round(img.height * 32 / big))
          const cv = document.createElement('canvas')
          cv.width = w; cv.height = h
          cv.getContext('2d').drawImage(img, 0, 0, w, h)
          URL.revokeObjectURL(url)
          resolve(cv.toDataURL('image/jpeg', 0.45))
        } catch (e) { resolve('') }
      }
      img.onerror = function () { URL.revokeObjectURL(url); resolve('') }
      img.src = url
    } catch (e) { resolve('') }
  })
}

/* ==================================================================
 * Service notices, administrator announcements and peek mode.
 *
 * Notices are composed by the server and stored as finished sentences,
 * so the ordinary i18n sweep cannot reach them: they live inside a
 * message bubble rather than in a label. Newer servers attach a
 * structured payload next to the text, which lets the sentence be
 * rebuilt in whichever language is active. Older rows are parsed back
 * out of their Persian text so history localises as well.
 * ================================================================== */

function noticeEnglish () {
  try {
    return !!(window.I18N && I18N.lang && I18N.lang() === 'en')
  } catch (e) {
    return false
  }
}

var NOTICE_HOW = {
  'ورود با رمز': 'password',
  'ورود با کد': 'one-time code',
  'ورود با بازیابی': 'recovery phrase',
  'ثبت‌نام': 'sign-up'
}

function noticeHow (how, en) {
  var key = (how || '').trim()
  if (!key) return ''
  if (!en) return key
  return NOTICE_HOW[key] || key
}

function noticeClock (ts) {
  var d = ts ? new Date(ts) : new Date()
  var two = function (n) { return n < 10 ? '0' + n : '' + n }
  return d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate()) +
    ' ' + two(d.getHours()) + ':' + two(d.getMinutes())
}

/* Reads a stored Persian notice back into its parts. */
function parseNotice (text) {
  if (!text || String(text).indexOf('ورود تازه به حساب') !== 0) return null
  var map = { 'دستگاه': 'device', 'روش': 'how', 'نشانی': 'ip', 'زمان': 'timeText' }
  var out = { kind: 'new_device' }
  var lines = String(text).split('\n')
  for (var i = 0; i < lines.length; i++) {
    var cut = lines[i].indexOf(':')
    if (cut < 1) continue
    var key = map[lines[i].slice(0, cut).trim()]
    if (key) out[key] = lines[i].slice(cut + 1).trim()
  }
  if (!out.device && !out.how && !out.ip && !out.timeText) return null
  return out
}

function cleanupNoticeText(nx) {
  if (!nx) return null
  const isCleanup = ['cleanup', 'purge_warning'].includes(nx.kind) || (nx.kind === 'announce' && ['پاک‌سازی پیام‌ها', 'Message cleanup', 'Cleanup warning'].includes(nx.title))
  if (!isCleanup) return null
  const body = String(nx.body || nx.text || '')
  const eng = /^Cleanup notice for messages from (\d{4}-\d{2}-\d{2}) through (\d{4}-\d{2}-\d{2})\. Please export anything you need before (.+)\.$/.exec(body)
  const fa = /^هشدار پاک‌سازی پیام‌ها از (\d{4}-\d{2}-\d{2}) تا (\d{4}-\d{2}-\d{2})\. لطفاً تا (.+)\.$/.exec(body)
  const short = /^پاک‌سازی پیام‌ها: (\d{4}-\d{2}-\d{2}) — (\d{4}-\d{2}-\d{2}) → (.+)$/.exec(body)
  const m = eng || fa || short
  const isoDay = v => { const d=new Date(v); return Number.isFinite(d.getTime()) ? d.toISOString().slice(0,10) : null }
  const a = nx.after ? isoDay(nx.after) : m && m[1]
  const b = nx.before ? isoDay(nx.before) : m && m[2]
  const deadline = nx.deadline || nx.runAt || (m && m[3])
  if (!a || !b || !deadline) return null // A custom administrator notice is not rewritten.
  const parsed = new Date(deadline), date = Number.isFinite(parsed.getTime()) ? parsed.toLocaleString(noticeEnglish() ? 'en-US' : 'fa-IR') : String(deadline).replace(/[۰-۹]/g,c=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(c))
  return noticeEnglish()
    ? 'Cleanup warning\nMessages from ' + a + ' through ' + b + '.\nExport anything you need before ' + date + '.\nThis deadline is advisory; an administrator must confirm deletion separately.'
    : 'هشدار پاک‌سازی\nپیام‌ها از ' + a + ' تا ' + b + '.\nتا ' + date + ' از موارد لازم پشتیبان بگیرید.\nاین مهلت فقط اطلاع‌رسانی است؛ حذف نیاز به تأیید جداگانهٔ مدیر دارد.'
}
window.cleanupNoticeText = cleanupNoticeText

function nxSentence (nx) {
  const cleanup = cleanupNoticeText(nx); if (cleanup) return cleanup
  if (!nx || nx.kind !== 'new_device') return null
  var en = noticeEnglish()
  var dash = '—'
  var device = nx.device || dash
  var how = noticeHow(nx.how, en) || dash
  var ip = nx.ip || dash
  var at = nx.timeText || noticeClock(nx.at)
  if (en) {
    return 'New sign-in to your account\n\n' +
      'Device: ' + device + '\n' +
      'Method: ' + how + '\n' +
      'Address: ' + ip + '\n' +
      'Time: ' + at + '\n\n' +
      'If this was you, ignore this message. Otherwise open Settings → Devices, ' +
      'end that session and change your password.'
  }
  return 'ورود تازه به حساب شما\n\n' +
    'دستگاه: ' + device + '\n' +
    'روش: ' + how + '\n' +
    'نشانی: ' + ip + '\n' +
    'زمان: ' + at + '\n\n' +
    'اگر خودتان بودید این پیام را نادیده بگیرید؛ در غیر این صورت از تنظیمات، بخش دستگاه‌ها، نشست را ببندید و رمز را عوض کنید.'
}

/* Rewrites one cached notice in place; cheap enough to call per render. */
function applyNoticeText (m) {
  if (!m || !m.notice) return m
  var lang = noticeEnglish() ? 'en' : 'fa'
  if (m.nxLang === lang) return m
  if (m.nxRaw === undefined) m.nxRaw = m.text
  var nx = m.nx || parseNotice(m.nxRaw)
  if (!nx) return m
  var s = nxSentence(nx)
  if (s) {
    m.text = s
    m.nxLang = lang
  }
  return m
}
window.applyNoticeText = applyNoticeText

function localizeNotices (chatId) {
  if (!chatId) return
  var list = (typeof msgsOf === 'function' && msgsOf(chatId)) || []
  for (var i = 0; i < list.length; i++) applyNoticeText(list[i])
}

window.addEventListener('lang-changed', function () {
  try {
    S.msgs.forEach(function (list) {
      for (var i = 0; i < list.length; i++) applyNoticeText(list[i])
    })
    S.chats.forEach(function (c) { if (c && c.last) applyNoticeText(c.last) })
    renderChatList()
    renderMessages(false)
  } catch (e) {}
})

/* ------------------------------------------------------------------ *
 * Administrator announcements.
 *
 * A global broadcast used to be posted into the public channel, where
 * it scrolled away among ordinary traffic. It now arrives as its own
 * realtime event, takes over the screen exactly once, and remains in
 * the service mailbox afterwards.
 * ------------------------------------------------------------------ */

var ANN_SEEN = 'announce-seen'

function announceSeenList () {
  try {
    return JSON.parse(localStorage.getItem(ANN_SEEN) || '[]') || []
  } catch (e) {
    return []
  }
}

function announceSeen (id) {
  return !!id && announceSeenList().indexOf(id) !== -1
}

function markAnnounceSeen (id) {
  if (!id) return
  var seen = announceSeenList()
  if (seen.indexOf(id) !== -1) return
  seen.push(id)
  try {
    localStorage.setItem(ANN_SEEN, JSON.stringify(seen.slice(-40)))
  } catch (e) {}
}

function showAnnounce (nx) {
  if (!nx) return
  var body = cleanupNoticeText(nx) || nx.body || nx.text || ''
  if (!body) return
  var id = nx.id || String(nx.at || '')
  if (announceSeen(id)) return
  markAnnounceSeen(id)

  var wrap = document.createElement('div')
  wrap.className = 'ann-wrap'
  var card = document.createElement('div')
  card.className = 'ann-card lg-surface'

  var badge = document.createElement('div')
  badge.className = 'ann-badge'
  var glyph = typeof icon === 'function' ? icon('megaphone', 30) : null
  if (glyph && glyph.nodeType) badge.appendChild(glyph)
  else if (glyph) badge.innerHTML = glyph
  card.appendChild(badge)

  var title = document.createElement('div')
  title.className = 'ann-title'
  title.textContent = nx.title === 'پاک‌سازی پیام‌ها' ? tr('پاک‌سازی پیام‌ها') : (nx.title || tr('اعلان همگانی'))
  card.appendChild(title)

  var text = document.createElement('div')
  text.className = 'ann-body'
  text.textContent = body
  card.appendChild(text)

  var ok = document.createElement('button')
  ok.type = 'button'
  ok.className = 'ann-ok'
  ok.textContent = tr('متوجه شدم')
  card.appendChild(ok)

  wrap.appendChild(card)
  document.body.appendChild(wrap)
  if (window.LiquidGlass && LiquidGlass.sync) LiquidGlass.sync()
  requestAnimationFrame(function () { wrap.classList.add('in') })
  try { navigator.vibrate && navigator.vibrate([12, 60, 12]) } catch (e) {}

  var onKey = function (e) { if (e.key === 'Escape') close() }
  var close = function () {
    wrap.classList.add('closing')
    setTimeout(function () {
      if (wrap.parentNode) wrap.parentNode.removeChild(wrap)
    }, 280)
    document.removeEventListener('keydown', onKey)
  }
  ok.addEventListener('click', close)
  wrap.addEventListener('click', function (e) { if (e.target === wrap) close() })
  document.addEventListener('keydown', onKey)
}
window.showAnnounce = showAnnounce

/* ------------------------------------------------------------------ *
 * Peek mode.
 *
 * Holding a conversation avatar opens a read-only preview. The read
 * endpoint is never called on this path, so the other side keeps
 * seeing an unread badge. Tapping the row still opens the chat.
 * ------------------------------------------------------------------ */

var peekTimer = null
var peekMoved = false
var peekArmed = false

function bindPeek (host, c) {
  if (!host || !c || host.dataset.peek === '1') return
  host.dataset.peek = '1'
  host.classList.add('peekable')

  var stop = function () {
    clearTimeout(peekTimer)
    host.classList.remove('peek-hold')
  }
  var start = function () {
    peekMoved = false
    clearTimeout(peekTimer)
    host.classList.add('peek-hold')
    peekTimer = setTimeout(function () {
      host.classList.remove('peek-hold')
      if (peekMoved) return
      /* Avatars are reused elsewhere; only list rows open a peek. */
      if (host.closest && !host.closest('.chat-item')) return
      peekArmed = true
      openPeek(c)
    }, 420)
  }

  host.addEventListener('touchstart', start, { passive: true })
  host.addEventListener('touchmove', function () { peekMoved = true; stop() }, { passive: true })
  host.addEventListener('touchend', stop)
  host.addEventListener('touchcancel', stop)
  host.addEventListener('mousedown', function (e) {
    if (e.button !== 0) return
    /* Without this the browser begins selecting the row, and the
       selection cancels the hold before it completes. */
    e.preventDefault()
    start()
  })
  host.addEventListener('mousemove', function (e) { if (e.buttons) { peekMoved = true; stop() } })
  host.addEventListener('dragstart', function (e) { e.preventDefault() })
  host.addEventListener('mouseup', stop)
  host.addEventListener('mouseleave', stop)
  /* Swallow the click that follows a completed hold. */
  host.addEventListener('click', function (e) {
    if (!peekArmed) return
    peekArmed = false
    e.preventDefault()
    e.stopPropagation()
  })
}
window.bindPeek = bindPeek

/* ------------------------------------------------------------------ *
 * Peek.
 *
 * Holding a row opens the conversation the way the chat screen draws it:
 * the same bubbles, the same grouping, the same tails, inside a sheet
 * that never marks anything read. Dragging past the top or the bottom
 * moves to the neighbouring conversation, so the whole list can be
 * skimmed without ever leaving the sheet.
 * ------------------------------------------------------------------ */

var peekOpen = null

function peekNeighbours (id) {
  var all = []
  try {
    all = (typeof sortedChats === 'function' ? sortedChats() : [])
      .filter(function (x) { return x && !x.archived })
  } catch (e) { all = [] }
  var at = -1
  for (var k = 0; k < all.length; k++) { if (all[k].id === id) { at = k; break } }
  return {
    list: all,
    at: at,
    prev: at > 0 ? all[at - 1] : null,
    next: at >= 0 && at < all.length - 1 ? all[at + 1] : null
  }
}

/* Cache first, network second, and never through the read endpoint. */
async function peekMessages (c) {
  var list = (typeof msgsOf === 'function' && msgsOf(c.id)) || []
  if (list.length) return list
  try {
    var res = await api('messages?chatId=' + encodeURIComponent(c.id) + '&limit=60')
    return (res && res.messages) || []
  } catch (e) {
    return []
  }
}

function peekLabel (c) {
  try { if (typeof chatTitle === 'function') return chatTitle(c) } catch (e) {}
  return (c && c.title) || ''
}

async function openPeek (c) {
  /* A secret chat is bound to one device and is not previewable. */
  if (c && c.secret) { toast('در گفتگوی محرمانه نگاه بدون سین غیرفعال است'); return }
  if (peekOpen) { try { peekOpen.close() } catch (e) {} }

  var wrap = document.createElement('div')
  wrap.className = 'peek-wrap'
  var card = document.createElement('div')
  card.className = 'peek-card lg-surface'

  var grip = document.createElement('div')
  grip.className = 'peek-grip'
  card.appendChild(grip)

  /* The header mirrors the chat header, so the sheet reads as that screen. */
  var head = document.createElement('div')
  head.className = 'peek-head'
  var headAva = document.createElement('div')
  headAva.className = 'peek-head-ava'
  var headText = document.createElement('div')
  headText.className = 'peek-head-text'
  var name = document.createElement('div')
  name.className = 'peek-name'
  var sub = document.createElement('div')
  sub.className = 'peek-sub'
  headText.appendChild(name)
  headText.appendChild(sub)
  head.appendChild(headAva)
  head.appendChild(headText)
  var seal = document.createElement('div')
  seal.className = 'peek-seal'
  seal.textContent = tr('خوانده‌نشده می‌ماند')
  head.appendChild(seal)
  card.appendChild(head)

  /* Above and below the conversation sit its neighbours, as pull targets. */
  var scroll = document.createElement('div')
  scroll.className = 'peek-scroll'
  var edgeUp = document.createElement('div')
  edgeUp.className = 'peek-edge up'
  var edgeDown = document.createElement('div')
  edgeDown.className = 'peek-edge down'
  var stream = document.createElement('div')
  stream.className = 'peek-stream'
  scroll.appendChild(edgeUp)
  scroll.appendChild(stream)
  scroll.appendChild(edgeDown)
  card.appendChild(scroll)

  var foot = document.createElement('div')
  foot.className = 'peek-foot'
  var closeBtn = document.createElement('button')
  closeBtn.type = 'button'
  closeBtn.className = 'peek-btn'
  closeBtn.textContent = tr('بستن')
  var openBtn = document.createElement('button')
  openBtn.type = 'button'
  openBtn.className = 'peek-btn primary'
  openBtn.textContent = tr('باز کردن گفتگو')
  foot.appendChild(closeBtn)
  foot.appendChild(openBtn)
  card.appendChild(foot)

  wrap.appendChild(card)
  document.body.appendChild(wrap)
  if (window.LiquidGlass && LiquidGlass.sync) LiquidGlass.sync()
  requestAnimationFrame(function () { wrap.classList.add('in') })
  try { navigator.vibrate && navigator.vibrate(14) } catch (e) {}

  var current = c
  var busy = false

  var onKey = function (e) {
    if (e.key === 'Escape') { close(); return }
    if (e.key === 'ArrowDown') { e.preventDefault(); hop(1) }
    if (e.key === 'ArrowUp') { e.preventDefault(); hop(-1) }
  }

  function close () {
    peekOpen = null
    wrap.classList.add('closing')
    setTimeout(function () {
      if (wrap.parentNode) wrap.parentNode.removeChild(wrap)
    }, 260)
    document.removeEventListener('keydown', onKey)
  }
  peekOpen = { close: close }

  closeBtn.addEventListener('click', close)
  wrap.addEventListener('click', function (e) { if (e.target === wrap) close() })
  document.addEventListener('keydown', onKey)
  openBtn.addEventListener('click', function () {
    close()
    if (typeof openChat === 'function') openChat(current.id)
  })

  async function paint (chat, dir) {
    current = chat
    busy = true

    name.textContent = peekLabel(chat)
    headAva.textContent = ''
    if (typeof chatAvatar === 'function') {
      try { headAva.appendChild(chatAvatar(chat)) } catch (e) {}
    }

    var n = peekNeighbours(chat.id)
    sub.textContent = n.at >= 0 ? (n.at + 1) + ' / ' + n.list.length : ''
    edgeUp.textContent = n.prev ? tr('بالاتر') + ' \u00b7 ' + peekLabel(n.prev) : tr('ابتدای فهرست')
    edgeDown.textContent = n.next ? tr('پایین‌تر') + ' \u00b7 ' + peekLabel(n.next) : tr('انتهای فهرست')
    edgeUp.classList.toggle('dead', !n.prev)
    edgeDown.classList.toggle('dead', !n.next)

    stream.textContent = ''
    stream.classList.remove('slide-up', 'slide-down')
    if (dir) stream.classList.add(dir > 0 ? 'slide-up' : 'slide-down')

    var wait = document.createElement('div')
    wait.className = 'peek-empty'
    wait.textContent = tr('در حال بارگذاری…')
    stream.appendChild(wait)

    var list = await peekMessages(chat)
    if (current !== chat) return

    stream.textContent = ''
    var live = list.filter(function (m) { return m && !m.deleted })
    if (!live.length) {
      var empty = document.createElement('div')
      empty.className = 'peek-empty'
      empty.textContent = tr('پیامی برای نمایش نیست')
      stream.appendChild(empty)
      busy = false
      return
    }

    /* renderMsg is what the chat screen itself uses, so these are the real
       bubbles rather than a second, plainer imitation of them. */
    var slice = live.slice(-60)
    for (var k = 0; k < slice.length; k++) {
      var m = slice[k]
      try { m = applyNoticeText(m) } catch (e) {}
      var before = slice[k - 1]
      var after = slice[k + 1]
      var grp = {
        first: !before || before.authorId !== m.authorId,
        last: !after || after.authorId !== m.authorId
      }
      var node = null
      try { node = renderMsg(m, chat, grp) } catch (e) { node = null }
      if (!node) {
        node = document.createElement('div')
        node.className = 'msg ' + (m.out ? 'out' : 'in')
        var b = document.createElement('div')
        b.className = 'bubble'
        b.textContent = typeof previewOf === 'function' ? previewOf(m) : (m.text || '')
        node.appendChild(b)
      }
      stream.appendChild(node)
    }

    stream.scrollTop = stream.scrollHeight
    busy = false
  }

  function hop (dir) {
    if (busy) return
    var n = peekNeighbours(current.id)
    var target = dir > 0 ? n.next : n.prev
    if (!target) {
      card.classList.remove('bump')
      void card.offsetWidth
      card.classList.add('bump')
      return
    }
    try { navigator.vibrate && navigator.vibrate(8) } catch (e) {}
    paint(target, dir)
  }

  /* Overscrolling at either end steps to the neighbour. A small budget has
     to be spent first, so reaching the top of a short conversation does not
     jump away the moment it is reached. */
  var budget = 0
  var settle = null
  stream.addEventListener('wheel', function (e) {
    var top = stream.scrollTop <= 0
    var bottom = stream.scrollTop + stream.clientHeight >= stream.scrollHeight - 1
    if ((e.deltaY < 0 && top) || (e.deltaY > 0 && bottom)) {
      budget += e.deltaY
      clearTimeout(settle)
      settle = setTimeout(function () { budget = 0 }, 260)
      if (Math.abs(budget) > 140) {
        budget = 0
        hop(e.deltaY > 0 ? 1 : -1)
      }
    } else {
      budget = 0
    }
  }, { passive: true })

  edgeUp.addEventListener('click', function () { hop(-1) })
  edgeDown.addEventListener('click', function () { hop(1) })

  /* Touch: a drag beyond the end of the conversation does the same thing. */
  var y0 = 0
  var pulling = 0
  stream.addEventListener('touchstart', function (e) {
    y0 = e.touches[0].clientY
    pulling = 0
  }, { passive: true })
  stream.addEventListener('touchmove', function (e) {
    var dy = e.touches[0].clientY - y0
    var top = stream.scrollTop <= 0
    var bottom = stream.scrollTop + stream.clientHeight >= stream.scrollHeight - 1
    if ((dy > 0 && top) || (dy < 0 && bottom)) {
      pulling = dy
      stream.style.transform = 'translateY(' + Math.max(-42, Math.min(42, dy / 3)) + 'px)'
    }
  }, { passive: true })
  stream.addEventListener('touchend', function () {
    stream.style.transform = ''
    if (pulling > 90) hop(-1)
    else if (pulling < -90) hop(1)
    pulling = 0
  })

  paint(c, 0)
}
window.openPeek = openPeek

/* ------------------------------------------------------------------ *
 * Hooks.
 *
 * Wrapping the existing renderers keeps all of the above additive:
 * no earlier code needs to know these behaviours exist.
 * ------------------------------------------------------------------ */

try {
  var _renderMessages = renderMessages
  renderMessages = function (forceBottom) {
    try { localizeNotices(S.active) } catch (e) {}
    return _renderMessages.apply(this, arguments)
  }
} catch (e) {}

try {
  var _handleEvent = handleEvent
  handleEvent = function (t, d) {
    if (t === 'announce') {
      showAnnounce(d)
      return
    }
    return _handleEvent.apply(this, arguments)
  }
} catch (e) {}

try {
  var _chatAvatar = chatAvatar
  chatAvatar = function (c, cls) {
    var el = _chatAvatar.apply(this, arguments)
    try { bindPeek(el, c) } catch (e) {}
    return el
  }
} catch (e) {}

/* ==================================================================
 * Call history, live-call presence, secret-chat hardening and
 * one-time media.
 *
 * Everything here is additive: existing renderers are wrapped rather
 * than rewritten, so nothing earlier in the file needs to know these
 * behaviours exist.
 * ================================================================== */

/* ---------------------------------------------------------------- *
 * Call history
 * ---------------------------------------------------------------- */

function callDurationText (sec) {
  var s = Math.max(0, Number(sec) || 0)
  if (!s) return ''
  var m = Math.floor(s / 60)
  var r = s % 60
  var two = function (n) { return n < 10 ? '0' + n : '' + n }
  if (m >= 60) return Math.floor(m / 60) + ':' + two(m % 60) + ':' + two(r)
  return m + ':' + two(r)
}

function callStatusLabel (c) {
  if (!c) return ''
  if (c.status === 'missed') return tr('بی‌پاسخ', 'Missed')
  if (c.status === 'declined') return tr('رد شده', 'Declined')
  return c.outgoing ? tr('خروجی', 'Outgoing') : tr('ورودی', 'Incoming')
}

function callWhenText (ts) {
  if (!ts) return ''
  var d = new Date(ts)
  var now = new Date()
  var two = function (n) { return n < 10 ? '0' + n : '' + n }
  var clock = two(d.getHours()) + ':' + two(d.getMinutes())
  if (d.toDateString() === now.toDateString()) return clock
  return d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate()) + ' ' + clock
}

/**
 * Opens the call history.
 *
 * The server keeps one row per finished call, for one-to-one and group
 * calls alike, so this is a plain read: no state is reconstructed on
 * the client and the same list appears on every device.
 */
async function openCallLog () {
  var wrap = document.createElement('div')
  wrap.className = 'cl-wrap'
  var card = document.createElement('div')
  card.className = 'cl-card lg-surface'

  var head = document.createElement('div')
  head.className = 'cl-head'
  var title = document.createElement('div')
  title.className = 'cl-title'
  title.textContent = tr('تماس‌ها', 'Calls')
  var clear = document.createElement('button')
  clear.type = 'button'
  clear.className = 'cl-clear'
  clear.textContent = tr('پاک کردن تاریخچه', 'Clear history')
  var close = document.createElement('button')
  close.type = 'button'
  close.className = 'cl-x icon-btn'
  close.innerHTML = typeof icon === 'function' ? icon('close', 18) : ''
  head.appendChild(title)
  head.appendChild(clear)
  head.appendChild(close)
  card.appendChild(head)

  var body = document.createElement('div')
  body.className = 'cl-body'
  var loading = document.createElement('div')
  loading.className = 'cl-empty'
  loading.textContent = tr('در حال بارگذاری…', 'Loading…')
  body.appendChild(loading)
  card.appendChild(body)

  wrap.appendChild(card)
  document.body.appendChild(wrap)
  if (window.LiquidGlass && LiquidGlass.sync) LiquidGlass.sync()
  requestAnimationFrame(function () { wrap.classList.add('in') })

  var onKey = function (e) { if (e.key === 'Escape') shut() }
  var shut = function () {
    wrap.classList.add('closing')
    setTimeout(function () { if (wrap.parentNode) wrap.parentNode.removeChild(wrap) }, 240)
    document.removeEventListener('keydown', onKey)
  }
  close.addEventListener('click', shut)
  wrap.addEventListener('click', function (e) { if (e.target === wrap) shut() })
  document.addEventListener('keydown', onKey)

  var paint = function (list) {
    body.innerHTML = ''
    if (!list.length) {
      var empty = document.createElement('div')
      empty.className = 'cl-empty'
      empty.textContent = tr('هنوز تماسی نداشته‌اید', 'No calls yet')
      body.appendChild(empty)
      return
    }
    for (var i = 0; i < list.length; i++) {
      var c = list[i]
      var row = document.createElement('div')
      row.className = 'cl-row' + (c.status === 'missed' ? ' missed' : '')
      row.style.animationDelay = Math.min(i, 14) * 16 + 'ms'

      var mark = document.createElement('div')
      mark.className = 'cl-mark ' + (c.outgoing ? 'out' : 'in')
      mark.innerHTML = typeof icon === 'function'
        ? icon(c.kind === 'group' ? 'users' : (c.video ? 'video' : 'phone'), 18)
        : ''
      row.appendChild(mark)

      var info = document.createElement('div')
      info.className = 'cl-info'
      var name = document.createElement('div')
      name.className = 'cl-name'
      name.textContent = c.title || tr('تماس گروهی', 'Group call')
      var meta = document.createElement('div')
      meta.className = 'cl-meta'
      var bits = [callStatusLabel(c)]
      bits.push(c.video ? tr('تصویری', 'Video') : tr('صوتی', 'Voice'))
      if (c.kind === 'group' && c.participants) bits.push(c.participants + ' ' + tr('نفر', 'participants'))
      var dur = callDurationText(c.duration)
      if (dur) bits.push(dur)
      meta.textContent = bits.filter(Boolean).join(' · ')
      info.appendChild(name)
      info.appendChild(meta)
      row.appendChild(info)

      var when = document.createElement('div')
      when.className = 'cl-time'
      when.textContent = callWhenText(c.at)
      row.appendChild(when)

      ;(function (chatId) {
        row.addEventListener('click', function () {
          if (!chatId) return
          shut()
          if (typeof openChat === 'function') openChat(chatId)
        })
      })(c.chatId)

      body.appendChild(row)
    }
  }

  clear.addEventListener('click', function () {
    api('calls/clear', {}).then(function () { paint([]) }, function () {})
  })

  try {
    var res = await api('calls?limit=60')
    paint((res && res.calls) || [])
    if (window.Web14024) Web14024.markCallsSeen((res && res.calls) || [])
  } catch (e) {
    paint([])
  }
}
window.openCallLog = openCallLog

/* ---------------------------------------------------------------- *
 * Secret-chat hardening
 *
 * Security in a secret chat is layered rather than relying on any
 * single measure: the text cannot be selected, copied, dragged or
 * context-clicked, media carries no download affordance, and the
 * server destroys one-time items outright. A browser cannot block an
 * operating-system screenshot, so the honest guarantee here is "no
 * copy path inside the app"; the Android build additionally sets
 * FLAG_SECURE, which the compositor enforces.
 * ---------------------------------------------------------------- */

function secretActive () {
  try {
    var c = S.chats.get(S.active)
    return !!(c && c.secret)
  } catch (e) {
    return false
  }
}

function swallow (e) {
  e.preventDefault()
  e.stopPropagation()
  return false
}

function guardSecretChat () {
  var pane = document.querySelector('.chat-pane') || document.getElementById('chat')
  if (!pane) return
  var on = secretActive()
  pane.classList.toggle('secret-guard', on)
  if (pane.dataset.guard === '1') return
  pane.dataset.guard = '1'

  var block = function (e) {
    if (!secretActive()) return
    /* The composer must stay usable: only rendered history is locked. */
    var t = e.target
    if (t && t.closest && t.closest('.composer')) return
    swallow(e)
  }
  pane.addEventListener('copy', block)
  pane.addEventListener('cut', block)
  pane.addEventListener('contextmenu', block)
  pane.addEventListener('dragstart', block)
  pane.addEventListener('selectstart', function (e) {
    if (!secretActive()) return
    var t = e.target
    if (t && t.closest && t.closest('.composer')) return
    swallow(e)
  })
}

/* Strips every download affordance from media inside a secret chat. */
function stripSecretDownloads () {
  if (!secretActive()) return
  var pane = document.querySelector('.chat-pane') || document.getElementById('chat')
  if (!pane) return
  var links = pane.querySelectorAll('a[download], a[href^="/uploads/"], .msg-file-save, .media-save, .dl-btn')
  for (var i = 0; i < links.length; i++) {
    var el = links[i]
    if (el.tagName === 'A') {
      el.removeAttribute('download')
      el.removeAttribute('href')
      el.removeAttribute('target')
    }
    el.classList.add('secret-nodl')
  }
  var imgs = pane.querySelectorAll('.messages img, .messages video')
  for (var j = 0; j < imgs.length; j++) {
    imgs[j].setAttribute('draggable', 'false')
    if (imgs[j].tagName === 'VIDEO') imgs[j].setAttribute('controlslist', 'nodownload')
  }
}

/* ---------------------------------------------------------------- *
 * One-time media
 *
 * A one-time photo is sent with a flag rather than a timer: the
 * recipient opens it once, the client reports that, and the server
 * deletes both the row and the stored file. Nothing is left to expire
 * later, so nothing survives a backup taken afterwards.
 * ---------------------------------------------------------------- */

var onceArmed = false

function onceIsArmed () {
  return !!onceArmed
}
window.onceIsArmed = onceIsArmed

var onceTtl = 0

/**
 * Arms the next photo or video to burn. The second argument is how many
 * seconds the receiver may look at it; zero means the picture closes as soon
 * as it is opened.
 */
function setOnceArmed (on, seconds) {
  onceArmed = !!on
  onceTtl = onceArmed ? Math.max(0, Number(seconds || 0)) : 0
  var btn = document.getElementById('once-btn')
  if (btn) btn.classList.toggle('armed', onceArmed)
  if (!onceArmed || typeof toast !== 'function') return
  toast(onceTtl
    ? tr('پس از') + ' ' + numLabel(onceTtl) + ' ' + tr('ثانیه پاک می‌شود')
    : tr('پس از دیدن پاک می‌شود'))
}
window.onceTtlOf = function () { return onceTtl }

/**
 * Digits follow the interface language. The timed-photo menu used to force
 * Persian numerals through faDigits() even when the interface was English,
 * so an English speaker was offered "۳ seconds".
 */
function numLabel (v) {
  var en = false
  try { en = !!(window.I18N && typeof I18N.lang === 'function' && I18N.lang() === 'en') } catch (e) { en = false }
  return en ? String(v) : faDigits(v)
}
window.numLabel = numLabel

/** Duration choices, offered where the picture itself is chosen. */
function timedPhotoMenu () {
  var isEn = window.I18N && typeof I18N.lang === 'function' && I18N.lang() === 'en'
  var btn = document.getElementById('attach-btn')
  var r = btn ? btn.getBoundingClientRect() : { left: 20, top: window.innerHeight - 120 }
  var pick = function (sec) {
    return function () {
      setOnceArmed(true, sec)
      pickFile('image/*,video/*')
    }
  }
  var secs = function (n) {
    return isEn ? (n + ' seconds') : (numLabel(n) + ' ' + tr('ثانیه', 'seconds'))
  }
  showMenu(r.left, r.top, [
    { icon: 'eye', label: tr('نمایش یک‌بار، بدون تایمر', 'View once, no timer'), fn: pick(0) },
    { icon: 'clock', label: secs(3), fn: pick(3) },
    { icon: 'clock', label: secs(5), fn: pick(5) },
    { icon: 'clock', label: secs(10), fn: pick(10) },
    { icon: 'clock', label: secs(30), fn: pick(30) },
    { icon: 'clock', label: secs(60), fn: pick(60) },
    { icon: 'edit', label: tr('مدت دلخواه…', 'Custom duration…'), fn: function () {
      /* The server refuses anything longer than a minute, so asking for
         more here would only produce a timer that silently disagreed
         with the one the recipient sees. */
      var msg = isEn ? 'How many seconds should it be displayed? (1–60)' : (tr('چند ثانیه نمایش داده شود؟') + ' (' + numLabel(1) + '–' + numLabel(60) + ')')
      var v = prompt(msg, '3')
      if (v === null) return
      var n = Math.max(0, Math.min(60, parseInt(String(v).replace(/[۰-۹]/g, function (d) {
        return String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))
      }), 10) || 0))
      setOnceArmed(true, n)
      pickFile('image/*,video/*')
    } }
  ], { above: true })
}
window.timedPhotoMenu = timedPhotoMenu
window.setOnceArmed = setOnceArmed

/**
 * The timer used to sit as a padlock next to the paperclip, which was a poor
 * home for it: the choice belongs with the picture being sent. The control is
 * now part of the attachment menu, and any leftover button is removed.
 */
function installOnceButton () {
  var b = document.getElementById('once-btn')
  if (b && b.parentNode) b.parentNode.removeChild(b)
}

function burnOnce (chatId, seq) {
  return api('messages/burn', { chatId: chatId, seq: seq })
}
window.burnOnce = burnOnce

/** Timer expiry removes the message, preview and cached copy, not a tombstone. */
function markBurned (chatId, seq) {
  try {
    const list = msgsOf(chatId) || []
    const doomed = list.filter(m => Number(m.seq) === Number(seq))
    if (S.active === chatId && window.Web14024) Web14024.dust([seq])
    for (const m of doomed) if (m.media && m.media.url && window.VAULT && VAULT.dropFile) VAULT.dropFile(m.media.url)
    S.msgs.set(chatId, list.filter(m => Number(m.seq) !== Number(seq)))
    const c = S.chats.get(chatId)
    if (c) {
      c.pinned = (c.pinned || []).filter(n => Number(n) !== Number(seq))
      if (Number(c.pinnedSeq) === Number(seq)) c.pinnedSeq = 0
      if (c.last && Number(c.last.seq) === Number(seq)) c.last = msgsOf(chatId).filter(m => !m.deleted && !m.burned).slice(-1)[0] || null
    }
    if (S.active === chatId) {
      if (S.replyTo === seq || S.editSeq === seq) hideReplyBar()
      renderMessages(false); updatePinBar()
    }
    vaultSaveMsgs(chatId)
    if (window.VAULT) VAULT.saveChats([...S.chats.values()])
    renderChatList()
  } catch (e) {}
}

/* ---------------------------------------------------------------- *
 * Hooks
 * ---------------------------------------------------------------- */

try {
  var _rm2 = renderMessages
  renderMessages = function (forceBottom) {
    var out = _rm2.apply(this, arguments)
    try {
      guardSecretChat()
      stripSecretDownloads()
      installOnceButton()
    } catch (e) {}
    return out
  }
} catch (e) {}

try {
  var _he2 = handleEvent
  handleEvent = function (t, d) {
    if (t === 'msg.burned' && d) {
      markBurned(d.chatId, d.seq)
      return
    }
    if(t==='msg.removed') {
      const gone=new Set((d.seqs||[d.seq]).map(Number));const cid=d.chatId
      const rows=S.msgs.get(cid)||[]
      for(const m of rows)if(gone.has(Number(m.seq))){if(m.media&&m.media.url&&window.VAULT&&VAULT.dropFile)VAULT.dropFile(m.media.url);if(window.E2ECHAT&&E2ECHAT.forgetMessage)E2ECHAT.forgetMessage(m.text)}
      S.msgs.set(cid,rows.filter(m=>!gone.has(Number(m.seq))))
      vaultSaveMsgs(cid);if(S.active===cid)renderMessages();renderChatList();return
    }
    if (t === 'call.logged') { if (window.Web14024) Web14024.refreshCalls(); return }
    return _he2.apply(this, arguments)
  }
} catch (e) {}

/* The call history lives next to the other drawer destinations. */
try {
  var _bd2 = buildDrawer
  buildDrawer = function () {
    var out = _bd2.apply(this, arguments)
    try {
      var d = document.getElementById('drawer')
      if (!d || d.querySelector('.call-log-item')) return out
      var item = drawerItem('phone', tr('تماس‌ها', 'Calls'), function () {
        if (typeof closeDrawer === 'function') closeDrawer()
        openCallLog()
      })
      item.classList.add('call-log-item')
      if (window.Web14024) Web14024.paintCallBadge(item)
      var foot = d.querySelector('.drawer-footer')
      if (foot) d.insertBefore(item, foot)
      else d.appendChild(item)
    } catch (e) {}
    return out
  }
} catch (e) {}

/* While the strip is on screen the room is re-read so the head count stays
   truthful; the timer does nothing at all once the call is over. */
setInterval(function () {
  try {
    if (!document.getElementById('gc-bar')) return
    if (window.CALLG && CALLG.refresh && S && S.active) CALLG.refresh(S.active)
  } catch (e) {}
}, 5000)

;(() => {
  const previous=window.msgKeyExtra
  window.msgKeyExtra=function(m){return (previous?previous(m):'')+'|burn:'+!!(m&&m.burned)}
})()

/* Folders bar smooth auto-collapse on scroll down, expand on scroll up */
;(function () {
  let lastScrollY = 0
  let downDelta = 0
  let upDelta = 0
  function bindFolderScroll () {
    const list = document.getElementById('chat-list')
    const bar = document.getElementById('folders')
    if (!list || !bar || list.__fscroll) return
    list.__fscroll = true
    list.addEventListener('scroll', function () {
      const curY = list.scrollTop
      const maxScroll = list.scrollHeight - list.clientHeight
      if (curY <= 25) {
        bar.classList.remove('folders-hidden')
        downDelta = 0
        upDelta = 0
        lastScrollY = curY
        return
      }
      if (maxScroll > 0 && curY >= maxScroll - 25) {
        lastScrollY = curY
        return
      }
      const diff = curY - lastScrollY
      if (diff > 2) {
        downDelta += diff
        upDelta = 0
        if (downDelta > 40 && curY > 60) {
          bar.classList.add('folders-hidden')
        }
      } else if (diff < -2) {
        upDelta += Math.abs(diff)
        downDelta = 0
        if (upDelta > 45) {
          bar.classList.remove('folders-hidden')
        }
      }
      lastScrollY = curY
    }, { passive: true })
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bindFolderScroll)
  else bindFolderScroll()
  window.addEventListener('mrx-app-ready', bindFolderScroll)
})()
