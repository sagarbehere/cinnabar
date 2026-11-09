// Filter text syntax (docs/spec/filters.md). Produces a raw tree; parse.ts resolves names and
// values against the user's properties and tasks. Regenerate the parser with `npm run gen`.
//
// Examples:
//   do <= today & open
//   do in this_week & open & (#work | #vps | priority >= P2)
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
// filter text writes it (a range for "within"), or a list's items: a quoted string, else the text up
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

Or
  = head:And tail:(_ "|" _ @And)* { return tail.length ? { type: 'or', items: [head, ...tail] } : head; }

And
  = head:Unary tail:(_ "&" _ @Unary)* { return tail.length ? { type: 'and', items: [head, ...tail] } : head; }

Unary
  = "!" _ item:Unary { return { type: 'not', item }; }
  / Primary

Primary
  = "(" _ e:Or? _ ")" { return e ?? { type: 'and', items: [] }; }
  / Condition

Condition
  = "#" tag:TagName { return { type: 'tag', tag, loc: location() }; }
  / "under_or_self:" ref:TaskRef { return { type: 'under', ref, includeSelf: true, loc: location() }; }
  / "under:" ref:TaskRef { return { type: 'under', ref, includeSelf: false, loc: location() }; }
  / "sql:" sql:String { return { type: 'sql', sql, loc: location() }; }
  / "no" __ field:FieldName { return { type: 'empty', field, negate: false, loc: location() }; }
  / "has" __ field:FieldName { return { type: 'empty', field, negate: true, loc: location() }; }
  / Comparison
  / value:StatusWord { return { type: 'status', value, loc: location() }; }
  / field:FieldName { return { type: 'flag', field, loc: location() }; } // [FILT-21] a bare yes/no field: parse.ts checks the type

Comparison
  = field:FieldName _ rest:OpAndValue { return { type: 'cond', field, ...rest, loc: location() }; }

OpAndValue
  = ("not" !WordChar) __ ("in" !WordChar) _ value:List { return { op: 'nin', value }; }
  / ("in" !WordChar) _ value:List { return { op: 'in', value }; }
  / (("in" !WordChar) / ("within" !WordChar)) _ value:Range { return { op: 'within', value }; }
  / ("contains" !WordChar) _ value:Value { return { op: 'contains', value }; }
  / ("has_any" !WordChar) _ value:List { return { op: 'has_any', value }; }
  / ("has_all" !WordChar) _ value:List { return { op: 'has_all', value }; }
  / ("has_none" !WordChar) _ value:List { return { op: 'has_none', value }; }
  / op:CmpOp _ value:Value { return { op, value }; }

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
  / "id:" s:String { return { kind: 'id', v: s }; }
  / d:$([0-9][0-9][0-9][0-9] "-" [0-9][0-9] "-" [0-9][0-9]) !WordChar { return { kind: 'date', v: d }; }
  / t:$([0-9][0-9] ":" [0-9][0-9]) !WordChar { return { kind: 'time', v: t }; }
  / d:Duration { return { kind: 'duration', text: d }; }
  / n:Number { return { kind: 'number', v: n }; }
  / r:RelNow { return { kind: 'rel', rel: r }; }
  / r:RelDate { return { kind: 'rel', rel: r }; }
  / t:$(("true"i / "yes"i) !WordChar) { return { kind: 'bool', v: true, text: t }; } // [PROP-21] [FILT-21]
  / t:$(("false"i / "no"i) !WordChar) { return { kind: 'bool', v: false, text: t }; }
  / w:$WordChar+ { return { kind: 'word', v: w }; }

// [FILT-20] The shapes only: 2h, 1h30m, 1h 30m, 1h30, 45m. parse.ts gets the minutes from parseDuration.
Duration
  = $(Int "h" (" "+ Int "m" / Int "m"?)? !WordChar)
  / $(Int "m" !WordChar)

// [FILT-22] now, or now moved by whole hours or minutes: now+3h is 180 minutes, now-30m is -30 (0 - n: never -0).
RelNow
  = "now" sign:[+-] n:Int u:[hm] !WordChar { const m = u === 'h' ? n * 60 : n; return { nowMinutes: sign === '-' ? 0 - m : m }; }
  / "now" !WordChar { return 'now'; }

RelDate
  = "today" sign:[+-] n:Int "d" !WordChar { return { offsetDays: sign === '-' ? -n : n }; }
  / name:((@"today" !WordChar) / (@"tomorrow" !WordChar) / (@"yesterday" !WordChar) / (@"start_of_week" !WordChar) / (@"end_of_week" !WordChar) / (@"start_of_month" !WordChar) / (@"end_of_month" !WordChar)) { return name; }

Range
  = name:((@"this_week" !WordChar) / (@"next_week" !WordChar) / (@"this_month" !WordChar)) { return { kind: 'range', rel: name }; }
  / ("next" !WordChar) __ n:Int "d" !WordChar { return { kind: 'range', rel: { nextDays: n } }; }
  / ("past" !WordChar) __ n:Int "d" !WordChar { return { kind: 'range', rel: { pastDays: n } }; }
  / ("next" !WordChar) __ n:Int "h" !WordChar { return { kind: 'range', rel: { nextHours: n } }; } // [FILT-22]
  / ("past" !WordChar) __ n:Int "h" !WordChar { return { kind: 'range', rel: { pastHours: n } }; }

StatusWord
  = v:$("open" / "done") !WordChar { return v; }

TaskRef
  = "id:" s:String { return { id: s }; }
  / s:String { return { title: s }; }

FieldName "field name"
  = name:$([a-z_] [a-z0-9_]*) !WordChar { return name; }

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
