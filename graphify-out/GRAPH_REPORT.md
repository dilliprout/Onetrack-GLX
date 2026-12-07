# Graph Report - Onetrack-GlobX  (2026-12-01)

## Corpus Check
- 507 files · ~429,587 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 12 file(s) not represented in the graph (top: (none) 7, .css 2, .example 1)

## Summary
- 4135 nodes · 14074 edges · 164 communities (152 shown, 12 thin omitted)
- Extraction: 96% EXTRACTED · 4% INFERRED · 0% AMBIGUOUS · INFERRED: 503 edges (avg confidence: 0.86)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `246cc4c3`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- Service
- extractor.py
- BidService
- EventItem
- TenderDetailPage.jsx
- Landing.jsx
- TicketResponse
- TendersPage.jsx
- context.Context
- time.Time
- Endpoints
- working_calendar_service_test.go
- Input
- Alert
- TenderEMDResponse
- Endpoints
- Success
- cn
- fakeStore
- go_pkg_fmt
- WorkingCalendarPage.jsx
- UserRepository
- Files Changed
- Repo
- with
- bid_service_test.go
- authService
- BidWorkspace
- dependencies
- server/main.go
- BackgroundScheduler
- templates.go
- components.json
- DirectoryPage.jsx
- JWTService
- techEvalFixture
- AlertUsersPanel.jsx
- .SetTechEvalDate
- EmdDetailsDialog.jsx
- emdfix/main.go
- bid/domain/models.go
- LedgerRow
- bid_service.go
- Browser Session Management
- App.jsx
- devDependencies
- config.go
- Storage Management
- TenderEMDDetails
- scripts
- GoogleCalendarIntegration
- credmail/service_test.go
- compilerOptions
- Test generation (plan → generate → heal)
- Tracing
- github.com/onetrack/backend
- docShortfall.js
- CLAUDE.md
- .claude/CLAUDE.md
- ledgerTheme.js
- DialogContent
- emd_service_test.go
- TenderContact
- PART 2 — TASK MANAGEMENT APIs
- OneTrack GlobX — API Documentation
- Deployment Readiness & Runbook — Bulk Import Fix Release
- fail
- 6. Tenders (Bid Workspaces) — `/api/v1/bids`
- backend
- Textarea
- PART 1 — BID WORKSPACE APIs
- Browser Automation with playwright-cli
- postgres
- Running Custom Playwright Code
- PART 2B — TYPED TASK APIs
- Product
- API_DOCS_BID.md
- 4. Users & Profile — `/api/v1/users`
- SKILL.md
- 9. Feedback Tickets — `/api/v1/tickets`
- vite.config.js
- 7. Leads — `/api/v1/leads`
- 1. Getting started
- importer.go
- .applyUpdate
- 8. Alerts — `/api/v1/alerts`
- Commands
- 12. Appendix: enums and reference values
- mockCalendarRepo
- frontend
- Cookies
- Video Recording
- EnrichDuplicates
- xlsx.go
- Components
- PipelineConstellation.jsx
- Advanced Mocking with run-code
- Local Storage
- 3. Heal
- POST /api/v1/bids/{id}/transition
- 3. Auth — `/api/v1/auth`
- ParseRowDashboard
- POST /api/v1/bids
- POST /api/v1/tasks/{id}/activities
- main
- PrebidItem
- POST /api/v1/tasks/{id}/approve
- POST /api/v1/tasks/{id}/oem-followup
- POST /api/v1/bids/{id}/tasks/document
- POST /api/v1/bids/{id}/tasks
- React + Vite
- PrebidPanel.jsx
- healthcheck
- PublishLeadDialog.jsx
- StageWorkspaces.jsx
- FeedbackPage.jsx
- AuthRepository
- normalize.go
- services
- adminer
- watchtower
- Forbidden
- redis
- react
- github.com/jackc/pgx/v5/pgxpool.Pool
- testing.T
- model.go
- go_pkg_errors
- checklistExport.js
- build
- DocsRepo
- service_test.go
- ChatMessage
- go_pkg_strings
- fail
- Actor
- LeadsPage.jsx
- ContactsTab.jsx
- InternalError
- AuditLogQuery
- ref_node_assert
- bidService
- BulkImportPage
- CreateUserSheet
- engineRouter
- apiFetch
- buyback.js
- go_pkg_encoding_json
- diffBidFields
- otherSheets
- LeadHandler
- extractor/models.go
- PendingApprovalError
- depends_on
- ai-service
- Handler
- Handler
- InteractiveBoardDemo.jsx
- services/contacts.js
- permissionMetaData.js
- tailwindcss@^4.3.0
- tslib@^2.8.1
- .UpdateDocument

## God Nodes (most connected - your core abstractions)
1. `Button()` - 176 edges
2. `Success()` - 120 edges
3. `apiFetch()` - 117 edges
4. `react` - 101 edges
5. `cn()` - 95 edges
6. `BadRequest()` - 89 edges
7. `lucide-react` - 87 edges
8. `Input` - 83 edges
9. `bidService` - 78 edges
10. `BidHandler` - 74 edges

## Surprising Connections (you probably didn't know these)
- `5. Verify migrations actually ran` --references--> `RunAutoMigrations()`  [INFERRED]
  DEPLOYMENT.md → backend/migrations/migrations.go
- ``PATCH /api/v1/bids/:id` — newly updatable fields` --references--> `UpdateBidRequest`  [INFERRED]
  backend/V1_CHANGES.md → backend/internal/bid/domain/models.go
- ``internal/bid/repository/postgres.go`` --references--> `scanBidFields()`  [INFERRED]
  backend/V1_CHANGES.md → backend/internal/bid/repository/postgres.go
- `12.2 Tender status values` --references--> `kind`  [INFERRED]
  API_DOCUMENTATION.md → backend/internal/directory/model.go
- ``GET /bids/my-approvals`` --references--> `kind`  [INFERRED]
  API_DOCUMENTATION.md → backend/internal/directory/model.go

## Import Cycles
- 2-file cycle: `frontend/src/components/tenders/ChecklistTab.jsx -> frontend/src/components/tenders/StageWorkspaces.jsx -> frontend/src/components/tenders/ChecklistTab.jsx`

