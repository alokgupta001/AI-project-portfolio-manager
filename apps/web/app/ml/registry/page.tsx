"use client";

import { useEffect, useState } from "react";
import { createApiClient } from "@ppm/contracts";
import type { components } from "@ppm/contracts/schema";

import { Shell, AuthFrame } from "../../../components/shell";
import { Skeleton } from "../../../components/ui";
import { ModelsNavigation } from "../../../components/ml";
import { apiError } from "../../../components/api-error";
import {
  ModelRegistryTable,
  GroundTruthForm,
} from "../../../components/ml-registry";

type Account = components["schemas"]["AccountView"];

let csrfToken = "";
let activeOrganization = "";
let refreshing: Promise<boolean> | null = null;

const transport: typeof fetch = async (input, init) => {
  const request = new Request(input, init);
  if (!csrfToken) {
    const response = await fetch("/api/v1/auth/csrf", { cache: "no-store" });
    if (!response.ok) throw new Error("Session verification is unavailable.");
    csrfToken = ((await response.json()) as { csrf_token: string }).csrf_token;
  }
  request.headers.set("x-csrf-token", csrfToken);
  if (activeOrganization) {
    request.headers.set("x-organization-id", activeOrganization);
  }
  const retry = request.clone();
  const result = await fetch(request);
  if (result.status === 401 && !request.url.endsWith("/auth/login")) {
    refreshing ??= fetch("/api/v1/auth/refresh", {
      method: "POST",
      headers: { "x-csrf-token": csrfToken },
    })
      .then((r) => r.ok)
      .finally(() => {
        refreshing = null;
      });
    if (await refreshing) return fetch(retry);
  }
  return result;
};

const api = () => createApiClient(window.location.origin, transport);

function checked<T>(result: {
  data?: T;
  error?: unknown;
  response: Response;
}): T {
  if (!result.response.ok) {
    throw new Error(apiError(result.error, result.response.status));
  }
  return result.data as T;
}

export default function Page() {
  const [account, setAccount] = useState<Account | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function load() {
    const user = checked(await api().GET("/api/v1/auth/me"));
    activeOrganization = user.organization_id || "";
    setAccount(user);
  }

  useEffect(() => {
    load()
      .catch((e) => {
        setError(e instanceof Error ? e.message : "Failed to authenticate");
      })
      .finally(() => setLoading(false));
  }, []);

  async function action(work: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Request failed.");
    } finally {
      setBusy(false);
    }
  }

  const organizationControl = account ? (
    <label>
      Organization
      <select
        value={account.organization_id || ""}
        disabled={busy}
        onChange={(e) => {
          const id = e.target.value;
          void action(async () => {
            checked(
              await api().POST("/api/v1/auth/switch", {
                body: { organization_id: id },
              }),
            );
            await load();
          });
        }}
      >
        {!account.organization_id && (
          <option value="">Choose an accessible organization</option>
        )}
        {account.organizations.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name} · {o.role} · {o.id.slice(0, 8)}
          </option>
        ))}
      </select>
    </label>
  ) : null;

  if (loading) {
    return (
      <main className="p-8 max-w-5xl mx-auto">
        <Skeleton label="Loading model registry workspace" />
      </main>
    );
  }

  if (!account) {
    return (
      <AuthFrame>
        <main className="auth-main">
          <section className="intro">
            <p className="eyebrow">ENTERPRISE PPM</p>
            <h1>Model Registry</h1>
            <p className="lead">
              Sign in to manage and review model registry candidates and
              evaluation history.
            </p>
            {error && (
              <p role="alert" className="notice error">
                {error}
              </p>
            )}
            <a className="refresh" href="/login">
              Go to sign in
            </a>
          </section>
        </main>
      </AuthFrame>
    );
  }

  return (
    <Shell
      userId={account.id}
      organizationId={account.organization_id || ""}
      organizationName={
        account.organizations.find(
          (item) => item.id === account.organization_id,
        )?.name
      }
      key={account.organization_id}
      transport={transport}
      name={account.name}
      role={account.role || "Account"}
      organizationControl={organizationControl}
    >
      <div className="registry-workspace">
        <div className="page-heading">
          <div>
            <h1>Model Registry</h1>
            <p className="lead">
              Governance, promotion eligibility checks, and ground-truth drift
              calibration for AI & ML models.
            </p>
          </div>
        </div>

        <ModelsNavigation current="registry" />
        {error && (
          <p
            role="alert"
            className="text-xs p-3 rounded bg-rose-50 text-rose-800 dark:bg-rose-950/50 dark:text-rose-300 border border-rose-200 dark:border-rose-800"
          >
            {error}
          </p>
        )}

        {busy ? (
          <Skeleton label="Switching organization" />
        ) : account.organization_id ? (
          <>
            <ModelRegistryTable transport={transport} account={account} />
            {account.role === "Admin" && (
              <GroundTruthForm transport={transport} account={account} />
            )}
          </>
        ) : (
          <p>Choose an accessible organization to inspect the registry.</p>
        )}
      </div>
    </Shell>
  );
}
