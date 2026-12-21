"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { components } from "@ppm/contracts/schema";
import { apiError } from "./api-error";
import { Button, Field } from "./ui";

type S = components["schemas"];
type ChoiceKind = "portfolios" | "saved_views";
type Row = S["RecordView"];
const pageSize = 25;

export function choiceLabel(row: Row, rows: Row[]) {
  return rows.some(
    (peer) => peer.id !== row.id && peer.data.name === row.data.name,
  )
    ? row.data.name + " (" + row.id.slice(-8) + ")"
    : row.data.name;
}

export function permittedChoice(
  row: Row,
  kind: ChoiceKind,
  organization: string,
  user: string,
) {
  return (
    row.organization_id === organization &&
    !row.data.archived &&
    (kind === "portfolios"
      ? row.data.kind === "portfolios"
      : row.data.kind === "saved_views" && row.data.user_id === user)
  );
}

type PickerProps = {
  kind: ChoiceKind;
  organization: string;
  user: string;
  transport: typeof fetch;
  onSelect: (row: Row) => void;
  selected: Row | null;
};

export function ScopedPicker(props: PickerProps) {
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const id = useId();
  const label = props.kind === "portfolios" ? "portfolios" : "saved views";
  function close() {
    setOpen(false);
    opener.current?.focus();
  }
  return (
    <div
      onKeyDown={(event) => {
        if (open && event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          close();
        }
      }}
    >
      <button
        type="button"
        ref={opener}
        className="button secondary"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => (open ? close() : setOpen(true))}
      >
        Find more {label}
      </button>
      {open && (
        <ChoiceSearch
          key={props.organization + ":" + props.user + ":" + props.kind}
          {...props}
          label={label}
          id={id}
          onSelect={(row) => {
            props.onSelect(row);
            close();
          }}
        />
      )}
    </div>
  );
}

function ChoiceSearch({
  kind,
  organization,
  user,
  transport,
  onSelect,
  selected,
  label,
  id,
}: PickerProps & { label: string; id: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [offset, setOffset] = useState(0);
  const [retry, setRetry] = useState(0);
  const requestKey = JSON.stringify([query, offset, retry]);
  const [result, setResult] = useState<
    { key: string; page: S["PageView"] } | { key: string; error: string } | null
  >(null);
  const current = result?.key === requestKey ? result : null;
  const busy = current === null;
  const page = current && "page" in current ? current.page : null;
  const error = current && "error" in current ? current.error : null;

  useEffect(() => input.current?.focus(), []);
  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const params = new URLSearchParams({
          q: query,
          offset: String(offset),
          limit: String(pageSize),
        });
        const response = await transport(
          new Request("/api/v1/delivery/" + kind + "?" + params, {
            signal: controller.signal,
          }),
        );
        if (!response.ok)
          throw new Error(
            apiError(await response.json().catch(() => null), response.status),
          );
        const data: S["PageView"] = await response.json();
        if (!controller.signal.aborted) {
          const items = new Map<string, Row>();
          for (const row of data.items) {
            if (permittedChoice(row, kind, organization, user))
              items.set(row.id, row);
          }
          setResult({
            key: requestKey,
            page: { ...data, items: [...items.values()] },
          });
        }
      } catch (problem) {
        if (!controller.signal.aborted) {
          setResult({
            key: requestKey,
            error:
              problem instanceof Error
                ? problem.message
                : "Choices are unavailable.",
          });
        }
      }
    }, 200);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [kind, offset, organization, query, requestKey, transport, user]);

  const changeQuery = (value: string) => {
    setQuery(value.slice(0, 160));
    setOffset(0);
    setRetry((n) => n + 1);
  };
  const rows = page?.items ?? [];
  return (
    <section
      id={id}
      className="reference-field"
      style={{ width: "min(100%, 25rem)" }}
      aria-label={"Find more " + label}
    >
      <Field label={"Search " + label}>
        <input
          ref={input}
          type="search"
          maxLength={160}
          value={query}
          onChange={(event) => changeQuery(event.target.value)}
        />
      </Field>
      <Button
        variant="secondary"
        disabled={!query}
        onClick={() => {
          changeQuery("");
          input.current?.focus();
        }}
      >
        Clear search
      </Button>
      {selected && (
        <small style={{ overflowWrap: "anywhere" }}>
          Current choice: {selected.data.name}
        </small>
      )}
      <p role="status">
        {busy
          ? "Loading choices…"
          : page && rows.length
            ? page.offset +
              1 +
              "–" +
              Math.min(page.offset + page.limit, page.total) +
              " of " +
              page.total
            : page
              ? "No permitted choices match."
              : ""}
      </p>
      {error && (
        <>
          <p role="alert">{error}</p>
          <Button
            variant="secondary"
            onClick={() => {
              setRetry((n) => n + 1);
              input.current?.focus();
            }}
          >
            Retry search
          </Button>
        </>
      )}
      {rows.length > 0 && (
        <ul
          style={{
            maxHeight: "16rem",
            overflowY: "auto",
            margin: 0,
            paddingInlineStart: 0,
            listStyle: "none",
            display: "grid",
            gap: "0.35rem",
          }}
        >
          {rows.map((row) => (
            <li key={row.id}>
              <button
                className="button secondary"
                type="button"
                style={{
                  maxWidth: "100%",
                  borderRadius: "8px",
                  justifyContent: "flex-start",
                  textAlign: "start",
                  whiteSpace: "normal",
                  overflowWrap: "anywhere",
                }}
                onClick={() => onSelect(row)}
              >
                {choiceLabel(row, rows)}
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="actions">
        <Button
          variant="secondary"
          disabled={!offset || busy}
          onClick={() => {
            setOffset(Math.max(0, offset - pageSize));
            setRetry((n) => n + 1);
          }}
        >
          Previous
        </Button>
        <Button
          variant="secondary"
          disabled={!page || page.offset + page.limit >= page.total}
          onClick={() => {
            setOffset(offset + pageSize);
            setRetry((n) => n + 1);
          }}
        >
          Next
        </Button>
      </div>
    </section>
  );
}
