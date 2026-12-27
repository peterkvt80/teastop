import type {
  TeletextProject,
  TeletextRow,
  TeletextService,
} from '../types/teletext';
import {
  bitmapToSixelMasks,
  blankRow,
  buildFastextRow,
  compileTeletextRow,
  doubleHeightBannerRows,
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
  newsflash: '150',
  flash: '150',
  services: '400',
  'add-service': '401',
  textavarp: '402',
  teletekst: '403',
  ard: '404',
  zdf: '405',
  orf: '414',
  swisstxt: '415',
  nos: '416',
  yle: '418',
  svt: '419',
  rai: '420',
  rtve: '421',
  tvp: '422',
  ct: '423',
  hrt: '424',
  rtvslo: '425',
  bht1: '426',
};

export const DEFAULT_SERVICES: TeletextService[] = [
  {
    page: '402',
    title: 'TEXTAVARP',
    serviceType: 'Broadcast',
    description:
      'RUV Iceland national broadcaster teletext service. Launched in 1991 with news, weather, TV schedules, sports and road info.',
    linkCaption: 'OPEN RUV TEXTAVARP (ICELAND)',
    url: 'https://www.textavarp.is/sida/100/1',
  },
  {
    page: '403',
    title: 'TELETEKST.LOL',
    serviceType: 'Retro Repro',
    description:
      'Retro Belgian & Dutch style web teletext tribute with news, TV guides, hidden pages and interactive browser minigames.',
    linkCaption: 'OPEN TELETEKST.LOL (BE/NL)',
    url: 'https://teletekst.lol/',
  },
  {
    page: '404',
    title: 'ARD-TEXT',
    serviceType: 'Broadcast',
    description:
      'German public broadcaster Das Erste videotext service with national news, Bundesliga football, weather, culture and TV listings.',
    linkCaption: 'OPEN ARD-TEXT (GERMANY)',
    url: 'https://www.ard-text.de',
  },
  {
    page: '405',
    title: 'ZDFTEXT',
    serviceType: 'Broadcast',
    description:
      'ZDF national German teletext service featuring headlines, politics, live sports tables, weather forecasts and schedule pages.',
    linkCaption: 'OPEN ZDFTEXT (GERMANY)',
    url: 'https://teletext.zdf.de',
  },
  {
    page: '406',
    title: 'BR-TEXT',
    serviceType: 'Broadcast',
    description:
      'Bayerischer Rundfunk regional teletext covering Bavaria news, Alpine weather, local sports, traffic and TV/radio listings.',
    linkCaption: 'OPEN BR-TEXT (BAVARIA)',
    url: 'https://www.br.de/brtext',
  },
  {
    page: '407',
    title: 'NDR TEXT',
    serviceType: 'Broadcast',
    description:
      'Norddeutscher Rundfunk videotext serving northern Germany with regional news, coastal weather, sports and programme guides.',
    linkCaption: 'OPEN NDR TEXT (NORTH GERMANY)',
    url: 'https://www.ndr.de/fernsehen/service/ndrtext',
  },
  {
    page: '408',
    title: 'WDR TEXT',
    serviceType: 'Broadcast',
    description:
      'Westdeutscher Rundfunk teletext for North Rhine-Westphalia offering regional news, traffic reports, weather and sports scores.',
    linkCaption: 'OPEN WDR TEXT (WEST GERMANY)',
    url: 'https://www1.wdr.de/wdr-text/index.html',
  },
  {
    page: '409',
    title: 'SWR TEXT',
    serviceType: 'Broadcast',
    description:
      'Sudwestrundfunk teletext covering Baden-Wurttemberg and Rhineland-Palatinate with news, weather, sports and TV schedules.',
    linkCaption: 'OPEN SWR TEXT (SW GERMANY)',
    url: 'https://www.swrtext.de',
  },
  {
    page: '410',
    title: 'MDR TEXT',
    serviceType: 'Broadcast',
    description:
      'Mitteldeutscher Rundfunk teletext for Saxony, Saxony-Anhalt and Thuringia with news, regional sport and service updates.',
    linkCaption: 'OPEN MDR TEXT (CENTRAL GERMANY)',
    url: 'https://www.mdr.de/mdrtext',
  },
  {
    page: '411',
    title: 'HR-TEXT',
    serviceType: 'Broadcast',
    description:
      'Hessischer Rundfunk regional videotext with Hesse news, Frankfurt traffic, sports results, weather and daily TV schedules.',
    linkCaption: 'OPEN HR-TEXT (HESSE)',
    url: 'https://www.hr-text.de',
  },
  {
    page: '412',
    title: 'RBB TEXT',
    serviceType: 'Broadcast',
    description:
      'Rundfunk Berlin-Brandenburg teletext carrying metro and regional news, weather, sports and cultural listings.',
    linkCaption: 'OPEN RBB TEXT (BERLIN/BRANDENBG)',
    url: 'https://www.rbbtext.de',
  },
  {
    page: '413',
    title: '3SAT TELETEXT',
    serviceType: 'Broadcast',
    description:
      'Joint German, Austrian and Swiss public cultural channel teletext with arts news, science features and programme listings.',
    linkCaption: 'OPEN 3SAT TELETEXT (DE/AT/CH)',
    url: 'https://teletext.3sat.de',
  },
  {
    page: '414',
    title: 'ORF TELETEXT',
    serviceType: 'Broadcast',
    description:
      'Austria national broadcaster teletext launched in 1980. Carries breaking news, Alpine weather, sport, flight info and TV guides.',
    linkCaption: 'OPEN ORF TELETEXT (AUSTRIA)',
    url: 'https://teletext.orf.at',
  },
  {
    page: '415',
    title: 'SWISS TXT',
    serviceType: 'Broadcast',
    description:
      'Switzerland multilingual teletext service serving SRF (German), RTS (French) and RSI (Italian) with news, sport and schedules.',
    linkCaption: 'OPEN SWISS TXT (SWITZERLAND)',
    url: 'https://www.teletext.ch/',
  },
  {
    page: '416',
    title: 'NOS TELETEKST',
    serviceType: 'Broadcast',
    description:
      'Iconic Dutch public broadcaster teletext running since 1980 with crisp news headlines, Eredivisie tables, weather and travel.',
    linkCaption: 'OPEN NOS TELETEKST (NETHERLANDS)',
    url: 'https://teletekst.nos.nl',
  },
  {
    page: '417',
    title: 'OMROEP ZEELAND',
    serviceType: 'Broadcast',
    description:
      'Regional Dutch broadcaster teletext for Zeeland province with local news, coastal weather, ferry updates and sports.',
    linkCaption: 'OPEN OMROEP ZEELAND (NL)',
    url: 'https://teletxt.omroepzeeland.nl/',
  },
  {
    page: '418',
    title: 'YLE TEKSTI-TV',
    serviceType: 'Broadcast',
    description:
      'Finland national public broadcaster teletext since 1981. Features news, weather, ice hockey and football tables, and guides.',
    linkCaption: 'OPEN YLE TEKSTI-TV (FINLAND)',
    url: 'https://yle.fi/aihe/tekstitv',
  },
  {
    page: '419',
    title: 'SVT TEXT',
    serviceType: 'Broadcast',
    description:
      'Sweden public broadcaster teletext launched in 1979, browsable live via the TextTV.nu web reader for news, weather and P377 sport.',
    linkCaption: 'OPEN SVT TEXT VIA TEXTTV.NU (SE)',
    url: 'https://www.texttv.nu/',
  },
  {
    page: '420',
    title: 'RAI TELEVIDEO',
    serviceType: 'Broadcast',
    description:
      'Italy national broadcaster teletext operating since 1984 with national and regional editions, Serie A scores and travel info.',
    linkCaption: 'OPEN RAI TELEVIDEO (ITALY)',
    url: 'https://www.servizitelevideo.rai.it/',
  },
  {
    page: '421',
    title: 'RTVE TELETEXTO',
    serviceType: 'Broadcast',
    description:
      'Spain public broadcaster teletext covering La 1 and La 2 with news bulletins, La Liga results, weather, lotteries and listings.',
    linkCaption: 'OPEN RTVE TELETEXTO (SPAIN)',
    url: 'https://www.rtve.es/teletexto/100/',
  },
  {
    page: '422',
    title: 'TVP TELEGAZETA',
    serviceType: 'Broadcast',
    description:
      'Poland national broadcaster teletext serving TVP1 and TVP2 with news headlines, weather, sports scores and TV schedules.',
    linkCaption: 'OPEN TVP TELEGAZETA (POLAND)',
    url: 'https://telegazeta.pl',
  },
  {
    page: '423',
    title: 'TELETEXT CT',
    serviceType: 'Broadcast',
    description:
      'Czech Television public teletext offering news, sports, weather, public transport info and full channel programme guides.',
    linkCaption: 'OPEN TELETEXT CT (CZECHIA)',
    url: 'https://www.ceskatelevize.cz/teletext/ct/',
  },
  {
    page: '424',
    title: 'HRT TELETEKST',
    serviceType: 'Broadcast',
    description:
      'Croatian Radiotelevision national teletext featuring breaking news, Adriatic weather, football results and daily TV listings.',
    linkCaption: 'OPEN HRT TELETEKST (CROATIA)',
    url: 'https://teletekst.hrt.hr/',
  },
  {
    page: '425',
    title: 'RTVSLO TEXT',
    serviceType: 'Broadcast',
    description:
      'Radiotelevizija Slovenija teletext providing Slovenian news, sport, weather, traffic updates and broadcast schedules.',
    linkCaption: 'OPEN RTVSLO TELETEKST (SLOVENIA)',
    url: 'https://teletext.rtvslo.si/',
  },
  {
    page: '426',
    title: 'BHT1 TELETEKST',
    serviceType: 'Broadcast',
    description:
      'BHRT public broadcaster teletext for Bosnia and Herzegovina with domestic and world news, weather, sports and listings.',
    linkCaption: 'OPEN BHT1 TELETEKST (BOSNIA)',
    url: 'https://teletext.bhrt.ba/',
  },
];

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
            ...doubleHeightBannerRows('HOW-TO: SAA5050 SIXEL GRID', 'yellow', 'blue'),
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
            ...doubleHeightBannerRows('HOW-TO: VIEWING SERVICES', 'yellow', 'blue'),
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
            ...doubleHeightBannerRows('HOW-TO: CREATING PAGES', 'yellow', 'blue'),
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
            ...doubleHeightBannerRows('OTHER TELETEXT EDITORS', 'yellow', 'blue'),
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
            ...doubleHeightBannerRows('FILE FORMATS & CONVERTERS', 'yellow', 'blue'),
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
            ...doubleHeightBannerRows('COMMUNITY HUBS & SERVICES', 'yellow', 'blue'),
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
            ...doubleHeightBannerRows('SHARE YOUR TELETEXT WORK', 'yellow', 'blue'),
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
