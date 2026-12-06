# Capstone demo

Run these commands from the repository root with Docker Desktop running and Python 3.12 available.

```powershell
python scripts/capstone.py up
```

The first start builds the locked images, downloads ClamAV signatures, migrates
the disposable database and waits for both fictional documents to be released.
Rerunning the command reuses the same database, object volume, accounts and
sources. The Compose project is `enterprise-ppm-capstone`. Only the web port
is published, on loopback. To pause the stack, run `python scripts/capstone.py stop`.

## Six-minute guided presentation

Open [Sign in](http://localhost:3107/login) as **Asha Admin** using
`people.asha` from the generated local credentials file. In the Northstar
Website Training workspace, choose **Projects → Customer Onboarding Portal →
Present project**. Use **Back**, **Next**, **Exit** and **Restart**. The left
and right arrow keys change steps when focus is outside form controls and
dialogs. Refreshing keeps the selected project and current step. Exit returns
to the project. The guide loads the selected project’s current records at each
step and can be replayed without editing data. On any project, **ML Forecasts** opens a dedicated
project route, and **AI Chat** opens chat in that project's scope. Use **AI
Chat** in the sidebar to ask a general question or compare accessible projects
without selecting one. **Present project** opens the selected project at step one.

| Step | Time | What to show |
| --- | --- | --- |
| Start with the portfolio | 35 sec | Filter the portfolio health chart and clear the filter. |
| Open the project overview | 30 sec | Compare finish dates and open Project history. |
| Explain evidence health | 45 sec | Expand Show health evidence. Read the three weights and the separate overdue gates. |
| Inspect the delivery records | 45 sec | Find an unfinished milestone and view Work items on the board. |
| Trace budget and staffing | 45 sec | Show the approved budget, the workshop expense, and current and historical allocations. |
| Open supporting evidence | 35 sec | Open a released document and download the verified original if available. |
| Read the milestone forecast | 50 sec | Explain the as-of facts, refresh the result, and show the synthetic evaluation. |
| Ask the project assistant | 55 sec | Type a question about the forecast, ask a follow-up and open a cited record. |
| Recap and return | 20 sec | Recap the health evidence, forecast and answer. Exit to the same project. |

The live assistant uses a local language model to choose and combine authorized
read-only tools. Try **Which two unfinished tasks are due first, and who owns
them?** Then ask **Who owns the second one?** Switch to Workspace to try
**What is a milestone dependency?** The guide opens evidence links in a new
tab, preserving the presentation step. When Ollama is unavailable, expand
**Offline records lookup** for the fixed checks. The existing document evidence
runtime has its own provider controls.

For a reversible ML demonstration, make an eligible milestone and a dated open
task in a disposable project. Open **ML Forecasts** and note the blocked count
and probability. In **Work items**, edit the task and check **Blocked**. Save,
return to **ML Forecasts**, and compare the new count and estimate. Review the
same estimate in presentation step seven. Restore the blocked flag to replay
the demonstration. The visible percentage is rounded.

## Local AI Chat profile

The capstone chat runtime uses a private Ollama sidecar, one concurrent
conversation turn and a digest-pinned model. It makes no hosted or paid
requests. Download the image and weights once, while connected. These commands
prepare only the named model volume.

```powershell
$ollamaImage = 'ollama/ollama:0.13.5'
$env:PPM_CAPSTONE_CHAT_MODEL = 'qwen3:1.7b'
docker pull $ollamaImage
docker run -d --name ppm-capstone-model-prep -e OLLAMA_NO_CLOUD=1 -v enterprise-ppm-capstone_chat_models:/root/.ollama $ollamaImage
docker exec ppm-capstone-model-prep ollama pull $env:PPM_CAPSTONE_CHAT_MODEL
$manifest = '/root/.ollama/models/manifests/registry.ollama.ai/library/qwen3/1.7b'
$env:PPM_CAPSTONE_CHAT_DIGEST = ((docker exec ppm-capstone-model-prep sha256sum $manifest) -split ' ')[0]
docker stop ppm-capstone-model-prep
docker rm ppm-capstone-model-prep
python scripts/capstone.py build
python scripts/capstone.py chat-up
```

`chat-up` serves port 3107, uses the existing capstone volumes, keeps the model
on the internal Docker network and reuses the cached presentation images.
Keep the digest with the local deployment configuration. For a different
installed model, set `PPM_CAPSTONE_CHAT_MODEL` and its matching digest. Start
with `offline-up` when rehearsing without a model. `offline-stop` stops the local
profile and retains its data and model volume. CPU inference can take tens of
seconds per turn. **Check provider again** probes the pinned model tag.

For a standalone API deployment, see the [environment example](../.env.example)
for `PPM_CHAT_OLLAMA_ENABLED` and `PPM_CHAT_OLLAMA_MODEL_DIGEST`. The API accepts
only approved local Ollama origins. Keep the Ollama service private with
cloud mode disabled. The chat status and reply identify the provider.

## Why the original project showed Unknown

In the existing Northstar Website Training workspace, the project called
**Customer Onboarding Portal** appeared in the **Unknown health** category.
Its stored project ID matched the authorized Command Center snapshot. The
snapshot returned HTTP 200, reported Green, and computed Unknown at two of three
components covered. The schedule risk was 0, financial risk was 5.00, and
capacity risk was null. The only original project allocation and resource
availability ended November 7, 2026. There was no active staffing allocation
in the next 28 days. The other demo project, Records Archive, also showed
Unknown and had no coverage for any of the three components.

The weighted health rule still requires all three inputs. The project detail
now shows a separate evidence status, the factors behind it, and what to add
for missing inputs. A failed evidence request has its own retry state. The
capstone seed adds current availability and an allocation to the same fictional
project and preserves the historical records. With Admin capacity access, the
existing and fresh seeds produce 1.75 risk points and 98.25 health points
(Green). Two overdue critical milestones remain visible as a separate signal.
A Project Manager can still see Unknown when their scope cannot establish
whole-resource capacity. No database schema change is needed.

The initial seed sets Pilot readiness review 14 days ahead of the first setup.
If an older copy has passed that date, an editor can move the fictional
milestone back into the next 30 days through **Milestones**. The model uses
the next unfinished milestone in that window and reports insufficient evidence
when the milestone or dated work is missing. It recomputes on page load,
after a delivery record is saved, or when you select **Refresh forecast**.
The displayed timestamp is the inference time.

## Additional evidence checks

1. Open [Sign in](http://localhost:3107/login). Use Asha Admin's generated email
   and password under `people.asha` in `artifacts/local/capstone/credentials.json`.
   Dismiss the introductory guide if offered.
2. Open the [portfolio dashboard](http://localhost:3107/portfolios). The ring chart
   groups visible projects by evidence-based health. In **Needs a closer look**,
   choose **Customer Onboarding Portal** to open its portfolio in Command Center.
   Under **Customer Onboarding Portal**, inspect
   **Overdue critical milestones**. The project reports Green while **Requirements agreed**
   and **Portal release** have passed their due dates without a recorded finish.
3. Close the evidence drawer and open the project by name. In **Milestones**, inspect
   the critical gates due 14 October and 6 November 2026. **Budget lines** shows
   INR 200,000 approved. **Expenditure** shows the INR 20,000 design workshop.
   The ledger is partial, so these records do not establish final spend.
4. In **Allocations**, find Priya's 4 hours per day from 12 October to 7 November
   (end excluded). Compare it with **Priya — capstone pilot allocation**,
   which supplies current staffing evidence alongside the availability calendar.
5. Select **Supporting documents**, **Open Portal release review**, then **Download
   verified original**. The displayed SHA-256 and the downloaded PDF should both
   match `tests/fixtures/capstone-release-review.pdf`.


## Project assistant and delay research

Open **AI Chat** from Customer Onboarding Portal. The project is already
selected. Expand **Offline records lookup** to try **Why does this project need
attention?** and **What
changed against its baseline?**. Follow the links next to each claim to open its
records. The first answer lists the open critical milestones and due dates.
The second shows the frozen and current finish dates and the working-day
variance. Try **Who should receive a promotion?** to see an unsupported
question with no citations. The answer identifies its response as deterministic.

Sign in as Asha Admin using `people.asha` in the local credentials file to open
**Inspect delay research** from the project. With the stack running, reproduce
the synthetic comparison in the existing worker with one command.

```powershell
python scripts/capstone.py experiment
```

The command prints the run link and writes metrics, model card and artifacts to
`artifacts/local/capstone/delay-experiment.json`. In the research screen, open
the held-out example and compare the Ridge prediction with the eventual actual.
This synthetic historical project is separate from Customer Onboarding Portal.
In **Try the trained model**, use **5** open bugs and select **Predict delay**
to reproduce **3.10 days**. Change the count to **15** and predict again to see
**4.92 days** with the other inputs held fixed. This is a synthetic model
exercise. The difference shows how the fitted model responds to an input change.
It gives no evidence that fixing bugs will reduce real-world delay.
See the [delay model card](capstone-delay.md) for the split design and error.

## Account recovery and worker status

Use the address in the generated credentials. After **Forgot password?** and
**Send recovery instructions**, retrieve the most recent unexpired message
from the private local mailbox. For Priya, run this from the capstone worktree.

```powershell
python scripts/capstone.py mailbox --email walkthrough-priya@example.com
```

Open the printed `link` privately and choose a new password. Use that password
on your next sign-in. The credentials file records the initial password.
Capstone keeps account messages local. The recovery link expires after 30 minutes.

To check the capstone services and run a real task through Celery, use
`python scripts/capstone.py status`.

## Cached presentation restart

Prepare the images, ClamAV signatures and saved experiment using the connected
startup and experiment commands above. Keep the existing capstone volumes.

```powershell
python scripts/capstone.py offline-up
```

This stops the normal capstone services and starts the same volumes with cached
images. Application services use an internal Docker network. A loopback-only
relay forwards browser traffic to the web service. Use port 3107 as before.
To restart again, run `python scripts/capstone.py offline-stop` followed by the
same `offline-up` command. The regular `up` command returns to the build profile.

The presentation checks target the already running environment. Use `desktop`
at the first pass and `projector` after the cached restart.

```powershell
$env:PPM_CAPSTONE = '1'
$env:PPM_WEB_URL = 'http://localhost:3107'
$env:CAPSTONE_PRESENTATION = 'projector'
node node_modules/@playwright/test/cli.js test capstone-presentation.spec.ts
```

## Repeatable verification

With the stack running and a completed `python scripts/capstone.py experiment`
run, use the repository's locked Node 24 dependencies and Playwright Chromium.
On a fresh worktree, run `npm ci` and
`npx playwright install chromium` once.

```powershell
python scripts/capstone.py verify
```

The Chromium tests cover the nine-step guide, keyboard and refresh behavior,
health request retry, and saved changes through the health panel, milestone
forecast and new assistant answers. The tests restore the edited fixture
values. They also cover transfer through the web route (22,758-byte PDF, 8 MiB file, 11,200,000-byte JSON envelope, both over-limit
cases and SHA-256), Vera Viewer's permissions, and sign-in and password recovery
through the private local mailbox. The permission test checks
a valid edit on her readable project and a released source in a different
portfolio in the same organization. Transfer fixtures live in the restricted
portfolio and use stable idempotency keys.

For the live model browser acceptance against `chat-up`, run:

```powershell
$env:PPM_CAPSTONE = '1'
$env:PPM_WEB_URL = 'http://localhost:3107'
$env:PPM_CAPSTONE_LIVE_CHAT = '1'
$env:CAPSTONE_PRESENTATION = 'projector'
node node_modules/@playwright/test/cli.js test capstone-live.spec.ts capstone-presentation.spec.ts
```

The test creates and archives its own projects. It captures the forecast
inputs, raw probabilities and independent logistic calculation in
`forecast-evidence.json`, alongside desktop and mobile captures. The live
browser check requires a real forecast card in an assistant reply. A separate
browser case simulates an unavailable provider and a delayed response during a
project switch.
