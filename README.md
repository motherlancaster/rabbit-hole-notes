# Rabbit hole notes

An endless nested notebook with accounts. Live at https://rabbit-hole-notes.netlify.app

- `src/app.js`: the notebook and the login screen
- `public/`: the page and its styles (`app.js` here is built, not edited)
- `netlify/functions/`: saving notes, pictures and deleting accounts
- `netlify/database/migrations/`: database tables. Never edit one that has been deployed; add a new one.

Notes and pictures are encrypted in the browser (`src/vault.js`) before they are sent, with a key only
the person's password or recovery code can open. The server refuses anything readable. It still sees
email addresses, row ids, sizes, save times and the chosen theme. Anyone who can change this code could
weaken that for later visits, so treat changes to `src/vault.js` and the login screen with care.

Runs on Netlify Identity (logins), Netlify Database (notes) and Netlify Blobs (pictures).

    npm install
    npm run build
    npm test        # needs Playwright with Chromium
