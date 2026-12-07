# ECM client feedback checklist

All written requirements are accepted for correction. The ten referenced concepts were unavailable in the supplied attachment. Existing CareVerity branding and workspace navigation govern the implementation.

## P0 · Care packages, visit generation and cover

- [x] Record a recurrence start date, optional end date, days, times and required staffing.
- [x] Save and generate morning, lunch, tea and bed calls without a primary carer.
- [x] Generate the initial planning window and extend it with the scoped, repeatable `generate_roster_visits` command.
- [x] Show ongoing packages and support closure or temporary suspension with a reason. Preserve original visits and audit history.
- [x] Reconcile all calls and distinguish zero, partial and full cover. Include partial cover in Needs Cover.
- [x] Verify company isolation and PostgreSQL row security with a non-owner database role.
- [ ] Add branch-scoped authorisation once the service-user record has an authoritative branch and the access catalogue supports branch grants.

## P1 · Staffing and publishing

- [x] Explain suggestions using recorded eligibility, commitments, continuity, hours and available proximity data.
- [x] Keep staffing controls in the main visit drawer and move scheduling and task fields under an expandable section.
- [x] Preview bulk proposals per visit, explain unresolved calls and revalidate approvals before writing.
- [x] Verify that publishing changes publication state independently of cover.
- [ ] Validate road travel estimates against a configured routing provider with authorised location data.

## P1 · Live operation and attendance

- [x] Bring the live register, exceptions and double-up and high-risk views under Live Dashboard with Table and Timeline.
- [x] Group GeoMap, duty, staff shifts and journeys under Staff & GeoMap.
- [x] Group operational investigations and history under Attendance & Follow-up.
- [x] Retain existing direct links and the dedicated wallboard.
- [x] Save both actual times, a predefined reason, verification notes and manager confirmation in one form.
- [x] Preserve original attendance evidence and distinguish corrected times from GPS events. Verify a completed visit can still show a late arrival.
- [ ] Complete client visual review of the attendance categories and wallboard.

## P2 · Roster presentation

- [x] Keep date, service user, carer, call type, cover and location accessible. Collapse advanced filters.
- [x] Read the same visit records in Timeline, List and Staff views. Retain monthly planning.
- [x] Show staffing counts, publication state and allocation actions in the list.
- [ ] Complete the responsive and keyboard acceptance sweep.

## Screen structure

| Destination | Existing views |
| --- | --- |
| Roster & Allocations | Same schedule data in List, Timeline and Staff views, with Needs Cover and the other cover filters in place. Call Packages, Publishing and History & Audit remain separate workflow steps. |
| Live Dashboard | Live visit register and all-day timeline as presentation modes. Attendance exceptions and double-up and high-risk visits are dashboard categories. The earlier URLs remain valid. |
| Staff & GeoMap | GeoMap, On Duty, Staff shifts and Journeys are secondary views in one section. |
| Attendance & Follow-up | Follow-up workflows, operational monitoring and Attendance History are grouped. A manager can correct attendance from the visit detail. |
| ECM TV Wallboard | Standalone full-screen display. |

## Acceptance run

| # | Scenario and expected result | Responsible | Local API run |
| --- | --- | --- | --- |
| 1 | Save a fictional service user's package with a start date and blank end date | Engineering demonstrates, QA verifies | Passed |
| 2 | Save morning, lunch, tea and bed calls with zero staff | Engineering demonstrates, QA verifies | Passed |
| 3 | Find the same visits under All Calls and Unallocated | QA | Passed |
| 4 | Allocate one carer to a single-carer call and verify one fully allocated row | QA | Passed |
| 5 | Verify a double-up moves through 0/2, 1/2 and 2/2, with 1/2 in Needs Cover | QA | Passed |
| 6 | Review eligible suggestions and reasons for excluded candidates | QA and care coordinator | Passed |
| 7 | Publish a staffed draft and check that package and cover are preserved | QA | Passed |
| 8 | Check in and out using fictional records and verify Live ECM and history | QA | Passed |
| 9 | Save a verified correction and compare original and corrected evidence | QA and registered manager | Passed |
| 10 | Close an ongoing package with a reason and inspect future and historical visits | QA and registered manager | Passed |

Davis Mutuku coordinates engineering completion. The care coordinator and registered manager validate the operational results. The client approves sign-off after the practical run.

## Test environment

The local workspace uses an isolated PostgreSQL restore from the newest usable local CareVerity application database found. The restored data had no service users or visits. Fictional service users and carers were added for this run. The original source database was preserved.

The application generates a 31-day initial planning window. Schedule `manage.py generate_roster_visits --company <workspace-id> --actor <authorised-service-principal-id>` daily for rolling production coverage. The command runs in the workspace scope and records its actor. The production schedule still needs configuration.

Closure treats the end date as the last day of care. It cancels later visits, subject to existing attendance evidence. Suspension cancels future visits within the chosen inclusive period and preserves visits outside it.

The local API run and PostgreSQL regression checks covered recurring creation, partial cover, suggestion approval, publishing, suspension, clock overlap and attendance correction. Use Alex Fielding (reference ECMQA-ef68f) on 7 December 2026 to review the published morning visit, corrected attendance and remaining draft calls. Routing estimates, branch authorisation and the full device review remain open.

## Academy QA observations

- Staff setup and catalog navigation returned temporary service errors in the local environment. Retrying restored both pages. The cause of those errors has not been confirmed.
- Course creation reproduced independently. PostgreSQL rejected the commit with `Current academy revision required` because the tenant scope had already been restored. The fix keeps the tenant scope through the deferred check. Follow-up testing with the non-owner database role confirmed that each save action created one draft with one matching revision.
