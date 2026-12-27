import { GUIDE_PAGES } from '../data/teletextData';
import type {
  ProjectCategory,
  ServiceType,
  TeletextFgColor,
  TeletextProject,
  TeletextRow,
  TeletextRun,
  TeletextService,
} from '../types/teletext';
import {
  bannerBarRow,
  bitmapToSixelMasks,
  blankRow,
  buildFastextRow,
  buildHeaderRow,
  centerText,
  compileTeletextRow,
  computeScrollbarMasks,
  doubleHeightBannerRows,
  fitText,
  getLineIndexForCaret,
  indexEntryRow,
  layoutNotesLines,
  mosaicDividerRow,
  padRowsTo,
  SIXEL_BOT,
  SIXEL_LEFT,
  SIXEL_RIGHT,
  SIXEL_TOP,
  type TeletextToken,
  textRow,
  ttx,
  withSubpageIndex,
  wrapWords,
} from './gridHelpers';

export interface FormState {
  mode: 'add' | 'edit';
  originalPage?: string;
  page: string;
  title: string;
  shortDesc: string;
  category: ProjectCategory;
  year: string;
  url: string;
  notes: string;
  activeField: string;
  errorMsg?: string;
}

export interface Pg2EditState {
  page: string;
  lines: string[]; // 8 lines, each up to 38 chars
  activeField: string; // 'pg2line0' .. 'pg2line7'
  errorMsg?: string;
}

export interface ServiceFormState {
  mode: 'add' | 'edit';
  originalPage?: string;
  page: string;
  title: string;
  serviceType: ServiceType;
  description: string;
  linkCaption: string;
  url: string;
  activeField: string;
  errorMsg?: string;
}

export interface BuildPageOptions {
  currentPage: string;
  subpageIndex: number;
  pageBuffer: string;
  isPageInputActive: boolean;
  clock: string;
  projects: TeletextProject[];
  services: TeletextService[];
  searchQuery: string;
  categoryFilter: ProjectCategory | 'ALL';
  isSearchActive: boolean;
  formState: FormState;
  serviceFormState: ServiceFormState;
  serviceDescScrollTop: number;
  activeCaret?: number;
  notesScrollTop?: number;
  pg2Edit?: Pg2EditState | null;
  authReady: boolean;
  userUid: string | null;
  isAdmin: boolean;
  isSaving: boolean;
  cloudStatusMsg: string | null;
  hasUnsyncedDefaults: boolean;
  newsflashText: string;
  isNewsflashActive: boolean;
  newsflashScrollTop: number;
  newsflashStatusMsg: string;
}

const CATEGORIES: ProjectCategory[] = ['TOOL', 'FEED', 'ART', 'SPEC', 'GUIDE'];

const SERVICE_TYPE_ROW_1: ServiceType[] = ['Broadcast', 'Retro Repro', 'Hobbyist'];
const SERVICE_TYPE_ROW_2: ServiceType[] = ['Art', 'Archive (static)', 'Time Machine'];

// 64 sixels wide (32 chars) x 9 sixels tall (3 chars) TEASTOP mosaic banner
// Centered: 5 + 54 + 5 = 64 sixels
const TEASTOP_BANNER_PIXELS: string[] = [
  '................................................................',
  '.....######..######...####....#####..######...####...#####......',
  '.....######..######..######..######..######..######..######.....',
  '.......##....##......##..##..##........##....##..##..##..##.....',
  '.......##....#####...######...####.....##....##..##..######.....',
  '.......##....##......##..##......##....##....##..##..#####......',
  '.......##....######..##..##..######....##....######..##.........',
  '.......##....######..##..##..#####.....##.....####...##.........',
  '................................................................',
];

function getProjectEmblem(project: TeletextProject): {
  pixels: string[];
  fg: TeletextFgColor;
  bg: 'blue' | 'black';
  separated?: boolean;
} {
  if (project.page === '101') {
    return {
      fg: 'cyan',
      bg: 'blue',
      pixels: [
        '..##..##..',
        '##########',
        '##......##',
        '##.####.##',
        '##......##',
        '##.###..##',
        '##########',
        '..##..##..',
        '..........',
      ],
    };
  }
  if (project.page === '102') {
    return {
      fg: 'green',
      bg: 'blue',
      pixels: [
        '##########',
        '##..##..##',
        '##......##',
        '####..####',
        '##......##',
        '##..##..##',
        '##..##..##',
        '##########',
        '..........',
      ],
    };
  }
  if (project.page === '103') {
    return {
      fg: 'yellow',
      bg: 'black',
      separated: true,
      pixels: [
        '##..##..##',
        '##..##..##',
        '..##..##..',
        '..##..##..',
        '##..##..##',
        '##..##..##',
        '..##..##..',
        '..##..##..',
        '..........',
      ],
    };
  }
  return {
    fg: 'yellow',
    bg: 'blue',
    pixels: [
      '########..',
      '##....###.',
      '##.####.##',
      '##......##',
      '##.####.##',
      '##......##',
      '##.####.##',
      '##########',
      '..........',
    ],
  };
}

function makeInputToken(
  id: string,
  value: string,
  displayWidth: number,
  active: boolean,
  maxLength = displayWidth,
  caretPos?: number
): TeletextToken {
  const clipped = value.slice(0, maxLength);
  const clampedCaret = Math.max(
    0,
    Math.min(typeof caretPos === 'number' ? caretPos : clipped.length, clipped.length)
  );

  let start = 0;
  if (clipped.length > displayWidth) {
    if (clampedCaret >= clipped.length) {
      start = clipped.length - displayWidth;
    } else if (clampedCaret > displayWidth - 1) {
      start = Math.min(clipped.length - displayWidth, clampedCaret - (displayWidth - 1));
    }
  }

  const windowText = clipped.slice(start, start + displayWidth);
  // Always keep a trailing space cell inside the box so full-width values (e.g. 4-digit year)
  // never hide a digit behind the yellow block cursor when the caret is at the end.
  const display = fitText(windowText, displayWidth, active ? ' ' : '.') + ' ';
  const cursorIndex = active
    ? Math.max(0, Math.min(clampedCaret - start, displayWidth))
    : undefined;

  return ttx.text(display, {
    action: { type: 'focusField', fieldId: id },
    ariaLabel: `Edit ${id}`,
    inputField: {
      id,
      value,
      maxLength,
      active,
      cursorIndex,
      charOffset: start,
      mountInput: true,
    },
  });
}

function getHeaderIndicator(opts: BuildPageOptions): {
  text: string;
  fg: TeletextFgColor;
} {
  if (opts.pageBuffer.length > 0) {
    return {
      text: 'P' + opts.pageBuffer.padEnd(3, '-'),
      fg: 'green',
    };
  }
  if (opts.isPageInputActive) {
    return {
      text: 'P___',
      fg: 'green',
    };
  }
  return {
    text: 'P' + opts.currentPage,
    fg: 'white',
  };
}

function buildP100(opts: BuildPageOptions): TeletextRow[] {
  const core101 = opts.projects.find((p) => p.page === '101');
  const core102 = opts.projects.find((p) => p.page === '102');
  const core103 = opts.projects.find((p) => p.page === '103');
  const totalCount = opts.projects.length;

  const indicator = getHeaderIndicator(opts);
  const header = buildHeaderRow({
    indicatorText: indicator.text,
    indicatorFg: indicator.fg,
    currentPage: '100',
    clock: opts.clock,
    onClickIndicatorAction: { type: 'focusField', fieldId: '__page_tune__' },
  });

  const makeBannerSixelRow = (r0: string, r1: string, r2: string): TeletextRow =>
    compileTeletextRow([
      ttx.mosaic('blue'),
      ttx.newBg(),
      ttx.mosaic('cyan'),
      ttx.sixels([SIXEL_LEFT]),
      ttx.mosaic('yellow'),
      ttx.sixels(bitmapToSixelMasks(r0, r1, r2)),
      ttx.mosaic('cyan'),
      ttx.sixels([SIXEL_RIGHT]),
      ttx.blackBg(),
    ]);

  const bannerRow1 = makeBannerSixelRow(
    TEASTOP_BANNER_PIXELS[0],
    TEASTOP_BANNER_PIXELS[1],
    TEASTOP_BANNER_PIXELS[2]
  );
  const bannerRow2 = makeBannerSixelRow(
    TEASTOP_BANNER_PIXELS[3],
    TEASTOP_BANNER_PIXELS[4],
    TEASTOP_BANNER_PIXELS[5]
  );
  const bannerRow3 = makeBannerSixelRow(
    TEASTOP_BANNER_PIXELS[6],
    TEASTOP_BANNER_PIXELS[7],
    TEASTOP_BANNER_PIXELS[8]
  );
  const bannerSub = compileTeletextRow([
    ttx.alpha('blue'),
    ttx.newBg(),
    ttx.mosaic('cyan'),
    ttx.sixels([SIXEL_LEFT]),
    ttx.alpha('white'),
    ttx.text(centerText('TELETEXT UTILITIES & INDEX', 32)),
    ttx.mosaic('cyan'),
    ttx.sixels([SIXEL_RIGHT]),
    ttx.blackBg(),
  ]);

  const fastext = buildFastextRow([
    {
      label: core101?.title.slice(0, 7) ?? 'Bridger',
      fg: 'white',
      bg: 'red',
      action: core101?.url
        ? { type: 'url', url: core101.url }
        : { type: 'page', page: '101' },
    },
    {
      label: core102?.title.slice(0, 7) ?? 'Muttlee',
      fg: 'blue',
      bg: 'green',
      action: core102?.url
        ? { type: 'url', url: core102.url }
        : { type: 'page', page: '102' },
    },
    {
      label: core103?.title.slice(0, 5) ?? 'Quant',
      fg: 'blue',
      bg: 'yellow',
      action: core103?.url
        ? { type: 'url', url: core103.url }
        : { type: 'page', page: '103' },
    },
    {
      label: 'How-To',
      fg: 'blue',
      bg: 'cyan',
      action: { type: 'page', page: '201' },
    },
  ]);

  return [
    header,
    blankRow(),
    bannerRow1,
    bannerRow2,
    bannerRow3,
    bannerSub,
    blankRow(),
    bannerBarRow('100 TELETEXT UTILITIES', 'white', 'red'),
    indexEntryRow({
      title: core101?.title ?? 'BRIDGER',
      desc: core101?.shortDesc ?? 'Service Browser',
      page: '101',
      titleColor: 'cyan',
      actionUrl: core101?.url || undefined,
    }),
    indexEntryRow({
      title: core102?.title ?? 'MUTTLEE',
      desc: core102?.shortDesc ?? 'Multi-User Editor',
      page: '102',
      titleColor: 'cyan',
      actionUrl: core102?.url || undefined,
    }),
    indexEntryRow({
      title: core103?.title ?? 'QUANT',
      desc: core103?.shortDesc ?? 'Colour Quantiser',
      page: '103',
      titleColor: 'cyan',
      actionUrl: core103?.url || undefined,
    }),
    indexEntryRow({
      title: 'NEWSFLASH',
      desc: 'Open Message Box',
      page: '150',
      titleColor: 'yellow',
    }),
    mosaicDividerRow('cyan'),
    bannerBarRow('200 GUIDES & RESOURCES', 'yellow', 'blue'),
    indexEntryRow({
      title: 'HOW-TO GUIDE',
      desc: 'View & Create',
      page: '201',
      titleColor: 'green',
    }),
    indexEntryRow({
      title: 'OTHER EDITORS',
      desc: 'External Tools',
      page: '202',
      titleColor: 'green',
    }),
    indexEntryRow({
      title: 'COMMUNITY',
      desc: 'Hubs, Feeds & Chat',
      page: '203',
      titleColor: 'green',
    }),
    blankRow(),
    bannerBarRow('300 PROJECT INDEX', 'blue', 'cyan'),
    indexEntryRow({
      title: 'ALL PROJECTS',
      desc: `Browse Index (${totalCount})`,
      page: '300',
      titleColor: 'yellow',
    }),
    indexEntryRow({
      title: 'ADD PROJECT',
      desc: 'Register New Page',
      page: '301',
      titleColor: 'yellow',
    }),
    indexEntryRow({
      title: 'LIVE SERVICES',
      desc: `Broadcasters (${opts.services.length})`,
      page: '400',
      titleColor: 'magenta',
    }),
    textRow(centerText('TYPE 3-DIGIT PAGE OR CLICK ANY LINK', 39), 'green'),
    fastext,
  ];
}

