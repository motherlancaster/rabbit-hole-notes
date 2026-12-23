# Rabbit hole notes

An endless nested notebook with accounts. Live at https://rabbit-hole-notes.netlify.app

- `src/app.js`: the notebook and the login screen
- `public/`: the page and its styles (`app.js` here is built, not edited)
- `netlify/functions/`: saving notes, pictures and deleting accounts
- `netlify/database/migrations/`: database tables. Never edit one that has been deployed; add a new one.

Runs on Netlify Identity (logins), Netlify Database (notes) and Netlify Blobs (pictures).

    npm install
    npm run build
    npm test        # needs Playwright with Chromium
