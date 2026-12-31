// Which text may be changed: only text that a person would read.

const FIXED_NAME = /^(id|key|token|slug|type|status|url|image|index|query|params|tags|cursor|__.*)$|(Id|_id|Url|_url|Token|_token|Cursor|_cursor)$/;
const LINK_OR_PATH = /^([a-z][a-z0-9+.-]*:(?=\S)|\/|\.{1,2}\/|#|www\.)/i;
const DATE = /^\d{4}-\d\d(-\d\d)?([T ]|$)|^\d{1,2}[/.]\d{1,2}[/.]\d{2,4}$/;
const MONTH = '(jan(uary)?|feb(ruary)?|mar(ch)?|apr(il)?|may|june?|july?|aug(ust)?|sept?(ember)?|oct(ober)?|nov(ember)?|dec(ember)?)\\.?';
const DAY = '\\d{1,2}(st|nd|rd|th)?', WEEKDAY = '(mon|tues?|wed(nes)?|thu(rs)?|fri|sat(ur)?|sun)(day)?,?\\s+';
// Such as "Jan 5, 2026", "5 January" or "Mon, 05 Jan 2026 10:00:00 GMT". A page turns these into a date, and a longer one is not a date any more.
const DATE_IN_WORDS = new RegExp(`^(${WEEKDAY})?(${MONTH}\\s+${DAY}|${DAY}\\s+${MONTH}|${MONTH}(?=,?\\s+\\d{4}))(,?\\s+\\d{4})?(,?\\s+(at\\s+)?\\d{1,2}:\\d\\d.*)?$`, 'i');
const TIME = /^\d{1,2}(:\d\d){0,2}\s*[ap]\.?m\.?$/i;
const COLOUR = /^(#[0-9a-f]{3,8}|(rgb|hsl)a?\(.*\))$/i;
const CODE = /^\S*\d\S*$/; // no spaces and at least one digit, such as ORD-1042
const CONSTANT = /^[A-Z][A-Z_]+$/; // such as IN_PROGRESS or USD
// One plain word that starts with a small letter, such as morning, in_progress or half-day.
// Programs use these to pick an icon or a colour, so changing one crashes pages that are fine.
const CODE_WORD = /^[a-z][a-zA-Z]*([-_][a-zA-Z]+)*$/;
const CODE_NAME = /^([A-Z][a-z]+){2,}$/; // such as InProgress
// One word in a field with one of these names is nearly always one of a few fixed values, such as High or Admin.
const FIXED_VALUES = /(^|_|[a-z](?=[A-Z]))([Pp]riority|[Ss]everity|[Ll]evel|[Rr]ole|[Ss]tate|[Ss]tage|[Pp]hase|[Kk]ind|[Mm]ode|[Vv]ariant|[Tt]ier|[Vv]isibility|[Gg]ender)$/;

export function isReadable(name: string, value: unknown): value is string {
  if (typeof value !== 'string' || !/\p{L}/u.test(value)) return false;
  if (FIXED_NAME.test(name)) return false;
  const text = value.trim();
  if (FIXED_VALUES.test(name) && !/\s/.test(text)) return false;
  return ![LINK_OR_PATH, DATE, DATE_IN_WORDS, TIME, COLOUR, CODE, CONSTANT, CODE_WORD, CODE_NAME].some((rule) => rule.test(text));
}