## Communities (164 total, 12 thin omitted)

### Community 0 - "Service"
Cohesion: 0.15
Nodes (10): NewService(), validEmail(), NewStore(), TestKindGate(), Mailer, Preview, Service, Skipped (+2 more)

### Community 1 - "extractor.py"
Cohesion: 0.07
Nodes (18): calculate_accuracy_score(), calculate_lead_accuracy_score(), extract_docx_text_pure(), extract_lead_with_llm(), extract_tender_with_llm(), extract_text_from_file(), _is_valid_iso_date(), extract_document() (+10 more)

### Community 2 - "BidService"
Cohesion: 0.13
Nodes (21): BidListItem, BidResponse, ClosingDateChange, CreateBidRequest, buildBidListItem(), buildBidResponse(), calcDaysRemaining(), effectiveSupportPartnerName() (+13 more)

### Community 3 - "EventItem"
Cohesion: 0.15
Nodes (11): Repository, Service, EventItem, ListQuery, Page, Handler, NewHandler(), NewPostgresRepository() (+3 more)

### Community 4 - "TenderDetailPage.jsx"
Cohesion: 0.05
Nodes (83): ChecklistReview(), isOem(), strip(), ChecklistTab(), logChecklistHistory(), OEM_PILL_COLORS, TenderChatHistoryPage(), fetchBids() (+75 more)

### Community 5 - "Landing.jsx"
Cohesion: 0.15
Nodes (24): BentoTile(), CapabilitiesSection(), CountUp(), DEMO_SHEET_TENDERS, FadedCheckBackground(), FloatingChip(), Footer(), GhostButton() (+16 more)

### Community 6 - "TicketResponse"
Cohesion: 0.06
Nodes (17): FieldMemory, TicketRepository, TicketService, CreateTicketRequest, ListTicketsParams, Ticket, TicketListPage, TicketResponse (+9 more)

### Community 7 - "TendersPage.jsx"
Cohesion: 0.05
Nodes (84): App(), AuthGuard(), ExcludeRoleGuard(), GuestGuard(), PermissionGuard(), RoleGuard(), UserManagement(), Dashboard() (+76 more)

### Community 8 - "context.Context"
Cohesion: 0.02
Nodes (27): BidRepository, BidService, PricingWorkspaceRow, AddMemberRequest, BidChecklist, BidListResponse, BidStageHistory, CreateBidParams (+19 more)

### Community 9 - "time.Time"
Cohesion: 0.05
Nodes (42): ApprovalLink(), StageLink(), TenderLink(), AddChecklistRequest, decodeAuditCursor(), TenderDeadlineCandidate, WorkingCalendarService, CalculateDeadlineResult (+34 more)

### Community 10 - "Endpoints"
Cohesion: 0.04
Nodes (46): 1. Health Check, 2. Login, 3. Refresh Token, 4. Logout, 5. Change Password, 6. Force Password Reset, Access Token JWT Payload, Admin User (+38 more)

### Community 11 - "working_calendar_service_test.go"
Cohesion: 0.12
Nodes (54): NewBackgroundScheduler(), NewWorkingCalendarService(), escalationAlerts(), escalationRepo(), inWindowTender(), isWorkingDay(), newMockCalendarRepo(), newSvc() (+46 more)

### Community 12 - "Input"
Cohesion: 0.07
Nodes (78): useDebounce(), UsersTab(), RowActions(), STATUS_OPTIONS, TenderDetailsFields(), UserSelect(), AddTenderDialog(), BID_TYPES (+70 more)

### Community 13 - "Alert"
Cohesion: 0.06
Nodes (11): Alert, AlertRepository, AlertService, SafeLink(), TestSafeLink(), NewPostgresAlertRepository(), NewAlertService(), fakeAlertSvc (+3 more)

### Community 14 - "TenderEMDResponse"
Cohesion: 0.14
Nodes (16): MDDecisionRequest, SubmitMDApprovalRequest, TenderEMDResponse, UpdateBasicEMDRequest, UpdateEMDRefundRequest, VerifyEMDPaymentRequest, emdForbidden(), emdInvalid() (+8 more)

### Community 15 - "Endpoints"
Cohesion: 0.05
Nodes (39): 1. Create User, 2. List Users, 3. Get My Profile, 4. Get User by ID, 5. Update User Profile, 6. Update User Status (Activate/Deactivate), 7. Update User Roles, 8. Update Permission Overrides (+31 more)

### Community 16 - "Success"
Cohesion: 0.10
Nodes (12): contactError(), actorRoles(), mapServiceError(), saveReceiptFile(), validateReceiptUpload(), parseIntQuery(), RegisterBidRoutes(), techEvalError() (+4 more)

### Community 17 - "cn"
Cohesion: 0.06
Nodes (70): AccountSettings(), saveProfile(), Fact(), Field(), fieldsOf(), PasswordCard(), PasswordInput(), PlatformSettings() (+62 more)

### Community 18 - "fakeStore"
Cohesion: 0.12
Nodes (9): rowOf(), Batch, Candidate, FailedItem, fakeStore, Item, Kind, Row (+1 more)

### Community 19 - "go_pkg_fmt"
Cohesion: 0.08
Nodes (21): getEnv(), main(), f64p(), intp(), strp(), TestUpdateCalendarRequestValidate(), TestValidateIntervalNormalisesUnit(), TestValidateTriggerNormalisesUnit() (+13 more)

### Community 20 - "WorkingCalendarPage.jsx"
Cohesion: 0.11
Nodes (42): COVERAGE_COLS, CURRENT_YEAR, DEADLINE_PRESETS, DEADLINE_UNITS, describeRun(), EMPTY_HOLIDAY_FORM, fmtTime(), INTERVAL_LIMITS (+34 more)

### Community 21 - "UserRepository"
Cohesion: 0.07
Nodes (13): UserRepository, UserService, CreateUserRequest, ListUsersParams, UpdatePermissionsRequest, UpdateRolesRequest, UpdateStatusRequest, UpdateUserRequest (+5 more)

