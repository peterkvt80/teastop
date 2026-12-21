import type { TeletextProject, TeletextRow } from '../types/teletext';
import {
  bannerBarRow,
  bitmapToSixelMasks,
  blankRow,
  buildFastextRow,
  compileTeletextRow,
  mosaicDividerRow,
  padRowsTo,
  textRow,
  ttx,
} from '../utils/gridHelpers';

export const STORAGE_KEY = 'teastop_teletext_projects_v1';

export const DEFAULT_PROJECTS: TeletextProject[] = [
  {
    page: '101',
    slug: 'bridger',
    title: 'BRIDGER',
    shortDesc: 'Service Browser',
    category: 'TOOL',
    year: '2025',
    url: 'https://www.xenoxxx.com/bridger/#sources',
    isCore: true,
    summary: [
      'Bridger browses live & archived',
      'Teletext services. Switch channels',
      'or jump directly by 3-digit code.',
    ],
    highlights: [
      'Supports .tti & live VBIT streams',
      'Fastext & subpage carousel viewer',
      'Keyboard 0-9 remote page tuning',
      'Channel directory with instant swap',
    ],
  },
  {
    page: '102',
    slug: 'muttlee',
    title: 'MUTTLEE',
    shortDesc: 'Multi-User Editor',
    category: 'TOOL',
    year: '2025',
    url: 'https://www.xenoxxx.com/muttlee/?service=teefax',
    isCore: true,
    summary: [
      'Muttlee is a collaborative Mode 7',
      'Teletext page editor for drawing',
      'sixel mosaics & copy live.',
    ],
    highlights: [
      'Shared 40x24 canvas with live sync',
      'Full Level 1 control code palette',
      'Separated & contiguous sixel modes',
      'Exports clean .tti & edit.tf URLs',
    ],
  },
  {
    page: '103',
    slug: 'quant',
    title: 'QUANT',
    shortDesc: 'Colour Quantiser',
    category: 'TOOL',
    year: '2025',
    url: 'https://www.xenoxxx.com/quant/',
    isCore: true,
    summary: [
      'Quant quantises raster artwork',
      'into 2x3 Teletext sixel cells',
      '(80x72) respecting colour clash.',
    ],
    highlights: [
      '8-colour Level 1 palette dithering',
      'Attribute-clash aware sixel solver',
      'Separated mosaic & black-bg modes',
      'Direct export to .tti page files',
    ],
  },
  {
    page: '310',
    slug: 'teefax',
    title: 'TEEFAX',
    shortDesc: 'Live Teletext Feed',
    category: 'FEED',
    year: '2024',
    url: 'https://github.com/peterkvt80/teefax',
    summary: [
      'Community Teletext service carrying',
      'news, weather & Teletext art via',
      'VBIT2 and web viewers.',
    ],
    highlights: [
      'Daily automated news & weather',
      'Magazine P100-P800 structure',
      'Open-source .tti page repository',
    ],
  },
  {
    page: '311',
    slug: 'vbit2',
    title: 'VBIT2',
    shortDesc: 'Pi VBI Inserter',
    category: 'SPEC',
    year: '2024',
    url: 'https://github.com/peterkvt80/vbit2',
    summary: [
      'Raspberry Pi Teletext generator',
      'outputting real VBI packets over',
      'composite video for CRT TVs.',
    ],
    highlights: [
      'Generates Level 1/1.5 packet streams',
      'Reads standard .tti carousel folders',
      'Outputs PAL composite VBI lines',
    ],
  },
  {
    page: '312',
    slug: 'edit-tf',
    title: 'EDIT.TF',
    shortDesc: 'Web Mode 7 Editor',
    category: 'ART',
    year: '2024',
    url: 'https://edit.tf',
    summary: [
      'Browser Teletext editor encoding',
      'the 40x24 screen into a compact',
      'shareable URL hash.',
    ],
    highlights: [
      'Zero-install browser editor',
      'Hash-encoded 40x24 page storage',
      'Compatible with .tti workflows',
    ],
  },
];

export const SLUG_TO_PAGE: Record<string, string> = {
  bridger: '101',
  muttlee: '102',
  quant: '103',
  img2ttx: '103',
  converter: '103',
  howto: '201',
  editors: '202',
  community: '203',
  directory: '300',
  add: '301',
};

export interface GuideSubpage {
  rows: TeletextRow[]; // 22 middle rows (rows 1..22)
}

export interface GuidePageDef {
  page: string;
  title: string;
  fastext: Parameters<typeof buildFastextRow>[0];
  subpages: GuideSubpage[];
}

const SIXEL_DEMO_CONTIG = bitmapToSixelMasks(
  '######..##.##..###',
  '##..##..##.##..#.#',
  '######..####...###'
);

