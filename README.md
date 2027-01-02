# TechFlex Pulse

Student Progress & Performance System for TechFlex Institute. Phase 1 provides the React/Vite foundation, Firebase email/password authentication, profile-based admin/instructor access, and responsive dashboard screens. Learner, course, and schedule records remain in the existing TechFlex Management System and are not duplicated here.

## Requirements

- Node.js 24.12.0+ (required by the current Firebase SDK dependency engine range)
- A separate Firebase project named **STUDENT PROGRESS SYSTEM**, with project ID `student-progress-system-71bf3`

## Install and run

1. Install dependencies with `npm install`.
2. Copy `.env.example` to `.env` and fill each value from the **TechFlex Pulse** Firebase project. Do not copy values from the existing portal project. The local `.env` is ignored by Git.
3. In Firebase Console, enable Authentication → Email/Password and create/provision authorized user accounts. Enable Cloud Firestore and deploy `firestore.rules`.
4. Start the frontend with `npm run dev`.
5. Validate a production build with `npm run build`; run `npm run lint` for ESLint checks.

The local environment is not checked into source control. The Firebase web API key is a client identifier, not an authorization boundary; access must be constrained by Firebase Security Rules and provider configuration.

For Netlify builds, configure all six `VITE_FIREBASE_*` variables in the site’s build environment from the **STUDENT PROGRESS SYSTEM** Firebase Web app, then trigger a new deploy. In particular, `VITE_FIREBASE_PROJECT_ID` must be exactly `student-progress-system-71bf3`; the client intentionally refuses to initialize Firebase Auth/Firestore if a different project ID is supplied. Netlify’s SPA rewrites in `netlify.toml` serve the app shell for the existing client routes so protected routes can be refreshed directly.

## User provisioning and authorization

There is no public registration flow. An administrator provisions an Authentication account in the Firebase Console or a trusted server, then creates `users/{authUid}` in Firestore with `name`, `email`, `role` (`admin` or `instructor`), `isActive: true`, and a server-generated `createdAt` timestamp. For linked instructors, `sourcePortalUid` may be included. The document ID must be the Firebase Authentication UID.

Firestore rules allow users to read their own profile and allow active admins (including users with an administrator custom claim and an active profile) to manage user documents. Users cannot write their own profiles. The browser role gate improves UX only; it is not a substitute for server-side authorization. Firebase Admin SDK credentials must only exist in a trusted server environment. When automated provisioning is introduced, validate the caller's custom claims on a Cloud Function/server before creating Auth users or changing roles. The Admin SDK bypasses Firestore rules, so server endpoints need their own authorization checks.

Admin and instructor roles are stored in the Firestore profile for Phase 1. Firebase custom claims can be added later; rules already recognize the `admin` custom claim. Instructors can access Dashboard, Students, Courses, Batches, Weekly Assessments, and Progress Reports. Report History and Settings are admin-only in this Phase 1 UI.

## Phase 1 boundaries

Dashboard metrics and activity are explicitly marked as preview/demo or shown as unavailable. Report generation, delivery automation, and user self-registration are not implemented.

## Phase 2.1: read-only student directory

The Students page calls `/.netlify/functions/students`. The Netlify Function verifies the Pulse Firebase ID token, reads the caller's `users/{uid}` profile in the Pulse Firestore project, and accepts only active `admin` or `instructor` profiles before reading the original portal's Realtime Database `students` node. It uses RTDB reads only and returns an allowlisted projection; student and enrollment source keys are preserved. No student/course records are copied into Pulse Firestore.