function buildEmblemSuffix(
  emblem: ReturnType<typeof getProjectEmblem>,
  rowSlice: [string, string, string]
): TeletextToken[] {
  const masks = bitmapToSixelMasks(rowSlice[0], rowSlice[1], rowSlice[2]);
  if (emblem.bg === 'black') {
    return [
      ttx.blackBg(),
      ttx.mosaic(emblem.fg),
      emblem.separated ? ttx.separated(true) : ttx.text(' '),
      ttx.sixels(masks),
    ];
  }
  return [
    ttx.mosaic(emblem.bg),
    ttx.newBg(),
    ttx.mosaic(emblem.fg),
    ttx.sixels(masks),
    ttx.blackBg(),
  ];
}

function buildProjectDetailPage(
  project: TeletextProject,
  opts: BuildPageOptions
): { rows: TeletextRow[]; totalSubpages: number } {
  const totalSubpages = 2;
  const sub = ((opts.subpageIndex % totalSubpages) + totalSubpages) % totalSubpages;
  const indicator = getHeaderIndicator(opts);

  const header = buildHeaderRow({
    indicatorText: indicator.text,
    indicatorFg: indicator.fg,
    currentPage: project.page,
    subpageLabel: `${sub + 1}/${totalSubpages}`,
    clock: opts.clock,
    onClickIndicatorAction: { type: 'focusField', fieldId: '__page_tune__' },
  });

  const body: TeletextRow[] = [];

  if (sub === 0) {
    const emblem = getProjectEmblem(project);
    body.push(
      ...doubleHeightBannerRows(
        `${project.title} - ${project.shortDesc}`,
        'yellow',
        'blue'
      )
    );
    body.push(blankRow());

    // 3-row split: left metadata (cols 0..30) + right 5-col emblem (cols 31..39 incl. control codes)
    body.push(
      compileTeletextRow([
        ttx.alpha('cyan'),
        ttx.text('TYPE:'),
        ttx.alpha('white'),
        ttx.text(fitText(project.category, 6)),
        ttx.alpha('cyan'),
        ttx.text('YEAR:'),
        ttx.alpha('white'),
        ttx.text(fitText(project.year || '----', 11)),
        ...buildEmblemSuffix(emblem, [
          emblem.pixels[0],
          emblem.pixels[1],
          emblem.pixels[2],
        ]),
      ])
    );
    body.push(
      compileTeletextRow([
        ttx.text(' '.repeat(31)),
        ...buildEmblemSuffix(emblem, [
          emblem.pixels[3],
          emblem.pixels[4],
          emblem.pixels[5],
        ]),
      ])
    );
    body.push(
      compileTeletextRow([
        ttx.alpha('green'),
        ttx.text(fitText('OVERVIEW:', 30)),
        ...buildEmblemSuffix(emblem, [
          emblem.pixels[6],
          emblem.pixels[7],
          emblem.pixels[8],
        ]),
      ])
    );

    const summaryLines = project.summary.slice(0, 6);
    for (const line of summaryLines) {
      body.push(textRow(line, 'white'));
    }
    while (body.length < 12) body.push(blankRow());

    body.push(mosaicDividerRow('cyan'));
    body.push(textRow('PROJECT LINK:', 'cyan'));
    if (project.url) {
      const line1 = project.url.slice(0, 38);
      const line2 = project.url.slice(38, 76);
      body.push(
        compileTeletextRow([
          ttx.alpha('yellow', {
            action: { type: 'url', url: project.url },
            ariaLabel: `Open ${project.url}`,
          }),
          ttx.text(fitText(line1, 38), {
            action: { type: 'url', url: project.url },
            ariaLabel: `Open ${project.url}`,
          }),
        ])
      );
      if (line2) {
        body.push(
          compileTeletextRow([
            ttx.alpha('yellow', {
              action: { type: 'url', url: project.url },
              ariaLabel: `Open ${project.url}`,
            }),
            ttx.text(fitText(line2, 38), {
              action: { type: 'url', url: project.url },
              ariaLabel: `Open ${project.url}`,
            }),
          ])
        );
      }
    } else {
      body.push(textRow('(NO EXTERNAL URL REGISTERED)', 'cyan'));
    }

    body.push(blankRow());
    const canEdit =
      Boolean(opts.userUid) &&
      (opts.isAdmin ||
        (!project.isCore && (!project.authorId || project.authorId === opts.userUid)));
    const canDelete =
      Boolean(opts.userUid) &&
      !project.isCore &&
      Boolean(project.isCloud) &&
      (opts.isAdmin || project.authorId === opts.userUid);

    const actionTokens: TeletextToken[] = [];
    if (project.url) {
      const openOpts = {
        action: { type: 'url' as const, url: project.url },
        ariaLabel: `Open live site for ${project.title}`,
      };
      actionTokens.push(
        ttx.alpha('green'),
        ttx.newBg(openOpts),
        ttx.alpha('blue', openOpts),
        ttx.text('OPEN LIVE ', openOpts),
        ttx.blackBg()
      );
    }
    if (!opts.userUid) {
      const signInOpts = {
        action: { type: 'signIn' as const },
        ariaLabel: 'Sign in with Google to edit globally',
      };
      actionTokens.push(
        ttx.alpha('cyan'),
        ttx.newBg(signInOpts),
        ttx.alpha('blue', signInOpts),
        ttx.text('SIGN IN TO EDIT ', signInOpts),
        ttx.blackBg()
      );
    } else if (canEdit) {
      const editOpts = {
        action: { type: 'edit' as const, page: project.page },
        ariaLabel: `Edit project ${project.title}`,
      };
      actionTokens.push(
        ttx.alpha('cyan'),
        ttx.newBg(editOpts),
        ttx.alpha('blue', editOpts),
        ttx.text('EDIT ENTRY ', editOpts),
        ttx.blackBg()
      );
      if (canDelete) {
        const delOpts = {
          action: { type: 'delete' as const, page: project.page },
          ariaLabel: `Delete project ${project.title}`,
        };
        actionTokens.push(
          ttx.alpha('red'),
          ttx.newBg(delOpts),
          ttx.alpha('white', delOpts),
          ttx.text('DEL ', delOpts),
          ttx.blackBg()
        );
      }
    } else {
      actionTokens.push(
        ttx.alpha('cyan'),
        ttx.text(project.isCore ? 'CORE (ADMIN ONLY)' : 'READ ONLY')
      );
    }
    body.push(compileTeletextRow(actionTokens));
    body.push(blankRow());
    body.push(
      textRow('PRESS RIGHT ARROW OR YELLOW FOR 2/2', 'green', 'black', {
        type: 'subpage',
        delta: 1,
      })
    );
  }

  const isEditingPg2 =
    sub === 1 && opts.pg2Edit && opts.pg2Edit.page === project.page;
  const canEditProject =
    Boolean(opts.userUid) &&
    (opts.isAdmin ||
      (!project.isCore && (!project.authorId || project.authorId === opts.userUid)));

  if (sub === 1 && isEditingPg2 && opts.pg2Edit) {
    const edit = opts.pg2Edit;
    body.push(blankRow());
    body.push(
      bannerBarRow(`${project.title} - EDIT PG2/2`, 'blue', 'green')
    );
    body.push(blankRow());
    body.push(textRow('EDIT WHITE BODY TEXT (UP/DOWN, SAVE):', 'cyan'));
    body.push(blankRow());

    for (let i = 0; i < 8; i++) {
      const fieldId = `pg2line${i}`;
      const lineVal = edit.lines[i] ?? '';
      const active = edit.activeField === fieldId;
      body.push(
        compileTeletextRow([
          ttx.alpha('blue'),
          ttx.newBg(),
          ttx.alpha(active ? 'white' : 'yellow'),
          makeInputToken(fieldId, lineVal, 36, active, 38, active ? opts.activeCaret : undefined),
        ])
      );
    }

    body.push(blankRow());
    body.push(textRow('BLANK LINES ARE SKIPPED ON SAVE.', 'cyan'));
    body.push(blankRow());
    if (opts.isSaving) {
      body.push(textRow('SAVING PG2/2 TO CLOUD...', 'yellow'));
    } else if (edit.errorMsg) {
      body.push(textRow('! ' + edit.errorMsg, 'red'));
    } else {
      body.push(textRow('EDITS SAVE GLOBALLY TO CLOUD', 'green'));
    }
    body.push(blankRow());

    const saveOpts = {
      action: { type: 'savePg2' as const },
      ariaLabel: 'Save page 2/2 body text',
    };
    const cancelOpts = {
      action: { type: 'cancelPg2' as const },
      ariaLabel: 'Cancel page 2/2 editing',
    };
    body.push(
      compileTeletextRow([
        ttx.alpha('green'),
        ttx.newBg(saveOpts),
        ttx.alpha('blue', saveOpts),
        ttx.text(opts.isSaving ? 'SAVING...  ' : 'SAVE PG2/2 ', saveOpts),
        ttx.blackBg(),
        ttx.alpha('red'),
        ttx.newBg(cancelOpts),
        ttx.alpha('white', cancelOpts),
        ttx.text('CANCEL ', cancelOpts),
        ttx.blackBg(),
      ])
    );

    body.push(blankRow());
    body.push(
      textRow('ENTER: NEXT LINE  ESC: LEAVE FIELD', 'cyan')
    );
  } else if (sub === 1) {
    body.push(
      ...doubleHeightBannerRows(`${project.title} - FEATURES`, 'yellow', 'blue')
    );
    body.push(blankRow());
    body.push(textRow('KEY CAPABILITIES & NOTES:', 'cyan'));
    body.push(blankRow());

    const items =
      project.highlights.length > 0
        ? project.highlights
        : wrapWords(project.summary.join(' '), 36);
    const visibleItems = items.slice(0, 8);
    const spaced = visibleItems.length <= 6;

    for (const item of visibleItems) {
      body.push(textRow('* ' + item, 'white'));
      if (spaced) body.push(blankRow());
    }

    while (body.length < 17) body.push(blankRow());
    body.push(mosaicDividerRow('cyan'));

    const pg2ActionTokens: TeletextToken[] = [];
    if (!opts.userUid) {
      const signInOpts = {
        action: { type: 'signIn' as const },
        ariaLabel: 'Sign in with Google to edit page 2/2',
      };
      pg2ActionTokens.push(
        ttx.alpha('cyan'),
        ttx.newBg(signInOpts),
        ttx.alpha('blue', signInOpts),
        ttx.text('SIGN IN TO EDIT ', signInOpts),
        ttx.blackBg()
      );
    } else if (canEditProject) {
      const editPg2Opts = {
        action: { type: 'editPg2' as const, page: project.page },
        ariaLabel: `Edit page 2/2 body text for ${project.title}`,
      };
      pg2ActionTokens.push(
        ttx.alpha('cyan'),
        ttx.newBg(editPg2Opts),
        ttx.alpha('blue', editPg2Opts),
        ttx.text('EDIT PG2/2 ', editPg2Opts),
        ttx.blackBg()
      );
    } else {
      pg2ActionTokens.push(
        ttx.alpha('cyan'),
        ttx.text(project.isCore ? 'CORE (ADMIN ONLY)' : 'READ ONLY')
      );
    }
    body.push(compileTeletextRow(pg2ActionTokens));
    body.push(blankRow());
    body.push(
      textRow(
        opts.cloudStatusMsg ? opts.cloudStatusMsg : 'PRESS LEFT ARROW OR YELLOW FOR 1/2',
        opts.cloudStatusMsg ? 'yellow' : 'green',
        'black',
        opts.cloudStatusMsg ? undefined : { type: 'subpage', delta: -1 }
      )
    );
  }

  const sorted = [...opts.projects].sort((a, b) => a.page.localeCompare(b.page));
  const idx = sorted.findIndex((p) => p.page === project.page);
  const nextProj = sorted[(idx + 1) % sorted.length];

  const fastext = isEditingPg2
    ? buildFastextRow([
        { label: 'Cancel', fg: 'white', bg: 'red', action: { type: 'cancelPg2' } },
        { label: 'Save', fg: 'blue', bg: 'green', action: { type: 'savePg2' } },
        { label: 'Pg1/2', fg: 'blue', bg: 'yellow', action: { type: 'subpage', delta: -1 } },
        { label: 'Dir300', fg: 'blue', bg: 'cyan', action: { type: 'page', page: '300' } },
      ])
    : buildFastextRow([
        { label: 'P100Idx', fg: 'white', bg: 'red', action: { type: 'page', page: '100' } },
        {
          label: nextProj ? `P${nextProj.page}` : 'Dir300',
          fg: 'blue',
          bg: 'green',
          action: { type: 'page', page: nextProj ? nextProj.page : '300' },
        },
        { label: `Pg${sub === 0 ? '2/2' : '1/2'}`, fg: 'blue', bg: 'yellow', action: { type: 'subpage', delta: 1 } },
        { label: 'Dir300', fg: 'blue', bg: 'cyan', action: { type: 'page', page: '300' } },
      ]);

  const pagedBody = withSubpageIndex(padRowsTo(body, 22), sub, totalSubpages);
  return {
    rows: [header, ...pagedBody, fastext],
    totalSubpages,
  };
}

