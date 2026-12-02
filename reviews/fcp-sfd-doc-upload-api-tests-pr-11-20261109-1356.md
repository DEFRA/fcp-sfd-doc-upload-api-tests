# Defra standards review

- **Repository:** `DEFRA/fcp-sfd-doc-upload-api-tests`
- **Pull request:** [#11 — FLS1-245: share helpers, cache auth token, add trace ids, remove template leftovers](https://github.com/DEFRA/fcp-sfd-doc-upload-api-tests/pull/11)
- **Ticket:** FLS1-245 (no ticket URL was included in the PR description)
- **Date:** 2026-11-09
- **Files reviewed:**
  - `.env.example`, `.eslintrc.cjs`, `.gitattributes`, `.github/workflows/check-pull-request.yml`, `.github/workflows/journey-tests.yml` (deleted), `Dockerfile`, `README.md`, `compose.yml` (deleted), `docker/config/defaults.env` (deleted), `docker/config/example-backend.env` (deleted), `docker/config/example-frontend.env` (deleted), `docker/scripts/localstack/.gitkeep` (deleted), `docker/scripts/localstack/10-setup-buckets.sh` (deleted), `docker/scripts/mongodb/.gitkeep` (deleted), `docker/scripts/mongodb/10-database-setup.js` (deleted)
  - `features/step-definitions/auth.steps.js`, `features/step-definitions/callback.steps.js`, `features/step-definitions/crm-case.steps.js`, `features/step-definitions/endpoints.steps.js`, `features/step-definitions/full-journey.steps.js`, `features/step-definitions/initiate-validation.steps.js`, `features/support/hooks.js`, `features/support/world.js`
  - `features/upload-journey/auth.feature`, `features/upload-journey/callback.feature`, `features/upload-journey/full-journey.feature`
  - `fixtures/api-client.js`, `fixtures/auth.js`, `fixtures/callback-payload.js`, `fixtures/initiate-payload.js`, `fixtures/large-file-helper.js` (deleted), `fixtures/metadata-by-sbi.js`, `fixtures/run-id.js`, `fixtures/uploader.js`, `package-lock.json`, `package.json`, `run-journey-tests/action.yml` (deleted)

## Findings

### 1. Local setup does not enable the proxy for built-in `fetch`

- **File:** `README.md:19`
- **Category and severity:** Documentation — [Recommended]
- **Issue:** The new local-run instructions explain setting `NODE_USE_SYSTEM_CA=1` but not `NODE_USE_ENV_PROXY=1`. The Cognito token request in `fixtures/auth.js` uses Node's built-in `fetch`; setting `HTTPS_PROXY` in `.env` alone does not enable Node's environment-proxy support, and dotenv loads after the Node process starts. On a network where the Cognito endpoint requires the configured proxy, the documented `npm test` run will fail to obtain a token. The README's platform section already notes that the proxy flag must be set.
- **Fix:** Document setting `NODE_USE_ENV_PROXY=1` in the process environment before running the suite, for example `NODE_USE_ENV_PROXY=1 npm test` (and combine it with `NODE_USE_SYSTEM_CA=1` where required).

### 2. Failure diagnostics omit the names of the identifiers

- **File:** `features/support/hooks.js:57`
- **Category and severity:** Logging — [Recommended]
- **Issue:** The map callback receives `key` but formats only `value`, so a failure report contains entries such as `=...` rather than `uploadId=...`, `fileId=...` or `reference=...`. This weakens the failure-tracing feature: the run log and Allure attachment do not tell the reader which identifier to use for a lookup.
- **Fix:** Include the key in the formatted entry, for example ``.map(([key, value]) => `${key}: ${value}`)``.

## Pre-existing findings

### 3. CRM assertion diagnostics can include a real CRN

- **File:** `features/step-definitions/crm-case.steps.js:26` (unchanged by this PR)
- **Category and severity:** Security and data protection — [Pre-existing]
- **Issue:** When the CRM metadata attachment assertion fails, `describeCrmState` adds the CRM case title to the thrown assertion message, which is also written to test output and the Allure results. The adjacent code documents that the service constructs this title with the CRN, and the README identifies the configured test-user identity as real. This can therefore disclose a CRN in CI logs and test artifacts.
- **Fix:** Omit the title from diagnostics or redact the CRN before attaching the failure details; the case ID and synthetic upload reference are sufficient to locate the record.

### 4. Dataverse requests have no request-level timeout

- **File:** `fixtures/crm.js:20-21, 54-58, 76-81` (unchanged by this PR)
- **Category and severity:** Performance and reliability — [Pre-existing]
- **Issue:** `crmFetch` forwards options without an abort signal. If the Dataverse endpoint or proxy stops responding, the CRM steps can wait until their Cucumber timeout, while the underlying fetch is not cancelled with that timeout.
- **Fix:** Apply an explicit request timeout/abort signal to CRM token and query requests.

## Summary

- **Blocking:** 0
- **Recommended:** 2
- **Nit:** 0
- **Pre-existing:** 2
- **Categories skipped:** Accessibility — this repository change contains no frontend UI.
- **Validation:** `npm run lint`, `npm run format:check`, `npm run test:dry`, `git diff --check`, and `npm audit --omit=dev` passed; the audit reported zero vulnerabilities. The live integration suite was not run during this review. The PR description reports successful runs against the CDP `test` environment.
- **Merge assessment:** No blocking issue introduced by this PR was found. The change is ready to merge, with the two recommendations above for discussion. The pre-existing CRN disclosure should be remediated separately.
