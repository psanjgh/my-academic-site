import { getBaseUrl } from "./url";

/**
 * Returns a minimal 404 response for inactive or unavailable sections.
 * Kept deliberately lightweight so it works in static builds without layout imports.
 */
export function notFound(message?: string): Response {
    const detail = message ? `<p>${message}</p>` : "";
    return new Response(
        `<!doctype html><html lang="en"><head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" /><meta name="robots" content="noindex, nofollow" /><title>404 - Page Not Found</title></head><body><h1>404 - Page Not Found</h1>${detail}<a href="${getBaseUrl()}">Go back to Home</a></body></html>`,
        { status: 404, headers: { "Content-Type": "text/html" } },
    );
}