function buildDirectoryPage(opts: BuildPageOptions): {
  rows: TeletextRow[];
  totalSubpages: number;
} {
  const q = opts.searchQuery.trim().toLowerCase();
  const filtered = opts.projects
    .filter((p) => (opts.categoryFilter === 'ALL' ? true : p.category === opts.categoryFilter))
    .filter(
      (p) =>
        !q ||
        p.title.toLowerCase().includes(q) ||
        p.shortDesc.toLowerCase().includes(q) ||
        p.page.includes(q) ||
        p.category.toLowerCase().includes(q)
    )
    .sort((a, b) => a.page.localeCompare(b.page));

  const perPage = 8;
  const totalSubpages = Math.max(1, Math.ceil(filtered.length / perPage));
  const sub = ((opts.subpageIndex % totalSubpages) + totalSubpages) % totalSubpages;
  const pageItems = filtered.slice(sub * perPage, (sub + 1) * perPage);

  const indicator = getHeaderIndicator(opts);
  const header = buildHeaderRow({
    indicatorText: indicator.text,
    indicatorFg: indicator.fg,
    currentPage: '300',
    subpageLabel: `${sub + 1}/${totalSubpages}`,
    clock: opts.clock,
    onClickIndicatorAction: { type: 'focusField', fieldId: '__page_tune__' },
  });

  const body: TeletextRow[] = [];
  body.push(blankRow());
  body.push(
    bannerBarRow(
      `PROJECT DIRECTORY (${filtered.length} FOUND)`,
      'blue',
      'cyan'
    )
  );
  body.push(blankRow());

  const filterTabs: Array<{ label: string; cat: ProjectCategory | 'ALL' }> = [
    { label: 'ALL', cat: 'ALL' },
    { label: 'TOOL', cat: 'TOOL' },
    { label: 'FEED', cat: 'FEED' },
    { label: 'ART', cat: 'ART' },
    { label: 'SPEC', cat: 'SPEC' },
    { label: 'GUIDE', cat: 'GUIDE' },
  ];
  const filterTokens: TeletextToken[] = [
    ttx.alpha('cyan'),
    ttx.text('CAT:'),
  ];
  filterTabs.forEach((tab) => {
    const active = opts.categoryFilter === tab.cat;
    const tabOpts = {
      action: { type: 'filter' as const, category: tab.cat },
      ariaLabel: `Filter category ${tab.label}`,
    };
    if (active) {
      filterTokens.push(
        ttx.alpha('yellow'),
        ttx.newBg(tabOpts),
        ttx.alpha('blue', tabOpts),
        ttx.text(tab.label + ' ', tabOpts),
        ttx.blackBg()
      );
    } else {
      filterTokens.push(
        ttx.alpha('white', tabOpts),
        ttx.text(tab.label, tabOpts)
      );
    }
  });
  body.push(compileTeletextRow(filterTokens));

  body.push(
    compileTeletextRow([
      ttx.alpha('green'),
      ttx.text('FIND:'),
      ttx.alpha('blue'),
      ttx.newBg(),
      ttx.alpha(opts.isSearchActive ? 'white' : 'yellow'),
      makeInputToken(
        'search',
        opts.searchQuery,
        21,
        opts.isSearchActive,
        21,
        opts.isSearchActive ? opts.activeCaret : undefined
      ),
      ttx.blackBg(),
      ...(opts.searchQuery
        ? [
            ttx.alpha('red'),
            ttx.newBg({
              action: { type: 'setSearch', value: '' },
              ariaLabel: 'Clear search',
            }),
            ttx.alpha('white', {
              action: { type: 'setSearch', value: '' },
              ariaLabel: 'Clear search',
            }),
            ttx.text('CLR ', {
              action: { type: 'setSearch', value: '' },
              ariaLabel: 'Clear search',
            }),
            ttx.blackBg(),
          ]
        : [ttx.alpha('cyan'), ttx.text('/KEY')]),
    ])
  );

  body.push(mosaicDividerRow('cyan'));

  if (pageItems.length === 0) {
    body.push(blankRow());
    body.push(textRow('NO PROJECTS MATCH CURRENT FILTER.', 'yellow'));
    body.push(blankRow());
    body.push(
      compileTeletextRow([
        ttx.alpha('yellow'),
        ttx.newBg({ action: { type: 'filter', category: 'ALL' }, ariaLabel: 'Reset filters' }),
        ttx.alpha('blue', { action: { type: 'filter', category: 'ALL' }, ariaLabel: 'Reset filters' }),
        ttx.text('RESET FILTER ', { action: { type: 'filter', category: 'ALL' }, ariaLabel: 'Reset filters' }),
        ttx.blackBg(),
        ttx.alpha('white'),
        ttx.text(' OR '),
        ttx.alpha('green'),
        ttx.newBg({ action: { type: 'page', page: '301' }, ariaLabel: 'Add new project' }),
        ttx.alpha('blue', { action: { type: 'page', page: '301' }, ariaLabel: 'Add new project' }),
        ttx.text('+ ADD PROJECT ', { action: { type: 'page', page: '301' }, ariaLabel: 'Add new project' }),
        ttx.blackBg(),
      ])
    );
  } else {
    for (const proj of pageItems) {
      body.push(
        indexEntryRow({
          title: proj.title,
          desc: proj.shortDesc,
          page: proj.page,
          titleColor: proj.isCore ? 'cyan' : 'green',
        })
      );
    }
  }

  while (body.length < 18) body.push(blankRow());
  body.push(mosaicDividerRow('cyan'));

  const showSync = Boolean(opts.userUid && opts.isAdmin && opts.hasUnsyncedDefaults);
  const pad = showSync ? '' : ' ';
  const addOpts = {
    action: { type: 'page' as const, page: '301' },
    ariaLabel: 'Add new project on page 301',
  };
  const dirTokens: TeletextToken[] = [
    ttx.alpha('green'),
    ttx.newBg(addOpts),
    ttx.alpha('blue', addOpts),
    ttx.text('+ ADD P301' + pad, addOpts),
    ttx.blackBg(),
  ];

  if (!opts.userUid) {
    const signOpts = {
      action: { type: 'signIn' as const },
      ariaLabel: 'Sign in with Google',
    };
    dirTokens.push(
      ttx.alpha('yellow'),
      ttx.newBg(signOpts),
      ttx.alpha('blue', signOpts),
      ttx.text('SIGN IN (GOOGLE) ', signOpts),
      ttx.blackBg()
    );
  } else {
    if (showSync) {
      const syncOpts = {
        action: { type: 'syncDefaults' as const },
        ariaLabel: 'Sync default projects to Firestore',
      };
      dirTokens.push(
        ttx.alpha('yellow'),
        ttx.newBg(syncOpts),
        ttx.alpha('blue', syncOpts),
        ttx.text('SYNC CLOUD', syncOpts),
        ttx.blackBg()
      );
    }
    const outOpts = {
      action: { type: 'signOut' as const },
      ariaLabel: 'Sign out',
    };
    dirTokens.push(
      ttx.alpha('red'),
      ttx.newBg(outOpts),
      ttx.alpha('white', outOpts),
      ttx.text('SIGN OUT' + pad, outOpts),
      ttx.blackBg()
    );
  }

  body.push(compileTeletextRow(dirTokens));
  body.push(blankRow());
  body.push(
    textRow(
      opts.cloudStatusMsg
        ? opts.cloudStatusMsg
        : totalSubpages > 1
          ? `SUBPAGE ${sub + 1}/${totalSubpages} - LEFT/RIGHT OR YELLOW`
          : 'GLOBAL INDEX - CLICK ANY PROJECT',
      opts.cloudStatusMsg ? 'yellow' : 'green'
    )
  );

  const fastext = buildFastextRow([
    { label: 'P100Idx', fg: 'white', bg: 'red', action: { type: 'page', page: '100' } },
    { label: '+ Add', fg: 'blue', bg: 'green', action: { type: 'page', page: '301' } },
    {
      label: totalSubpages > 1 ? `Pg${sub + 1}/${totalSubpages}` : 'HowTo',
      fg: 'blue',
      bg: 'yellow',
      action: totalSubpages > 1 ? { type: 'subpage', delta: 1 } : { type: 'page', page: '201' },
    },
    { label: 'Brdgr', fg: 'blue', bg: 'cyan', action: { type: 'page', page: '101' } },
  ]);

  const pagedBody = withSubpageIndex(padRowsTo(body, 22), sub, totalSubpages);
  return {
    rows: [header, ...pagedBody, fastext],
    totalSubpages,
  };
}

