# TechFlex Pulse

Student Progress & Performance System for TechFlex Institute. Phase 1 provides the React/Vite foundation, Firebase email/password authentication, profile-based admin/instructor access, and responsive dashboard screens. Learner, course, and schedule records remain in the existing TechFlex Management System and are not duplicated here.

## Requirements

- Node.js 20.19+ or 22.12+ (required by the current Vite toolchain)
- A separate Firebase project with project ID `techflex-pulse`

## Install and run

1. Install dependencies with `npm install`.
2. Copy `.env.example` to `.env` and fill each value from the **TechFlex Pulse** Firebase project. Do not copy values from the existing portal project. The local `.env` is ignored by Git.
3. In Firebase Console, enable Authentication → Email/Password and create/provision authorized user accounts. Enable Cloud Firestore and deploy `firestore.rules`.
4. Start the frontend with `npm run dev`.
5. Validate a production build with `npm run build`; run `npm run lint` for ESLint checks.

The local environment is not checked into source control. The Firebase web API key is a client identifier, not an authorization boundary; access must be constrained by Firebase Security Rules and provider configuration.

## User provisioning and authorization

There is no public registration flow. An administrator provisions an Authentication account in the Firebase Console or a trusted server, then creates `users/{authUid}` in Firestore with `name`, `email`, `role` (`admin` or `instructor`), `isActive: true`, and a server-generated `createdAt` timestamp. For linked instructors, `sourcePortalUid` may be included. The document ID must be the Firebase Authentication UID.

Firestore rules allow users to read their own profile and allow active admins (or an administrator custom claim) to manage user documents. Users cannot write their own profiles. The browser role gate improves UX only; it is not a substitute for server-side authorization. Firebase Admin SDK credentials must only exist in a trusted server environment. When automated provisioning is introduced, validate the caller's custom claims on a Cloud Function/server before creating Auth users or changing roles. The Admin SDK bypasses Firestore rules, so server endpoints need their own authorization checks.

Admin and instructor roles are stored in the Firestore profile for Phase 1. Firebase custom claims can be added later; rules already recognize the `admin` custom claim. Instructors can access Dashboard, Students, Courses, Batches, Weekly Assessments, and Progress Reports. Report History and Settings are admin-only in this Phase 1 UI.

## Phase 1 boundaries

Dashboard metrics and activity are explicitly marked as preview/demo or shown as unavailable. Students, courses, and batch groupings are not fabricated; students/courses are planned to come from the existing portal in Phase 2, and batches are derived from course name + timeslot. Assessment submission, report generation, delivery automation, portal synchronization, and user self-registration are not implemented.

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