### Community 22 - "Files Changed"
Cohesion: 0.14
Nodes (13): 1. New column on `bid.bid_workspaces`, 2. New table `bid.bid_checklists`, API Changes Summary, Changes, Database Migration, `GET /api/v1/bids/:id/checklists`, `GET /api/v1/bids/:id` — updated response, Overview (+5 more)

### Community 23 - "Repo"
Cohesion: 0.22
Nodes (6): affected(), mapErr(), NewRepo(), Contact, Entry, Repo

### Community 24 - "with"
Cohesion: 0.09
Nodes (21): permissions, runs-on, steps, jobs, build-and-push, name, on, workflow_dispatch (+13 more)

### Community 25 - "bid_service_test.go"
Cohesion: 0.15
Nodes (31): NewBidService(), floatPtr(), hasAlertType(), intPtr(), lastEventType(), newLedgerTestBid(), TestAddRemoveMember_LogActions(), TestArchiveRestoreDeleteBid_LogActions() (+23 more)

### Community 26 - "authService"
Cohesion: 0.12
Nodes (7): AuthService, ChangePasswordRequest, ForceResetRequest, LoginRequest, LoginResponse, UserInfo, authService

### Community 27 - "BidWorkspace"
Cohesion: 0.10
Nodes (19): TransitionResult, BidWorkspace, TransitionStageRequest, scanBid(), scanBidFields(), scanBidFromRows(), closeOrCancelWords(), getRoleForStage() (+11 more)

### Community 28 - "dependencies"
Cohesion: 0.07
Nodes (28): dependencies, canvas-confetti@^1.9.4, class-variance-authority@^0.7.1, clsx@^2.1.1, docx-preview@^0.4.1, @fontsource-variable/instrument-sans@^5.2.8, @fontsource-variable/inter@^5.2.8, framer-motion@^12.40.0 (+20 more)

### Community 29 - "server/main.go"
Cohesion: 0.14
Nodes (10): isRealAPIKey(), TestIsRealAPIKeyRejectsPlaceholders(), TestValidateImageUpload(), validateImageUpload(), Normalize(), TestNormalize(), createAlertReq, APIResponse (+2 more)

### Community 30 - "BackgroundScheduler"
Cohesion: 0.18
Nodes (3): TestSchedulerIntervalCombinesValueAndUnit(), fakeMailer, BackgroundScheduler

### Community 31 - "templates.go"
Cohesion: 0.19
Nodes (19): TestHostileValuesAreEscaped(), TestLoginDetailsAreABorderedTableInEveryMail(), TestNoteIsABoldHighlightedCallout(), TestResetConfirmationKeepsTheWelcomeFormatWithoutAPassword(), TestWelcomeMailFollowsTheTeamFormat(), AccessAlertMessage(), accessInfoTable(), callout() (+11 more)

### Community 32 - "components.json"
Cohesion: 0.09
Nodes (21): aliases, components, hooks, lib, ui, utils, iconLibrary, menuAccent (+13 more)

### Community 33 - "DirectoryPage.jsx"
Cohesion: 0.18
Nodes (30): AddDialog(), Detail(), DirectoryPage(), EntryFields(), errText(), Field(), fmtDate(), initials() (+22 more)

### Community 34 - "JWTService"
Cohesion: 0.09
Nodes (11): JWTService, TokenClaims, TokenPair, NewAuthService(), NewJWTService(), JWTConfig, EmailService, uniqueNonEmpty() (+3 more)

### Community 35 - "techEvalFixture"
Cohesion: 0.32
Nodes (10): isValidation(), techEvalFixture(), TestAddTechEvalDailyRemark_ProcessFlow(), TestGetTechEvalFollowUpStatus_SLA(), TestOpenTechEval(), TestSetTechEvalDate(), TestSetTechEvalDate_BidExtension(), TestTechEvalNotesAndGuards() (+2 more)

### Community 36 - "AlertUsersPanel.jsx"
Cohesion: 0.19
Nodes (25): AccessAlertDialog(), handleSend(), AlertUsersPanel(), applySharedPassword(), changeInclude(), confirmSend(), setPassword(), fmt() (+17 more)

### Community 37 - ".SetTechEvalDate"
Cohesion: 0.13
Nodes (13): AddTechEvalDailyRemarkRequest, AddTechEvalNoteRequest, OpenTechEvalRequest, SetTechEvalDateRequest, TechEval, newTechEvalID(), parseTechEval(), techEvalChangeText() (+5 more)

### Community 38 - "EmdDetailsDialog.jsx"
Cohesion: 0.14
Nodes (37): EmdApprovalDialog(), ACTION_STYLE, EmdAuditDialog(), fmtDate(), EmdDetailsDialog(), Field(), fmtDate(), ReceiptUpload() (+29 more)

### Community 39 - "emdfix/main.go"
Cohesion: 0.11
Nodes (14): env(), main(), strOr(), env(), main(), printSection(), queryRows(), truncate() (+6 more)

### Community 40 - "bid/domain/models.go"
Cohesion: 0.14
Nodes (15): deref(), fmtDate(), fmtNum(), writeReport(), RecordEMDPaymentRequest, GetAllowedTransitions(), IsTerminalStage(), IsTransitionAllowed() (+7 more)

### Community 41 - "LedgerRow"
Cohesion: 0.13
Nodes (19): Colors, Deep Panel (login left panel only), Design System: OneTrack — The Ledger, Do:, Do's and Don'ts, Don't:, Elevation & Depth, Hierarchy (+11 more)

### Community 42 - "bid_service.go"
Cohesion: 0.14
Nodes (9): PricingSuggestion, pickL1PricingQuote(), shortfallRounds(), PricingDeal, alertNoteFields, pricingItemJSON, pricingQuoteJSON, pricingWorkspaceJSON (+1 more)

### Community 43 - "Browser Session Management"
Cohesion: 0.10
Nodes (20): 1. Name Browser Sessions Semantically, 2. Always Clean Up, 3. Delete Stale Browser Data, A/B Testing Sessions, Attach by channel name, Attach via browser extension, Attach via CDP endpoint, Attaching to a Running Browser (+12 more)