function buildFormPage(opts: BuildPageOptions): TeletextRow[] {
  const f = opts.formState;
  const indicator = getHeaderIndicator(opts);
  const header = buildHeaderRow({
    indicatorText: indicator.text,
    indicatorFg: indicator.fg,
    currentPage: '301',
    clock: opts.clock,
    onClickIndicatorAction: { type: 'focusField', fieldId: '__page_tune__' },
  });

  if (!opts.userUid) {
    const signOpts = {
      action: { type: 'signIn' as const },
      ariaLabel: 'Sign in with Google',
    };
    const backOpts = {
      action: { type: 'page' as const, page: '300' },
      ariaLabel: 'Back to directory page 300',
    };
    const gateBody = padRowsTo(
      [
        blankRow(),
        bannerBarRow('GLOBAL CLOUD EDITOR', 'blue', 'green'),
        blankRow(),
        textRow('SIGN IN WITH GOOGLE TO SAVE EDITS', 'cyan'),
        textRow('GLOBALLY FOR ALL VISITORS.', 'cyan'),
        blankRow(),
        textRow('* ADMINS CAN EDIT CORE & CUSTOM', 'white'),
        textRow('  TELETEXT PAGES (101-899).', 'white'),
        textRow('* CONTRIBUTORS CAN ADD & MANAGE', 'white'),
        textRow('  THEIR OWN INDEXED PAGES.', 'white'),
        blankRow(),
        mosaicDividerRow('cyan'),
        blankRow(),
        compileTeletextRow([
          ttx.alpha('green'),
          ttx.newBg(signOpts),
          ttx.alpha('blue', signOpts),
          ttx.text('SIGN IN WITH GOOGLE ', signOpts),
          ttx.blackBg(),
          ttx.alpha('red'),
          ttx.newBg(backOpts),
          ttx.alpha('white', backOpts),
          ttx.text('BACK P300 ', backOpts),
          ttx.blackBg(),
        ]),
        blankRow(),
        f.errorMsg ? textRow('! ' + f.errorMsg, 'red') : blankRow(),
      ],
      22
    );

    const gateFastext = buildFastextRow([
      { label: 'Dir300', fg: 'white', bg: 'red', action: { type: 'page', page: '300' } },
      { label: 'Sign In', fg: 'blue', bg: 'green', action: { type: 'signIn' } },
      { label: 'HowTo', fg: 'blue', bg: 'yellow', action: { type: 'page', page: '201' } },
      { label: 'P100', fg: 'blue', bg: 'cyan', action: { type: 'page', page: '100' } },
    ]);

    return [header, ...gateBody, gateFastext];
  }

  const body: TeletextRow[] = [];
  body.push(blankRow());
  body.push(
    bannerBarRow(
      f.mode === 'edit' ? `EDIT PROJECT P${f.page}` : 'REGISTER NEW TELETEXT PROJECT',
      'blue',
      'green'
    )
  );
  body.push(blankRow());

  body.push(
    compileTeletextRow([
      ttx.alpha('cyan'),
      ttx.text('PAGE #:'),
      ...(f.mode === 'edit'
        ? [ttx.alpha('yellow'), ttx.text(fitText(f.page, 5))]
        : [
            ttx.alpha('blue'),
            ttx.newBg(),
            ttx.alpha(f.activeField === 'page' ? 'white' : 'yellow'),
            makeInputToken(
              'page',
              f.page,
              3,
              f.activeField === 'page',
              3,
              f.activeField === 'page' ? opts.activeCaret : undefined
            ),
            ttx.blackBg(),
          ]),
      ttx.alpha('cyan'),
      ttx.text('YEAR:'),
      ttx.alpha('blue'),
      ttx.newBg(),
      ttx.alpha(f.activeField === 'year' ? 'white' : 'yellow'),
      makeInputToken(
        'year',
        f.year,
        4,
        f.activeField === 'year',
        4,
        f.activeField === 'year' ? opts.activeCaret : undefined
      ),
      ttx.blackBg(),
    ])
  );
  body.push(blankRow());

  body.push(
    compileTeletextRow([
      ttx.alpha('cyan'),
      ttx.text('TITLE :'),
      ttx.alpha('blue'),
      ttx.newBg(),
      ttx.alpha(f.activeField === 'title' ? 'white' : 'yellow'),
      makeInputToken(
        'title',
        f.title,
        14,
        f.activeField === 'title',
        14,
        f.activeField === 'title' ? opts.activeCaret : undefined
      ),
      ttx.blackBg(),
      ttx.alpha('cyan'),
      ttx.text('(MAX 14)'),
    ])
  );
  body.push(blankRow());

  body.push(
    compileTeletextRow([
      ttx.alpha('cyan'),
      ttx.text('TAG   :'),
      ttx.alpha('blue'),
      ttx.newBg(),
      ttx.alpha(f.activeField === 'shortDesc' ? 'white' : 'yellow'),
      makeInputToken(
        'shortDesc',
        f.shortDesc,
        18,
        f.activeField === 'shortDesc',
        18,
        f.activeField === 'shortDesc' ? opts.activeCaret : undefined
      ),
      ttx.blackBg(),
    ])
  );
  body.push(blankRow());

  const catTokens: TeletextToken[] = [
    ttx.alpha('cyan'),
    ttx.text('TYPE  :'),
  ];
  CATEGORIES.forEach((cat) => {
    const selected = f.category === cat;
    const catOpts = {
      action: { type: 'selectCategory' as const, category: cat },
      ariaLabel: `Select category ${cat}`,
    };
    if (selected) {
      catTokens.push(
        ttx.alpha('yellow'),
        ttx.newBg(catOpts),
        ttx.alpha('blue', catOpts),
        ttx.text(cat + ' ', catOpts),
        ttx.blackBg()
      );
    } else {
      catTokens.push(
        ttx.alpha('white', catOpts),
        ttx.text(cat, catOpts)
      );
    }
  });
  body.push(compileTeletextRow(catTokens));
  body.push(blankRow());

  body.push(
    compileTeletextRow([
      ttx.alpha('cyan'),
      ttx.text('URL :'),
      ttx.alpha('blue'),
      ttx.newBg(),
      ttx.alpha(f.activeField === 'url' ? 'white' : 'yellow'),
      makeInputToken(
        'url',
        f.url,
        29,
        f.activeField === 'url',
        512,
        f.activeField === 'url' ? opts.activeCaret : undefined
      ),
      ttx.blackBg(),
    ])
  );
  body.push(blankRow());

  const OVERVIEW_WIDTH = 33;
  const OVERVIEW_VISIBLE_ROWS = 3;
  const OVERVIEW_MAX_LEN = 216;
  const noteLines = layoutNotesLines(f.notes, OVERVIEW_WIDTH);
  const maxNotesScroll = Math.max(0, noteLines.length - OVERVIEW_VISIBLE_ROWS);
  const notesScrollTop = Math.max(
    0,
    Math.min(opts.notesScrollTop ?? 0, maxNotesScroll)
  );
  const isNotes = f.activeField === 'notes';
  const notesCursor = Math.max(
    0,
    Math.min(
      isNotes && typeof opts.activeCaret === 'number' ? opts.activeCaret : f.notes.length,
      f.notes.length
    )
  );
  const activeNoteLineIdx = getLineIndexForCaret(noteLines, notesCursor);
  const scrollbarMasks = computeScrollbarMasks(
    noteLines.length,
    OVERVIEW_VISIBLE_ROWS,
    notesScrollTop
  );

  if (noteLines.length > OVERVIEW_VISIBLE_ROWS) {
    const rangeLabel = `L${notesScrollTop + 1}-${Math.min(
      noteLines.length,
      notesScrollTop + OVERVIEW_VISIBLE_ROWS
    )}/${noteLines.length}`;
    const labelText = fitText('OVERVIEW NOTES:', 38 - rangeLabel.length);
    body.push(
      compileTeletextRow([
        ttx.alpha('cyan'),
        ttx.text(labelText),
        ttx.alpha('yellow'),
        ttx.text(rangeLabel),
      ])
    );
  } else {
    body.push(textRow('OVERVIEW NOTES (MAX 216):', 'cyan'));
  }

  for (let visIdx = 0; visIdx < OVERVIEW_VISIBLE_ROWS; visIdx++) {
    const lineIdx = notesScrollTop + visIdx;
    const line = noteLines[lineIdx];
    const lineText = line ? line.text : '';
    const isLastLine = lineIdx === noteLines.length - 1;
    const cursorOnThisLine =
      isNotes && line !== undefined && lineIdx === activeNoteLineIdx;
    const cursorCol = cursorOnThisLine
      ? Math.max(0, Math.min(notesCursor - line.start, OVERVIEW_WIDTH))
      : undefined;
    const lineOffset = line ? line.start : f.notes.length;
    const lineMaxCaret = line
      ? isLastLine
        ? f.notes.length
        : Math.max(line.start, line.end - 1)
      : f.notes.length;

    const scrollDelta = visIdx === 0 ? -1 : visIdx === OVERVIEW_VISIBLE_ROWS - 1 ? 1 : 0;
    const scrollAction =
      noteLines.length > OVERVIEW_VISIBLE_ROWS
        ? {
            type: 'scrollNotes' as const,
            delta: scrollDelta !== 0 ? scrollDelta : notesScrollTop >= maxNotesScroll ? -1 : 1,
          }
        : undefined;
    const scrollAria =
      visIdx === 0
        ? 'Scroll overview up'
        : visIdx === OVERVIEW_VISIBLE_ROWS - 1
          ? 'Scroll overview down'
          : 'Scroll overview';

    body.push(
      compileTeletextRow([
        ttx.alpha('blue'),
        ttx.newBg(),
        ttx.alpha(isNotes ? 'white' : 'yellow'),
        ttx.text(fitText(lineText, OVERVIEW_WIDTH, isNotes ? ' ' : '.') + ' ', {
          action: { type: 'focusField', fieldId: 'notes' },
          inputField: {
            id: 'notes',
            value: f.notes,
            maxLength: OVERVIEW_MAX_LEN,
            active: isNotes,
            cursorIndex: cursorCol,
            charOffset: lineOffset,
            maxCaret: lineMaxCaret,
            mountInput: visIdx === 0,
          },
        }),
        ttx.mosaic('cyan', { action: scrollAction, ariaLabel: scrollAction ? scrollAria : undefined }),
        ttx.sixels([scrollbarMasks[visIdx]], {
          action: scrollAction,
          ariaLabel: scrollAction ? scrollAria : undefined,
        }),
        ttx.blackBg(),
      ])
    );
  }

  body.push(blankRow());
  if (opts.isSaving) {
    body.push(textRow('SAVING TO CLOUD...', 'yellow'));
  } else if (f.errorMsg) {
    body.push(textRow('! ' + f.errorMsg, 'red'));
  } else {
    body.push(textRow('EDITS SAVE GLOBALLY TO CLOUD', 'cyan'));
  }
  body.push(blankRow());

  const saveOpts = {
    action: { type: 'submitForm' as const },
    ariaLabel: 'Save project',
  };
  const cancelOpts = {
    action: { type: 'cancelForm' as const },
    ariaLabel: 'Cancel form',
  };
  body.push(
    compileTeletextRow([
      ttx.alpha('green'),
      ttx.newBg(saveOpts),
      ttx.alpha('blue', saveOpts),
      ttx.text(opts.isSaving ? 'SAVING...    ' : 'SAVE PROJECT ', saveOpts),
      ttx.blackBg(),
      ttx.alpha('red'),
      ttx.newBg(cancelOpts),
      ttx.alpha('white', cancelOpts),
      ttx.text('CANCEL ', cancelOpts),
      ttx.blackBg(),
    ])
  );

  const fastext = buildFastextRow([
    { label: 'Cancel', fg: 'white', bg: 'red', action: { type: 'cancelForm' } },
    { label: 'Save', fg: 'blue', bg: 'green', action: { type: 'submitForm' } },
    { label: 'P300', fg: 'blue', bg: 'yellow', action: { type: 'page', page: '300' } },
    { label: 'P100', fg: 'blue', bg: 'cyan', action: { type: 'page', page: '100' } },
  ]);

  return [header, ...padRowsTo(body, 22), fastext];
}

