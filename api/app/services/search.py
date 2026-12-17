"""Accent-insensitive name search (unaccent + pg_trgm), so `cajnik` finds "Çajnik" and `peme` "pemë".

Every name comparison goes through `normalized(column)` = `f_unaccent(lower(column))`, the exact
expression indexed by `ix_products_name_search` / `ix_categories_name_search` (migration 0002).
"""

from sqlalchemy import ColumnElement, and_, case, func, literal, or_
from sqlalchemy.orm import InstrumentedAttribute

MAX_TOKENS = 8
SUGGEST_MIN_LENGTH = 2


def clean_query(q: str | None) -> str:
    """Trim and collapse whitespace; caps length so a huge query can't make an expensive plan."""
    return " ".join((q or "").split())[:100]


def normalized(expr: ColumnElement[str] | InstrumentedAttribute[str]) -> ColumnElement[str]:
    return func.f_unaccent(func.lower(expr))


def _escape_like(value: str) -> str:
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def _contains(column: InstrumentedAttribute[str], text: str) -> ColumnElement[bool]:
    # `||`, not concat(): textcat and f_unaccent are IMMUTABLE, so the planner folds the pattern to
    # a constant and can estimate the trigram index; concat() is only STABLE.
    pattern = literal("%").op("||")(normalized(literal(_escape_like(text)))).op("||")(literal("%"))
    return normalized(column).like(pattern, escape="\\")


def name_match(column: InstrumentedAttribute[str], q: str) -> ColumnElement[bool]:
    """Every word of `q` appears in the name (accent/case-insensitive), or the whole query is a close
    fuzzy match for part of the name (pg_trgm word similarity, default threshold 0.6, catches typos)."""
    tokens = q.split()[:MAX_TOKENS]
    all_tokens = and_(*(_contains(column, t) for t in tokens))
    fuzzy = normalized(column).op("%>")(normalized(literal(q)))
    return or_(all_tokens, fuzzy)


def name_rank(column: InstrumentedAttribute[str], q: str) -> list[ColumnElement]:
    """ORDER BY terms: name starts with the query, then a word starts with it, then similarity."""
    qn = normalized(literal(_escape_like(q)))
    name = normalized(column)
    prefix_rank = case(
        (name.like(func.concat(qn, "%"), escape="\\"), 0),
        (name.like(func.concat("% ", qn, "%"), escape="\\"), 1),
        else_=2,
    )
    similarity = func.word_similarity(normalized(literal(q)), name)
    return [prefix_rank, similarity.desc()]