The directory shows historical enrollment statuses as read-only source data. Only an exact, case-insensitive `active` student status together with an exact `active` enrollment `course_status` is labeled eligible for future progress tracking. Unexpected or missing statuses are returned as warnings; they are not silently filtered. The source mapping uses `status`, `student_id`, `name`, `parent_whatsapp` (or the live portal's `contact` field), `enrolled_courses`, `course_name`, `course_status`, `timeslot`, `class_type`, `enrolled_at` (or `enrolledAt`), and `duration`.

## Phase 2.2: read-only courses and batches

The Courses and Batches pages call `/.netlify/functions/courses-batches`, which uses the same verified Pulse ID token, active Firestore profile authorization, and single Pulse service-account credential as the Students function. The endpoint reads only the original RTDB `courses` and `students` nodes and only uses RTDB `.once('value')` reads. It does not write to RTDB or create course/student records in Firestore.

The live schema audit confirmed that course masters are keyed records with `name`, numeric `duration`, and `base_fee`; only `name` and `duration` are returned (financial fields are excluded). Enrollment counts are joined by exact course `name` ↔ `enrolled_courses/*/course_name` value. Student and enrollment source keys are preserved. Batches group by the exact enrollment `course_name` and `timeslot`; their lists retain `sourceStudentKey` and each `sourceEnrollmentKey`. Student `contact` is used as the current contact source in the Students directory.

Active/inactive batch counts use the source student `status` values (`active` and `inactive`); enrollment status is shown separately and is not rewritten. Course eligibility counts require both student status and enrollment `course_status` to be `active`. Current enrollment statuses include `active`, `coursecomplete`, and `dropout`; raw values remain visible. Missing timeslots cannot form a batch and are reported as data notices. The UI provides search/filter, refresh, loading, empty, and retryable error states. No new environment variables or deployment configuration are required.

## Phase 2.3: weekly assessments and performance

The Assessments page gets the current course/batch roster from the read-only Phase 2.2 function and loads/saves assessments through `/.netlify/functions/assessments`. Both functions verify the fresh Pulse ID token and the active `admin`/`instructor` Firestore profile. The assessment function re-reads the selected source course and batch before saving and accepts results only for students with both an active student status and active enrollment status. It writes assessment data only to the Pulse Firestore project; the Management System RTDB remains read-only.

Assessment records are stored in `assessments/{assessmentId}` with `title`, `sourceCourseKey`, `courseName`, `batchId`, `timeslot`, `assessmentDate`, `assessmentType`, `totalMarks`, `description`, `createdBy`, `createdAt`, and `resultCount`. Because the source has no batch master key, `batchId` is the JSON encoding of `[courseName, timeslot]`. Results are stored in `assessment_results/{assessmentId_studentKeyHash}` with `assessmentId`, `sourceStudentKey`, `sourceEnrollmentKey`, `studentId`, `obtainedMarks`, `percentage`, `resultStatus`, `remarks`, `recordedBy`, and `createdAt`. Result document IDs are deterministic per assessment/student to prevent duplicate result creation. Present-result percentages are calculated server-side and rounded to two decimals; absent results store null marks and percentage. No master student, course, or enrollment documents are copied.

Active admins can read all assessments; active instructors can read their own. Both roles can create assessments. Firestore client rules explicitly deny reads and writes to both assessment collections; all access goes through the authorized Netlify function because the Admin SDK bypasses Firestore rules. The default deny rule for other application data remains unchanged.

### Phase 2.3 deployment requirements

No new Netlify environment variables are required. The service account in `PULSE_FIREBASE_SERVICE_ACCOUNT_JSON` must be able to read/create Firestore documents in `student-progress-system-71bf3`. For least privilege, grant it a project-scoped custom IAM role containing `datastore.entities.get`, `datastore.entities.list`, and `datastore.entities.create`; this workflow does not update or delete assessment records. Keep the existing `roles/viewer` grant on `techflexmanagementsystem` for read-only RTDB access. See [Firestore IAM permissions](https://cloud.google.com/firestore/docs/security/iam).

Manual deployment steps: (1) in the Pulse Google Cloud project, create/grant the custom Firestore role above to the service account; (2) in Firebase Console for `student-progress-system-71bf3`, open Firestore Database → Rules and publish the contents of `firestore.rules`; (3) in the Netlify site dashboard, trigger a deploy from the approved branch so the site and `netlify/functions/assessments.mjs` are released together. Keep the existing Netlify environment variables; no new values are required. No deployment was performed during implementation.

### Netlify configuration

This repository now includes `netlify.toml` to build the Vite site to `dist` and discover functions under `netlify/functions`. The Netlify site should use this repository as its base directory and deploy from the repository root. No Firebase Cloud Function is used. Node.js `24.12.0` is configured for Netlify because the installed Firebase web SDK packages require Node `24.12.0` or newer; Firebase Admin requires Node `22` or newer.

Set these variables in the Netlify site environment (Functions runtime; never prefix secrets with `VITE_` and never commit the credential JSON):

| Variable | Required value |
|---|---|
| `PULSE_FIREBASE_PROJECT_ID` | `student-progress-system-71bf3` |
| `PULSE_FIREBASE_SERVICE_ACCOUNT_JSON` | One service-account JSON from the Pulse project, with Firestore read access to `users/{uid}` and cross-project read access to the portal project |
| `PORTAL_FIREBASE_DATABASE_URL` | `https://techflexmanagementsystem-default-rtdb.firebaseio.com/` |

The function creates two named Firebase Admin apps with the same parsed Pulse service-account credential: one targets the Pulse project for ID-token verification and Firestore profile reads; the other targets the original portal project and its Realtime Database URL. The credential's `project_id` and `PULSE_FIREBASE_PROJECT_ID` must both be `student-progress-system-71bf3`.

### Required cross-project IAM grant

Before deployment, open **IAM & Admin → IAM** in the original `techflexmanagementsystem` Google Cloud project and grant the service account identified by `client_email` in `PULSE_FIREBASE_SERVICE_ACCOUNT_JSON` the predefined **Viewer** role (`roles/viewer`). Firebase documents this Reader-level role for read-only Admin SDK access to Realtime Database. Do not grant Editor, Owner, or Realtime Database Admin. Viewer is project-scoped and allows reading project resources; this is the documented role, but is broader than database-only access. See [Firebase Admin SDK Realtime Database authentication](https://firebase.google.com/docs/database/admin/start) and [Google Cloud Realtime Database IAM roles](https://cloud.google.com/iam/docs/roles-permissions/firebasedatabase).

The function itself only reads `students`; it contains no RTDB write operation. Deploy the portal's existing RTDB security rules independently; this change does not modify production Firebase rules.

For local function testing, install/use the Netlify CLI (`npm install --global netlify-cli`) and run `npx netlify dev`; it serves the Vite site and Netlify Functions together. `npm run dev` alone serves the frontend but does not emulate Netlify Functions. Run automated unit tests with `npm test`, lint with `npm run lint`, and the frontend production build with `npm run build`.

Before deploying, configure the Netlify environment variables, verify each service account belongs to the expected project and has the necessary read access, and run the authenticated-user test matrix against a non-production or approved environment. Deployment is manual; no production deployment or Firebase rule change was performed for this phase.

## Routes

`/login`, `/dashboard`, `/students`, `/courses`, `/batches`, `/assessments`, `/reports`, `/report-history`, `/settings`. Unknown routes show a 404 screen; unauthenticated users are redirected to login.

# React + Vite

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is enabled on this template. See [this documentation](https://react.dev/learn/react-compiler) for more information.

Note: This will impact Vite dev & build performances.
You can also try [the experimental native React Compiler support in plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react/README.md#rust-react-compiler) by using `compiler: true` in the plugin options instead of using the Babel plugin.

## Expanding the ESLint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and [`typescript-eslint`](https://typescript-eslint.io) in your project.
