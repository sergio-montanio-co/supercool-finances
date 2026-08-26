// Statement timestamps. The API sends UTC instants and the reader sits in a
// timezone, so the columns are local and the exact instant stays in `title`.
const DAY = new Intl.DateTimeFormat(undefined, {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});

const TIME = new Intl.DateTimeFormat(undefined, {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
});

function parse(iso: string): Date | null {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatDay(iso: string): string {
  const date = parse(iso);
  return date ? DAY.format(date) : iso;
}

export function formatTime(iso: string): string {
  const date = parse(iso);
  return date ? TIME.format(date) : '';
}
