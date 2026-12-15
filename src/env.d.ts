/// <reference types="astro/client" />

declare namespace App {
  interface Locals {
    /** Set by middleware for /app/lab/*: true only for a verified lab session. */
    labAuthenticated?: boolean;
    labUnavailable?: boolean;
  }
}
