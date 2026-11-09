# Runbook Pack website

## Run locally

From `website`, run `npm install`, copy `.env.example` to `.env.local`, and set `MONGODB_URI` to your MongoDB connection string. `MONGODB_DB` defaults to `runbook_pack`. Run `npm run dev` and open http://localhost:3000.

For Atlas, allow the application server in Network Access and use a database user with read/write access to this database. Never expose the URI through a NEXT_PUBLIC_ variable or commit .env.local.

## Contact messages

`/contact` posts to `/api/contact`. Messages are saved to `contact_messages` with name, email, subject, message, createdAt, and status (`new`). Read them in MongoDB Compass or Atlas Data Explorer. This does not send email notifications.

The endpoint validates fields, limits request size, and includes a honeypot. Before a high-traffic public launch, add shared rate limiting or CAPTCHA. Database failures show an error instead of claiming the message was received.

## Production and checks

Run `npm test`, `npm run build`, and `npm start`. Deploy to a Node.js-capable Next.js host and configure the MongoDB environment variables there. Static-only hosting cannot run this API.

The app/ directory is the running Next.js site. Root HTML/CSS files remain design snapshots; the new form requires the Next.js server. Old .html URLs redirect to the new routes. Homepage/sample markup is trusted static content; submissions are never rendered into it.
