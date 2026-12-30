// Which text may be changed: only text that a person would read.

const FIXED_NAME = /^(id|key|token|slug|type|status|url|image|index|query|params|tags|cursor|__.*)$|(Id|_id|Url|_url|Token|_token|Cursor|_cursor)$/;
const LINK_OR_PATH = /^([a-z][a-z0-9+.-]*:|\/|\.{1,2}\/|#|www\.)/i;
const DATE = /^\d{4}-\d\d(-\d\d)?([T ]|$)|^\d{1,2}[/.]\d{1,2}[/.]\d{2,4}$/;
const COLOUR = /^(#[0-9a-f]{3,8}|(rgb|hsl)a?\(.*\))$/i;
const CODE = /^\S*\d\S*$/; // no spaces and at least one digit, such as ORD-1042
const CONSTANT = /^[A-Z][A-Z_]+$/; // such as IN_PROGRESS or USD
// One plain word that starts with a small letter, such as morning, in_progress or half-day.
// Programs use these to pick an icon or a colour, so changing one crashes pages that are fine.
const CODE_WORD = /^[a-z][a-zA-Z]*([-_][a-zA-Z]+)*$/;

export function isReadable(name: string, value: unknown): value is string {
  if (typeof value !== 'string' || !/\p{L}/u.test(value)) return false;
  if (FIXED_NAME.test(name)) return false;
  const text = value.trim();
  return ![LINK_OR_PATH, DATE, COLOUR, CODE, CONSTANT, CODE_WORD].some((rule) => rule.test(text));
}