export const GUIDE_PAGES: Record<string, GuidePageDef> = {
  '201': {
    page: '201',
    title: 'HOW-TO GUIDE',
    fastext: [
      { label: 'P100Idx', fg: 'white', bg: 'red', action: { type: 'page', page: '100' } },
      { label: 'Editors', fg: 'blue', bg: 'green', action: { type: 'page', page: '202' } },
      { label: 'Next', fg: 'blue', bg: 'yellow', action: { type: 'subpage', delta: 1 } },
      { label: 'Dir300', fg: 'blue', bg: 'cyan', action: { type: 'page', page: '300' } },
    ],
    subpages: [
      {
        rows: padRowsTo(
          [
            blankRow(),
            bannerBarRow('201 HOW-TO: SAA5050 SIXEL GRID', 'yellow', 'blue'),
            blankRow(),
            textRow('LEVEL 1 TELETEXT RESTRICTIONS:', 'cyan'),
            textRow('* 40 COLS X 24 ROWS FIXED GRID', 'white'),
            textRow('* 6X10 SLOT: 2X3 SIXELS (3,4,3)', 'white'),
            textRow('* COLOUR CHANGES TAKE 1 SPACE', 'white'),
            textRow('* 7 FG COLOURS (NO BLACK TEXT)', 'white'),
            blankRow(),
            textRow('SIXEL MODES (CONTIGUOUS / SEPARATED):', 'green'),
            compileTeletextRow([
              ttx.mosaic('blue'),
              ttx.newBg(),
              ttx.mosaic('yellow'),
              ttx.sixels(SIXEL_DEMO_CONTIG),
              ttx.text(' '),
              ttx.blackBg(),
              ttx.text(' '),
              ttx.mosaic('cyan'),
              ttx.separated(true),
              ttx.sixels(SIXEL_DEMO_CONTIG),
            ]),
            textRow('  CONTIGUOUS     SEPARATED', 'cyan'),
            blankRow(),
            mosaicDividerRow('cyan', true),
            blankRow(),
            textRow('NAVIGATION ON TEASTOP:', 'green'),
            textRow('- TYPE ANY 3 DIGITS (E.G. 101)', 'white'),
            textRow('- CLICK ANY ROW OR FASTEXT LINK', 'white'),
            textRow('- LEFT/RIGHT KEYS FLIP SUBPAGES', 'white'),
            blankRow(),
            textRow('PRESS RIGHT ARROW OR YELLOW FOR 2/3', 'yellow'),
          ],
          22
        ),
      },
      {
        rows: padRowsTo(
          [
            blankRow(),
            bannerBarRow('201 HOW-TO: VIEWING SERVICES', 'yellow', 'blue'),
            blankRow(),
            textRow('WAYS TO WATCH TELETEXT TODAY:', 'cyan'),
            blankRow(),
            textRow('1. WEB BROWSERS (BRIDGER P101)', 'green'),
            textRow('   Browse live carousels directly', 'white'),
            textRow('   in any modern browser.', 'white'),
            blankRow(),
            textRow('2. RASPBERRY PI + VBIT2 (P311)', 'green'),
            textRow('   Inserts real VBI Teletext onto', 'white'),
            textRow('   PAL composite for CRT TVs.', 'white'),
            blankRow(),
            textRow('3. DESKTOP DECODERS', 'green'),
            textRow('   View .tti and packet streams', 'white'),
            textRow('   locally from page folders.', 'white'),
            blankRow(),
            textRow('PRESS RIGHT ARROW OR YELLOW FOR 3/3', 'yellow'),
          ],
          22
        ),
      },
      {
        rows: padRowsTo(
          [
            blankRow(),
            bannerBarRow('201 HOW-TO: CREATING PAGES', 'yellow', 'blue'),
            blankRow(),
            textRow('BUILD YOUR OWN 40X24 PAGES:', 'cyan'),
            blankRow(),
            textRow('* MUTTLEE (P102): Collaborative', 'green'),
            textRow('  multi-user editor in real time.', 'white'),
            blankRow(),
            textRow('* QUANT (P103): Quantise PNG/JPG', 'green'),
            textRow('  images into 2x3 sixel blocks.', 'white'),
            blankRow(),
            textRow('* .TTI FORMAT: Plain-text Teletext', 'green'),
            textRow('  file storing OL,row,data lines', 'white'),
            textRow('  for carousels and TV playback.', 'white'),
            blankRow(),
            textRow('ADD YOUR PROJECT ON PAGE 301!', 'yellow', 'black', {
              type: 'page',
              page: '301',
            }),
          ],
          22
        ),
      },
    ],
  },
  '202': {
    page: '202',
    title: 'OTHER EDITORS',
    fastext: [
      { label: 'P100Idx', fg: 'white', bg: 'red', action: { type: 'page', page: '100' } },
      { label: 'Muttlee', fg: 'blue', bg: 'green', action: { type: 'page', page: '102' } },
      { label: 'Subpg', fg: 'blue', bg: 'yellow', action: { type: 'subpage', delta: 1 } },
      { label: 'P203', fg: 'blue', bg: 'cyan', action: { type: 'page', page: '203' } },
    ],
    subpages: [
      {
        rows: padRowsTo(
          [
            blankRow(),
            bannerBarRow('202 OTHER TELETEXT EDITORS', 'yellow', 'blue'),
            blankRow(),
            textRow('EDIT.TF                 WEB / HASH', 'cyan', 'black', {
              type: 'page',
              page: '312',
            }),
            textRow(' Classic browser Mode 7 editor.', 'white'),
            textRow(' Click to view P312 or visit web.', 'green'),
            blankRow(),
            textRow('WXTED                  DESKTOP TTI', 'cyan'),
            textRow(' Cross-platform .tti page editor', 'white'),
            textRow(' with fastext & subpage carousel.', 'white'),
            blankRow(),
            textRow('ZXNET EDIT.TF          WEB / EXPORT', 'cyan'),
            textRow(' Extended Teletext web workbench', 'white'),
            textRow(' with .tti, .ep1 & image import.', 'white'),
            blankRow(),
            textRow('MUTTLEE                MULTI-USER', 'green', 'black', {
              type: 'page',
              page: '102',
            }),
            textRow(' Our live shared canvas (P102).', 'white'),
          ],
          22
        ),
      },
      {
        rows: padRowsTo(
          [
            blankRow(),
            bannerBarRow('202 FILE FORMATS & CONVERTERS', 'yellow', 'blue'),
            blankRow(),
            textRow('.TTI  TEXT TELETEXT FORMAT', 'cyan'),
            textRow(' Human-readable OL,nn lines used', 'white'),
            textRow(' by VBIT2, wxTED, and Teefax.', 'white'),
            blankRow(),
            textRow('.EP1  BBC / ACORN TELETEXT FRAME', 'cyan'),
            textRow(' Raw 960/1000-byte binary screen', 'white'),
            textRow(' dump for Mode 7 emulators.', 'white'),
            blankRow(),
            textRow('.T42  42-BYTE PACKET STREAM', 'cyan'),
            textRow(' Broadcast packet stream format', 'white'),
            textRow(' for VBI capture & playback.', 'white'),
            blankRow(),
            textRow('TRY QUANT ON P103 FOR SIXELS!', 'yellow', 'black', {
              type: 'page',
              page: '103',
            }),
          ],
          22
        ),
      },
    ],
  },
  '203': {
    page: '203',
    title: 'COMMUNITY',
    fastext: [
      { label: 'P100Idx', fg: 'white', bg: 'red', action: { type: 'page', page: '100' } },
      { label: 'How-To', fg: 'blue', bg: 'green', action: { type: 'page', page: '201' } },
      { label: 'Subpg', fg: 'blue', bg: 'yellow', action: { type: 'subpage', delta: 1 } },
      { label: 'Dir300', fg: 'blue', bg: 'cyan', action: { type: 'page', page: '300' } },
    ],
    subpages: [
      {
        rows: padRowsTo(
          [
            blankRow(),
            bannerBarRow('203 COMMUNITY HUBS & SERVICES', 'yellow', 'blue'),
            blankRow(),
            textRow('ACTIVE TELETEXT SERVICES:', 'cyan'),
            blankRow(),
            textRow('* TEEFAX (P310)  News & Teleart', 'green', 'black', {
              type: 'page',
              page: '310',
            }),
            textRow(' * ZEEFAX         Retro & Demo Art', 'white'),
            textRow(' * NMS TELETEXT   UK News & Info', 'white'),
            textRow(' * SPARKY         Experimental Feed', 'white'),
            blankRow(),
            mosaicDividerRow('cyan'),
            blankRow(),
            textRow('ARCHIVES & PRESERVATION:', 'cyan'),
            textRow(' * TELETEXT40     40th Anniv Art', 'white'),
            textRow(' * ARCHIVE.ORG    VHS VBI Recovery', 'white'),
            textRow('* VBIT2 (P311)   Home Transmission', 'green', 'black', {
              type: 'page',
              page: '311',
            }),
          ],
          22
        ),
      },
      {
        rows: padRowsTo(
          [
            blankRow(),
            bannerBarRow('203 SHARE YOUR TELETEXT WORK', 'yellow', 'blue'),
            blankRow(),
            textRow('BUILDING A NEW TELETEXT TOOL,', 'white'),
            textRow('SERVICE FEED, OR ART GALLERY?', 'white'),
            blankRow(),
            textRow('YOU CAN INDEX IT RIGHT HERE:', 'cyan'),
            blankRow(),
            compileTeletextRow([
              ttx.text(' -> OPEN '),
              ttx.alpha('yellow'),
              ttx.newBg({ action: { type: 'page', page: '301' }, ariaLabel: 'Go to P301 Add Project' }),
              ttx.alpha('blue', { action: { type: 'page', page: '301' }, ariaLabel: 'Go to P301 Add Project' }),
              ttx.text('P301 ADD PROJECT ', { action: { type: 'page', page: '301' }, ariaLabel: 'Go to P301 Add Project' }),
              ttx.blackBg(),
              ttx.alpha('white'),
              ttx.text('TO ADD'),
            ]),
            blankRow(),
            textRow('ALL ENTRIES APPEAR IN P300 AND', 'white'),
            textRow('RECEIVE THEIR OWN 3-DIGIT PAGE', 'white'),
            textRow('NUMBER BETWEEN 310 AND 399.', 'white'),
          ],
          22
        ),
      },
    ],
  },
};
