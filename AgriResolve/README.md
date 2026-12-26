# AgriResolve

A responsive agricultural guidance app built with React, TypeScript, Firebase Authentication, Cloud Firestore, and a Firebase callable AI service. The interface and AI responses support English, Telugu, Hindi, and Tamil.

## Features

- Email/password registration, sign-in, password reset, and sign-out with Firebase Authentication.
- Private farmer profile and consultation history in Firestore, protected by owner-scoped security rules.
- Gemini-powered crop photo assessment and multi-turn agricultural Q&A through an authenticated Cloud Function. The Gemini key stays in Secret Manager and is never sent to the browser.
- Weather-aware advice using a geocoded, three-day forecast from Open-Meteo.
- Saved language preference in browser storage; language choices apply across the app and to each AI request.
- Responsive dashboard, crop-image validation, loading/empty/error states, and mobile navigation.
- Firebase Hosting and Vercel static hosting configurations.

## Requirements

- Node.js 22 or newer and npm.
- A Firebase project with billing enabled for Cloud Functions deployment.
- A Gemini API key for the server-side AI feature.

## Local setup

1. In the Firebase Console, create a project and register a Web App. Enable **Email/Password** under Authentication, create a Cloud Firestore database, and add `localhost` to Authentication's authorized domains.
2. From this directory, install the frontend dependencies and create the local environment file:

   ```powershell
   npm install
   Copy-Item .env.example .env
   ```

3. Fill `.env` with the Firebase Web App values from **Project settings → Your apps**:

   ```dotenv
   VITE_FIREBASE_API_KEY=...
   VITE_FIREBASE_AUTH_DOMAIN=your-project-id.firebaseapp.com
   VITE_FIREBASE_PROJECT_ID=your-project-id
   VITE_FIREBASE_APP_ID=...
   VITE_FUNCTIONS_REGION=us-central1
   ```

   Firebase web configuration is public client configuration, not a secret. Restrict its API key to the required Firebase APIs and your app domains in Google Cloud. Never put the Gemini key in `.env`, a `VITE_*` variable, or frontend code.

4. Install and build the callable function:

   ```powershell
   npm --prefix functions install
   npm --prefix functions run build
   ```

5. Install/use the Firebase CLI, select the project, and set the server-only Gemini secret:

   ```powershell
   npx firebase-tools login
   npx firebase-tools use --add
   npx firebase-tools functions:secrets:set GEMINI_API_KEY
   ```

   Enter the key from Google AI Studio when prompted. The deployed function reads it using Firebase Secret Manager. The function permits up to 20 AI requests per account per hour.

6. Start the web app:

   ```powershell
   npm run dev
   ```

Without Firebase environment values, the app shows a translated setup screen instead of failing silently.

## Firebase configuration and deployment

The repository includes `firestore.rules` and `firebase.json`. The rules restrict profiles and consultations to their owner, validate saved fields, and deny browser access to server-side AI usage counters.

1. Confirm the Firebase CLI is using the intended project (`npx firebase-tools use`).
2. Deploy rules, the AI function, and the built frontend:

   ```powershell
   npm run build
   npx firebase-tools deploy --only firestore:rules,functions,hosting
   ```

3. Add the deployed Hosting domain and any custom domain to Authentication's authorized domains. Confirm the secret is available to the deployed function and check the function logs for configuration or provider errors.
4. Set billing budgets/alerts for Google Cloud and Gemini. AI requests consume provider quota and may incur charges.

Firebase Functions run in `us-central1` by default. If deploying the function in another region, set the same `VITE_FUNCTIONS_REGION` value for the frontend and rebuild.

## Vercel deployment

Deploy the frontend as a Vite project with build command `npm run build` and output directory `dist`. Add the five `VITE_*` settings from `.env.example` as Vercel environment variables. Deploy `firestore.rules` and `functions/` separately to the same Firebase project using the Firebase CLI; Vercel hosts only the frontend. Add the Vercel domain to Firebase Authentication's authorized domains. `vercel.json` provides the SPA fallback.

## Weather and AI behavior

Weather advice geocodes the supplied town/district and fetches the next three days from Open-Meteo. The approximate location and farmer's question are sent to the Firebase function to prepare advice; no weather API key is required. Review Open-Meteo's terms for your use case.

AI outputs are informational, can be wrong, and are not a laboratory diagnosis or substitute for a local extension officer. The app asks the model to express uncertainty and avoid unsafe pesticide directions. Farmers should verify high-impact crop decisions with a qualified local expert.

## Validation

Run the frontend type-check/build with `npm run build`, and the Cloud Function type-check with `npm --prefix functions run build`. Real authentication, database access, weather lookup, and model responses require a configured Firebase project and Gemini secret.