### Community 44 - "App.jsx"
Cohesion: 0.08
Nodes (52): RoleInfoButton(), AnalyticsPage(), CATEGORY_COLORS, ROLE_BADGES, STAGE_COLORS, STAGE_LABELS, EmdProjectionBlock(), getTenderDeadline() (+44 more)

### Community 45 - "devDependencies"
Cohesion: 0.15
Nodes (16): devDependencies, eslint@^10.3.0, @eslint/js@^10.0.1, eslint-plugin-react-hooks@^7.1.1, eslint-plugin-react-refresh@^0.5.2, globals@^17.6.0, @types/react@^19.2.14, @types/react-dom@^19.2.3 (+8 more)

### Community 46 - "config.go"
Cohesion: 0.13
Nodes (14): getEnv(), DatabaseConfig, EmailConfig, RedisConfig, Load(), NewPostgresPool(), headerSafe(), NewEmailService() (+6 more)

### Community 47 - "Storage Management"
Cohesion: 0.11
Nodes (18): Authentication State Reuse, Clear sessionStorage, Common Patterns, Delete Database, Delete Single Item, Get Single Value, IndexedDB, List All sessionStorage Items (+10 more)

### Community 48 - "TenderEMDDetails"
Cohesion: 0.07
Nodes (6): TenderEMDAuditLog, TenderEMDDetails, EMDTx, scanEMD(), pgEMDTx, fakeEMDTx

### Community 49 - "scripts"
Cohesion: 0.40
Nodes (5): scripts, build, dev, lint, preview

### Community 50 - "GoogleCalendarIntegration"
Cohesion: 0.47
Nodes (7): googleFixture(), syncRepo(), TestGoogleSyncFailsWhenUnreachable(), TestGoogleSyncFailsWithoutFabricatingHolidays(), TestGoogleSyncImportsPublicHolidaysOnly(), TestGoogleSyncKeySources(), googleSyncService

### Community 51 - "credmail/service_test.go"
Cohesion: 0.38
Nodes (12): cand(), ids(), newSvc(), TestAlreadyAlertedSkippedUnlessIncluded(), TestFailedMailIsRecordedAndBatchStillFinishes(), TestNotConfiguredSendsNothing(), TestPanicInSenderClosesBatchAndFreesTheGuard(), TestPreviewBuckets() (+4 more)

### Community 52 - "compilerOptions"
Cohesion: 0.50
Nodes (3): compilerOptions, baseUrl, paths

### Community 53 - "Test generation (plan → generate → heal)"
Cohesion: 0.12
Nodes (17): 0. How generation works, 1.1 Prerequisite: workspace, 1.2 Prerequisite: seed test, 1.3 Explore the app, 1.4 Write the spec file, 1. Planning, 2.1 Inputs, 2.2 Generate one scenario (+9 more)

### Community 54 - "Tracing"
Cohesion: 0.12
Nodes (16): 1. Start Tracing Before the Problem, 2. Clean Up Old Traces, Analyzing Performance, Basic Usage, Best Practices, Capturing Evidence, Debugging Failed Actions, Limitations (+8 more)

### Community 56 - "docShortfall.js"
Cohesion: 0.19
Nodes (24): DUE_STYLE, esc(), ShortfallHistoryCard(), ShortfallPanel(), STATUS_STYLE, addRound(), approverChoices(), awaitingReeval() (+16 more)

### Community 59 - "ledgerTheme.js"
Cohesion: 0.29
Nodes (9): AuthModal(), LedgerStampMark(), ledger, LEDGER_STAGES, ledgerFont, LoginHeroPanel(), BUILDINGS, LoginSkyline() (+1 more)

### Community 60 - "DialogContent"
Cohesion: 0.07
Nodes (71): ActivityLogDialog(), eventBadge(), CreateUserDialog(), handleClose(), handleSubmit(), resetForm(), validate(), EditUserDialog() (+63 more)

### Community 61 - "emd_service_test.go"
Cohesion: 0.19
Nodes (23): boolPtr(), float64Ptr(), newEMDTestSetup(), onlinePayment(), TestChecklist_ToggleKeepsStatusInSync(), TestChecklist_ValidatesPriorityAndStatus(), TestEMD_AdminHoldingOtherRolesStillBlockedFromSelfDecision(), TestEMD_BasicUpdateCannotTouchStatusAndLocksWhilePending() (+15 more)

### Community 62 - "TenderContact"
Cohesion: 0.09
Nodes (14): ReorderContactItem, ReorderContactsRequest, SaveContactRequest, TenderContact, UpdateContactRequest, contactErr(), scanContact(), cleanContact() (+6 more)

### Community 63 - "PART 2 — TASK MANAGEMENT APIs"
Cohesion: 0.12
Nodes (16): Auto-Activity Logged, DELETE /api/v1/tasks/{id}, DELETE /api/v1/tasks/{id}/checklists/{checklist_id}, GET /api/v1/bids/{id}/tasks, GET /api/v1/tasks/{id}, GET /api/v1/tasks/{id}/activities, GET /api/v1/tasks/{id}/subtasks, PART 2 — TASK MANAGEMENT APIs (+8 more)

### Community 64 - "OneTrack GlobX — API Documentation"
Cohesion: 0.12
Nodes (15): 10.1 `GET /system/config`, 10.2 `GET /system/config/:key`, 10.3 `PUT /system/config/:key`, 10. System Configuration — `/api/v1/system/config`, 11.1 `GET /system-logs`, 11. System Logs — `/api/v1/system-logs`, 12. Appendix: enums and reference values, 13. Appendix: endpoint index (+7 more)

### Community 65 - "Deployment Readiness & Runbook — Bulk Import Fix Release"
Cohesion: 0.14
Nodes (13): 0. Before you touch anything, 10. Rollback plan, 1. Back up the host database first, 2. Audit the host database, 3. Push and let the pipeline build, 4. Deploy to the host, 6. Confirm the service is healthy, 7. Dry-run both workbooks before writing anything (+5 more)

### Community 66 - "fail"
Cohesion: 0.37
Nodes (4): fail(), NewHandler(), who(), Handler