function buildNotFoundPage(opts: BuildPageOptions): TeletextRow[] {
  const indicator = getHeaderIndicator(opts);
  const header = buildHeaderRow({
    indicatorText: indicator.text,
    indicatorFg: indicator.fg,
    currentPage: opts.currentPage,
    clock: opts.clock,
    onClickIndicatorAction: { type: 'focusField', fieldId: '__page_tune__' },
  });

  const body = padRowsTo(
    [
      blankRow(),
      bannerBarRow('PAGE NOT FOUND', 'white', 'red'),
      blankRow(),
      textRow(`NO SERVICE PAGE AT P${opts.currentPage}.`, 'yellow'),
      blankRow(),
      textRow('AVAILABLE MAGAZINES:', 'cyan'),
      blankRow(),
      indexEntryRow({ title: 'MAIN INDEX', desc: 'Teastop Home', page: '100', titleColor: 'yellow' }),
      indexEntryRow({ title: 'BRIDGER', desc: 'Service Browser', page: '101', titleColor: 'cyan' }),
      indexEntryRow({ title: 'MUTTLEE', desc: 'Multi-User Editor', page: '102', titleColor: 'cyan' }),
      indexEntryRow({ title: 'QUANT', desc: 'Colour Quantiser', page: '103', titleColor: 'cyan' }),
      indexEntryRow({ title: 'HOW-TO GUIDE', desc: 'View & Create', page: '201', titleColor: 'green' }),
      indexEntryRow({ title: 'PROJECT DIR', desc: 'All Projects', page: '300', titleColor: 'yellow' }),
      indexEntryRow({ title: 'ADD PROJECT', desc: 'Register Entry', page: '301', titleColor: 'yellow' }),
    ],
    22
  );

  const fastext = buildFastextRow([
    { label: 'P100Idx', fg: 'white', bg: 'red', action: { type: 'page', page: '100' } },
    { label: 'Bridger', fg: 'blue', bg: 'green', action: { type: 'page', page: '101' } },
    { label: 'P300', fg: 'blue', bg: 'yellow', action: { type: 'page', page: '300' } },
    { label: 'How-To', fg: 'blue', bg: 'cyan', action: { type: 'page', page: '201' } },
  ]);

  return [header, ...body, fastext];
}

function buildNewsflashPage(opts: BuildPageOptions): TeletextRow[] {
  const NEWSFLASH_WIDTH = 30;
  const NEWSFLASH_VISIBLE_ROWS = 6;
  const NEWSFLASH_MAX_LEN = 180;
  const CORNER_TL = 0b100000; // BR pixel connects down to SIXEL_RIGHT and right to SIXEL_BOT
  const CORNER_TR = 0b010000; // BL pixel connects down to SIXEL_LEFT and left to SIXEL_BOT
  const CORNER_BL = 0b000010; // TR pixel connects up to SIXEL_RIGHT and right to SIXEL_TOP
  const CORNER_BR = 0b000001; // TL pixel connects up to SIXEL_LEFT and left to SIXEL_TOP

  const indicator = getHeaderIndicator(opts);
  const header = buildHeaderRow({
    indicatorText: indicator.text,
    indicatorFg: indicator.fg,
    currentPage: '150',
    clock: opts.clock,
    onClickIndicatorAction: { type: 'focusField', fieldId: '__page_tune__' },
  });

  const lines = layoutNotesLines(opts.newsflashText, NEWSFLASH_WIDTH);
  const maxScroll = Math.max(0, lines.length - NEWSFLASH_VISIBLE_ROWS);
  const scrollTop = Math.max(0, Math.min(opts.newsflashScrollTop, maxScroll));
  const cursor = Math.max(
    0,
    Math.min(
      opts.isNewsflashActive && typeof opts.activeCaret === 'number'
        ? opts.activeCaret
        : opts.newsflashText.length,
      opts.newsflashText.length
    )
  );
  const activeLineIdx = getLineIndexForCaret(lines, cursor);

  const labelLeft = '  NEWSFLASH (NO LOGIN):';
  const labelRow =
    lines.length > NEWSFLASH_VISIBLE_ROWS
      ? compileTeletextRow([
          ttx.alpha('cyan'),
          ttx.text(
            fitText(
              ' NEWSFLASH (NO LOGIN):',
              32 -
                `L${scrollTop + 1}-${Math.min(
                  lines.length,
                  scrollTop + NEWSFLASH_VISIBLE_ROWS
                )}/${lines.length}`.length
            )
          ),
          ttx.alpha('yellow'),
          ttx.text(
            `L${scrollTop + 1}-${Math.min(
              lines.length,
              scrollTop + NEWSFLASH_VISIBLE_ROWS
            )}/${lines.length}`
          ),
        ])
      : compileTeletextRow([
          ttx.alpha('cyan'),
          ttx.text(fitText(labelLeft, 39)),
        ]);

  // Top blue sixel border spanning cols 2..36 (35 cols wide exact)
  const topBorder = compileTeletextRow([
    ttx.text(' '),
    ttx.mosaic('blue'),
    ttx.sixels([CORNER_TL, ...Array(33).fill(SIXEL_BOT), CORNER_TR]),
  ]);

  // 6 editable text rows inside the 35x8 blue-bordered overlay box (rows 15..20)
  const boxRows: TeletextRow[] = [];
  for (let visIdx = 0; visIdx < NEWSFLASH_VISIBLE_ROWS; visIdx++) {
    const lineIdx = scrollTop + visIdx;
    const line = lines[lineIdx];
    const lineText = line ? line.text : '';
    const isLastLine = lineIdx === lines.length - 1;
    const cursorOnThisLine =
      opts.isNewsflashActive && line !== undefined && lineIdx === activeLineIdx;
    const cursorCol = cursorOnThisLine
      ? Math.max(0, Math.min(cursor - line.start, NEWSFLASH_WIDTH))
      : undefined;
    const lineOffset = line ? line.start : opts.newsflashText.length;
    const lineMaxCaret = line
      ? isLastLine
        ? opts.newsflashText.length
        : Math.max(line.start, line.end - 1)
      : opts.newsflashText.length;

    boxRows.push(
      compileTeletextRow([
        ttx.text(' '),
        ttx.mosaic('blue'),
        ttx.sixels([SIXEL_RIGHT]),
        ttx.alpha('white', {
          action: { type: 'focusField', fieldId: 'newsflash' },
          ariaLabel: 'Edit newsflash message',
        }),
        ttx.text(fitText(lineText, NEWSFLASH_WIDTH, ' ') + ' ', {
          action: { type: 'focusField', fieldId: 'newsflash' },
          ariaLabel: 'Edit newsflash message',
          inputField: {
            id: 'newsflash',
            value: opts.newsflashText,
            maxLength: NEWSFLASH_MAX_LEN,
            active: opts.isNewsflashActive,
            cursorIndex: cursorCol,
            charOffset: lineOffset,
            maxCaret: lineMaxCaret,
            mountInput: visIdx === 0,
          },
        }),
        ttx.mosaic('blue'),
        ttx.sixels([SIXEL_LEFT]),
      ])
    );
  }

  // Bottom blue sixel border spanning cols 2..36 (35 cols wide exact)
  const bottomBorder = compileTeletextRow([
    ttx.text(' '),
    ttx.mosaic('blue'),
    ttx.sixels([CORNER_BL, ...Array(33).fill(SIXEL_TOP), CORNER_BR]),
  ]);

  const saveOpts = {
    action: { type: 'saveNewsflash' as const },
    ariaLabel: 'Save newsflash message',
  };
  const clearOpts = {
    action: { type: 'clearNewsflash' as const },
    ariaLabel: 'Clear newsflash message',
  };
  const statusFg: TeletextFgColor = opts.newsflashStatusMsg.includes('ERROR')
    ? 'red'
    : opts.newsflashStatusMsg.includes('SAVING') ||
        opts.newsflashStatusMsg.includes('UNSAVED')
      ? 'yellow'
      : 'green';

  const controlRow = compileTeletextRow([
    ttx.text('  '),
    ttx.alpha('green'),
    ttx.newBg(saveOpts),
    ttx.alpha('blue', saveOpts),
    ttx.text('SAVE ', saveOpts),
    ttx.blackBg(),
    ttx.alpha('red'),
    ttx.newBg(clearOpts),
    ttx.alpha('white', clearOpts),
    ttx.text('CLEAR ', clearOpts),
    ttx.blackBg(),
    ttx.alpha(statusFg),
    ttx.text(fitText(opts.newsflashStatusMsg, 18)),
  ]);

  const fastext = buildFastextRow([
    { label: 'P100Idx', fg: 'white', bg: 'red', action: { type: 'page', page: '100' } },
    { label: 'Save', fg: 'blue', bg: 'green', action: { type: 'saveNewsflash' } },
    { label: 'Clear', fg: 'blue', bg: 'yellow', action: { type: 'clearNewsflash' } },
    { label: 'Dir300', fg: 'blue', bg: 'cyan', action: { type: 'page', page: '300' } },
  ]);

  return [
    header,
    ...doubleHeightBannerRows('NEWSFLASH - OPEN MESSAGE BOX', 'yellow', 'blue'),
    ...Array.from({ length: 10 }, () => blankRow()),
    labelRow,
    topBorder,
    ...boxRows,
    bottomBorder,
    controlRow,
    fastext,
  ];
}

