# UltraMD Pair

Mobile-first cyberpunk pairing website for the UltraTech-MD WhatsApp session generator.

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
After uploading the supplied assets, keep these exact paths:
- `public/images/ultramd-background.png`
- `public/ultratech-audio.mp3`

The browser may block autoplay with sound until the visitor interacts with the page.