### Community 67 - "6. Tenders (Bid Workspaces) — `/api/v1/bids`"
Cohesion: 0.08
Nodes (24): 6.10 Workspace members, 6.11 Checklists, 6.12 Helpers: Field Memory, pricing hint, performance matrix, 6.13 `PATCH /bids/:id/outcome` — record outcome, 6.14 Tender Bin, 6.15 `POST /bids/bulk-import` — Excel import, 6.16 Tender documents (RFP, ATC, ...), 6.1 Typical lifecycle (step by step) (+16 more)

### Community 68 - "backend"
Cohesion: 0.25
Nodes (8): container_name, environment, image, networks, ports, restart, volumes, backend

### Community 69 - "Textarea"
Cohesion: 0.18
Nodes (27): CHANGE_LABEL, CHANGE_STYLE, DailyRemarksPanel(), DateDialog(), DateHistory(), DUE_STYLE, dueChip(), fmtYmd() (+19 more)

### Community 70 - "PART 1 — BID WORKSPACE APIs"
Cohesion: 0.14
Nodes (14): Creation Mode Philosophy, DELETE /api/v1/bids/{id}, DELETE /api/v1/bids/{id}/members/{user_id}, Example Response, GET /api/v1/bids, GET /api/v1/bids/{id}, GET /api/v1/bids/{id}/stage-history, PART 1 — BID WORKSPACE APIs (+6 more)

### Community 71 - "Browser Automation with playwright-cli"
Cohesion: 0.14
Nodes (14): Browser Automation with playwright-cli, Browser Sessions, Example: Debugging with DevTools, Example: Form submission, Example: Interactive session, Example: Multi-tab workflow, Installation, Open parameters (+6 more)

### Community 72 - "postgres"
Cohesion: 0.18
Nodes (11): POSTGRES_DB, POSTGRES_PASSWORD, POSTGRES_USER, container_name, environment, image, networks, ports (+3 more)

### Community 73 - "Running Custom Playwright Code"
Cohesion: 0.15
Nodes (13): Clipboard, Complex Workflows, Error Handling, File Downloads, Frames and Iframes, Geolocation, JavaScript Execution, Media Emulation (+5 more)

### Community 74 - "PART 2B — TYPED TASK APIs"
Cohesion: 0.17
Nodes (12): Completion Guard, Completion Guard, GET /api/v1/me/tasks, PART 2B — TYPED TASK APIs, POST /api/v1/bids/{id}/tasks/approval, POST /api/v1/bids/{id}/tasks/oem, Query Parameters, Request (+4 more)

### Community 75 - "Product"
Cohesion: 0.14
Nodes (13): Accessibility & Inclusion, Brand Commitments, Capabilities and Constraints, Evidence on Hand, Operating Context, Platform, Positioning, Product (+5 more)

### Community 76 - "API_DOCS_BID.md"
Cohesion: 0.18
Nodes (10): Authentication, Base URL, Default Role Access, Error, OneTrack — Bid Workspace & Task Management API Documentation, PART 3 — PERMISSIONS REFERENCE, PART 4 — ERROR CODES REFERENCE, Required Permissions (+2 more)

### Community 77 - "4. Users & Profile — `/api/v1/users`"
Cohesion: 0.18
Nodes (11): 4.1 `GET /users/me`, 4.2 `POST /users`, 4.3 `GET /users`, 4.4 `GET /users/:id`, 4.5 `PATCH /users/:id`, 4.6 `PATCH /users/:id/status`, 4.7 `PATCH /users/:id/roles`, 4.8 `PATCH /users/:id/permissions` (+3 more)

### Community 78 - "SKILL.md"
Cohesion: 0.24
Nodes (4): Examples, Inspecting Element Attributes, Debugging Playwright Tests, Running Playwright Tests

### Community 79 - "9. Feedback Tickets — `/api/v1/tickets`"
Cohesion: 0.20
Nodes (10): 9.1 `POST /tickets` — submit feedback, 9.2 `GET /tickets/mine`, 9.3 `GET /tickets/:id`, 9.4 `GET /tickets/:id/history`, 9.5 `GET /tickets/:id/image`, 9.6 `GET /tickets` — all tickets (triage), 9.7 `GET /tickets/open-count`, 9.8 `PATCH /tickets/:id/status` (+2 more)

### Community 80 - "vite.config.js"
Cohesion: 0.20
Nodes (8): path@^0.12.7, @tailwindcss/vite@^4.3.0, @vitejs/plugin-react@^6.0.1, { version }, path, @tailwindcss/vite, vite, @vitejs/plugin-react

### Community 81 - "7. Leads — `/api/v1/leads`"
Cohesion: 0.22
Nodes (9): 7.1 Typical flow (step by step), 7.2 `POST /leads` — create lead, 7.3 `GET /leads` — list leads, 7.4 `GET /leads/:id` — lead detail, 7.5 `POST /leads/:id/documents` — upload one document, 7.6 `GET /leads/:id/documents/:docId` — download, 7.7 `DELETE /leads/:id/documents/:docId`, 7. Leads — `/api/v1/leads` (+1 more)

### Community 82 - "1. Getting started"
Cohesion: 0.22
Nodes (9): 1.1 Base URL, 1.2 Authentication flow (step by step), 1.3 Response envelope, 1.4 Errors and status codes, 1.5 Pagination, 1.6 Data conventions, 1.7 Roles and permissions, 1. Getting started (+1 more)

### Community 83 - "importer.go"
Cohesion: 0.16
Nodes (21): main(), printSummary(), summarise(), buildPreview(), derefStr(), findDuplicates(), Duplicate, Preview (+13 more)

### Community 84 - ".applyUpdate"
Cohesion: 0.10
Nodes (27): UpdateBidRequest, alertNoteHTML(), authorizeEditDecision(), checkDocShortfall(), cleanSupportPartnerNames(), diffRowsHTML(), fieldLabel(), fieldSuggestionEntries() (+19 more)

