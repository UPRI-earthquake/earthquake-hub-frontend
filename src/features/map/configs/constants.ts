
export const STREAM_LINE_COLOR = '#0ea5e9';
export const STREAM_TITLE_COLOR = '#0ea5e9';

export const STREAM_EVENT_NAMES = [
  'SC_EVENT',
  'STATION_STATUS',
  'SC_STATION_STATUS',
  'SC_STATION',
  'SC_DEVICE',
  'DEVICE_STATUS',
  'STATION_EVENT',
  'SC_PICK',
] as const;

export type StreamEventName = typeof STREAM_EVENT_NAMES[number];

export const BUFFERED_STREAM_EVENT_NAMES: readonly StreamEventName[] = [
  'SC_EVENT',
  'STATION_STATUS',
];