function buildServicesIndexPage(opts: BuildPageOptions): {
  rows: TeletextRow[];
  totalSubpages: number;
} {
  const sorted = [...opts.services].sort((a, b) => a.page.localeCompare(b.page));
  const perPage = 10;
  const totalSubpages = Math.max(1, Math.ceil(sorted.length / perPage));
  const sub = ((opts.subpageIndex % totalSubpages) + totalSubpages) % totalSubpages;
  const pageItems = sorted.slice(sub * perPage, (sub + 1) * perPage);

  const indicator = getHeaderIndicator(opts);
  const header = buildHeaderRow({
    indicatorText: indicator.text,
    indicatorFg: indicator.fg,
    currentPage: '400',
    subpageLabel: totalSubpages > 1 ? `${sub + 1}/${totalSubpages}` : undefined,
    clock: opts.clock,
    onClickIndicatorAction: { type: 'focusField', fieldId: '__page_tune__' },
  });

  const body: TeletextRow[] = [
    ...doubleHeightBannerRows('BROWSABLE TELETEXT SERVICES', 'yellow', 'blue'),
    blankRow(),
    textRow('LIVE BROADCASTER & WEB SERVICES:', 'cyan'),
    mosaicDividerRow('cyan'),
  ];

  if (pageItems.length === 0) {
    body.push(blankRow());
    body.push(textRow('NO SERVICES LISTED YET.', 'yellow'));
    body.push(blankRow());
    body.push(textRow('ADD ONE ON PAGE 401.', 'white'));
  } else {
    for (const svc of pageItems) {
      const descSnippet = svc.description.replace(/\s+/g, ' ').trim().slice(0, 18);
      body.push(
        indexEntryRow({
          title: svc.title,
          desc: descSnippet || 'Live Service',
          page: svc.page,
          titleColor: 'cyan',
        })
      );
    }
  }

  while (body.length < 17) body.push(blankRow());
  body.push(mosaicDividerRow('cyan'));

  const addOpts = {
    action: { type: 'page' as const, page: '401' },
    ariaLabel: 'Add new browsable service on page 401',
  };
  const actionTokens: TeletextToken[] = [
    ttx.alpha('green'),
    ttx.newBg(addOpts),
    ttx.alpha('blue', addOpts),
    ttx.text('+ ADD P401 ', addOpts),
    ttx.blackBg(),
  ];

  if (!opts.userUid) {
    const signOpts = {
      action: { type: 'signIn' as const },
      ariaLabel: 'Sign in with Google to add or edit services',
    };
    actionTokens.push(
      ttx.alpha('yellow'),
      ttx.newBg(signOpts),
      ttx.alpha('blue', signOpts),
      ttx.text('SIGN IN (GOOGLE) ', signOpts),
      ttx.blackBg()
    );
  } else {
    const outOpts = {
      action: { type: 'signOut' as const },
      ariaLabel: 'Sign out',
    };
    actionTokens.push(
      ttx.alpha('red'),
      ttx.newBg(outOpts),
      ttx.alpha('white', outOpts),
      ttx.text('SIGN OUT ', outOpts),
      ttx.blackBg()
    );
  }

  body.push(compileTeletextRow(actionTokens));
  body.push(blankRow());
  body.push(
    textRow(
      opts.cloudStatusMsg
        ? opts.cloudStatusMsg
        : totalSubpages > 1
          ? `SUBPAGE ${sub + 1}/${totalSubpages} - LEFT/RIGHT OR YELLOW`
          : 'CLICK ANY SERVICE TO OPEN DETAILS',
      opts.cloudStatusMsg ? 'yellow' : 'green'
    )
  );

  const fastext = buildFastextRow([
    { label: 'P100Idx', fg: 'white', bg: 'red', action: { type: 'page', page: '100' } },
    { label: '+ Add', fg: 'blue', bg: 'green', action: { type: 'page', page: '401' } },
    {
      label: totalSubpages > 1 ? `Pg${sub + 1}/${totalSubpages}` : 'Flash',
      fg: 'blue',
      bg: 'yellow',
      action:
        totalSubpages > 1
          ? { type: 'subpage', delta: 1 }
          : { type: 'page', page: '150' },
    },
    { label: 'Dir300', fg: 'blue', bg: 'cyan', action: { type: 'page', page: '300' } },
  ]);

  const pagedBody = withSubpageIndex(padRowsTo(body, 22), sub, totalSubpages);
  return {
    rows: [header, ...pagedBody, fastext],
    totalSubpages,
  };
}