### Community 85 - "8. Alerts — `/api/v1/alerts`"
Cohesion: 0.29
Nodes (7): 8.1 `GET /alerts`, 8.2 `POST /alerts`, 8.3 `PUT /alerts/:id/read`, 8.4 `PUT /alerts/read-all`, 8.5 `DELETE /alerts/:id`, 8. Alerts — `/api/v1/alerts`, Alert object

### Community 86 - "Commands"
Cohesion: 0.20
Nodes (10): Commands, Core, DevTools, Keyboard, Mouse, Navigation, Network, Save as (+2 more)

### Community 87 - "12. Appendix: enums and reference values"
Cohesion: 0.17
Nodes (12): 12.1 Tender workflow stages, 12.2 Tender status values, 12.3 Lead values, 12.4 Preset dropdown values (free text also accepted), 12.5 Feedback categories, 6.7 Edit approvals, `GET /bids/:id/pending-edit`, `GET /bids/my-approvals` (+4 more)

### Community 88 - "mockCalendarRepo"
Cohesion: 0.03
Nodes (19): ShortfallCandidate, TechEvalDateCandidate, TechEvalFollowUpCandidate, WorkingCalendarRepository, DefaultIntegration(), CalendarException, GoogleCalendarIntegration, GoogleCalendarSyncLog (+11 more)

### Community 89 - "frontend"
Cohesion: 0.22
Nodes (9): condition, backend, container_name, depends_on, image, networks, ports, restart (+1 more)

### Community 90 - "Cookies"
Cohesion: 0.22
Nodes (9): Advanced: Multiple Cookies or Custom Options, Clear All Cookies, Cookies, Delete a Cookie, Filter Cookies by Domain, Filter Cookies by Path, Get Specific Cookie, List All Cookies (+1 more)

### Community 91 - "Video Recording"
Cohesion: 0.22
Nodes (8): 1. Use Descriptive Filenames, 2. Record entire hero scripts., Basic Recording, Best Practices, Limitations, Overlay API Summary, Tracing vs Video, Video Recording

### Community 92 - "EnrichDuplicates"
Cohesion: 0.20
Nodes (10): commit(), connect(), getEnv(), blank(), EnrichDuplicates(), InsertAll(), isEmptyJSONArray(), ResolveOwner() (+2 more)

### Community 93 - "xlsx.go"
Cohesion: 0.20
Nodes (14): atoiSafe(), colIndex(), ReadNamedSheet(), ReadSheet(), ReadSheetFrom(), readSheetFromZip(), readZipEntry(), resolveSheetTarget() (+6 more)

### Community 94 - "Components"
Cohesion: 0.25
Nodes (8): Buttons, Cards / Containers, Components, Inputs / Fields, Navigation, The Ledger Row (signature component), The Ledger Stamp Mark (signature component), The Login Abstract Panel (signature component)

### Community 95 - "PipelineConstellation.jsx"
Cohesion: 0.25
Nodes (6): ledgerGlow, FLOW_SEGMENTS, NODES, PipelineConstellation(), pt(), TONES

### Community 96 - "Advanced Mocking with run-code"
Cohesion: 0.25
Nodes (8): Advanced Mocking with run-code, CLI Route Commands, Conditional Response Based on Request, Delayed Response, Modify Real Response, Request Mocking, Simulate Network Failures, URL Patterns

### Community 97 - "Local Storage"
Cohesion: 0.25
Nodes (8): Advanced: Multiple Operations, Clear All localStorage, Delete Single Item, Get Single Value, List All localStorage Items, Local Storage, Set JSON Value, Set Value

### Community 98 - "3. Heal"
Cohesion: 0.33
Nodes (6): 3.1 Find failing tests, 3.2 Debug one failure, 3.3 Apply the fix, 3.4 Reconcile with the spec, 3.5 Iteration and giving up, 3. Heal

### Community 99 - "POST /api/v1/bids/{id}/transition"
Cohesion: 0.40
Nodes (5): Allowed Transitions (Manual Mode), Error Codes, POST /api/v1/bids/{id}/transition, Request, Response

### Community 100 - "3. Auth — `/api/v1/auth`"
Cohesion: 0.29
Nodes (7): 3.1 `POST /auth/login`, 3.2 `POST /auth/refresh`, 3.3 `POST /auth/logout`, 3.4 `PATCH /auth/change-password`, 3.5 `PATCH /auth/force-reset`, 3.6 Forgot-password flow (OTP by email), 3. Auth — `/api/v1/auth`

### Community 101 - "ParseRowDashboard"
Cohesion: 0.18
Nodes (17): CompetitorInfo, deriveStageDashboard(), isOurName(), parseCompetitors(), ParseRowDashboard(), parseTimeFraction(), timeOfDay(), cell() (+9 more)

### Community 102 - "POST /api/v1/bids"
Cohesion: 0.40
Nodes (5): Error Codes, Example Request (Manual Mode), POST /api/v1/bids, Request Body, Response — 201 Created

### Community 103 - "POST /api/v1/tasks/{id}/activities"
Cohesion: 0.40
Nodes (5): Example — Call Logged, Example — Comment, POST /api/v1/tasks/{id}/activities, Request, Response — 201 Created

### Community 104 - "main"
Cohesion: 0.07
Nodes (29): main(), NewAlertHandler(), RegisterAlertRoutes(), NewAuthHandler(), NewBidHandler(), GoogleSyncService, NewCalendarHandler(), NewGoogleSyncService() (+21 more)

### Community 105 - "PrebidItem"
Cohesion: 0.32
Nodes (3): PrebidItem, scanPrebidItem(), PrebidState

### Community 106 - "POST /api/v1/tasks/{id}/approve"
Cohesion: 0.50
Nodes (4): Auto-Logged Activity, POST /api/v1/tasks/{id}/approve, Request, Response — 200 OK

### Community 107 - "POST /api/v1/tasks/{id}/oem-followup"
Cohesion: 0.50
Nodes (4): Auto-Logged Activity, POST /api/v1/tasks/{id}/oem-followup, Request, Response — 200 OK

### Community 108 - "POST /api/v1/bids/{id}/tasks/document"
Cohesion: 0.50
Nodes (4): Completion Guard, POST /api/v1/bids/{id}/tasks/document, Request, Response — 201 Created

