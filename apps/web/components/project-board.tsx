"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { components } from "@ppm/contracts/schema";
import { apiError } from "./api-error";
import { Badge, Button, Modal, Skeleton } from "./ui";

type S = components["schemas"];
type DeliveryRecord = S["RecordView"];
type WorkLane = "backlog" | "ready" | "in_progress" | "done";

const ALL_LANES: readonly WorkLane[] = [
  "backlog",
  "ready",
  "in_progress",
  "done",
];

const LANE_LABELS: Record<WorkLane, string> = {
  backlog: "Backlog",
  ready: "Ready",
  in_progress: "In progress",
  done: "Done",
};

const PAGE_SIZE = 20;

function isWorkLane(value: string): value is WorkLane {
  return ALL_LANES.includes(value as WorkLane);
}

type LaneState = {
  items: DeliveryRecord[];
  total: number;
  offset: number;
  loading: boolean;
  error: string;
};

function emptyLaneState(): LaneState {
  return { items: [], total: 0, offset: 0, loading: false, error: "" };
}

function initialLaneMap(): Record<WorkLane, LaneState> {
  return {
    backlog: emptyLaneState(),
    ready: emptyLaneState(),
    in_progress: emptyLaneState(),
    done: emptyLaneState(),
  };
}

function formatRange(offset: number, count: number, total: number): string {
  if (total === 0 || count === 0) return `0 of ${total}`;
  return `${offset + 1}–${offset + count} of ${total}`;
}

