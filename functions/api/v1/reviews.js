// POST /api/v1/reviews {target: "bank-2" | "exchanges-7" | "converters-3", stars, review, pros?, cons?, …} — goes to moderation, as on the website.
export { onRequestPost } from '../reviews.js';
