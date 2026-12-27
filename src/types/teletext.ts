export type TeletextFgColor =
  | 'red'
  | 'green'
  | 'yellow'
  | 'blue'
  | 'magenta'
  | 'cyan'
  | 'white';

export type TeletextColor = 'black' | TeletextFgColor;

export type ProjectCategory = 'TOOL' | 'GUIDE' | 'FEED' | 'ART' | 'SPEC';

export interface TeletextProject {
  page: string; // 3-digit page number, e.g. "101", "310"
  slug: string; // e.g. "bridger"
  title: string; // max 14 chars for index list
  shortDesc: string; // max 18 chars for index list
  category: ProjectCategory;
  year: string;
  url: string;
  summary: string[]; // lines wrapped to <= 38 chars
  highlights: string[]; // bullet lines <= 38 chars
  isCore?: boolean;
  isPublic?: boolean;
  authorId?: string;
  isCloud?: boolean;
}

export type ServiceType =
  | 'Broadcast'
  | 'Retro Repro'
  | 'Hobbyist'
  | 'Art'
  | 'Archive (static)'
  | 'Time Machine';

export interface TeletextService {
  page: string; // 3-digit page number in magazine 400 (402-499)
  title: string; // max 14 chars uppercase
  serviceType: ServiceType;
  description: string; // max 240 chars
  linkCaption: string; // max 34 chars (displayed clickable label; raw URL is hidden)
  url: string; // max 512 chars (hidden destination URL)
  isCore?: boolean;
  isPublic?: boolean;
  authorId?: string;
  isCloud?: boolean;
}

export interface TeletextRun {
  text: string;
  /**
   * Optional array of 6-bit SAA5050 sixel masks (0..63), one per character cell.
   */
  sixels?: number[];
  separated?: boolean;
  doubleHeight?: 'top' | 'bottom';
  /** Raw Level 1 Teletext 7-bit control code byte (0x01..0x1D) for control-code cells. */
  code?: number;
  fg: TeletextFgColor;
  bg: TeletextColor;
  action?:
    | { type: 'page'; page: string }
    | { type: 'subpage'; delta: number }
    | { type: 'url'; url: string }
    | { type: 'filter'; category: ProjectCategory | 'ALL' }
    | { type: 'edit'; page: string }
    | { type: 'editPg2'; page: string }
    | { type: 'savePg2' }
    | { type: 'cancelPg2' }
    | { type: 'delete'; page: string }
    | { type: 'syncDefaults' }
    | { type: 'signIn' }
    | { type: 'signOut' }
    | { type: 'submitForm' }
    | { type: 'cancelForm' }
    | { type: 'focusField'; fieldId: string; caret?: number }
    | { type: 'scrollNotes'; delta: number }
    | { type: 'selectCategory'; category: ProjectCategory }
    | { type: 'setSearch'; value: string }
    | { type: 'menuBack' }
    | { type: 'menuNext' }
    | { type: 'viewTtiSource' }
    | { type: 'closeTtiSource' }
    | { type: 'copyTtiSource' }
    | { type: 'downloadTtiSource' }
    | { type: 'scrollTtiSource'; delta: number }
    | { type: 'dismissContextMenu' }
    | { type: 'saveNewsflash' }
    | { type: 'clearNewsflash' }
    | { type: 'editService'; page: string }
    | { type: 'deleteService'; page: string }
    | { type: 'submitServiceForm' }
    | { type: 'cancelServiceForm' }
    | { type: 'scrollServiceDesc'; delta: number }
    | { type: 'selectServiceType'; serviceType: ServiceType };
  ariaLabel?: string;
  isFastext?: boolean;
  isMenuItem?: boolean;
  inputField?: {
    id: string;
    value: string;
    placeholder?: string;
    maxLength: number;
    active: boolean;
    cursorIndex?: number;
    charOffset?: number;
    maxCaret?: number;
    mountInput?: boolean;
  };
}

export type TeletextRow = TeletextRun[];

export interface TeletextSubpage {
  rows: TeletextRow[]; // Always strictly 24 rows, each summing to 40 cols
}

export interface StaticTeletextPage {
  page: string;
  title: string;
  subpages: TeletextSubpage[];
}