export function WorkItemDetailsModal({
  row,
  peopleNames,
  onClose,
}: {
  row: DeliveryRecord | null;
  peopleNames: Map<string, string>;
  onClose: () => void;
}) {
  const data = row?.data.kind === "work_items" ? row.data : null;
  const ownerLabel = data?.owner_id
    ? (peopleNames.get(data.owner_id) ?? "Unavailable")
    : "Unassigned";

  return (
    <Modal
      open={Boolean(row && data)}
      onClose={onClose}
      title="Work item details"
    >
      {row && data && (
        <div className="stack">
          <div className="work-details-head">
            <h3>{data.name}</h3>
            {data.blocked && <Badge tone="warning">Blocked</Badge>}
            {data.archived && <Badge>Archived</Badge>}
          </div>
          <p>{data.description || "No description supplied."}</p>
          <dl className="briefing-facts">
            <div>
              <dt>Status</dt>
              <dd>{LANE_LABELS[data.status]}</dd>
            </div>
            <div>
              <dt>Blocked</dt>
              <dd>{data.blocked ? "Yes" : "No"}</dd>
            </div>
            <div>
              <dt>Priority</dt>
              <dd>{data.priority ?? "Not set"}</dd>
            </div>
            <div>
              <dt>Due date</dt>
              <dd>{data.due_date ?? "Not set"}</dd>
            </div>
            <div>
              <dt>Owner</dt>
              <dd>{ownerLabel}</dd>
            </div>
            <div>
              <dt>Revision</dt>
              <dd>{row.revision}</dd>
            </div>
          </dl>
          <p className="muted project-small-note">
            Read-only view. Your current role or grant does not allow editing
            this work item.
          </p>
          <div className="actions">
            <Button variant="secondary" onClick={onClose}>
              Close
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}

function WorkCard({
  row,
  peopleNames,
  canWrite,
  onOpen,
}: {
  row: DeliveryRecord;
  peopleNames: Map<string, string>;
  canWrite: boolean;
  onOpen: (row: DeliveryRecord) => void;
}) {
  if (row.data.kind !== "work_items") return null;
  const data = row.data;
  const ownerLabel = data.owner_id
    ? (peopleNames.get(data.owner_id) ?? "Unavailable")
    : "Unassigned";

  return (
    <article
      className="work-card-shell"
      data-work-id={row.id}
      data-archived={data.archived ? "true" : undefined}
    >
      <button
        type="button"
        className="work-card-title"
        onClick={() => onOpen(row)}
        aria-description={
          canWrite
            ? `Open editor for ${data.name}`
            : `View read-only details for ${data.name}`
        }
      >
        {data.name}
      </button>
      <div className="work-card-meta">
        {data.blocked && <Badge tone="warning">Blocked</Badge>}
        {data.priority && (
          <span className="work-card-chip">{data.priority}</span>
        )}
        {data.archived && <span className="work-card-chip">Archived</span>}
      </div>
      <div className="work-card-footer muted">
        <span>{ownerLabel}</span>
        <span>{data.due_date ? `Due ${data.due_date}` : "No due date"}</span>
      </div>
    </article>
  );
}

export function ProjectBoard({
  projectId,
  organizationId,
  rows,
  loading,
  q,
  sort,
  statusFilter,
  archived,
  canWrite,
  guided,
  refresh,
  transport,
  peopleNames,
  viewMode,
  onViewModeChange,
  onOpenItem,
}: {
  projectId: string;
  organizationId: string | null;
  rows: DeliveryRecord[];
  loading: boolean;
  q: string;
  sort: "name" | "updated";
  statusFilter: string;
  archived: boolean;
  canWrite: boolean;
  guided: boolean;
  refresh: number;
  transport: typeof fetch;
  peopleNames: Map<string, string>;
  viewMode: "board" | "list";
  onViewModeChange: (mode: "board" | "list") => void;
  onOpenItem: (row: DeliveryRecord) => void;
}) {
  const [browseByStatus, setBrowseByStatus] = useState(false);
  const [manualTick, setManualTick] = useState(0);
  const [storedScope, setStoredScope] = useState("");
  const [lanes, setLanes] =
    useState<Record<WorkLane, LaneState>>(initialLaneMap);
  const genRefs = useRef<Record<WorkLane, number>>({
    backlog: 0,
    ready: 0,
    in_progress: 0,
    done: 0,
  });
  const abortRefs = useRef<Record<WorkLane, AbortController | null>>({
    backlog: null,
    ready: null,
    in_progress: null,
    done: null,
  });

  // Reset opt-in browse mode cleanly when project or organization changes.
  useEffect(() => {
    setBrowseByStatus(false);
  }, [organizationId, projectId]);

  const filterKey = JSON.stringify([
    organizationId ?? "",
    projectId,
    q,
    sort,
    archived,
    statusFilter,
  ]);
  const activeLanes = useMemo<readonly WorkLane[]>(
    () => (isWorkLane(statusFilter) ? [statusFilter] : ALL_LANES),
    [statusFilter],
  );
  const offsetsRef = useRef<Record<WorkLane, number>>({
    backlog: 0,
    ready: 0,
    in_progress: 0,
    done: 0,
  });

  const abortAll = useCallback(() => {
    for (const lane of ALL_LANES) {
      genRefs.current[lane] += 1;
      abortRefs.current[lane]?.abort();
      abortRefs.current[lane] = null;
    }
  }, []);

  useEffect(() => abortAll, [abortAll]);

  const fetchLane = useCallback(
    async (
      lane: WorkLane,
      nextOffset: number,
      targetScope: string,
      retried = false,
    ) => {
      if (!organizationId) return;
      const gen = ++genRefs.current[lane];
      abortRefs.current[lane]?.abort();
      const controller = new AbortController();
      abortRefs.current[lane] = controller;
      offsetsRef.current[lane] = nextOffset;

      setStoredScope(targetScope);
      setLanes((prev) => ({
        ...prev,
        [lane]: { ...prev[lane], offset: nextOffset, loading: true, error: "" },
      }));

      try {
        const params = new URLSearchParams({
          project_id: projectId,
          q,
          sort,
          archived: String(archived),
          status: lane,
          offset: String(nextOffset),
          limit: String(PAGE_SIZE),
        });
        const response = await transport(
          new Request(
            `${window.location.origin}/api/v1/delivery/work_items?${params.toString()}`,
            { signal: controller.signal },
          ),
        );
        if (!response.ok) {
          const body = await response.json().catch(() => null);
          throw new Error(apiError(body, response.status));
        }
        const page = (await response.json()) as S["PageView"];
        if (gen !== genRefs.current[lane] || controller.signal.aborted) return;

        // One bounded retry to last valid page when final row leaves current page.
        if (
          page.items.length === 0 &&
          page.total > 0 &&
          nextOffset > 0 &&
          !retried
        ) {
          const lastOffset =
            Math.floor((page.total - 1) / PAGE_SIZE) * PAGE_SIZE;
          if (lastOffset !== nextOffset) {
            await fetchLane(lane, lastOffset, targetScope, true);
            return;
          }
        }

        setStoredScope(targetScope);
        setLanes((prev) => ({
          ...prev,
          [lane]: {
            items: page.items,
            total: page.total,
            offset: page.offset,
            loading: false,
            error: "",
          },
        }));
      } catch (err: unknown) {
        if (gen !== genRefs.current[lane] || controller.signal.aborted) return;
        setStoredScope(targetScope);
        setLanes((prev) => ({
          ...prev,
          [lane]: {
            ...prev[lane],
            loading: false,
            error:
              err instanceof Error
                ? err.message
                : `${LANE_LABELS[lane]} lane unavailable`,
          },
        }));
      }
    },
    [archived, organizationId, projectId, q, sort, transport],
  );

  // Reset offsets when filter scope changes (never across refresh-after-edit!).
  const prevFilterKey = useRef(filterKey);
  useEffect(() => {
    if (prevFilterKey.current !== filterKey) {
      prevFilterKey.current = filterKey;
      offsetsRef.current = { backlog: 0, ready: 0, in_progress: 0, done: 0 };
    }
  }, [filterKey]);

  useEffect(() => {
    if (guided || !browseByStatus || !organizationId) {
      abortAll();
      return;
    }
    const targetScope = filterKey;
    for (const lane of activeLanes) {
      void fetchLane(lane, offsetsRef.current[lane], targetScope, false);
    }
    return () => {
      abortAll();
    };
  }, [
    abortAll,
    activeLanes,
    browseByStatus,
    fetchLane,
    filterKey,
    guided,
    manualTick,
    organizationId,
    refresh,
  ]);

  const effectiveLanes = storedScope === filterKey ? lanes : initialLaneMap();

  return (
    <section
      className="panel project-board-panel"
      aria-labelledby="work-board-heading"
    >
      <div className="section-heading project-board-header">
        <div>
          <h2 id="work-board-heading">Work board</h2>
          <p className="muted project-small-note">
            {browseByStatus && !guided
              ? "Separate live reads per lane (20 rows per page). Totals and pages reflect authorized records matching the current filters."
              : "Current server page only. Open a card to update its status; invalid transitions and stale revisions are rejected."}
          </p>
        </div>
        <div className="project-board-controls">
          <div
            className="projects-layout-switch"
            role="group"
            aria-label="Work representation"
          >
            <Button
              variant={viewMode === "board" ? "primary" : "secondary"}
              aria-pressed={viewMode === "board"}
              onClick={() => onViewModeChange("board")}
            >
              Board
            </Button>
            <Button
              variant={viewMode === "list" ? "primary" : "secondary"}
              aria-pressed={viewMode === "list"}
              onClick={() => onViewModeChange("list")}
            >
              List
            </Button>
          </div>
          {!guided && (
            <label className="work-browse-toggle">
              <input
                type="checkbox"
                role="switch"
                checked={browseByStatus}
                onChange={(e) => {
                  const next = e.target.checked;
                  if (!next) abortAll();
                  setBrowseByStatus(next);
                }}
              />
              <span>Browse by status</span>
            </label>
          )}
          {!guided && browseByStatus && (
            <Button
              variant="secondary"
              onClick={() => setManualTick((n) => n + 1)}
            >
              Refresh lanes
            </Button>
          )}
        </div>
      </div>

      {viewMode === "list" ? (
        <p className="muted project-small-note">
          Showing the accessible Work items list above. Choose Board to restore
          the status lanes.
        </p>
      ) : browseByStatus && !guided ? (
        <div className={`work-board-grid cols-${activeLanes.length}`}>
          {activeLanes.map((lane) => {
            const state = effectiveLanes[lane];
            const label = LANE_LABELS[lane];
            const lower = label.toLowerCase();
            return (
              <section
                key={lane}
                className="work-lane"
                aria-label={`${label} lane`}
                data-lane={lane}
              >
                <header className="work-lane-head">
                  <h3>
                    <span
                      className={`lane-dot lane-${lane}`}
                      aria-hidden="true"
                    />
                    {label}
                  </h3>
                  <span className="work-lane-count" role="status">
                    {state.loading
                      ? "Loading…"
                      : state.error
                        ? "Error"
                        : `${formatRange(state.offset, state.items.length, state.total)}`}
                  </span>
                </header>
                {state.loading ? (
                  <Skeleton label={`Loading ${lower} items`} />
                ) : state.error ? (
                  <div role="alert" className="work-lane-error">
                    <p>{state.error}</p>
                    <Button
                      variant="secondary"
                      onClick={() =>
                        void fetchLane(lane, state.offset, filterKey, false)
                      }
                    >
                      Retry {lower}
                    </Button>
                  </div>
                ) : state.items.length === 0 ? (
                  <p className="muted work-lane-empty">
                    No work items in this lane.
                  </p>
                ) : (
                  <div className="work-lane-cards">
                    {state.items.map((row) => (
                      <WorkCard
                        key={row.id}
                        row={row}
                        peopleNames={peopleNames}
                        canWrite={canWrite}
                        onOpen={onOpenItem}
                      />
                    ))}
                  </div>
                )}
                {!state.error && state.total > PAGE_SIZE && (
                  <footer className="work-lane-pager">
                    <Button
                      variant="secondary"
                      disabled={state.offset === 0 || state.loading}
                      onClick={() =>
                        void fetchLane(
                          lane,
                          Math.max(0, state.offset - PAGE_SIZE),
                          filterKey,
                          false,
                        )
                      }
                    >
                      Previous {lower} page
                    </Button>
                    <Button
                      variant="secondary"
                      disabled={
                        state.offset + PAGE_SIZE >= state.total || state.loading
                      }
                      onClick={() =>
                        void fetchLane(
                          lane,
                          state.offset + PAGE_SIZE,
                          filterKey,
                          false,
                        )
                      }
                    >
                      Next {lower} page
                    </Button>
                  </footer>
                )}
              </section>
            );
          })}
        </div>
      ) : loading ? (
        <Skeleton label="Loading current page work board" />
      ) : (
        <div className="work-board-grid cols-4">
          {ALL_LANES.map((lane) => {
            const label = LANE_LABELS[lane];
            const laneRows = rows.filter(
              (r) => r.data.kind === "work_items" && r.data.status === lane,
            );
            return (
              <section
                key={lane}
                className="work-lane"
                aria-label={`${label} current page`}
              >
                <header className="work-lane-head">
                  <h3>
                    <span
                      className={`lane-dot lane-${lane}`}
                      aria-hidden="true"
                    />
                    {label}
                  </h3>
                  <span className="work-lane-count">
                    {laneRows.length} on page
                  </span>
                </header>
                {laneRows.length === 0 ? (
                  <p className="muted work-lane-empty">None on this page.</p>
                ) : (
                  <div className="work-lane-cards">
                    {laneRows.map((row) => (
                      <WorkCard
                        key={row.id}
                        row={row}
                        peopleNames={peopleNames}
                        canWrite={canWrite}
                        onOpen={onOpenItem}
                      />
                    ))}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}
    </section>
  );
}