### Community 109 - "POST /api/v1/bids/{id}/tasks"
Cohesion: 0.50
Nodes (4): Example Request, POST /api/v1/bids/{id}/tasks, Request Body, Response — 201 Created

### Community 110 - "React + Vite"
Cohesion: 0.50
Nodes (3): Expanding the ESLint configuration, React Compiler, React + Vite

### Community 111 - "PrebidPanel.jsx"
Cohesion: 0.13
Nodes (34): ForceResetDialog(), handleClose(), handleConfirm(), emdSummary(), Facts(), LeadDetailPage(), handleDelete(), handleDeleteLead() (+26 more)

### Community 112 - "healthcheck"
Cohesion: 0.53
Nodes (9): healthcheck, healthcheck, interval, retries, start_period, test, timeout, healthcheck (+1 more)

### Community 113 - "PublishLeadDialog.jsx"
Cohesion: 0.12
Nodes (31): AddLeadPage(), buildPayload(), chooseStatus(), handleSubmit(), validate(), blankForm(), leadToForm(), Panel() (+23 more)

### Community 114 - "StageWorkspaces.jsx"
Cohesion: 0.10
Nodes (66): ForcePasswordChangeGuard(), OemContactCell(), StageModificationWarningDialog(), AssignPresalesModal(), buildEmdDetailsTableHtml(), buildPresalesCands(), buildRemarkCalloutHtml(), buildTenderDetailHtml() (+58 more)

### Community 115 - "FeedbackPage.jsx"
Cohesion: 0.10
Nodes (35): CATEGORY_CLASSES, CATEGORY_FILTERS, CATEGORY_LABELS, formatTime(), SystemLogsPage(), ALLOWED_IMAGE_TYPES, FeedbackPage(), handleSubmit() (+27 more)

### Community 116 - "AuthRepository"
Cohesion: 0.07
Nodes (6): AuthRepository, Role, User, UserPermissionOverride, NewPostgresAuthRepository(), postgresAuthRepo

### Community 117 - "normalize.go"
Cohesion: 0.29
Nodes (20): canonDashboardActivity(), canonDashboardPlatform(), ParseRow(), TestGBXInconclusiveOutcomeIsClosedNotLost(), canon(), CanonPOStatus(), CanonRank(), CanonTechnicalResult() (+12 more)

### Community 118 - "services"
Cohesion: 0.29
Nodes (6): networks, onetrack-network, driver, services, volumes, postgres_data

### Community 119 - "adminer"
Cohesion: 0.29
Nodes (7): container_name, depends_on, image, networks, ports, restart, adminer

### Community 120 - "watchtower"
Cohesion: 0.25
Nodes (8): watchtower, command, container_name, environment, image, networks, restart, volumes

### Community 121 - "Forbidden"
Cohesion: 0.27
Nodes (7): kindGate(), hasRole(), parseListParams(), RegisterTicketRoutes(), respondPage(), Forbidden(), TicketHandler

### Community 122 - "redis"
Cohesion: 0.33
Nodes (6): container_name, image, networks, ports, restart, redis

### Community 123 - "react"
Cohesion: 0.07
Nodes (55): name, private, type, version, FORMATS, STAGE_LABELS, STAGE_ORDER, INITIAL_FORM (+47 more)

### Community 124 - "github.com/jackc/pgx/v5/pgxpool.Pool"
Cohesion: 0.05
Nodes (26): AddMicroEventRequest, NewBulkImportHandler(), NewPostgresBidRepository(), NewPostgresCalendarRepository(), CreateLeadRequest, Document, checkPublished(), Repo (+18 more)

### Community 125 - "testing.T"
Cohesion: 0.09
Nodes (29): TestValidateTenderDoc(), extractProductFields(), TestExtractProductFields(), add(), contactSvc(), no(), TestContactBanNeedsAReasonAndUnbanClearsIt(), TestContactDuplicatesAreRefusedAndNamed() (+21 more)

### Community 126 - "model.go"
Cohesion: 0.26
Nodes (8): TestContactNormalize(), TestEntryNormalize(), digitCount(), invalid(), tooLong(), UserMessage(), ContactInput, EntryInput

### Community 127 - "go_pkg_errors"
Cohesion: 0.15
Nodes (14): FolderSlug(), NormalizePrebidEdit(), TestPrebidInputs(), TestPublishRequestNormalize(), Event, TestTransitionRequestNormalize(), safeName(), strp() (+6 more)

### Community 128 - "checklistExport.js"
Cohesion: 0.17
Nodes (14): exceljs@^4.4.0, addSection(), cellBorder, cleanTitle(), OEM_HEADER_BG, OEM_HEADER_FG, THIN, isMafItem() (+6 more)

### Community 129 - "build"
Cohesion: 0.60
Nodes (5): build, build, context, dockerfile, build

### Community 130 - "DocsRepo"
Cohesion: 0.23
Nodes (4): TenderDocument, DocsRepo, NewDocsRepo(), scanDoc()

### Community 131 - "service_test.go"
Cohesion: 0.33
Nodes (11): NewTicketService(), newFakeTicketRepo(), TestCreateTicket_NotifiesAndRemembers(), TestCreateTicket_StandardCategoryDoesNotTouchFieldMemory(), TestCreateTicket_Validation(), TestGetTicket_OwnershipEnforced(), TestGetTicketImagePath_OwnershipEnforced(), TestUpdateStatus_LogsAndNotifiesOnResolve() (+3 more)

### Community 132 - "ChatMessage"
Cohesion: 0.12
Nodes (11): ChatMember, ChatMessage, ChatRepository, ChatService, CreateMessageRequest, NewPostgresRepository(), isAfterStage5(), NewChatService() (+3 more)

### Community 133 - "go_pkg_strings"
Cohesion: 0.14
Nodes (8): TestMemberCondCoversEveryMembership(), memberCond(), ForgotPasswordRequest, Permission, RefreshRequest, ResetPasswordOTPRequest, VerifyOTPRequest, CustomClaims

### Community 134 - "fail"
Cohesion: 0.26
Nodes (8): actorPtr(), fail(), isAdmin(), maskIntegration(), oneOf(), RegisterCalendarRoutes(), Success(), CalendarHandler