function buildServiceFormPage(opts: BuildPageOptions): TeletextRow[] {
  const f = opts.serviceFormState;
  const indicator = getHeaderIndicator(opts);
  const header = buildHeaderRow({
    indicatorText: indicator.text,
    indicatorFg: indicator.fg,
    currentPage: '401',
    clock: opts.clock,
    onClickIndicatorAction: { type: 'focusField', fieldId: '__page_tune__' },
  });

  if (!opts.userUid) {
    const signOpts = {
      action: { type: 'signIn' as const },
      ariaLabel: 'Sign in with Google',
    };
    const backOpts = {
      action: { type: 'page' as const, page: '400' },
      ariaLabel: 'Back to services index page 400',
    };
    const gateBody = padRowsTo(
      [
        blankRow(),
        bannerBarRow('GLOBAL SERVICE EDITOR', 'blue', 'green'),
        blankRow(),
        textRow('SIGN IN WITH GOOGLE TO ADD OR EDIT', 'cyan'),
        textRow('LIVE TELETEXT SERVICES (402-499).', 'cyan'),
        blankRow(),
        textRow('* URLS STAY HIDDEN ON VIEW PAGES.', 'white'),
        textRow('* ONLY THE CAPTION LINK IS SHOWN.', 'white'),
        blankRow(),
        mosaicDividerRow('cyan'),
        blankRow(),
        compileTeletextRow([
          ttx.alpha('green'),
          ttx.newBg(signOpts),
          ttx.alpha('blue', signOpts),
          ttx.text('SIGN IN WITH GOOGLE ', signOpts),
          ttx.blackBg(),
          ttx.alpha('red'),
          ttx.newBg(backOpts),
          ttx.alpha('white', backOpts),
          ttx.text('BACK P400 ', backOpts),
          ttx.blackBg(),
        ]),
        blankRow(),
        f.errorMsg ? textRow('! ' + f.errorMsg, 'red') : blankRow(),
      ],
      22
    );

    const gateFastext = buildFastextRow([
      { label: 'Svc400', fg: 'white', bg: 'red', action: { type: 'page', page: '400' } },
      { label: 'Sign In', fg: 'blue', bg: 'green', action: { type: 'signIn' } },
      { label: 'Dir300', fg: 'blue', bg: 'yellow', action: { type: 'page', page: '300' } },
      { label: 'P100', fg: 'blue', bg: 'cyan', action: { type: 'page', page: '100' } },
    ]);

    return [header, ...gateBody, gateFastext];
  }

  const DESC_WIDTH = 33;
  const DESC_VISIBLE_ROWS = 3;
  const DESC_MAX_LEN = 240;
  const descLines = layoutNotesLines(f.description, DESC_WIDTH);
  const maxDescScroll = Math.max(0, descLines.length - DESC_VISIBLE_ROWS);
  const descScrollTop = Math.max(
    0,
    Math.min(opts.serviceDescScrollTop, maxDescScroll)
  );
  const isDesc = f.activeField === 'svcDesc';
  const descCursor = Math.max(
    0,
    Math.min(
      isDesc && typeof opts.activeCaret === 'number'
        ? opts.activeCaret
        : f.description.length,
      f.description.length
    )
  );
  const activeDescLineIdx = getLineIndexForCaret(descLines, descCursor);
  const scrollbarMasks = computeScrollbarMasks(
    descLines.length,
    DESC_VISIBLE_ROWS,
    descScrollTop
  );

  const body: TeletextRow[] = [
    blankRow(),
    bannerBarRow(
      f.mode === 'edit'
        ? `EDIT SERVICE P${f.page}`
        : 'REGISTER BROWSABLE SERVICE',
      'blue',
      'green'
    ),
    blankRow(),
    compileTeletextRow([
      ttx.alpha('cyan'),
      ttx.text('PAGE#:'),
      ...(f.mode === 'edit'
        ? [ttx.alpha('yellow'), ttx.text(fitText(f.page, 5))]
        : [
            ttx.alpha('blue'),
            ttx.newBg(),
            ttx.alpha(f.activeField === 'svcPage' ? 'white' : 'yellow'),
            makeInputToken(
              'svcPage',
              f.page,
              3,
              f.activeField === 'svcPage',
              3,
              f.activeField === 'svcPage' ? opts.activeCaret : undefined
            ),
            ttx.blackBg(),
          ]),
      ttx.alpha('cyan'),
      ttx.text(' (402-499)'),
    ]),
    blankRow(),
    compileTeletextRow([
      ttx.alpha('cyan'),
      ttx.text('TITLE:'),
      ttx.alpha('blue'),
      ttx.newBg(),
      ttx.alpha(f.activeField === 'svcTitle' ? 'white' : 'yellow'),
      makeInputToken(
        'svcTitle',
        f.title,
        14,
        f.activeField === 'svcTitle',
        14,
        f.activeField === 'svcTitle' ? opts.activeCaret : undefined
      ),
      ttx.blackBg(),
      ttx.alpha('cyan'),
      ttx.text(' (MAX 14)'),
    ]),
    blankRow(),
    ...(() => {
      const makeTypeTokens = (
        prefix: TeletextToken[],
        types: ServiceType[],
        padSelected = true
      ): TeletextToken[] => {
        const tokens: TeletextToken[] = [...prefix];
        for (const st of types) {
          const label = st.toUpperCase();
          const selected = f.serviceType === st;
          const stOpts = {
            action: { type: 'selectServiceType' as const, serviceType: st },
            ariaLabel: `Select service type ${st}`,
          };
          if (selected) {
            tokens.push(
              ttx.alpha('yellow'),
              ttx.newBg(stOpts),
              ttx.alpha('blue', stOpts),
              ttx.text(padSelected ? label + ' ' : label, stOpts),
              ttx.blackBg()
            );
          } else {
            tokens.push(ttx.alpha('white', stOpts), ttx.text(label, stOpts));
          }
        }
        return tokens;
      };
      return [
        compileTeletextRow(
          makeTypeTokens(
            [ttx.alpha('cyan'), ttx.text('TYPE:')],
            SERVICE_TYPE_ROW_1,
            false
          )
        ),
        compileTeletextRow(makeTypeTokens([ttx.text('  ')], SERVICE_TYPE_ROW_2)),
      ];
    })(),
    blankRow(),
    compileTeletextRow([
      ttx.alpha('cyan'),
      ttx.text('CAP  :'),
      ttx.alpha('blue'),
      ttx.newBg(),
      ttx.alpha(f.activeField === 'svcCaption' ? 'white' : 'yellow'),
      makeInputToken(
        'svcCaption',
        f.linkCaption,
        28,
        f.activeField === 'svcCaption',
        34,
        f.activeField === 'svcCaption' ? opts.activeCaret : undefined
      ),
      ttx.blackBg(),
    ]),
    blankRow(),
    compileTeletextRow([
      ttx.alpha('cyan'),
      ttx.text('URL  :'),
      ttx.alpha('blue'),
      ttx.newBg(),
      ttx.alpha(f.activeField === 'svcUrl' ? 'white' : 'yellow'),
      makeInputToken(
        'svcUrl',
        f.url,
        28,
        f.activeField === 'svcUrl',
        512,
        f.activeField === 'svcUrl' ? opts.activeCaret : undefined
      ),
      ttx.blackBg(),
    ]),
    blankRow(),
  ];

  if (descLines.length > DESC_VISIBLE_ROWS) {
    const rangeLabel = `L${descScrollTop + 1}-${Math.min(
      descLines.length,
      descScrollTop + DESC_VISIBLE_ROWS
    )}/${descLines.length}`;
    body.push(
      compileTeletextRow([
        ttx.alpha('cyan'),
        ttx.text(fitText('DESCRIPTION:', 38 - rangeLabel.length)),
        ttx.alpha('yellow'),
        ttx.text(rangeLabel),
      ])
    );
  } else {
    body.push(textRow('DESCRIPTION (MAX 240):', 'cyan'));
  }

  for (let visIdx = 0; visIdx < DESC_VISIBLE_ROWS; visIdx++) {
    const lineIdx = descScrollTop + visIdx;
    const line = descLines[lineIdx];
    const lineText = line ? line.text : '';
    const isLastLine = lineIdx === descLines.length - 1;
    const cursorOnThisLine =
      isDesc && line !== undefined && lineIdx === activeDescLineIdx;
    const cursorCol = cursorOnThisLine
      ? Math.max(0, Math.min(descCursor - line.start, DESC_WIDTH))
      : undefined;
    const lineOffset = line ? line.start : f.description.length;
    const lineMaxCaret = line
      ? isLastLine
        ? f.description.length
        : Math.max(line.start, line.end - 1)
      : f.description.length;

    const scrollDelta = visIdx === 0 ? -1 : visIdx === DESC_VISIBLE_ROWS - 1 ? 1 : 0;
    const scrollAction =
      descLines.length > DESC_VISIBLE_ROWS
        ? {
            type: 'scrollServiceDesc' as const,
            delta:
              scrollDelta !== 0
                ? scrollDelta
                : descScrollTop >= maxDescScroll
                  ? -1
                  : 1,
          }
        : undefined;
    const scrollAria =
      visIdx === 0
        ? 'Scroll description up'
        : visIdx === DESC_VISIBLE_ROWS - 1
          ? 'Scroll description down'
          : 'Scroll description';

    body.push(
      compileTeletextRow([
        ttx.alpha('blue'),
        ttx.newBg(),
        ttx.alpha(isDesc ? 'white' : 'yellow'),
        ttx.text(fitText(lineText, DESC_WIDTH, isDesc ? ' ' : '.') + ' ', {
          action: { type: 'focusField', fieldId: 'svcDesc' },
          inputField: {
            id: 'svcDesc',
            value: f.description,
            maxLength: DESC_MAX_LEN,
            active: isDesc,
            cursorIndex: cursorCol,
            charOffset: lineOffset,
            maxCaret: lineMaxCaret,
            mountInput: visIdx === 0,
          },
        }),
        ttx.mosaic('cyan', {
          action: scrollAction,
          ariaLabel: scrollAction ? scrollAria : undefined,
        }),
        ttx.sixels([scrollbarMasks[visIdx]], {
          action: scrollAction,
          ariaLabel: scrollAction ? scrollAria : undefined,
        }),
        ttx.blackBg(),
      ])
    );
  }

  body.push(blankRow());
  if (opts.isSaving) {
    body.push(textRow('SAVING SERVICE TO CLOUD...', 'yellow'));
  } else if (f.errorMsg) {
    body.push(textRow('! ' + f.errorMsg, 'red'));
  } else {
    body.push(textRow('URL STAYS HIDDEN - CAPTION SHOWS', 'cyan'));
  }
  body.push(blankRow());

  const saveOpts = {
    action: { type: 'submitServiceForm' as const },
    ariaLabel: 'Save browsable service',
  };
  const cancelOpts = {
    action: { type: 'cancelServiceForm' as const },
    ariaLabel: 'Cancel service form',
  };
  body.push(
    compileTeletextRow([
      ttx.alpha('green'),
      ttx.newBg(saveOpts),
      ttx.alpha('blue', saveOpts),
      ttx.text(opts.isSaving ? 'SAVING...    ' : 'SAVE SERVICE ', saveOpts),
      ttx.blackBg(),
      ttx.alpha('red'),
      ttx.newBg(cancelOpts),
      ttx.alpha('white', cancelOpts),
      ttx.text('CANCEL ', cancelOpts),
      ttx.blackBg(),
    ])
  );

  const fastext = buildFastextRow([
    { label: 'Cancel', fg: 'white', bg: 'red', action: { type: 'cancelServiceForm' } },
    { label: 'Save', fg: 'blue', bg: 'green', action: { type: 'submitServiceForm' } },
    { label: 'Svc400', fg: 'blue', bg: 'yellow', action: { type: 'page', page: '400' } },
    { label: 'P100', fg: 'blue', bg: 'cyan', action: { type: 'page', page: '100' } },
  ]);

  return [header, ...padRowsTo(body, 22), fastext];
}

function buildServiceDetailPage(
  service: TeletextService,
  opts: BuildPageOptions
): TeletextRow[] {
  const indicator = getHeaderIndicator(opts);
  const header = buildHeaderRow({
    indicatorText: indicator.text,
    indicatorFg: indicator.fg,
    currentPage: service.page,
    clock: opts.clock,
    onClickIndicatorAction: { type: 'focusField', fieldId: '__page_tune__' },
  });

  const body: TeletextRow[] = [
    ...doubleHeightBannerRows(service.title, 'yellow', 'blue'),
    blankRow(),
    compileTeletextRow([
      ttx.alpha('cyan'),
      ttx.text('TYPE:'),
      ttx.alpha('yellow'),
      ttx.text(service.serviceType.toUpperCase()),
    ]),
    blankRow(),
    textRow('DESCRIPTION:', 'cyan'),
  ];

  const descLines = wrapWords(service.description, 38).slice(0, 7);
  for (const line of descLines) {
    body.push(textRow(line, 'white'));
  }

  while (body.length < 13) body.push(blankRow());

  body.push(mosaicDividerRow('cyan'));
  body.push(textRow('CLICK BELOW TO LAUNCH SERVICE:', 'cyan'));

  // Only the link caption is rendered visually; the destination URL is intentionally hidden.
  const captionLabel = service.linkCaption.slice(0, 34);
  const openOpts = {
    action: { type: 'url' as const, url: service.url },
    ariaLabel: captionLabel,
  };
  body.push(
    compileTeletextRow([
      ttx.alpha('green'),
      ttx.newBg(openOpts),
      ttx.alpha('blue', openOpts),
      ttx.text(captionLabel + ' ', openOpts),
      ttx.blackBg(),
    ])
  );

  body.push(blankRow());

  const canEdit =
    Boolean(opts.userUid) &&
    (opts.isAdmin ||
      (!service.isCore && (!service.authorId || service.authorId === opts.userUid)));
  const canDelete =
    Boolean(opts.userUid) &&
    !service.isCore &&
    Boolean(service.isCloud) &&
    (opts.isAdmin || service.authorId === opts.userUid);

  const actionTokens: TeletextToken[] = [];
  if (!opts.userUid) {
    const signInOpts = {
      action: { type: 'signIn' as const },
      ariaLabel: 'Sign in with Google to edit service',
    };
    actionTokens.push(
      ttx.alpha('cyan'),
      ttx.newBg(signInOpts),
      ttx.alpha('blue', signInOpts),
      ttx.text('SIGN IN TO EDIT ', signInOpts),
      ttx.blackBg()
    );
  } else if (canEdit) {
    const editOpts = {
      action: { type: 'editService' as const, page: service.page },
      ariaLabel: `Edit service ${service.title}`,
    };
    actionTokens.push(
      ttx.alpha('cyan'),
      ttx.newBg(editOpts),
      ttx.alpha('blue', editOpts),
      ttx.text('EDIT ENTRY ', editOpts),
      ttx.blackBg()
    );
    if (canDelete) {
      const delOpts = {
        action: { type: 'deleteService' as const, page: service.page },
        ariaLabel: `Delete service ${service.title}`,
      };
      actionTokens.push(
        ttx.alpha('red'),
        ttx.newBg(delOpts),
        ttx.alpha('white', delOpts),
        ttx.text('DEL ', delOpts),
        ttx.blackBg()
      );
    }
  } else {
    actionTokens.push(
      ttx.alpha('cyan'),
      ttx.text(service.isCore ? 'CORE (ADMIN ONLY)' : 'READ ONLY')
    );
  }
  body.push(compileTeletextRow(actionTokens));
  body.push(blankRow());
  body.push(
    opts.cloudStatusMsg ? textRow(opts.cloudStatusMsg, 'yellow') : blankRow()
  );

  const sorted = [...opts.services].sort((a, b) => a.page.localeCompare(b.page));
  const idx = sorted.findIndex((s) => s.page === service.page);
  const nextSvc = sorted[(idx + 1) % sorted.length];

  const fastext = buildFastextRow([
    { label: 'Svc400', fg: 'white', bg: 'red', action: { type: 'page', page: '400' } },
    {
      label: nextSvc ? `P${nextSvc.page}` : 'Add401',
      fg: 'blue',
      bg: 'green',
      action: { type: 'page', page: nextSvc ? nextSvc.page : '401' },
    },
    { label: '+ Add', fg: 'blue', bg: 'yellow', action: { type: 'page', page: '401' } },
    { label: 'P100', fg: 'blue', bg: 'cyan', action: { type: 'page', page: '100' } },
  ]);

  return [header, ...padRowsTo(body, 22), fastext];
}

