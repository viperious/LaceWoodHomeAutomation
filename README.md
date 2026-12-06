# LaceWood Home Automation

One app for the whole house, on web and Android (iPhone later). Home Assistant
does the talking to every vendor; this app is the front end.

```
app/            Expo (React Native) app: web, Android, later iOS
docs/           Setup notes, including the per-vendor integration checklist
homeassistant/  Home Assistant add-ons for this project (arrives with alerts)
```

## Run the app

```bash
cd app
npm install
npm run web          # opens http://localhost:8081
```

Sign in with the address of your Home Assistant. On web you can use your normal
Home Assistant login; a long-lived access token also works everywhere.

Optional: copy `app/.env.example` to `app/.env.local` to prefill the address.

### Without a Home Assistant

```bash
npm run mock-ha      # fake hub on http://localhost:8124, token "dev-token"
```

Then sign in to the app with that address and token.

## Deploy to the home server

```bash
./deploy/deploy.sh   # from Git Bash, in the project root
```

Builds the web app, copies it to `~/lacewood` on brainsweb and restarts the
`lacewood-web` container. The app is then at <http://192.168.1.205:8090>, on
the home network only. It is served over plain HTTP on its own port, outside
Traefik, because an HTTPS page cannot talk to Home Assistant at an `http://`
address.

## Checks

```bash
npm run typecheck
npm run lint
npm test
```

## Where things live in `app/src`

| Folder | What |
|---|---|
| `app/` | Screens (Expo Router). `_layout.tsx` decides between sign-in, connecting and the tabs. |
| `ha/` | Everything that talks to Home Assistant: sign-in, the live connection, the store, selectors. Screens call `callService` from `ha/session.ts` and read from `useHaStore`. |
| `screens/` | Full-screen views that are not routes (sign-in, connecting). |
| `components/` | Shared UI. |