### Community 136 - "LeadsPage.jsx"
Cohesion: 0.30
Nodes (10): LeadStageBadge(), LeadStatusBadge(), LeadTypeBadge(), PREBID, PrebidBadge(), STAGES, FilterGroup(), LeadsPage() (+2 more)

### Community 137 - "ContactsTab.jsx"
Cohesion: 0.20
Nodes (20): ContactLines(), ContactsSummary(), FIELDS, applyPlan(), blankContact(), cleanContact(), contactsSignature(), digits() (+12 more)

### Community 138 - "InternalError"
Cohesion: 0.16
Nodes (10): extractTokenFromHeader(), RegisterAuthRoutes(), InternalError(), NotFound(), Unauthorized(), Handler, NewHandler(), RegisterUserRoutes() (+2 more)

### Community 139 - "AuditLogQuery"
Cohesion: 0.14
Nodes (10): AuditLogPage, AuditLogQuery, GlobalAuditItem, StageHistoryPage, StageHistoryResponse, UserSummary, auditPageSize(), encodeAuditCursor() (+2 more)

### Community 140 - "ref_node_assert"
Cohesion: 0.13
Nodes (8): EMD_EDIT_ROLES, makeRow(), row(), JSON_FIELDS, PEOPLE, bid, EDITABLE_SHEET_COLUMNS, SHEET_COLUMNS

### Community 141 - "bidService"
Cohesion: 0.23
Nodes (4): BidChecklistItem, approverDisplayName(), validateChecklistFields(), bidService

### Community 143 - "BulkImportPage"
Cohesion: 0.21
Nodes (11): BulkImportPage(), handleCommit(), handleFile(), SkippedSheetsWarning(), ImportConsole(), PREFIX, TONE, commitLines() (+3 more)

### Community 144 - "CreateUserSheet"
Cohesion: 0.22
Nodes (10): CreateUserSheet(), handleSubmit(), onKeyDown(), requestClose(), resetForm(), setEmail(), validate(), nextUsername() (+2 more)

### Community 145 - "engineRouter"
Cohesion: 0.31
Nodes (7): call(), engineRouter(), TestEngineStatusIsAdminOnly(), TestEngineStatusShape(), TestManualEvaluationIsRecordedAsManual(), call(), TestOrganisationRoleGating()

### Community 146 - "apiFetch"
Cohesion: 0.12
Nodes (33): choose(), convert(), submit(), Cell(), save(), removeRow(), submit(), acquireRefreshLockOrWaitForCompletion() (+25 more)

### Community 147 - "buyback.js"
Cohesion: 0.33
Nodes (10): buybackDraft(), buybackLines(), buybackSummary(), buybackTotal(), newBuybackLine(), num(), round2(), validateBuybackDraft() (+2 more)

### Community 149 - "diffBidFields"
Cohesion: 0.33
Nodes (8): FieldDiff, derefFloat(), derefInt(), derefStr(), diffBidFields(), diffDateField(), diffField(), diffRequestFields()

### Community 150 - "otherSheets"
Cohesion: 0.48
Nodes (6): isEmptyRow(), minInt(), otherSheets(), ParseUploadDashboard(), ListSheetNames(), ReadNamedSheetFrom()

### Community 151 - "LeadHandler"
Cohesion: 0.14
Nodes (20): Lead, UserSummary, tenderFromLead(), TestTenderFromLead(), randomHex(), RegisterLeadRoutes(), userMessage(), assigneeLabel() (+12 more)

### Community 152 - "extractor/models.go"
Cohesion: 0.48
Nodes (6): AccuracyBreakdown, ChecklistItem, ExtractionMeta, ExtractionResponse, TenderExtractedData, TenderProductItem

### Community 154 - "depends_on"
Cohesion: 0.29
Nodes (7): condition, depends_on, ai-service, postgres, redis, condition, condition

### Community 155 - "ai-service"
Cohesion: 0.29
Nodes (7): container_name, environment, image, networks, ports, restart, ai-service

### Community 159 - "services/contacts.js"
Cohesion: 0.60
Nodes (5): call(), deleteContact(), reorderContacts(), send(), updateContact()

### Community 160 - "permissionMetaData.js"
Cohesion: 0.50
Nodes (3): PERMISSION_CATEGORIES, PERMISSION_METADATA, ROLE_DETAILS

### Community 165 - ".UpdateDocument"
Cohesion: 0.17
Nodes (7): cleanDocName(), folderSlug(), randomHex(), readTenderDoc(), safeName(), TestSafeNameAndSlug(), validateTenderDoc()

## Knowledge Gaps
- **1 isolated node(s):** `github.com/onetrack/backend`
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 773 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **12 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `OneTrack GlobX — API Documentation` connect `OneTrack GlobX — API Documentation` to `6. Tenders (Bid Workspaces) — `/api/v1/bids``, `3. Auth — `/api/v1/auth``, `4. Users & Profile — `/api/v1/users``, `9. Feedback Tickets — `/api/v1/tickets``, `7. Leads — `/api/v1/leads``, `1. Getting started`, `8. Alerts — `/api/v1/alerts``, `12. Appendix: enums and reference values`?**
  _High betweenness centrality (0.399) - this node is a cross-community bridge._
- **What connects `github.com/onetrack/backend` to the rest of the system?**
  _1 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Service` be split into smaller, more focused modules?**
  _Cohesion score 0.14666666666666667 - nodes in this community are weakly interconnected._
- **Why does `kind` connect `12. Appendix: enums and reference values` to `model.go`?**
  _High betweenness centrality (0.391) - this node is a cross-community bridge._
- **Should `extractor.py` be split into smaller, more focused modules?**
  _Cohesion score 0.06775956284153005 - nodes in this community are weakly interconnected._
- **Why does `1. Getting started` connect `1. Getting started` to `OneTrack GlobX — API Documentation`?**
  _High betweenness centrality (0.384) - this node is a cross-community bridge._
- **Should `BidService` be split into smaller, more focused modules?**
  _Cohesion score 0.1341991341991342 - nodes in this community are weakly interconnected._