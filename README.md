# UltraMD Pair

<p align="center">
  <img src="public/images/session-success.webp" alt="UltraMD Pair cyberpunk session artwork" width="320">
</p>

<p align="center">
  Mobile-first cyberpunk pairing website for the UltraTech-MD WhatsApp session generator.
</p>

## Setup
- Node.js 20+
- Run `npm install`
- Run `npm start`
- Set `PORT` if required by your hosting provider.

## Pairing routes
- `GET /pair?number=254712345678`
- `GET /qr`
- `GET /status?sessionId=...`

## Frontend assets
Keep the supplied assets at these exact paths:
- `public/images/ultramd-background.png`
- `public/images/session-success.webp`
- `public/ultratech-audio.mp3`

The browser may block autoplay with sound until the visitor interacts with the page.
