# StatusSim Web App

This is the iPhone-friendly PWA version of StatusSim. It uses plain HTML, CSS, and JavaScript, requires no Swift toolchain, and stores the game save encrypted in the browser using the password you create on first launch.

## Important privacy distinction

The passphrase encrypts the save **on this browser and device**. It is not sent to the website. If you publish this as a public website, another visitor can open it on their own device and create a separate save/password. To restrict the website itself to you, host it behind server-side access control. Cloudflare Pages can protect a `pages.dev` deployment with Cloudflare Access; configure an allow policy for only your email under Pages → Settings → Enable access policy. See [Cloudflare's Pages Access instructions](https://developers.cloudflare.com/pages/platform/known-issues/#enable-access-on-your-pagesdev-domain). GitHub Pages does not provide password-protected page access.

Use a long password, lock your iPhone, and do not clear Safari website data unless you have decided to erase the local save. If the passphrase is lost, AES-GCM encryption means the save cannot be recovered.

## Open locally on Windows

For testing on the PC, use any static file server that serves this folder. The browser password encryption and installable PWA require HTTPS or `localhost`; opening `index.html` as a `file://` URL will show the secure-connection message.

## Add to iPhone Home Screen

Publish over HTTPS, open the site in Safari on iPhone, tap **Share → Add to Home Screen**, and launch the installed shortcut. The app shell works offline after its first load; Gemini requests need internet access.

## Gemini

Add a Google AI Studio key in Settings if you want AI-generated updates. It is stored inside the encrypted browser save and sent directly from your browser to Google. Do not hard-code a key into public website files. Gemini free-tier availability and limits depend on Google and may change. Offline play works without a key.

## Password recovery

There is no recovery backdoor. From the locked screen, **Forgot password? Erase this browser save** permanently deletes the encrypted save and lets you set a new passphrase.
