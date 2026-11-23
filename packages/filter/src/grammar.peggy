// Filter text syntax (docs/spec/filters.md). Produces a raw tree; parse.ts resolves names and
// values against the user's properties and tasks. Regenerate the parser with `npm run gen`.
//
// Examples:
//   do <= today & open
//   do in this week & open & (#work | #vps | priority >= P2)
//   due <= fri & completed in last month
//   under:"Todo app" & !done
//   deadline within next 7d
//   due < now & open
//   due within next 3h
//   do <= now+2h
//   estimate < 60m & energy = high
//   no do & no parent            # Inbox

{{
// [PROP-20] One reading of a typed number: the grammar's Number calls literals' parseNumber (Q70, ADR 071; R-216).
import { parseNumber } from '../literals';
}}

Start
  = _ e:Or? _ { return e ?? { type: 'and', items: [] }; }

// ADR 119: the view editor's value box, read by parse.ts's readConditionValue. One value as the
// filter text writes it (a span, for "within" or a comparison), or a list's items: a quoted string, else the text up
// to the next comma.
BoxValue
  = Blank v:(Range / Value) Blank { return v; }

BoxItems
  = Blank items:(@BoxItem|.., Blank "," Blank|) Blank { return items; } // none: an empty list, as `in []`

// A value box has no comments: a `#` there is part of a value (`#` alone, `# x`), never the start of one.
Blank
  = [ \t\r\n]*

// `from`, `to`: where the item is in the box, for completion ([UI-97]).
BoxItem
  = s:String { return { kind: 'string', v: s, from: location().start.offset, to: location().end.offset }; }
  / t:$[^,]+ { return { kind: 'word', v: t.trim(), from: location().start.offset, to: location().end.offset }; }

// [FILT-28] After `|`, `&`, `!` or `(` a condition must follow: a `#` and a space there is a tag typed with a space, not a
// comment (`Follows` takes no comment).
Or
  = head:And tail:(_ "|" Follows @And)* { return tail.length ? { type: 'or', items: [head, ...tail] } : head; }

And
  = head:Unary tail:(_ "&" Follows @Unary)* { return tail.length ? { type: 'and', items: [head, ...tail] } : head; }

Unary
  = "!" Follows item:Unary { return { type: 'not', item }; }
  / Primary

Primary
  = "(" Follows e:Or? _ ")" { return e ?? { type: 'and', items: [] }; }
  / Condition

// A comment on a line of its own between conditions still reads (review F2 of 50b30a5): only the operator's own line is held.
Follows
  = [ \t]* ([\r\n] _)?

