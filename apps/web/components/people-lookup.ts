import type { components } from "@ppm/contracts/schema";

type PersonView = components["schemas"]["PersonView"];

const PAGE_SIZE = 100;
const MAX_PAGES = 10;

export async function fetchAllActivePeople(
  transport: typeof fetch,
  signal?: AbortSignal,
): Promise<{ ok: boolean; names: Map<string, string> }> {
  const names = new Map<string, string>();
  try {
    for (let page = 0; page < MAX_PAGES; page += 1) {
      const offset = page * PAGE_SIZE;
      const response = await transport(
        new Request(
          `${window.location.origin}/api/v1/delivery/people?limit=${PAGE_SIZE}&offset=${offset}`,
          { signal },
        ),
      );
      if (!response.ok) {
        return { ok: false, names };
      }
      const rows = (await response.json()) as PersonView[];
      for (const person of rows) {
        names.set(person.id, person.name);
      }
      if (rows.length < PAGE_SIZE) {
        return { ok: true, names };
      }
    }
    return { ok: true, names };
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw err;
    }
    return { ok: false, names };
  }
}

export function resolveOwnerLabel(
  ownerId: string | null | undefined,
  names: Map<string, string>,
  loadedOk: boolean | null,
  lookupEnabled = true,
): string {
  if (!ownerId) return "Unassigned";
  const resolved = names.get(ownerId);
  if (resolved) return resolved;
  if (!lookupEnabled) return "Unavailable";
  if (loadedOk === false) return "Lookup failed";
  if (loadedOk === null) return "Loading…";
  return "Inactive or unavailable";
}
