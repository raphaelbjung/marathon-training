# Marathon training calendar

A training calendar for two runners. Each has their own plan, which adjusts to the runs they log. The page is public; the data is not: it sits in a Firebase database that only two accounts can open.

- `plan.js` training plan and the rules that adjust it
- `rewards.js` milestones and routes
- `app.js`, `index.html` the page
- `src/cloud.js` login and storage, bundled into `cloud.js` with `npm install && npm run build`
- `config.js` Firebase project and the two account ids
- `firestore.rules` who may read and write. Paste changes into Firebase console > Firestore Database > Rules

Never commit runs, routes, passwords or a Garmin key to this repository.