Condition
  = "#" tag:TagName { return { type: 'tag', tag, loc: location() }; }
  / "#" [ \t]+ w:$TagChar* { error(`A tag is written without a space after #${w ? `: #${w}` : ''}. A # and a space start a comment.`); }
  / "under_or_self:"i ref:TaskRef { return { type: 'under', ref, includeSelf: true, loc: location() }; }
  / "under:"i ref:TaskRef { return { type: 'under', ref, includeSelf: false, loc: location() }; }
  / "sql:"i sql:String { return { type: 'sql', sql, loc: location() }; }
  / "no"i __ field:FieldName { return { type: 'empty', field, negate: false, loc: location() }; }
  / "has"i __ field:FieldName { return { type: 'empty', field, negate: true, loc: location() }; }
  / Comparison
  / value:StatusWord { return { type: 'status', value, loc: location() }; }
  / field:FieldName { return { type: 'flag', field, loc: location() }; } // [FILT-21] a bare yes/no field: parse.ts checks the type

Comparison
  = field:FieldName _ rest:OpAndValue { return { type: 'cond', field, ...rest, loc: location() }; }

OpAndValue
  = ("not"i !WordChar) __ ("in"i !WordChar) _ value:List { return { op: 'nin', value }; }
  / ("in"i !WordChar) _ value:List { return { op: 'in', value }; }
  / (("in"i !WordChar) / ("within"i !WordChar)) _ value:Range { return { op: 'within', value }; }
  / ("contains"i !WordChar) _ value:Value { return { op: 'contains', value }; }
  / ("has_any"i !WordChar) _ value:List { return { op: 'has_any', value }; }
  / ("has_all"i !WordChar) _ value:List { return { op: 'has_all', value }; }
  / ("has_none"i !WordChar) _ value:List { return { op: 'has_none', value }; }
  / op:CmpOp _ value:(Range / Value) { return { op, value }; } // [FILT-27] a span compared as its days

CmpOp
  = ("<=" / "≤") { return 'lte'; }
  / (">=" / "≥") { return 'gte'; }
  / ("!=" / "≠") { return 'neq'; }
  / "=" { return 'eq'; }
  / "<" { return 'lt'; }
  / ">" { return 'gt'; }

List
  = "[" _ items:(@Value|.., _ "," _|) _ "]" { return { kind: 'list', items }; }

Value
  = s:String { return { kind: 'string', v: s }; }
  / "id:"i s:String { return { kind: 'id', v: s }; }
  / d:$([0-9][0-9][0-9][0-9] "-" [0-9][0-9] "-" [0-9][0-9]) !WordChar { return { kind: 'date', v: d }; }
  / t:$([0-9][0-9] ":" [0-9][0-9]) !WordChar { return { kind: 'time', v: t }; }
  / d:Duration { return { kind: 'duration', text: d.toLowerCase() }; } // [FILT-29] 60M, 1H30M (review F2 of 35b6edb)
  / n:Number { return { kind: 'number', v: n }; }
  / r:RelNow { return { kind: 'rel', rel: r, text: text() }; }
  / r:RelDate { return { kind: 'rel', rel: r, text: text() }; }
  / "'" s:$[^'\n]* "'" !WordChar { return { kind: 'squote', v: s }; } // [FILT-28] read only to be refused with its double-quoted form
  / t:$(("true"i / "yes"i) !WordChar) { return { kind: 'bool', v: true, text: t }; } // [PROP-21] [FILT-21]
  / t:$(("false"i / "no"i) !WordChar) { return { kind: 'bool', v: false, text: t }; }
  / w:$WordChar+ { return { kind: 'word', v: w }; }

// [FILT-20] The shapes only: 2h, 1h30m, 1h 30m, 1h30, 45m. parse.ts gets the minutes from parseDuration.
Duration
  = $(Int "h"i (" "+ Int "m"i / Int "m"i?)? !WordChar)
  / $(Int "m"i !WordChar)

// [FILT-22] now, or now moved by whole hours or minutes: now+3h is 180 minutes, now-30m is -30 (0 - n: never -0).
RelNow
  = "now"i sign:[+-] n:Int u:[hmHM] !WordChar { const m = u.toLowerCase() === 'h' ? n * 60 : n; return { nowMinutes: sign === '-' ? 0 - m : m }; }
  / "now"i !WordChar { return 'now'; }

// [FILT-26] ADR 221: days as before (offsetDays, D178); weeks, months and years as { offset, unit }.
RelDate
  = "today"i sign:[+-] n:Int "d"i End { return { offsetDays: sign === '-' ? -n : n }; }
  / "today"i sign:[+-] n:Int unit:Unit End { return { offset: sign === '-' ? -n : n, unit }; }
  / name:((@"today"i End) / (@"tomorrow"i End) / (@"yesterday"i End)) { return name.toLowerCase(); }
  / edge:("start"i / "end"i) Of period:Period { return `${edge.toLowerCase()}_of_${period}`; }
  / which:(("next"i End) { return 'next_week'; } / ("last"i End) { return 'last'; }) __ day:DayName { return { weekday: day, which }; }
  / day:DayName { return { weekday: day, which: 'coming' }; }

// [FILT-29] ADR 227: a unit in any case, read lowercase.
Unit
  = u:[wmyWMY] { return u.toLowerCase(); }

// "start of week", and the underscore forms written before (ADR 221 P2: still read, written with spaces).
Of
  = __ "of"i __
  / "_of_"i

Period
  = p:$("week"i / "month"i / "year"i) End { return p.toLowerCase(); }

// [FILT-26] A day's name, short or whole, in any case: 1 = Monday … 7 = Sunday.
DayName
  = n:(("monday"i / "mon"i) { return 1; } / ("tuesday"i / "tue"i) { return 2; } / ("wednesday"i / "wed"i) { return 3; } / ("thursday"i / "thu"i) { return 4; } / ("friday"i / "fri"i) { return 5; } / ("saturday"i / "sat"i) { return 6; } / ("sunday"i / "sun"i) { return 7; }) End { return n; }

// [FILT-26] A range's end may meet its "..": `today..fri`.
End
  = &".." / !WordChar

// [FILT-26] ADR 221 decision 6: from one date to another, both included; either end a date or a relative date.
RangeEnd
  = d:$([0-9][0-9][0-9][0-9] "-" [0-9][0-9] "-" [0-9][0-9]) End { return d; }
  / RelDate

Range
  = from:RangeEnd ".." to:RangeEnd !WordChar { return { kind: 'range', rel: { from, to } }; }
  / which:$("this"i / "next"i / "last"i) (__ / "_") period:Period { return { kind: 'range', rel: `${which.toLowerCase()}_${period}` }; }
  / ("next"i !WordChar) __ n:Int "d"i !WordChar { return { kind: 'range', rel: { nextDays: n } }; }
  / ("past"i !WordChar) __ n:Int "d"i !WordChar { return { kind: 'range', rel: { pastDays: n } }; }
  / ("next"i !WordChar) __ n:Int unit:Unit !WordChar { return { kind: 'range', rel: { next: n, unit } }; } // [FILT-26]
  / ("past"i !WordChar) __ n:Int unit:Unit !WordChar { return { kind: 'range', rel: { past: n, unit } }; }
  / ("next"i !WordChar) __ n:Int "h"i !WordChar { return { kind: 'range', rel: { nextHours: n } }; } // [FILT-22]
  / ("past"i !WordChar) __ n:Int "h"i !WordChar { return { kind: 'range', rel: { pastHours: n } }; }

StatusWord
  = v:$("open"i / "done"i) !WordChar { return v.toLowerCase(); }

TaskRef
  = "id:"i s:String { return { id: s }; }
  / s:String { return { title: s }; }
  / "'" s:$[^'\n]* "'" { error(`Text goes in double quotes: "${s}".`); } // [FILT-28] review F8 of 50b30a5

FieldName "field name"
  = name:$([a-zA-Z_] [a-zA-Z0-9_]*) !WordChar { return name.toLowerCase(); } // [FILT-29] ADR 227: any case; keys are lowercase ([DATA-26])

TagName "tag"
  = $TagChar+

Int
  = digits:$[0-9]+ { return Number(digits); }

Number
  = n:$("-"? [0-9]+ ("." [0-9]+)?) !WordChar { return parseNumber(n); }

String "quoted string"
  = '"' chars:(@[^"\\] / "\\" @["\\])* '"' { return chars.join(''); }

TagChar
  = [^ \t\r\n()&|!#,\[\]"]

WordChar
  = [^ \t\r\n()&|!#,\[\]"=<>≤≥≠]

Comment "comment"
  = "#" ([ \t] [^\n]* / &[\n] / !.)

__ "whitespace"
  = [ \t\r\n]+

_ "whitespace"
  = ([ \t\r\n] / Comment)*