export function buildTeletextScreen(opts: BuildPageOptions): {
  rows: TeletextRow[];
  totalSubpages: number;
} {
  if (opts.currentPage === '100') {
    return { rows: buildP100(opts), totalSubpages: 1 };
  }

  if (opts.currentPage === '150') {
    return { rows: buildNewsflashPage(opts), totalSubpages: 1 };
  }

  if (opts.currentPage === '300') {
    return buildDirectoryPage(opts);
  }

  if (opts.currentPage === '301') {
    return { rows: buildFormPage(opts), totalSubpages: 1 };
  }

  if (opts.currentPage === '400') {
    return buildServicesIndexPage(opts);
  }

  if (opts.currentPage === '401') {
    return { rows: buildServiceFormPage(opts), totalSubpages: 1 };
  }

  const guide = GUIDE_PAGES[opts.currentPage];
  if (guide) {
    const totalSubpages = guide.subpages.length;
    const sub = ((opts.subpageIndex % totalSubpages) + totalSubpages) % totalSubpages;
    const indicator = getHeaderIndicator(opts);
    const header = buildHeaderRow({
      indicatorText: indicator.text,
      indicatorFg: indicator.fg,
      currentPage: guide.page,
      subpageLabel: totalSubpages > 1 ? `${sub + 1}/${totalSubpages}` : undefined,
      clock: opts.clock,
      onClickIndicatorAction: { type: 'focusField', fieldId: '__page_tune__' },
    });
    const fastext = buildFastextRow(guide.fastext);
    const pagedBody = withSubpageIndex(guide.subpages[sub].rows, sub, totalSubpages);
    return {
      rows: [header, ...pagedBody, fastext],
      totalSubpages,
    };
  }

  const project = opts.projects.find((p) => p.page === opts.currentPage);
  if (project) {
    return buildProjectDetailPage(project, opts);
  }

  const service = opts.services.find((s) => s.page === opts.currentPage);
  if (service) {
    return { rows: buildServiceDetailPage(service, opts), totalSubpages: 1 };
  }

  return { rows: buildNotFoundPage(opts), totalSubpages: 1 };
}

export interface ContextMenuOverlayOptions {
  currentPage: string;
  prevPage: string | null;
  nextPage: string;
  zxnetUrl: string;
  editTfUrl: string;
  anchorRow: number;
}

/**
 * Overlays a strict 40x24 Level 1 Teletext right-click navigation & export menu
 * positioned near the clicked row while preserving header, banner, and Fastext rows.
 */
export function overlayContextMenu(
  rows: TeletextRow[],
  opts: ContextMenuOverlayOptions
): TeletextRow[] {
  const { currentPage, prevPage, nextPage, zxnetUrl, editTfUrl, anchorRow } = opts;

  const menuRow = (tokens: TeletextToken[]): TeletextRow =>
    compileTeletextRow([
      ttx.text('      '),
      ttx.alpha('blue'),
      ttx.newBg({ isMenuItem: true }),
      ...tokens,
      ttx.blackBg(),
    ]);

  const backOpts = {
    action: { type: (prevPage ? 'menuBack' : 'dismissContextMenu') as 'menuBack' | 'dismissContextMenu' },
    ariaLabel: prevPage ? `Go back to page ${prevPage}` : 'No previous page in history',
    isMenuItem: true,
  };
  const nextOpts = {
    action: { type: 'menuNext' as const },
    ariaLabel: `Go to next existing page P${nextPage}`,
    isMenuItem: true,
  };
  const zxnetOpts = {
    action: { type: 'url' as const, url: zxnetUrl },
    ariaLabel: `Open P${currentPage} in ZXNet Teletext Editor in a new tab`,
    isMenuItem: true,
  };
  const editTfOpts = {
    action: { type: 'url' as const, url: editTfUrl },
    ariaLabel: `Open P${currentPage} in Edit.tf in a new tab`,
    isMenuItem: true,
  };
  const ttiOpts = {
    action: { type: 'viewTtiSource' as const },
    ariaLabel: `View .tti source for page P${currentPage}`,
    isMenuItem: true,
  };
  const closeOpts = {
    action: { type: 'dismissContextMenu' as const },
    ariaLabel: 'Close menu',
    isMenuItem: true,
  };

  const menuRows: TeletextRow[] = [
    menuRow([ttx.text(' '.repeat(24), { isMenuItem: true })]),
    menuRow([
      ttx.alpha('yellow', { isMenuItem: true }),
      ttx.text(fitText(` PAGE P${currentPage} MENU`, 23), { isMenuItem: true }),
    ]),
    menuRow([
      ttx.alpha('cyan', { isMenuItem: true }),
      ttx.text(' ' + '-'.repeat(21) + ' ', { isMenuItem: true }),
    ]),
    menuRow([
      ttx.alpha(prevPage ? 'white' : 'cyan', backOpts),
      ttx.text(
        fitText(prevPage ? ` BACK       (P${prevPage})` : ' BACK       (NONE)', 23),
        backOpts
      ),
    ]),
    menuRow([
      ttx.alpha('white', nextOpts),
      ttx.text(fitText(` NEXT       (P${nextPage})`, 23), nextOpts),
    ]),
    menuRow([
      ttx.alpha('green', zxnetOpts),
      ttx.text(fitText(' OPEN IN ZXNET', 23), zxnetOpts),
    ]),
    menuRow([
      ttx.alpha('green', editTfOpts),
      ttx.text(fitText(' OPEN IN EDIT.TF', 23), editTfOpts),
    ]),
    menuRow([
      ttx.alpha('yellow', ttiOpts),
      ttx.text(fitText(' VIEW TTI SOURCE', 23), ttiOpts),
    ]),
    menuRow([
      ttx.alpha('red', closeOpts),
      ttx.text(fitText(' CLOSE MENU', 23), closeOpts),
    ]),
    menuRow([ttx.text(' '.repeat(24), { isMenuItem: true })]),
  ];

  // Clamp top row to 3..12 so 10-row box never covers Row 0, DH banner (1-2), or Fastext (23).
  const top = Math.max(3, Math.min(anchorRow, 12));
  const out = [...rows];
  for (let i = 0; i < menuRows.length; i++) {
    out[top + i] = menuRows[i];
  }
  return out;
}

export interface TtiViewerOptions {
  currentPage: string;
  clock: string;
  pageBuffer: string;
  isPageInputActive: boolean;
  ttiLines: string[];
  scrollTop: number;
  statusMsg: string | null;
}

export const TTI_VIEWER_VISIBLE_ROWS = 16;

/**
 * Renders a strict 40x24 Level 1 Teletext .tti source viewer with vertical scrolling,
 * clipboard copy, and .tti file download controls.
 */
export function buildTtiViewerScreen(opts: TtiViewerOptions): TeletextRow[] {
  const totalLines = opts.ttiLines.length;
  const maxScroll = Math.max(0, totalLines - TTI_VIEWER_VISIBLE_ROWS);
  const start = Math.max(0, Math.min(opts.scrollTop, maxScroll));
  const end = Math.min(totalLines, start + TTI_VIEWER_VISIBLE_ROWS);

  const indicator =
    opts.pageBuffer.length > 0
      ? { text: 'P' + opts.pageBuffer.padEnd(3, '-'), fg: 'green' as TeletextFgColor }
      : opts.isPageInputActive
        ? { text: 'P___', fg: 'green' as TeletextFgColor }
        : { text: 'P' + opts.currentPage, fg: 'white' as TeletextFgColor };

  const header = buildHeaderRow({
    indicatorText: indicator.text,
    indicatorFg: indicator.fg,
    currentPage: opts.currentPage,
    subpageLabel: 'TTI',
    clock: opts.clock,
    onClickIndicatorAction: { type: 'focusField', fieldId: '__page_tune__' },
  });

  const infoRow = compileTeletextRow([
    ttx.alpha('cyan'),
    ttx.text(fitText(`LINES ${start + 1}-${Math.max(1, end)}/${totalLines}`, 22)),
    ttx.alpha('yellow', {
      action: { type: 'scrollTtiSource', delta: -4 },
      ariaLabel: 'Scroll TTI source up',
    }),
    ttx.text('UP ', {
      action: { type: 'scrollTtiSource', delta: -4 },
      ariaLabel: 'Scroll TTI source up',
    }),
    ttx.alpha('yellow', {
      action: { type: 'scrollTtiSource', delta: 4 },
      ariaLabel: 'Scroll TTI source down',
    }),
    ttx.text('DOWN', {
      action: { type: 'scrollTtiSource', delta: 4 },
      ariaLabel: 'Scroll TTI source down',
    }),
  ]);

  const codeRows: TeletextRow[] = [];
  for (let i = 0; i < TTI_VIEWER_VISIBLE_ROWS; i++) {
    const line = opts.ttiLines[start + i] ?? '';
    codeRows.push(textRow(line, 'white'));
  }

  const copyOpts = {
    action: { type: 'copyTtiSource' as const },
    ariaLabel: 'Copy .tti source to clipboard',
  };
  const saveOpts = {
    action: { type: 'downloadTtiSource' as const },
    ariaLabel: `Download P${opts.currentPage}.tti file`,
  };
  const closeOpts = {
    action: { type: 'closeTtiSource' as const },
    ariaLabel: 'Close TTI source viewer',
  };

  const controlRow = compileTeletextRow([
    ttx.alpha('green'),
    ttx.newBg(copyOpts),
    ttx.alpha('blue', copyOpts),
    ttx.text('COPY TTI ', copyOpts),
    ttx.blackBg(),
    ttx.alpha('cyan'),
    ttx.newBg(saveOpts),
    ttx.alpha('blue', saveOpts),
    ttx.text('SAVE .TTI ', saveOpts),
    ttx.blackBg(),
    ttx.alpha('red'),
    ttx.newBg(closeOpts),
    ttx.alpha('white', closeOpts),
    ttx.text('CLOSE ', closeOpts),
    ttx.blackBg(),
  ]);

  const statusRow = textRow(
    opts.statusMsg
      ? opts.statusMsg
      : 'UP/DOWN/WHEEL TO SCROLL  ^ = ESC (0X1B)',
    opts.statusMsg ? 'yellow' : 'green'
  );

  const fastext = buildFastextRow([
    { label: 'Close', fg: 'white', bg: 'red', action: { type: 'closeTtiSource' } },
    { label: 'Copy', fg: 'blue', bg: 'green', action: { type: 'copyTtiSource' } },
    {
      label: end >= totalLines ? 'Top' : 'More',
      fg: 'blue',
      bg: 'yellow',
      action: { type: 'scrollTtiSource', delta: end >= totalLines ? -maxScroll : 8 },
    },
    { label: 'Save', fg: 'blue', bg: 'cyan', action: { type: 'downloadTtiSource' } },
  ]);

  return [
    header,
    ...doubleHeightBannerRows(`TTI SOURCE - P${opts.currentPage}`, 'yellow', 'blue'),
    infoRow,
    ...codeRows,
    mosaicDividerRow('cyan'),
    controlRow,
    statusRow,
    fastext,
  ];
}


